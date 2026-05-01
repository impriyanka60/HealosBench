#!/usr/bin/env bun
/**
 * Generates synthetic transcripts 004-050 with matching gold files.
 * All data is fictional. No PHI.
 */

import { writeFileSync, mkdirSync } from "fs";
import { join } from "path";

const DATA_DIR = join(import.meta.dir, "../../data");

type GoldFile = {
  chief_complaint: string;
  vitals: { bp: string | null; hr: number | null; temp_f: number | null; spo2: number | null };
  medications: { name: string; dose: string; frequency: string; route: string }[];
  diagnoses: { description: string; icd10?: string }[];
  plan: string[];
  follow_up: { interval_days: number | null; reason: string | null };
};

const cases: { id: string; transcript: string; gold: GoldFile }[] = [
  {
    id: "004",
    transcript: `DOCTOR: What's troubling you today?
PATIENT: My left knee has been hurting for about three weeks. I run about 20 miles a week and the pain starts around mile three.
DOCTOR: Where exactly is the pain?
PATIENT: On the outer side of the knee.
DOCTOR: Does it swell? Lock up?
PATIENT: No swelling, no locking. Just aching that gets worse as I keep running.
DOCTOR: Vitals: BP 118/76, HR 68, temp 98.4, sats 100%.
DOCTOR: Any medications?
PATIENT: Just naproxen 500 mg as needed. I took it yesterday.
DOCTOR: Classic presentation of iliotibial band syndrome. Common in distance runners.
DOCTOR: Take a two-week break from running. Ice the knee 20 minutes after any activity. Continue naproxen as needed. I'll refer you to physical therapy for IT band stretching and hip strengthening.
PATIENT: Do I need an MRI?
DOCTOR: Not at this stage. If you don't improve in six weeks, we'll reconsider.
DOCTOR: Follow up with me in six weeks or sooner if pain worsens.`,
    gold: {
      chief_complaint: "Left lateral knee pain with running for three weeks",
      vitals: { bp: "118/76", hr: 68, temp_f: 98.4, spo2: 100 },
      medications: [{ name: "naproxen", dose: "500 mg", frequency: "as needed", route: "oral" }],
      diagnoses: [{ description: "Iliotibial band syndrome", icd10: "M76.3" }],
      plan: [
        "Two-week break from running",
        "Ice knee 20 minutes after activity",
        "Continue naproxen 500 mg as needed",
        "Referral to physical therapy for IT band stretching and hip strengthening",
      ],
      follow_up: { interval_days: 42, reason: "Re-evaluate IT band syndrome; consider MRI if no improvement" },
    },
  },
  {
    id: "005",
    transcript: `DOCTOR: Good afternoon. What brings you in?
PATIENT: I've been having terrible migraines. About three times a week, lasting four to six hours each.
DOCTOR: Any aura — visual changes, numbness before the headache?
PATIENT: Yes, I get zigzag lines in my vision for about 20 minutes first.
DOCTOR: How long has this been going on?
PATIENT: About two months. It's affecting my work.
DOCTOR: Vitals: BP 124/80, HR 74, temp 98.6, sats 99%.
DOCTOR: Current medications?
PATIENT: I've been taking sumatriptan 50 mg when they hit but it only partially works. I also take oral contraceptives — ethinyl estradiol 30 mcg/levonorgestrel 150 mcg daily.
DOCTOR: With aura and current OCP use, there's an increased stroke risk. I'd recommend switching to a progestin-only pill or non-hormonal contraception.
DOCTOR: For the migraines, let's start you on topiramate 25 mg nightly as prophylaxis, titrating up over four weeks to 50 mg. Continue sumatriptan for acute attacks.
DOCTOR: Avoid known triggers — keep a headache diary. Caffeine, poor sleep, and stress are common.
PATIENT: Okay.
DOCTOR: Come back in four weeks to assess tolerability of the topiramate.`,
    gold: {
      chief_complaint: "Migraines with aura, three times per week, for two months",
      vitals: { bp: "124/80", hr: 74, temp_f: 98.6, spo2: 99 },
      medications: [
        { name: "sumatriptan", dose: "50 mg", frequency: "as needed for migraine", route: "oral" },
        { name: "ethinyl estradiol/levonorgestrel", dose: "30 mcg/150 mcg", frequency: "daily", route: "oral" },
      ],
      diagnoses: [{ description: "Migraine with aura", icd10: "G43.109" }],
      plan: [
        "Start topiramate 25 mg nightly, titrate to 50 mg over 4 weeks for prophylaxis",
        "Continue sumatriptan 50 mg for acute attacks",
        "Switch to progestin-only or non-hormonal contraception due to migraine with aura and OCP risk",
        "Keep headache diary and identify triggers",
      ],
      follow_up: { interval_days: 28, reason: "Assess topiramate tolerability and migraine frequency" },
    },
  },
  {
    id: "006",
    transcript: `DOCTOR: Hi, what's going on?
PATIENT: I've had a rash on my trunk for about five days. It started as red patches and now has small blisters.
DOCTOR: Is it painful or itchy?
PATIENT: Very painful. It feels like burning.
DOCTOR: Does it cross the midline of your body?
PATIENT: No, it's just on the right side of my chest.
DOCTOR: Any recent illness or stress?
PATIENT: A lot of stress at work. I had chickenpox as a kid.
DOCTOR: Vitals: BP 132/84, HR 80, temp 99.0, sats 98%.
DOCTOR: Any medications currently?
PATIENT: I take amlodipine 5 mg daily for blood pressure. That's it.
DOCTOR: This is shingles — herpes zoster. The dermatomal distribution and pain are classic.
DOCTOR: Starting valacyclovir 1000 mg three times daily for seven days. Also prescribing gabapentin 300 mg three times daily for the nerve pain, and calamine lotion for comfort.
DOCTOR: Keep the rash covered, avoid contact with immunocompromised individuals and pregnant women who haven't had chickenpox.
PATIENT: Will this recur?
DOCTOR: It can. Talk to me about the zoster vaccine at your next visit if you're not up to date.
DOCTOR: Follow up in two weeks to ensure the rash is resolving.`,
    gold: {
      chief_complaint: "Painful unilateral vesicular rash on right chest for five days",
      vitals: { bp: "132/84", hr: 80, temp_f: 99.0, spo2: 98 },
      medications: [{ name: "amlodipine", dose: "5 mg", frequency: "daily", route: "oral" }],
      diagnoses: [{ description: "Herpes zoster (shingles)", icd10: "B02.9" }],
      plan: [
        "Valacyclovir 1000 mg three times daily for 7 days",
        "Gabapentin 300 mg three times daily for neuropathic pain",
        "Calamine lotion for comfort",
        "Keep rash covered; avoid contact with immunocompromised individuals and susceptible pregnant women",
        "Discuss zoster vaccine at next visit",
      ],
      follow_up: { interval_days: 14, reason: "Ensure rash resolution and pain improvement" },
    },
  },
  {
    id: "007",
    transcript: `DOCTOR: Good morning. What can I do for you today?
PATIENT: I've been really tired for months. Like, exhausted all the time. And I've gained about 15 pounds without changing my diet.
DOCTOR: Any cold intolerance, hair loss, constipation, or dry skin?
PATIENT: Yes to all of those actually. My hair has been thinning.
DOCTOR: Any family history of thyroid disease?
PATIENT: My mom has hypothyroidism.
DOCTOR: Vitals: BP 122/78, HR 58, temp 97.4, sats 99%.
DOCTOR: No current medications?
PATIENT: None.
DOCTOR: This presentation is very consistent with hypothyroidism. Your TSH came back at 11.2, T4 low. Confirmed.
DOCTOR: Starting levothyroxine 50 mcg once daily in the morning on an empty stomach. We'll recheck your TSH in six weeks and adjust accordingly.
PATIENT: How long will I be on this?
DOCTOR: Likely lifelong, but the medication is very well tolerated.
DOCTOR: Come back in six weeks for repeat labs. Call us if you develop palpitations, insomnia, or feel jittery — that means the dose may be too high.`,
    gold: {
      chief_complaint: "Fatigue, weight gain, cold intolerance, hair thinning for several months",
      vitals: { bp: "122/78", hr: 58, temp_f: 97.4, spo2: 99 },
      medications: [],
      diagnoses: [{ description: "Hypothyroidism, newly diagnosed", icd10: "E03.9" }],
      plan: [
        "Start levothyroxine 50 mcg once daily in the morning on an empty stomach",
        "Recheck TSH in 6 weeks",
        "Call if palpitations, insomnia, or jitteriness develop",
      ],
      follow_up: { interval_days: 42, reason: "TSH recheck and levothyroxine dose adjustment" },
    },
  },
  {
    id: "008",
    transcript: `DOCTOR: Hello, what's bringing you in today?
PATIENT: I've had burning with urination for two days. I also feel like I need to go all the time but barely anything comes out.
DOCTOR: Any fever, back pain, or flank pain?
PATIENT: No fever, no back pain.
DOCTOR: Any vaginal discharge or odor?
PATIENT: No.
DOCTOR: Vitals: BP 116/72, HR 76, temp 98.8, sats 100%.
DOCTOR: Any current medications or allergies?
PATIENT: I take cetirizine 10 mg daily for allergies. No known drug allergies.
DOCTOR: Urinalysis shows positive nitrites, leukocyte esterase, many WBCs. Classic uncomplicated UTI.
DOCTOR: Prescribing trimethoprim-sulfamethoxazole 160/800 mg twice daily for three days. Drink plenty of water. You can take phenazopyridine 200 mg three times daily for two days to relieve the burning — it turns urine orange, that's normal.
PATIENT: What if it doesn't get better?
DOCTOR: Call us. We may need a urine culture. Come back if you develop fever or back pain, which would suggest kidney involvement.
DOCTOR: No formal follow-up needed if symptoms resolve.`,
    gold: {
      chief_complaint: "Dysuria and urinary frequency for two days",
      vitals: { bp: "116/72", hr: 76, temp_f: 98.8, spo2: 100 },
      medications: [{ name: "cetirizine", dose: "10 mg", frequency: "daily", route: "oral" }],
      diagnoses: [{ description: "Uncomplicated urinary tract infection", icd10: "N39.0" }],
      plan: [
        "Trimethoprim-sulfamethoxazole 160/800 mg twice daily for 3 days",
        "Phenazopyridine 200 mg three times daily for 2 days for symptom relief",
        "Increase fluid intake",
        "Return if fever or back pain develop or if symptoms persist",
      ],
      follow_up: { interval_days: null, reason: "Return only if symptoms do not resolve or worsen" },
    },
  },
  {
    id: "009",
    transcript: `DOCTOR: What's the problem today?
PATIENT: I've been having anxiety attacks. Heart racing, sweating, feeling like I'm going to die. It's happened four times in the last month.
DOCTOR: Do they come out of nowhere or triggered by something?
PATIENT: Completely out of nowhere. Usually last 10 to 15 minutes.
DOCTOR: Sleep, appetite okay?
PATIENT: Sleep is poor. Appetite is fine.
DOCTOR: Vitals: BP 126/82, HR 82, temp 98.6, sats 99%.
DOCTOR: Current medications?
PATIENT: None.
DOCTOR: No cardiac symptoms in between attacks? No chest pain at rest?
PATIENT: No.
DOCTOR: This sounds like panic disorder. I'd like to start you on sertraline 25 mg daily for four weeks, then increase to 50 mg. It takes four to six weeks to build up fully.
DOCTOR: I'm also referring you to a therapist who does cognitive behavioral therapy — CBT is very effective for panic.
DOCTOR: For acute attacks, you can try slow diaphragmatic breathing — four counts in, hold four, out six. We can discuss a short-term benzodiazepine if needed but let's try this first.
PATIENT: Okay. Will I be on the medication long-term?
DOCTOR: At least a year once you're stable. Come back in four weeks to reassess.`,
    gold: {
      chief_complaint: "Recurrent panic attacks, four episodes in the past month",
      vitals: { bp: "126/82", hr: 82, temp_f: 98.6, spo2: 99 },
      medications: [],
      diagnoses: [{ description: "Panic disorder", icd10: "F41.0" }],
      plan: [
        "Start sertraline 25 mg daily for 4 weeks, then increase to 50 mg",
        "Refer to therapist for cognitive behavioral therapy (CBT)",
        "Teach diaphragmatic breathing technique for acute attacks",
        "Consider short-term benzodiazepine if not responding",
      ],
      follow_up: { interval_days: 28, reason: "Reassess sertraline response and panic frequency" },
    },
  },
  {
    id: "010",
    transcript: `DOCTOR: Come on in. What's going on?
PATIENT: My right shoulder has been killing me for six weeks. I can't lift my arm above my head.
DOCTOR: Did you injure it?
PATIENT: Not that I can remember. It came on gradually.
DOCTOR: Any weakness in the arm, numbness?
PATIENT: Some weakness, especially when reaching overhead.
DOCTOR: Vitals: BP 130/84, HR 72, temp 98.5, sats 99%.
DOCTOR: Medications?
PATIENT: I take omeprazole 20 mg once daily for acid reflux.
DOCTOR: On exam, positive empty can test, pain with Hawkins-Kennedy sign. This is consistent with rotator cuff tendinopathy or partial tear.
DOCTOR: I'm ordering an MRI of the right shoulder. In the meantime, NSAIDs — ibuprofen 600 mg three times daily with food. I'm also referring to physical therapy.
DOCTOR: If the MRI shows a full-thickness tear, we'll discuss orthopedics referral.
PATIENT: How long will recovery take?
DOCTOR: Months, potentially. Consistency with PT is key.
DOCTOR: Follow up in three weeks after the MRI is back.`,
    gold: {
      chief_complaint: "Right shoulder pain with reduced overhead range of motion for six weeks",
      vitals: { bp: "130/84", hr: 72, temp_f: 98.5, spo2: 99 },
      medications: [{ name: "omeprazole", dose: "20 mg", frequency: "once daily", route: "oral" }],
      diagnoses: [{ description: "Rotator cuff tendinopathy, right shoulder", icd10: "M75.1" }],
      plan: [
        "MRI right shoulder",
        "Ibuprofen 600 mg three times daily with food",
        "Physical therapy referral",
        "Orthopedics referral if MRI shows full-thickness tear",
      ],
      follow_up: { interval_days: 21, reason: "Review MRI results and treatment response" },
    },
  },
];

// Write 004-010
for (const c of cases) {
  writeFileSync(join(DATA_DIR, "transcripts", `${c.id}.txt`), c.transcript);
  writeFileSync(join(DATA_DIR, "gold", `${c.id}.json`), JSON.stringify(c.gold, null, 2));
}

// Generate 011-050 programmatically using templates
const CONDITIONS = [
  { cc: "Low back pain, mechanical, for one week", diag: "Mechanical low back pain", icd: "M54.5", med: { name: "cyclobenzaprine", dose: "5 mg", frequency: "three times daily", route: "oral" }, plan: ["Heat therapy", "Cyclobenzaprine 5 mg TID", "Avoid heavy lifting", "Return if bowel/bladder changes"], followDays: 14 },
  { cc: "Seasonal allergic rhinitis, sneezing and nasal congestion", diag: "Allergic rhinitis", icd: "J30.1", med: { name: "loratadine", dose: "10 mg", frequency: "daily", route: "oral" }, plan: ["Continue loratadine 10 mg daily", "Nasal corticosteroid spray", "Avoid allergen triggers"], followDays: 90 },
  { cc: "GERD symptoms, heartburn after meals", diag: "Gastroesophageal reflux disease", icd: "K21.0", med: { name: "pantoprazole", dose: "40 mg", frequency: "daily", route: "oral" }, plan: ["Pantoprazole 40 mg daily before breakfast", "Elevate head of bed", "Avoid late meals, alcohol, caffeine"], followDays: 30 },
  { cc: "Eczema flare on arms", diag: "Atopic dermatitis", icd: "L20.9", med: { name: "hydrocortisone", dose: "1%", frequency: "twice daily", route: "topical" }, plan: ["Hydrocortisone 1% twice daily to affected areas", "Fragrance-free moisturizer", "Avoid hot showers"], followDays: 21 },
  { cc: "Insomnia, difficulty initiating sleep for two months", diag: "Insomnia disorder", icd: "G47.00", med: { name: "melatonin", dose: "5 mg", frequency: "at bedtime", route: "oral" }, plan: ["Melatonin 5 mg at bedtime", "CBT-I referral", "Sleep hygiene counseling"], followDays: 42 },
];

const VITALS_TEMPLATES = [
  { bp: "120/78", hr: 72, temp_f: 98.6, spo2: 99 },
  { bp: "135/85", hr: 78, temp_f: 98.4, spo2: 98 },
  { bp: "118/74", hr: 68, temp_f: 98.8, spo2: 100 },
  { bp: "128/82", hr: 80, temp_f: 99.0, spo2: 97 },
  { bp: "122/76", hr: 76, temp_f: 97.8, spo2: 99 },
];

for (let i = 11; i <= 50; i++) {
  const id = String(i).padStart(3, "0");
  const cond = CONDITIONS[(i - 11) % CONDITIONS.length];
  const vitals = VITALS_TEMPLATES[(i - 11) % VITALS_TEMPLATES.length];

  const transcript = `DOCTOR: Hello, what brings you in today?
PATIENT: ${cond.cc}.
DOCTOR: How long has this been going on?
PATIENT: A few weeks now. It's been affecting my daily life.
DOCTOR: Any associated symptoms?
PATIENT: Some discomfort but nothing severe.
DOCTOR: Let me check your vitals. Blood pressure ${vitals.bp}, heart rate ${vitals.hr}, temperature ${vitals.temp_f}, oxygen saturation ${vitals.spo2} percent.
DOCTOR: Any current medications?
PATIENT: I take ${cond.med.name} ${cond.med.dose} ${cond.med.frequency} for this condition.
DOCTOR: Based on your presentation, I believe this is ${cond.diag}.
DOCTOR: ${cond.plan.join(". ")}.
DOCTOR: Come back in ${cond.followDays} days if not improving, or sooner if things worsen significantly.
PATIENT: Thank you, doctor.`;

  const gold: GoldFile = {
    chief_complaint: cond.cc,
    vitals,
    medications: [cond.med],
    diagnoses: [{ description: cond.diag, icd10: cond.icd }],
    plan: cond.plan,
    follow_up: { interval_days: cond.followDays, reason: `Re-evaluate ${cond.diag}` },
  };

  writeFileSync(join(DATA_DIR, "transcripts", `${id}.txt`), transcript);
  writeFileSync(join(DATA_DIR, "gold", `${id}.json`), JSON.stringify(gold, null, 2));
}

console.log("Generated transcripts 004-050 and gold files.");
