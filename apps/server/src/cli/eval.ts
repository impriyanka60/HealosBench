#!/usr/bin/env bun
/**
 * CLI eval runner — no dashboard needed.
 * Usage: bun run eval -- --strategy=cot --model=claude-haiku-4-5-20251001
 */

import { parseArgs } from "util";
import { loadDataset } from "../services/dataset.service";
import { extractFromTranscript, getPromptBundle } from "@healosbench/llm";
import { evaluate } from "../services/evaluate.service";
import type { ClinicalExtraction, FieldScores, PromptStrategy } from "@healosbench/shared";
import { writeFileSync, mkdirSync } from "fs";
import { join } from "path";

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    strategy: { type: "string", default: "zero_shot" },
    model: { type: "string", default: "claude-haiku-4-5-20251001" },
    filter: { type: "string" },
    output: { type: "string", default: "./results" },
  },
});

const strategy = (values.strategy as PromptStrategy) ?? "zero_shot";
const model = values.model ?? "claude-haiku-4-5-20251001";
const filter = values.filter ? values.filter.split(",") : undefined;
const outputDir = values.output ?? "./results";

console.log(`\n🔬 HealOSBench CLI Eval`);
console.log(`   Strategy : ${strategy}`);
console.log(`   Model    : ${model}`);
console.log(`   Cases    : ${filter ? filter.join(", ") : "all"}\n`);

const bundle = getPromptBundle(strategy);
console.log(`   Prompt hash: ${bundle.hash}\n`);

const dataset = loadDataset(filter);
console.log(`Loaded ${dataset.length} cases\n`);

// Concurrency: process up to 5 at a time
const CONCURRENCY = 5;
const results: {
  id: string;
  scores: FieldScores | null;
  status: string;
  cost: number;
  tokens_in: number;
  tokens_out: number;
  cache_read: number;
  attempts: number;
}[] = [];

let completed = 0;

async function processCase(c: (typeof dataset)[0]) {
  process.stdout.write(`  [${String(++completed).padStart(3)}/${dataset.length}] ${c.id} ... `);

  const start = Date.now();
  const result = await extractFromTranscript(c.transcript, strategy, model);
  const elapsed = Date.now() - start;

  let scores: FieldScores | null = null;
  if (result.extraction) {
    const ev = evaluate(result.extraction, c.gold, c.transcript);
    scores = ev.scores;
  }

  const status = result.extraction ? (result.schema_valid ? "✓" : "⚠ schema") : "✗ error";
  const f1 = scores ? (scores.overall_f1 * 100).toFixed(1) : "N/A";
  process.stdout.write(`${status} F1=${f1}% ${elapsed}ms cache_read=${result.cache_read}\n`);

  results.push({
    id: c.id,
    scores,
    status: result.schema_valid ? "success" : "schema_error",
    cost: result.cost_usd,
    tokens_in: result.tokens_in,
    tokens_out: result.tokens_out,
    cache_read: result.cache_read,
    attempts: result.attempts,
  });
}

// Run with concurrency
const queue = [...dataset];
const workers = Array.from({ length: CONCURRENCY }, async () => {
  while (queue.length > 0) {
    const c = queue.shift()!;
    try {
      await processCase(c);
    } catch (err) {
      console.error(`  ERROR on ${c.id}:`, err instanceof Error ? err.message : err);
      results.push({ id: c.id, scores: null, status: "error", cost: 0, tokens_in: 0, tokens_out: 0, cache_read: 0, attempts: 0 });
    }
  }
});

await Promise.all(workers);

// ── Summary table ─────────────────────────────────────────────────────────────

const withScores = results.filter((r) => r.scores);
const totalCost = results.reduce((s, r) => s + r.cost, 0);
const totalTokensIn = results.reduce((s, r) => s + r.tokens_in, 0);
const totalTokensOut = results.reduce((s, r) => s + r.tokens_out, 0);
const totalCacheRead = results.reduce((s, r) => s + r.cache_read, 0);
const errorCount = results.filter((r) => r.status === "error").length;
const schemaErrorCount = results.filter((r) => r.status === "schema_error").length;

const fieldKeys: (keyof FieldScores)[] = [
  "chief_complaint", "vitals", "medications_f1", "diagnoses_f1", "plan_f1", "follow_up", "overall_f1"
];

const agg: Partial<FieldScores> = {};
for (const k of fieldKeys) {
  agg[k] = withScores.length
    ? withScores.reduce((s, r) => s + (r.scores![k] ?? 0), 0) / withScores.length
    : 0;
}

console.log(`\n${"─".repeat(60)}`);
console.log(`RESULTS — strategy=${strategy} model=${model}`);
console.log(`${"─".repeat(60)}`);
console.log(`Cases      : ${results.length} (${errorCount} errors, ${schemaErrorCount} schema errors)`);
console.log(`Cost       : $${totalCost.toFixed(4)}`);
console.log(`Tokens     : ${totalTokensIn} in / ${totalTokensOut} out / ${totalCacheRead} cache-read`);
console.log(`\nField Scores:`);

const FIELD_LABELS: Record<string, string> = {
  chief_complaint: "Chief Complaint  ",
  vitals: "Vitals           ",
  medications_f1: "Medications F1   ",
  diagnoses_f1: "Diagnoses F1     ",
  plan_f1: "Plan F1          ",
  follow_up: "Follow-up        ",
  overall_f1: "OVERALL F1       ",
};

for (const k of fieldKeys) {
  const score = agg[k] ?? 0;
  const bar = "█".repeat(Math.round(score * 20)).padEnd(20, "░");
  const label = FIELD_LABELS[k] ?? k;
  console.log(`  ${label} ${bar} ${(score * 100).toFixed(1)}%`);
}

console.log(`${"─".repeat(60)}\n`);

// Save results JSON
try {
  mkdirSync(outputDir, { recursive: true });
  const outFile = join(outputDir, `${strategy}_${Date.now()}.json`);
  writeFileSync(
    outFile,
    JSON.stringify({
      strategy,
      model,
      prompt_hash: bundle.hash,
      timestamp: new Date().toISOString(),
      summary: { cost: totalCost, tokens_in: totalTokensIn, tokens_out: totalTokensOut, cache_read: totalCacheRead, error_count: errorCount, schema_error_count: schemaErrorCount },
      field_scores: agg,
      cases: results,
    }, null, 2)
  );
  console.log(`Results saved to ${outFile}\n`);
} catch (e) {
  console.warn("Could not save results:", e);
}

process.exit(0);
