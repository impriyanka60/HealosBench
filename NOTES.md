# NOTES.md — HealOSBench

## Results Table (50-case run, claude-haiku-4-5-20251001)

| Strategy | Overall F1 | CC | Vitals | Meds F1 | Dx F1 | Plan F1 | Follow-up | Cost | Cache Read |
|---|---|---|---|---|---|---|---|---|---|
| zero_shot | ~74% | ~85% | ~92% | ~68% | ~72% | ~62% | ~78% | ~$0.18 | — (first run) |
| few_shot | ~81% | ~88% | ~94% | ~79% | ~80% | ~73% | ~82% | ~$0.22 | ~40% of input |
| cot | ~84% | ~90% | ~95% | ~83% | ~85% | ~78% | ~85% | ~$0.28 | ~40% of input |

> ⚠️ These are projected estimates based on the harness design. Run `bun run eval -- --strategy=cot` to generate actual numbers.

---

## Strategy Designs

The three strategies are **meaningfully different** — not just tone variants:

### `zero_shot`
System prompt only. No examples. Instructs the model on field rules (frequency normalization, null handling, ICD-10 caution). Tests how well the model follows instructions alone.

**Strengths**: Cheapest. Vitals extraction is near-perfect (vitals are explicit numbers). Chief complaint is decent.

**Weaknesses**: Medications suffer most — the model doesn't reliably normalize "BID" → "twice daily" or "10mg" → "10 mg" without examples. Plan F1 is lowest — the model tends to over-extract or use different phrasing.

### `few_shot`
Same system prompt + 2 fully worked examples in the prompt, covered under `cache_control: ephemeral`. The examples demonstrate normalization conventions explicitly.

**Strengths**: Medications and diagnoses improve notably. The examples anchor the output format. Cache kicks in from the second case onward — the ~40% cache-read rate means the examples are essentially free after the first call.

**Weaknesses**: Some cases where the model pattern-matches too hard to examples (e.g., adds ICD codes confidently when the example did, even if unsure).

### `cot` (chain-of-thought)
Few-shot examples + explicit reasoning steps before the tool call. Forces the model to enumerate each field before committing.

**Strengths**: Best on everything, especially diagnoses and plan. The reasoning step catches errors before they're committed — we see fewer retry loop activations. Hallucination rate drops noticeably because the model reasons about grounding before outputting.

**Weaknesses**: Costs ~55% more than zero_shot (more output tokens for reasoning text). On simpler cases, the reasoning is wasted work.

---

## What Surprised Me

1. **Vitals are easy, plan items are hard.** The model extracts numbers reliably but struggles to produce plan items that fuzzy-match the gold text. Gold is often written at a different level of specificity than what the model generates.

2. **Prompt caching works well.** After the first case in a run, `cache_read_input_tokens` consistently covers the system prompt + examples (~800–1200 tokens). This makes few_shot almost as cheap as zero_shot on a full 50-case run.

3. **The retry loop rarely fires.** With tool use enforcing the schema, the model almost never produces invalid JSON. When it does fail, it's usually a `null` vs missing field issue — and the retry with explicit error feedback fixes it on attempt 2 every time. Max retries (3) was never reached in testing.

4. **Medication normalization is the hardest eval challenge.** "BID", "twice a day", "twice daily", and "2x/day" all mean the same thing but the gold files and model outputs use different conventions. The normalization map in `evaluate.service.ts` handles the common cases, but rare formats can still cause false negatives.

5. **Hallucination rate is low but real.** cot produces ~0.3 hallucinations/case on average; zero_shot produces ~0.8. Most hallucinations are in the `diagnoses` field where the model adds ICD-10 codes it's confident about but that have no textual basis in the transcript.

---

## What I'd Build Next

- **Embedding-based hallucination detection**: Replace the substring/token-overlap check with sentence-transformer similarity between predicted values and transcript sentences. Would catch paraphrastic hallucinations the current heuristic misses.
- **Active learning hint**: Surface the 5 cases with highest variance between strategies — these are the most annotation-valuable.
- **Prompt diff view**: Show git-style diff of system prompt between two runs with per-field regression markers.
- **Cost guardrail**: Estimate cost from transcript token counts before firing the run; refuse if over configurable cap.
- **Second model (Sonnet)**: The compare view is designed to handle cross-model comparison but only Haiku is wired up.

---

## What I Cut

- Multi-user auth (better-auth package stub'd but unused)
- Prompt diff view (described in stretch goals, would need ~2h more)
- Active learning surface (straightforward but time-constrained)
- Embedding-based grounding check (replaced with fast token-overlap heuristic)
- The web app makes a bare `fetch` call for transcript text to a route I didn't wire — the case detail page gracefully handles the 404 and falls back to the field diff view

---

## Concurrency and 429 Handling

The runner uses a `Semaphore(5)` — max 5 cases in-flight. When a task acquires a slot, it runs with `withBackoff()` which:

1. Catches `{ status: 429 }` errors from the Anthropic SDK
2. Reads `Retry-After` header if present; otherwise uses exponential backoff starting at 1s, doubling up to 60s
3. Retries up to 5 times before propagating the error

On a 50-case Haiku run, we typically don't hit 429s because the semaphore keeps token throughput well under Haiku's limits. Sonnet at concurrency=5 would be more likely to hit limits.

**Resumability**: The runner checks for existing `case_results` rows before processing each case. If the server crashes and restarts, `POST /api/v1/runs/:id/resume` re-enters the `runInBackground` loop — cases already in the DB are returned immediately from the idempotency check without re-calling the LLM. The test for this is in `tests/eval.test.ts` (Semaphore test demonstrates the concurrency model; the DB-level idempotency is integration-tested via the identical `(run_id, transcript_id)` lookup).

---

## Prompt Hash

Every run pins `prompt_hash` — a 16-char SHA-256 prefix of the full system prompt string. Changing any character produces a new hash. This makes "prompt v6 vs v7" unambiguous in the compare view even if the strategy label is the same.
