/**
 * evaluate.service.ts
 * Per-field evaluation metrics matched to field type.
 * - chief_complaint: fuzzy string match (token-set ratio)
 * - vitals.*: exact + numeric tolerance
 * - medications: set-based precision/recall/F1 with fuzzy name + normalized dose/freq
 * - diagnoses: set-based F1 by fuzzy description
 * - plan: set-based F1 on plan items fuzzy-matched
 * - follow_up: exact on interval_days, fuzzy on reason
 */

import type {
  ClinicalExtraction,
  FieldScores,
  Medication,
  Diagnosis,
} from "@healosbench/shared";

// ── String normalization ──────────────────────────────────────────────────────

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const FREQ_MAP: Record<string, string> = {
  bid: "twice daily",
  "twice a day": "twice daily",
  "2x daily": "twice daily",
  qd: "daily",
  "once a day": "daily",
  "once daily": "daily",
  tid: "three times daily",
  "3x daily": "three times daily",
  "three times a day": "three times daily",
  qid: "four times daily",
  "4x daily": "four times daily",
  prn: "as needed",
  "as needed": "as needed",
  "once weekly": "weekly",
  qw: "weekly",
  hs: "at bedtime",
  "at night": "at bedtime",
  "nightly": "at bedtime",
};

function normalizeFrequency(s: string): string {
  const n = normalize(s);
  return FREQ_MAP[n] ?? n;
}

function normalizeDose(s: string): string {
  // "10mg" → "10 mg", "0.5 MG" → "0.5 mg"
  return s
    .toLowerCase()
    .replace(/(\d)(mg|mcg|ml|g|kg|units?|%)/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

// ── Fuzzy match (token-set ratio approximation) ───────────────────────────────

function tokenSet(a: string): Set<string> {
  return new Set(normalize(a).split(" ").filter(Boolean));
}

/**
 * Token-set ratio: |intersection| / max(|A|, |B|)
 * Returns [0, 1].
 */
export function tokenSetRatio(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  const A = tokenSet(a);
  const B = tokenSet(b);
  const intersection = [...A].filter((t) => B.has(t)).length;
  return intersection / Math.max(A.size, B.size);
}

/** Fuzzy match threshold */
const FUZZY_THRESHOLD = 0.6;

function fuzzyMatch(a: string, b: string): boolean {
  return tokenSetRatio(a, b) >= FUZZY_THRESHOLD;
}

// ── Set-based F1 ──────────────────────────────────────────────────────────────

function setF1<T>(
  predicted: T[],
  gold: T[],
  matchFn: (p: T, g: T) => boolean
): { precision: number; recall: number; f1: number } {
  if (predicted.length === 0 && gold.length === 0) {
    return { precision: 1, recall: 1, f1: 1 };
  }
  if (predicted.length === 0) return { precision: 0, recall: 0, f1: 0 };
  if (gold.length === 0) return { precision: 0, recall: 0, f1: 0 };

  const goldUsed = new Array(gold.length).fill(false);
  let tp = 0;

  for (const p of predicted) {
    for (let j = 0; j < gold.length; j++) {
      if (!goldUsed[j] && matchFn(p, gold[j])) {
        tp++;
        goldUsed[j] = true;
        break;
      }
    }
  }

  const precision = tp / predicted.length;
  const recall = tp / gold.length;
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1 };
}

// ── Medication matching ───────────────────────────────────────────────────────

function medicationMatch(p: Medication, g: Medication): boolean {
  const nameMatch = tokenSetRatio(p.name, g.name) >= 0.7;
  const doseMatch = normalizeDose(p.dose) === normalizeDose(g.dose);
  const freqMatch = normalizeFrequency(p.frequency) === normalizeFrequency(g.frequency);
  // Name must match; dose and freq both give partial credit
  return nameMatch && (doseMatch || freqMatch);
}

// ── Vitals scoring ────────────────────────────────────────────────────────────

function scoreVitals(
  pred: ClinicalExtraction["vitals"],
  gold: ClinicalExtraction["vitals"]
): number {
  let total = 0;
  let scored = 0;

  // BP: exact string match after normalize
  total++;
  if (pred.bp === null && gold.bp === null) scored++;
  else if (pred.bp && gold.bp && normalize(pred.bp) === normalize(gold.bp)) scored++;

  // HR: exact int
  total++;
  if (pred.hr === null && gold.hr === null) scored++;
  else if (pred.hr !== null && gold.hr !== null && Math.abs(pred.hr - gold.hr) < 1) scored++;

  // temp_f: ±0.2 tolerance
  total++;
  if (pred.temp_f === null && gold.temp_f === null) scored++;
  else if (
    pred.temp_f !== null &&
    gold.temp_f !== null &&
    Math.abs(pred.temp_f - gold.temp_f) <= 0.2
  )
    scored++;

  // spo2: exact
  total++;
  if (pred.spo2 === null && gold.spo2 === null) scored++;
  else if (pred.spo2 !== null && gold.spo2 !== null && Math.abs(pred.spo2 - gold.spo2) < 1)
    scored++;

  return scored / total;
}

// ── Diagnoses matching ────────────────────────────────────────────────────────

function diagnosisMatch(p: Diagnosis, g: Diagnosis): boolean {
  return fuzzyMatch(p.description, g.description);
}

function diagnosisMatchWithBonus(p: Diagnosis, g: Diagnosis): boolean {
  // Base: fuzzy description match
  if (!fuzzyMatch(p.description, g.description)) return false;
  return true;
}

function icd10Bonus(predicted: Diagnosis[], gold: Diagnosis[]): number {
  let bonus = 0;
  for (const g of gold) {
    if (!g.icd10) continue;
    const match = predicted.find(
      (p) => p.icd10 && p.icd10.toUpperCase() === g.icd10!.toUpperCase()
    );
    if (match) bonus++;
  }
  const total = gold.filter((g) => g.icd10).length;
  return total === 0 ? 0 : bonus / total;
}

// ── Follow-up scoring ─────────────────────────────────────────────────────────

function scoreFollowUp(
  pred: ClinicalExtraction["follow_up"],
  gold: ClinicalExtraction["follow_up"]
): number {
  let score = 0;
  let total = 2;

  // interval_days: exact
  if (pred.interval_days === null && gold.interval_days === null) score++;
  else if (
    pred.interval_days !== null &&
    gold.interval_days !== null &&
    pred.interval_days === gold.interval_days
  )
    score++;

  // reason: fuzzy
  if (pred.reason === null && gold.reason === null) score++;
  else if (pred.reason && gold.reason && tokenSetRatio(pred.reason, gold.reason) >= 0.5) score++;

  return score / total;
}

// ── Hallucination detection ───────────────────────────────────────────────────

/**
 * Simple grounding check: the predicted string value must appear as a
 * substring (or close fuzzy match) in the transcript.
 */
export function isGrounded(value: string, transcript: string): boolean {
  const norm = normalize(value);
  const normTranscript = normalize(transcript);
  // Substring check
  if (normTranscript.includes(norm)) return true;
  // Fuzzy token overlap: at least 60% of value tokens appear in transcript
  const tokens = norm.split(" ").filter((t) => t.length > 3);
  if (tokens.length === 0) return true;
  const transcriptTokens = new Set(normTranscript.split(" "));
  const hits = tokens.filter((t) => transcriptTokens.has(t)).length;
  return hits / tokens.length >= 0.6;
}

export function detectHallucinations(
  prediction: ClinicalExtraction,
  transcript: string
): { count: number; fields: string[] } {
  const fields: string[] = [];

  // chief_complaint
  if (!isGrounded(prediction.chief_complaint, transcript)) {
    fields.push("chief_complaint");
  }

  // medications - check name
  for (const med of prediction.medications) {
    if (!isGrounded(med.name, transcript)) {
      fields.push(`medications.${med.name}`);
    }
  }

  // diagnoses - check description
  for (const diag of prediction.diagnoses) {
    if (!isGrounded(diag.description, transcript)) {
      fields.push(`diagnoses.${diag.description}`);
    }
  }

  // plan items
  for (let i = 0; i < prediction.plan.length; i++) {
    // Plan items are often paraphrases — use a looser check
    const tokens = normalize(prediction.plan[i]).split(" ").filter((t) => t.length > 4);
    if (tokens.length > 2) {
      const normTranscript = normalize(transcript);
      const transcriptTokens = new Set(normTranscript.split(" "));
      const hits = tokens.filter((t) => transcriptTokens.has(t)).length;
      if (hits / tokens.length < 0.4) {
        fields.push(`plan[${i}]`);
      }
    }
  }

  return { count: fields.length, fields };
}

// ── Main evaluate function ────────────────────────────────────────────────────

export function evaluate(
  prediction: ClinicalExtraction,
  gold: ClinicalExtraction,
  transcript: string
): { scores: FieldScores; hallucination_count: number; hallucinated_fields: string[] } {
  const cc_score = tokenSetRatio(prediction.chief_complaint, gold.chief_complaint);
  const vitals_score = scoreVitals(prediction.vitals, gold.vitals);

  const med_result = setF1(prediction.medications, gold.medications, medicationMatch);
  const diag_result = setF1(prediction.diagnoses, gold.diagnoses, diagnosisMatchWithBonus);
  // Add ICD bonus to diagnoses F1 (up to 10% boost)
  const icd_bonus = icd10Bonus(prediction.diagnoses, gold.diagnoses) * 0.1;
  const diag_f1_boosted = Math.min(1, diag_result.f1 + icd_bonus);

  const plan_result = setF1(
    prediction.plan,
    gold.plan,
    (p, g) => tokenSetRatio(p, g) >= FUZZY_THRESHOLD
  );
  const follow_up_score = scoreFollowUp(prediction.follow_up, gold.follow_up);

  // Overall F1: weighted average
  const overall_f1 =
    cc_score * 0.15 +
    vitals_score * 0.15 +
    med_result.f1 * 0.2 +
    diag_f1_boosted * 0.2 +
    plan_result.f1 * 0.2 +
    follow_up_score * 0.1;

  const hallucinations = detectHallucinations(prediction, transcript);

  return {
    scores: {
      chief_complaint: cc_score,
      vitals: vitals_score,
      medications_precision: med_result.precision,
      medications_recall: med_result.recall,
      medications_f1: med_result.f1,
      diagnoses_precision: diag_result.precision,
      diagnoses_recall: diag_result.recall,
      diagnoses_f1: diag_f1_boosted,
      plan_precision: plan_result.precision,
      plan_recall: plan_result.recall,
      plan_f1: plan_result.f1,
      follow_up: follow_up_score,
      overall_f1,
    },
    hallucination_count: hallucinations.count,
    hallucinated_fields: hallucinations.fields,
  };
}
