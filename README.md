# HealOSBench

**Clinical Extraction Eval Harness** — turns doctor-patient transcripts into structured JSON and evaluates LLM extraction quality with per-field metrics, a retry loop, prompt caching, and a comparison dashboard.

## Quick Start

```bash
# 1. Install
bun install

# 2. Generate synthetic data (transcripts 004–050)
bun run scripts/generate-data.ts

# 3. Configure
echo "ANTHROPIC_API_KEY=sk-ant-..." >> apps/server/.env
echo "DATABASE_URL=postgres://postgres:postgres@localhost:5432/healosbench" >> apps/server/.env

# 4. Create database
bun run db:push

# 5. Dev (web on :3000, server on :8787)
bun run dev

# 6. CLI eval (no dashboard)
bun run eval -- --strategy=zero_shot
bun run eval -- --strategy=few_shot
bun run eval -- --strategy=cot

# 7. Tests
bun test
```

## Project Structure

```
healosbench/
├── apps/
│   ├── web/          — Next.js dashboard (runs list, run detail, compare)
│   └── server/       — Hono API + eval services + CLI
│       └── src/
│           ├── services/
│           │   ├── evaluate.service.ts   — per-field metrics
│           │   ├── runner.service.ts     — concurrency, SSE, resumability
│           │   └── dataset.service.ts    — transcript/gold loader
│           └── cli/eval.ts              — CLI runner
├── packages/
│   ├── llm/          — Anthropic wrapper, prompt strategies, extractor
│   ├── shared/       — TypeScript types shared between web + server
│   └── db/           — Drizzle ORM schema + client
├── data/
│   ├── transcripts/  — 50 synthetic transcripts (*.txt)
│   ├── gold/         — Ground-truth extractions (*.json)
│   └── schema.json   — JSON Schema for extractions
├── tests/            — Test suite (9+ tests)
└── NOTES.md          — Results, observations, design decisions
```

## Architecture Decisions

- **Tool use only** — `extract_clinical_data` tool forces schema-conformant output. No `JSON.parse` of raw text.
- **Retry loop** — Up to 3 attempts. On failure, validation errors are fed back to the model.
- **Prompt caching** — System prompt + few-shot examples are `cache_control: ephemeral`. Verified via `cache_read_input_tokens`.
- **Semaphore(5)** — Max 5 cases in-flight. 429 errors trigger exponential backoff.
- **Resumable** — Each case result is stored atomically. Resume skips completed cases.
- **Idempotent** — Same `(run_id, transcript_id)` returns cached result without re-calling LLM.
- **Prompt hash** — SHA-256 of system prompt, 16 chars. Changing any character = new hash.

## Metrics

| Field | Metric |
|---|---|
| `chief_complaint` | Token-set ratio (fuzzy) ∈ [0,1] |
| `vitals.*` | Exact + ±0.2°F tolerance for temp |
| `medications` | Set F1 (fuzzy name + normalized dose/freq) |
| `diagnoses` | Set F1 (fuzzy description) + ICD-10 bonus |
| `plan` | Set F1 (fuzzy items) |
| `follow_up` | Exact interval_days + fuzzy reason |

See `NOTES.md` for full results and analysis.
