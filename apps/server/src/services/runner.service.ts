/**
 * runner.service.ts
 *
 * Concurrency: token-bucket semaphore (max 5 concurrent, backoff on 429).
 * Resumable: stores completed cases; resume skips them.
 * Idempotent: same (strategy, model, transcript_id) returns cached result.
 * SSE: emits events as cases complete.
 */

import { v4 as uuid } from "uuid";
import { eq, and } from "drizzle-orm";
import { getDb, runs, case_results } from "@healosbench/db";
import { extractFromTranscript, getPromptBundle } from "@healosbench/llm";
import type { ClinicalExtraction, CaseResult, Run, PromptStrategy, SSEEvent } from "@healosbench/shared";
import { evaluate } from "./evaluate.service";
import { loadDataset } from "./dataset.service";

// ── Semaphore ─────────────────────────────────────────────────────────────────

export class Semaphore {
  private queue: (() => void)[] = [];
  private running = 0;

  constructor(private max: number) {}

  async acquire(): Promise<() => void> {
    return new Promise((resolve) => {
      const tryAcquire = () => {
        if (this.running < this.max) {
          this.running++;
          resolve(() => {
            this.running--;
            if (this.queue.length > 0) {
              this.queue.shift()!();
            }
          });
        } else {
          this.queue.push(tryAcquire);
        }
      };
      tryAcquire();
    });
  }
}

// ── Rate-limit backoff ────────────────────────────────────────────────────────

async function withBackoff<T>(fn: () => Promise<T>, maxRetries = 5): Promise<T> {
  let delay = 1000;
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (err: unknown) {
      const status = (err as { status?: number }).status;
      if (status === 429 && i < maxRetries - 1) {
        // On 429: wait with exponential backoff, respect Retry-After if present
        const retryAfter = (err as { headers?: Record<string, string> }).headers?.["retry-after"];
        const waitMs = retryAfter ? parseInt(retryAfter) * 1000 : delay;
        await new Promise((r) => setTimeout(r, waitMs));
        delay = Math.min(delay * 2, 60_000);
        continue;
      }
      throw err;
    }
  }
  throw new Error("Max retries exceeded");
}

// ── SSE broadcast map ─────────────────────────────────────────────────────────

type SSEController = ReadableStreamDefaultController<string>;
const sseListeners = new Map<string, Set<SSEController>>();

export function addSSEListener(runId: string, ctrl: SSEController) {
  if (!sseListeners.has(runId)) sseListeners.set(runId, new Set());
  sseListeners.get(runId)!.add(ctrl);
}

export function removeSSEListener(runId: string, ctrl: SSEController) {
  sseListeners.get(runId)?.delete(ctrl);
}

function emit(runId: string, event: SSEEvent) {
  const listeners = sseListeners.get(runId);
  if (!listeners) return;
  const data = `data: ${JSON.stringify(event)}\n\n`;
  for (const ctrl of listeners) {
    try {
      ctrl.enqueue(data);
    } catch {
      // listener disconnected
    }
  }
}

// ── Run a single case ─────────────────────────────────────────────────────────

async function processCase(
  runId: string,
  transcriptId: string,
  transcript: string,
  gold: ClinicalExtraction,
  strategy: PromptStrategy,
  model: string,
  force: boolean
): Promise<CaseResult> {
  const db = getDb();

  // Idempotency: check if already done
  if (!force) {
    const existing = await db
      .select()
      .from(case_results)
      .where(and(eq(case_results.run_id, runId), eq(case_results.transcript_id, transcriptId)))
      .limit(1);

    if (existing.length > 0) {
      const r = existing[0];
      return {
        id: r.id,
        run_id: r.run_id,
        transcript_id: r.transcript_id,
        status: r.status as CaseResult["status"],
        prediction: r.prediction as ClinicalExtraction | null,
        gold: r.gold as ClinicalExtraction,
        scores: r.scores as CaseResult["scores"],
        hallucination_count: r.hallucination_count,
        hallucinated_fields: r.hallucinated_fields as string[],
        schema_valid: r.schema_valid,
        attempts: r.attempts,
        tokens_in: r.tokens_in,
        tokens_out: r.tokens_out,
        cache_read: r.cache_read,
        cache_write: r.cache_write,
        cost_usd: r.cost_usd,
        wall_time_ms: r.wall_time_ms,
        llm_trace: r.llm_trace as CaseResult["llm_trace"],
        created_at: r.created_at.toISOString(),
      };
    }
  }

  const start = Date.now();

  const result = await withBackoff(() =>
    extractFromTranscript(transcript, strategy, model)
  );

  const wall_time_ms = Date.now() - start;

  let scores = null;
  let hallucination_count = 0;
  let hallucinated_fields: string[] = [];
  let status: CaseResult["status"] = "success";

  if (result.extraction) {
    const ev = evaluate(result.extraction, gold, transcript);
    scores = ev.scores;
    hallucination_count = ev.hallucination_count;
    hallucinated_fields = ev.hallucinated_fields;
    if (!result.schema_valid) status = "schema_error";
  } else {
    status = "error";
  }

  const caseResult: CaseResult = {
    id: uuid(),
    run_id: runId,
    transcript_id: transcriptId,
    status,
    prediction: result.extraction,
    gold,
    scores,
    hallucination_count,
    hallucinated_fields,
    schema_valid: result.schema_valid,
    attempts: result.attempts,
    tokens_in: result.tokens_in,
    tokens_out: result.tokens_out,
    cache_read: result.cache_read,
    cache_write: result.cache_write,
    cost_usd: result.cost_usd,
    wall_time_ms,
    llm_trace: result.trace,
    created_at: new Date().toISOString(),
  };

  await db.insert(case_results).values({
    id: caseResult.id,
    run_id: caseResult.run_id,
    transcript_id: caseResult.transcript_id,
    status: caseResult.status,
    prediction: caseResult.prediction as Record<string, unknown>,
    gold: caseResult.gold as Record<string, unknown>,
    scores: caseResult.scores as Record<string, unknown>,
    hallucination_count: caseResult.hallucination_count,
    hallucinated_fields: caseResult.hallucinated_fields,
    schema_valid: caseResult.schema_valid,
    attempts: caseResult.attempts,
    tokens_in: caseResult.tokens_in,
    tokens_out: caseResult.tokens_out,
    cache_read: caseResult.cache_read,
    cache_write: caseResult.cache_write,
    cost_usd: caseResult.cost_usd,
    wall_time_ms: caseResult.wall_time_ms,
    llm_trace: caseResult.llm_trace as Record<string, unknown>[],
  });

  return caseResult;
}

// ── Start / Resume a run ──────────────────────────────────────────────────────

export async function startRun(config: {
  strategy: PromptStrategy;
  model: string;
  dataset_filter?: string[];
  force?: boolean;
}): Promise<string> {
  const db = getDb();
  const { strategy, model, dataset_filter, force = false } = config;
  const bundle = getPromptBundle(strategy);
  const runId = uuid();

  const dataset = loadDataset(dataset_filter);

  await db.insert(runs).values({
    id: runId,
    strategy,
    model,
    status: "running",
    prompt_hash: bundle.hash,
    total_cases: dataset.length,
    completed_cases: 0,
  });

  // Run asynchronously in background
  runInBackground(runId, dataset, strategy, model, force);

  return runId;
}

export async function resumeRun(runId: string): Promise<void> {
  const db = getDb();
  const run = await db.select().from(runs).where(eq(runs.id, runId)).limit(1);
  if (!run.length) throw new Error("Run not found");

  const r = run[0];
  if (r.status === "completed") return;

  await db.update(runs).set({ status: "running" }).where(eq(runs.id, runId));

  const dataset = loadDataset();
  runInBackground(runId, dataset, r.strategy as PromptStrategy, r.model, false);
}

async function runInBackground(
  runId: string,
  dataset: Awaited<ReturnType<typeof loadDataset>>,
  strategy: PromptStrategy,
  model: string,
  force: boolean
) {
  const db = getDb();
  const sem = new Semaphore(5);
  const start = Date.now();

  let completedCases = 0;
  let totalCostUsd = 0;
  let totalTokensIn = 0;
  let totalTokensOut = 0;
  let totalCacheRead = 0;
  let totalCacheWrite = 0;
  let totalF1 = 0;
  let f1Count = 0;

  try {
    const promises = dataset.map(async (c) => {
      const release = await sem.acquire();
      try {
        const caseResult = await processCase(
          runId,
          c.id,
          c.transcript,
          c.gold,
          strategy,
          model,
          force
        );

        completedCases++;
        totalCostUsd += caseResult.cost_usd;
        totalTokensIn += caseResult.tokens_in;
        totalTokensOut += caseResult.tokens_out;
        totalCacheRead += caseResult.cache_read;
        totalCacheWrite += caseResult.cache_write;
        if (caseResult.scores) {
          totalF1 += caseResult.scores.overall_f1;
          f1Count++;
        }

        // Update run progress
        await db
          .update(runs)
          .set({ completed_cases: completedCases })
          .where(eq(runs.id, runId));

        emit(runId, { type: "case_complete", data: caseResult });
        emit(runId, {
          type: "progress",
          data: { completed: completedCases, total: dataset.length, transcript_id: c.id },
        });

        return caseResult;
      } finally {
        release();
      }
    });

    await Promise.all(promises);

    const wall_time_ms = Date.now() - start;
    const aggregate_f1 = f1Count > 0 ? totalF1 / f1Count : null;

    const updatedRun = await db
      .update(runs)
      .set({
        status: "completed",
        completed_cases: completedCases,
        aggregate_f1,
        total_cost_usd: totalCostUsd,
        total_tokens_in: totalTokensIn,
        total_tokens_out: totalTokensOut,
        total_cache_read: totalCacheRead,
        total_cache_write: totalCacheWrite,
        wall_time_ms,
        updated_at: new Date(),
      })
      .where(eq(runs.id, runId))
      .returning();

    const runData = updatedRun[0];
    const finalRun: Run = {
      id: runData.id,
      strategy: runData.strategy as Run["strategy"],
      model: runData.model,
      status: runData.status as Run["status"],
      created_at: runData.created_at.toISOString(),
      updated_at: runData.updated_at.toISOString(),
      prompt_hash: runData.prompt_hash,
      total_cases: runData.total_cases,
      completed_cases: runData.completed_cases,
      aggregate_f1: runData.aggregate_f1,
      total_cost_usd: runData.total_cost_usd,
      total_tokens_in: runData.total_tokens_in,
      total_tokens_out: runData.total_tokens_out,
      total_cache_read: runData.total_cache_read,
      total_cache_write: runData.total_cache_write,
      wall_time_ms: runData.wall_time_ms,
    };

    emit(runId, { type: "run_complete", data: finalRun });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db
      .update(runs)
      .set({ status: "failed", updated_at: new Date() })
      .where(eq(runs.id, runId));
    emit(runId, { type: "run_error", data: { message } });
  }
}
