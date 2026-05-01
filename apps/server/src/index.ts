import { Hono } from "hono";
import { cors } from "hono/cors";
import { eq, desc } from "drizzle-orm";
import { readFileSync } from "fs";
import { join } from "path";
import { getDb, runs, case_results } from "@healosbench/db";

const DATA_DIR = join(import.meta.dir, "../../../data");
import { startRun, resumeRun, addSSEListener, removeSSEListener } from "./services/runner.service";
import type { CompareResult, FieldScores, Run, CaseResult } from "@healosbench/shared";

const app = new Hono();

app.use("*", cors({ origin: ["http://localhost:3000", "http://localhost:3001"] }));

// ── Health ────────────────────────────────────────────────────────────────────

app.get("/", (c) => c.json({ status: "ok", service: "healosbench" }));

// ── Runs ──────────────────────────────────────────────────────────────────────

app.post("/api/v1/runs", async (c) => {
  const body = await c.req.json();
  const { strategy, model = "claude-haiku-4-5-20251001", dataset_filter, force } = body;

  if (!["zero_shot", "few_shot", "cot"].includes(strategy)) {
    return c.json({ error: "Invalid strategy" }, 400);
  }

  const runId = await startRun({ strategy, model, dataset_filter, force });
  return c.json({ run_id: runId }, 201);
});

app.get("/api/v1/runs", async (c) => {
  const db = getDb();
  const allRuns = await db.select().from(runs).orderBy(desc(runs.created_at));
  return c.json(allRuns);
});

app.get("/api/v1/runs/:id", async (c) => {
  const db = getDb();
  const run = await db.select().from(runs).where(eq(runs.id, c.req.param("id"))).limit(1);
  if (!run.length) return c.json({ error: "Not found" }, 404);
  return c.json(run[0]);
});

app.post("/api/v1/runs/:id/resume", async (c) => {
  await resumeRun(c.req.param("id"));
  return c.json({ resumed: true });
});

// ── Case results ──────────────────────────────────────────────────────────────

app.get("/api/v1/runs/:id/cases", async (c) => {
  const db = getDb();
  const cases = await db
    .select()
    .from(case_results)
    .where(eq(case_results.run_id, c.req.param("id")));
  return c.json(cases);
});

app.get("/api/v1/runs/:runId/cases/:transcriptId", async (c) => {
  const db = getDb();
  const cases = await db
    .select()
    .from(case_results)
    .where(
      eq(case_results.run_id, c.req.param("runId"))
    )
    .limit(100);
  const match = cases.find((c2) => c2.transcript_id === c.req.param("transcriptId"));
  if (!match) return c.json({ error: "Not found" }, 404);
  return c.json(match);
});

// ── SSE stream ────────────────────────────────────────────────────────────────

app.get("/api/v1/runs/:id/stream", (c) => {
  const runId = c.req.param("id");

  const stream = new ReadableStream<string>({
    start(ctrl) {
      addSSEListener(runId, ctrl);
      // Send keep-alive
      const keepAlive = setInterval(() => {
        try {
          ctrl.enqueue(": keep-alive\n\n");
        } catch {
          clearInterval(keepAlive);
        }
      }, 15_000);

      // Cleanup on close
      c.req.raw.signal.addEventListener("abort", () => {
        clearInterval(keepAlive);
        removeSSEListener(runId, ctrl);
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    },
  });
});

// ── Run summary ───────────────────────────────────────────────────────────────

app.get("/api/v1/runs/:id/summary", async (c) => {
  const db = getDb();
  const run = await db.select().from(runs).where(eq(runs.id, c.req.param("id"))).limit(1);
  if (!run.length) return c.json({ error: "Not found" }, 404);

  const cases = await db
    .select()
    .from(case_results)
    .where(eq(case_results.run_id, c.req.param("id")));

  const withScores = cases.filter((c) => c.scores);
  const schema_failure_count = cases.filter((c) => !c.schema_valid).length;
  const hallucination_count = cases.reduce((s, c) => s + c.hallucination_count, 0);

  // Aggregate field scores
  const agg: FieldScores = {
    chief_complaint: 0,
    vitals: 0,
    medications_precision: 0,
    medications_recall: 0,
    medications_f1: 0,
    diagnoses_precision: 0,
    diagnoses_recall: 0,
    diagnoses_f1: 0,
    plan_precision: 0,
    plan_recall: 0,
    plan_f1: 0,
    follow_up: 0,
    overall_f1: 0,
  };

  if (withScores.length > 0) {
    for (const c of withScores) {
      const s = c.scores as FieldScores;
      for (const k of Object.keys(agg) as (keyof FieldScores)[]) {
        agg[k] += s[k];
      }
    }
    for (const k of Object.keys(agg) as (keyof FieldScores)[]) {
      agg[k] /= withScores.length;
    }
  }

  return c.json({
    run: run[0],
    field_aggregates: agg,
    schema_failure_count,
    hallucination_count,
    case_count: cases.length,
  });
});

// ── Compare ───────────────────────────────────────────────────────────────────

app.get("/api/v1/compare", async (c) => {
  const { run_a, run_b } = c.req.query() as { run_a: string; run_b: string };
  if (!run_a || !run_b) return c.json({ error: "run_a and run_b required" }, 400);

  const db = getDb();
  const [runAData, runBData] = await Promise.all([
    db.select().from(runs).where(eq(runs.id, run_a)).limit(1),
    db.select().from(runs).where(eq(runs.id, run_b)).limit(1),
  ]);

  if (!runAData.length || !runBData.length) return c.json({ error: "Run not found" }, 404);

  const [casesA, casesB] = await Promise.all([
    db.select().from(case_results).where(eq(case_results.run_id, run_a)),
    db.select().from(case_results).where(eq(case_results.run_id, run_b)),
  ]);

  const mapA = new Map(casesA.map((c) => [c.transcript_id, c]));
  const mapB = new Map(casesB.map((c) => [c.transcript_id, c]));

  // Get shared transcript IDs
  const shared = [...mapA.keys()].filter((id) => mapB.has(id));

  // Per-case comparison
  const per_case_comparison = shared.map((tid) => {
    const cA = mapA.get(tid)!;
    const cB = mapB.get(tid)!;
    const scoreA = (cA.scores as FieldScores)?.overall_f1 ?? 0;
    const scoreB = (cB.scores as FieldScores)?.overall_f1 ?? 0;
    return { transcript_id: tid, score_a: scoreA, score_b: scoreB, delta: scoreB - scoreA };
  });

  // Field aggregates for A and B
  const aggA: FieldScores = aggregateScores(casesA);
  const aggB: FieldScores = aggregateScores(casesB);

  const fieldKeys = Object.keys(aggA) as (keyof FieldScores)[];
  const field_deltas = {} as Record<keyof FieldScores, number>;
  const winner_by_field = {} as Record<keyof FieldScores, "a" | "b" | "tie">;

  for (const k of fieldKeys) {
    const delta = aggB[k] - aggA[k];
    field_deltas[k] = delta;
    winner_by_field[k] = Math.abs(delta) < 0.005 ? "tie" : delta > 0 ? "b" : "a";
  }

  const result: CompareResult = {
    run_a: runAData[0] as unknown as Run,
    run_b: runBData[0] as unknown as Run,
    field_deltas,
    winner_by_field,
    per_case_comparison,
  };

  return c.json(result);
});

function aggregateScores(cases: typeof case_results.$inferSelect[]): FieldScores {
  const withScores = cases.filter((c) => c.scores);
  const agg: FieldScores = {
    chief_complaint: 0, vitals: 0,
    medications_precision: 0, medications_recall: 0, medications_f1: 0,
    diagnoses_precision: 0, diagnoses_recall: 0, diagnoses_f1: 0,
    plan_precision: 0, plan_recall: 0, plan_f1: 0,
    follow_up: 0, overall_f1: 0,
  };
  if (!withScores.length) return agg;
  for (const c of withScores) {
    const s = c.scores as FieldScores;
    for (const k of Object.keys(agg) as (keyof FieldScores)[]) agg[k] += s[k];
  }
  for (const k of Object.keys(agg) as (keyof FieldScores)[]) agg[k] /= withScores.length;
  return agg;
}

// ── Transcripts (static) ─────────────────────────────────────────────────────

app.get("/api/v1/transcripts/:id", (c) => {
  try {
    const id = c.req.param("id").replace(/[^a-z0-9]/g, "");
    const text = readFileSync(join(DATA_DIR, "transcripts", `${id}.txt`), "utf-8");
    return c.text(text);
  } catch {
    return c.text("Transcript not found", 404);
  }
});

// ── Start server ──────────────────────────────────────────────────────────────

const PORT = parseInt(process.env.PORT ?? "8787");
console.log(`🚀 HealOSBench server running on :${PORT}`);

export default {
  port: PORT,
  fetch: app.fetch,
};
