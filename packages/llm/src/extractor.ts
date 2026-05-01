import Anthropic from "@anthropic-ai/sdk";
import Ajv from "ajv";
import { readFileSync } from "fs";
import { join } from "path";
import type { ClinicalExtraction, LLMAttempt, PromptStrategy } from "@healosbench/shared";
import { getClient, calcCost, DEFAULT_MODEL } from "./client";
import { getPromptBundle, buildRetryMessage } from "./prompts";
import { EXTRACT_TOOL } from "./tool";

const MAX_ATTEMPTS = 3;

const ajv = new Ajv({ strict: false });
const schema = JSON.parse(
  readFileSync(join(import.meta.dir, "../../../data/schema.json"), "utf-8")
);
const validate = ajv.compile(schema);

export interface ExtractionResult {
  extraction: ClinicalExtraction | null;
  schema_valid: boolean;
  attempts: number;
  tokens_in: number;
  tokens_out: number;
  cache_read: number;
  cache_write: number;
  cost_usd: number;
  trace: LLMAttempt[];
}

function getValidationErrors(data: unknown): string[] {
  validate(data);
  return (validate.errors ?? []).map(
    (e) => `${e.instancePath || "(root)"} ${e.message ?? "unknown error"}`
  );
}

export async function extractFromTranscript(
  transcript: string,
  strategy: PromptStrategy,
  model: string = DEFAULT_MODEL
): Promise<ExtractionResult> {
  const client = getClient();
  const bundle = getPromptBundle(strategy);

  let tokens_in = 0;
  let tokens_out = 0;
  let cache_read = 0;
  let cache_write = 0;
  const trace: LLMAttempt[] = [];

  // Build initial messages
  const messages: Anthropic.MessageParam[] = [
    {
      role: "user",
      content: bundle.userPrefix + transcript,
    },
  ];

  let extraction: ClinicalExtraction | null = null;
  let schema_valid = false;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const requestBody: Anthropic.MessageCreateParamsNonStreaming = {
      model,
      max_tokens: 2048,
      system: [
        {
          type: "text",
          text: bundle.system,
          // Cache the system prompt — it's identical across all cases in a run
          cache_control: { type: "ephemeral" },
        },
      ],
      tools: [EXTRACT_TOOL],
      tool_choice: attempt === 1 ? { type: "auto" } : { type: "auto" },
      messages,
    };

    let response: Anthropic.Message;
    try {
      response = await client.messages.create(requestBody);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      trace.push({
        attempt,
        prompt: JSON.stringify(messages.slice(-1)),
        response: `ERROR: ${msg}`,
        tokens_in: 0,
        tokens_out: 0,
        cache_read: 0,
        cache_write: 0,
        validation_errors: [],
        success: false,
      });
      break;
    }

    const usage = response.usage as Anthropic.Usage & {
      cache_read_input_tokens?: number;
      cache_creation_input_tokens?: number;
    };

    const attempt_tokens_in = usage.input_tokens ?? 0;
    const attempt_tokens_out = usage.output_tokens ?? 0;
    const attempt_cache_read = usage.cache_read_input_tokens ?? 0;
    const attempt_cache_write = usage.cache_creation_input_tokens ?? 0;

    tokens_in += attempt_tokens_in;
    tokens_out += attempt_tokens_out;
    cache_read += attempt_cache_read;
    cache_write += attempt_cache_write;

    // Find tool use block
    const toolUse = response.content.find(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === "extract_clinical_data"
    );

    const responseText = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");

    let validationErrors: string[] = [];
    let parsed: ClinicalExtraction | null = null;

    if (toolUse) {
      parsed = toolUse.input as ClinicalExtraction;
      validationErrors = getValidationErrors(parsed);
    } else {
      validationErrors = ["No tool call found in response"];
    }

    trace.push({
      attempt,
      prompt: JSON.stringify(messages.slice(-1)),
      response: responseText + (toolUse ? `\n[TOOL]: ${JSON.stringify(toolUse.input)}` : ""),
      tokens_in: attempt_tokens_in,
      tokens_out: attempt_tokens_out,
      cache_read: attempt_cache_read,
      cache_write: attempt_cache_write,
      validation_errors: validationErrors,
      success: validationErrors.length === 0,
    });

    if (validationErrors.length === 0 && parsed) {
      extraction = parsed;
      schema_valid = true;
      break;
    }

    // Prepare retry — add assistant response and user correction to messages
    if (attempt < MAX_ATTEMPTS) {
      // Append assistant's response to history
      messages.push({ role: "assistant", content: response.content });
      // If there was a tool call, we need to provide a tool result before the correction
      if (toolUse) {
        messages.push({
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: toolUse.id,
              content: "Validation failed. See correction request below.",
              is_error: true,
            } as Anthropic.ToolResultBlockParam,
            {
              type: "text",
              text: buildRetryMessage(validationErrors),
            },
          ],
        });
      } else {
        messages.push({
          role: "user",
          content: buildRetryMessage(validationErrors),
        });
      }
    } else {
      // Final attempt failed — store the last attempt's parsed result even if invalid
      extraction = parsed;
      schema_valid = false;
    }
  }

  const cost_usd = calcCost(model, tokens_in, tokens_out, cache_read, cache_write);

  return {
    extraction,
    schema_valid,
    attempts: trace.length,
    tokens_in,
    tokens_out,
    cache_read,
    cache_write,
    cost_usd,
    trace,
  };
}
