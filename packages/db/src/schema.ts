import { pgTable, text, integer, real, boolean, jsonb, timestamp, index } from "drizzle-orm/pg-core";

export const runs = pgTable("runs", {
  id: text("id").primaryKey(),
  strategy: text("strategy").notNull(),
  model: text("model").notNull(),
  status: text("status").notNull().default("pending"),
  prompt_hash: text("prompt_hash").notNull(),
  total_cases: integer("total_cases").notNull().default(0),
  completed_cases: integer("completed_cases").notNull().default(0),
  aggregate_f1: real("aggregate_f1"),
  total_cost_usd: real("total_cost_usd"),
  total_tokens_in: integer("total_tokens_in"),
  total_tokens_out: integer("total_tokens_out"),
  total_cache_read: integer("total_cache_read"),
  total_cache_write: integer("total_cache_write"),
  wall_time_ms: integer("wall_time_ms"),
  created_at: timestamp("created_at").defaultNow().notNull(),
  updated_at: timestamp("updated_at").defaultNow().notNull(),
});

export const case_results = pgTable(
  "case_results",
  {
    id: text("id").primaryKey(),
    run_id: text("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    transcript_id: text("transcript_id").notNull(),
    status: text("status").notNull(),
    prediction: jsonb("prediction"),
    gold: jsonb("gold").notNull(),
    scores: jsonb("scores"),
    hallucination_count: integer("hallucination_count").notNull().default(0),
    hallucinated_fields: jsonb("hallucinated_fields").notNull().default([]),
    schema_valid: boolean("schema_valid").notNull().default(true),
    attempts: integer("attempts").notNull().default(1),
    tokens_in: integer("tokens_in").notNull().default(0),
    tokens_out: integer("tokens_out").notNull().default(0),
    cache_read: integer("cache_read").notNull().default(0),
    cache_write: integer("cache_write").notNull().default(0),
    cost_usd: real("cost_usd").notNull().default(0),
    wall_time_ms: integer("wall_time_ms").notNull().default(0),
    llm_trace: jsonb("llm_trace").notNull().default([]),
    created_at: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_case_results_run_id").on(t.run_id), index("idx_case_results_transcript").on(t.transcript_id, t.run_id)]
);
