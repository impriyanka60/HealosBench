import type { PromptStrategy } from "@healosbench/shared";
import { createHash } from "crypto";

export interface PromptBundle {
  system: string;
  userPrefix: string; // prepended to the transcript
  hash: string;
}

// ── Few-shot examples (used by few_shot and cot) ─────────────────────────────
const FEW_SHOT_EXAMPLE_1 = `
TRANSCRIPT:
DOCTOR: What brings you in?
PATIENT: Bad headache since yesterday, throbbing on the left side.
DOCTOR: Any nausea or light sensitivity?
PATIENT: Yes, both.
DOCTOR: Vitals: BP 122/80, HR 76, temp 98.6, O2 sat 99%.
DOCTOR: You're not on any meds right now?
PATIENT: Correct.
DOCTOR: Classic migraine. Prescribing sumatriptan 50 mg as needed orally. Rest in a dark room.
DOCTOR: Come back in four weeks if not better.

EXPECTED OUTPUT (tool call extract_clinical_data):
{
  "chief_complaint": "Throbbing left-sided headache since yesterday with nausea and light sensitivity",
  "vitals": { "bp": "122/80", "hr": 76, "temp_f": 98.6, "spo2": 99 },
  "medications": [],
  "diagnoses": [{ "description": "Migraine without aura", "icd10": "G43.009" }],
  "plan": ["Sumatriptan 50 mg orally as needed", "Rest in dark room"],
  "follow_up": { "interval_days": 28, "reason": "Reassess migraine control" }
}
`.trim();

const FEW_SHOT_EXAMPLE_2 = `
TRANSCRIPT:
DOCTOR: What's the issue?
PATIENT: I've had a cough for two weeks, mostly dry, and mild fever.
DOCTOR: Any shortness of breath?
PATIENT: No.
DOCTOR: Vitals: BP 118/74, HR 82, temp 99.8, sat 98%.
DOCTOR: Are you on any medications?
PATIENT: Albuterol inhaler 90 mcg as needed for asthma.
DOCTOR: Lung exam is clear. This looks viral. Continue albuterol as needed, rest and fluids.
DOCTOR: Follow up in two weeks if not resolved.

EXPECTED OUTPUT:
{
  "chief_complaint": "Dry cough for two weeks with mild fever",
  "vitals": { "bp": "118/74", "hr": 82, "temp_f": 99.8, "spo2": 98 },
  "medications": [{ "name": "albuterol", "dose": "90 mcg", "frequency": "as needed", "route": "inhaled" }],
  "diagnoses": [{ "description": "Viral upper respiratory infection" }],
  "plan": ["Continue albuterol as needed", "Rest and increase fluids"],
  "follow_up": { "interval_days": 14, "reason": "Reassess if cough not resolved" }
}
`.trim();

// ── Base system prompt (cached) ───────────────────────────────────────────────
const BASE_SYSTEM = `You are a clinical documentation AI. Your task is to extract structured data from a doctor-patient transcript.

You MUST call the extract_clinical_data tool with your extraction. Do NOT respond with plain text.

Field extraction rules:
- chief_complaint: The patient's primary concern, in 1-2 sentences. Use the patient's words and context.
- vitals: Extract bp (string like "120/80"), hr (integer bpm), temp_f (float °F), spo2 (integer %). Use null if not mentioned.
- medications: List ALL medications mentioned (current and newly prescribed). Normalize frequency: "BID"→"twice daily", "QD"→"daily", "PRN"→"as needed", "TID"→"three times daily". Normalize dose spacing: "10mg"→"10 mg".
- diagnoses: List all diagnoses. Include icd10 code ONLY if you are highly confident; omit if unsure.
- plan: Array of actionable items. Each item is a complete sentence. Include prescriptions, procedures, referrals, patient instructions.
- follow_up: interval_days is an integer (e.g. 2 weeks = 14). Use null if no structured follow-up was scheduled. reason is a brief description.

Only extract information explicitly stated or clearly implied in the transcript. Do not invent or assume values.`;

const ZERO_SHOT_ADDENDUM = `

Extract the clinical data from the transcript below.`;

const FEW_SHOT_ADDENDUM = `

Here are two examples of correct extractions:

EXAMPLE 1:
${FEW_SHOT_EXAMPLE_1}

EXAMPLE 2:
${FEW_SHOT_EXAMPLE_2}

Now extract the clinical data from the transcript below, following the same format exactly.`;

const COT_ADDENDUM = `

Here are two examples of correct extractions:

EXAMPLE 1:
${FEW_SHOT_EXAMPLE_1}

EXAMPLE 2:
${FEW_SHOT_EXAMPLE_2}

Before calling the tool, briefly reason through each field:
1. What is the patient's primary complaint?
2. What vitals were measured?
3. What medications are mentioned (current + new)?
4. What diagnoses were stated or implied?
5. What is the treatment plan?
6. Is there a follow-up scheduled?

Then call extract_clinical_data with your final answer. Your reasoning can be in your text response, but the structured data MUST be in the tool call.`;

function buildSystem(strategy: PromptStrategy): string {
  switch (strategy) {
    case "zero_shot":
      return BASE_SYSTEM + ZERO_SHOT_ADDENDUM;
    case "few_shot":
      return BASE_SYSTEM + FEW_SHOT_ADDENDUM;
    case "cot":
      return BASE_SYSTEM + COT_ADDENDUM;
  }
}

export function getPromptBundle(strategy: PromptStrategy): PromptBundle {
  const system = buildSystem(strategy);
  const hash = createHash("sha256").update(system).digest("hex").slice(0, 16);
  return {
    system,
    userPrefix: "TRANSCRIPT:\n",
    hash,
  };
}

export function buildRetryMessage(errors: string[]): string {
  return `Your previous extraction failed JSON Schema validation with these errors:\n\n${errors.map((e, i) => `${i + 1}. ${e}`).join("\n")}\n\nPlease fix these issues and call extract_clinical_data again with a corrected extraction.`;
}
