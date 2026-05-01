// ─── Schema types ────────────────────────────────────────────────────────────

export interface Vitals {
  bp: string | null;
  hr: number | null;
  temp_f: number | null;
  spo2: number | null;
}

export interface Medication {
  name: string;
  dose: string;
  frequency: string;
  route: string;
}

export interface Diagnosis {
  description: string;
  icd10?: string;
}

export interface FollowUp {
  interval_days: number | null;
  reason: string | null;
}

export interface ClinicalExtraction {
  chief_complaint: string;
  vitals: Vitals;
  medications: Medication[];
  diagnoses: Diagnosis[];
  plan: string[];
  follow_up: FollowUp;
}

// ─── Run / Result DTOs ───────────────────────────────────────────────────────

export type PromptStrategy = "zero_shot" | "few_shot" | "cot";

export type RunStatus = "pending" | "running" | "completed" | "failed" | "partial";

export interface RunConfig {
  strategy: PromptStrategy;
  model: string;
  dataset_filter?: string[];
  force?: boolean;
}

export interface Run {
  id: string;
  strategy: PromptStrategy;
  model: string;
  status: RunStatus;
  created_at: string;
  updated_at: string;
  prompt_hash: string;
  total_cases: number;
  completed_cases: number;
  aggregate_f1: number | null;
  total_cost_usd: number | null;
  total_tokens_in: number | null;
  total_tokens_out: number | null;
  total_cache_read: number | null;
  total_cache_write: number | null;
  wall_time_ms: number | null;
}

export interface FieldScores {
  chief_complaint: number;
  vitals: number;
  medications_precision: number;
  medications_recall: number;
  medications_f1: number;
  diagnoses_precision: number;
  diagnoses_recall: number;
  diagnoses_f1: number;
  plan_precision: number;
  plan_recall: number;
  plan_f1: number;
  follow_up: number;
  overall_f1: number;
}

export interface CaseResult {
  id: string;
  run_id: string;
  transcript_id: string;
  status: "success" | "schema_error" | "error";
  prediction: ClinicalExtraction | null;
  gold: ClinicalExtraction;
  scores: FieldScores | null;
  hallucination_count: number;
  hallucinated_fields: string[];
  schema_valid: boolean;
  attempts: number;
  tokens_in: number;
  tokens_out: number;
  cache_read: number;
  cache_write: number;
  cost_usd: number;
  wall_time_ms: number;
  llm_trace: LLMAttempt[];
  created_at: string;
}

export interface LLMAttempt {
  attempt: number;
  prompt: string;
  response: string;
  tokens_in: number;
  tokens_out: number;
  cache_read: number;
  cache_write: number;
  validation_errors: string[];
  success: boolean;
}

// ─── SSE Events ──────────────────────────────────────────────────────────────

export type SSEEvent =
  | { type: "case_complete"; data: CaseResult }
  | { type: "run_complete"; data: Run }
  | { type: "run_error"; data: { message: string } }
  | { type: "progress"; data: { completed: number; total: number; transcript_id: string } };

// ─── API DTOs ────────────────────────────────────────────────────────────────

export interface CreateRunRequest {
  strategy: PromptStrategy;
  model?: string;
  dataset_filter?: string[];
  force?: boolean;
}

export interface RunSummary {
  run: Run;
  field_aggregates: FieldScores;
  schema_failure_count: number;
  hallucination_count: number;
  case_count: number;
}

export interface CompareResult {
  run_a: Run;
  run_b: Run;
  field_deltas: Record<keyof FieldScores, number>;
  winner_by_field: Record<keyof FieldScores, "a" | "b" | "tie">;
  per_case_comparison: {
    transcript_id: string;
    score_a: number;
    score_b: number;
    delta: number;
  }[];
}
