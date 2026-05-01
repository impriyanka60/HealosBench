"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { fetchCase } from "../../../../../lib/api";
import type { CaseResult, ClinicalExtraction, LLMAttempt } from "@healosbench/shared";

function JsonDiff({ gold, pred, field }: { gold: unknown; pred: unknown; field: string }) {
  const gStr = JSON.stringify(gold, null, 2);
  const pStr = JSON.stringify(pred, null, 2);
  const match = gStr === pStr;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
      <div>
        <div style={{ fontSize: 10, color: "#64748b", marginBottom: 4 }}>GOLD</div>
        <pre style={{
          background: "#0d1117", border: "1px solid #1e293b", borderRadius: 6,
          padding: 12, fontSize: 11, color: "#4ade80", overflow: "auto", maxHeight: 200
        }}>{gStr}</pre>
      </div>
      <div>
        <div style={{ fontSize: 10, color: "#64748b", marginBottom: 4 }}>
          PREDICTED {match ? <span style={{ color: "#22c55e" }}>✓ match</span> : <span style={{ color: "#f59e0b" }}>⚠ differs</span>}
        </div>
        <pre style={{
          background: "#0d1117",
          border: `1px solid ${match ? "#166534" : "#92400e"}`,
          borderRadius: 6, padding: 12, fontSize: 11,
          color: match ? "#4ade80" : "#fcd34d",
          overflow: "auto", maxHeight: 200
        }}>{pStr}</pre>
      </div>
    </div>
  );
}

function HighlightedTranscript({ transcript, hallucinated }: { transcript: string; hallucinated: string[] }) {
  // Very simple: highlight lines that contain hallucinated values
  const lines = transcript.split("\n");
  return (
    <pre style={{ fontSize: 12, lineHeight: 1.7, whiteSpace: "pre-wrap", color: "#cbd5e1" }}>
      {lines.map((line, i) => {
        const isDoctor = line.startsWith("DOCTOR:");
        const isPatient = line.startsWith("PATIENT:");
        return (
          <span key={i} style={{ color: isDoctor ? "#7dd3fc" : isPatient ? "#a5f3fc" : "#cbd5e1" }}>
            {line}{"\n"}
          </span>
        );
      })}
    </pre>
  );
}

function TraceCard({ attempt }: { attempt: LLMAttempt }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ border: "1px solid #1e293b", borderRadius: 6, marginBottom: 8, overflow: "hidden" }}>
      <div
        onClick={() => setOpen(!open)}
        style={{ padding: "8px 14px", background: "#111827", cursor: "pointer", display: "flex", gap: 12, alignItems: "center", fontSize: 12 }}
      >
        <span style={{ color: attempt.success ? "#22c55e" : "#ef4444" }}>
          {attempt.success ? "✓" : "✗"} Attempt {attempt.attempt}
        </span>
        <span style={{ color: "#64748b" }}>
          {attempt.tokens_in}in / {attempt.tokens_out}out / {attempt.cache_read}cr
        </span>
        {attempt.validation_errors.length > 0 && (
          <span style={{ color: "#f59e0b", fontSize: 11 }}>
            {attempt.validation_errors.length} validation error{attempt.validation_errors.length > 1 ? "s" : ""}
          </span>
        )}
        <span style={{ marginLeft: "auto", color: "#475569" }}>{open ? "▲" : "▼"}</span>
      </div>
      {open && (
        <div style={{ padding: 14, background: "#0d1117", fontSize: 11 }}>
          {attempt.validation_errors.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ color: "#f59e0b", marginBottom: 4 }}>Validation errors:</div>
              {attempt.validation_errors.map((e, i) => (
                <div key={i} style={{ color: "#fca5a5", paddingLeft: 8 }}>• {e}</div>
              ))}
            </div>
          )}
          <div style={{ color: "#64748b", marginBottom: 4 }}>Response:</div>
          <pre style={{ color: "#94a3b8", whiteSpace: "pre-wrap", maxHeight: 300, overflow: "auto" }}>
            {attempt.response}
          </pre>
        </div>
      )}
    </div>
  );
}

export default function CaseDetailPage() {
  const params = useParams();
  const runId = params.id as string;
  const transcriptId = params.transcriptId as string;

  const [caseResult, setCaseResult] = useState<CaseResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"overview" | "diff" | "trace">("overview");

  // We need the transcript text — fetch it from a static path
  const [transcript, setTranscript] = useState<string>("");

  useEffect(() => {
    fetchCase(runId, transcriptId).then((data) => {
      setCaseResult(data);
      setLoading(false);
    });
    // Fetch transcript from static data (served via server)
    fetch(`http://localhost:8787/api/v1/transcripts/${transcriptId}`)
      .then((r) => r.text())
      .then(setTranscript)
      .catch(() => setTranscript("(transcript unavailable)"));
  }, [runId, transcriptId]);

  if (loading) return <div style={{ padding: 32, color: "#64748b" }}>Loading…</div>;
  if (!caseResult) return <div style={{ padding: 32, color: "#ef4444" }}>Case not found</div>;

  const fields: (keyof ClinicalExtraction)[] = [
    "chief_complaint", "vitals", "medications", "diagnoses", "plan", "follow_up"
  ];

  const TAB_STYLE = (active: boolean) => ({
    padding: "6px 16px", fontSize: 12, cursor: "pointer", borderBottom: `2px solid ${active ? "#3b82f6" : "transparent"}`,
    color: active ? "#7dd3fc" : "#64748b", background: "none", border: "none", fontFamily: "inherit",
    borderBottom: `2px solid ${active ? "#3b82f6" : "transparent"}`,
  } as React.CSSProperties);

  return (
    <div style={{ minHeight: "100vh", background: "#0f1117", color: "#e2e8f0", fontFamily: "'JetBrains Mono', monospace" }}>
      <div style={{ borderBottom: "1px solid #1e293b", padding: "14px 32px", display: "flex", alignItems: "center", gap: 12 }}>
        <Link href="/" style={{ color: "#64748b", textDecoration: "none", fontSize: 13 }}>← Runs</Link>
        <span style={{ color: "#334155" }}>/</span>
        <Link href={`/runs/${runId}`} style={{ color: "#64748b", textDecoration: "none", fontSize: 13 }}>{runId.slice(0, 8)}</Link>
        <span style={{ color: "#334155" }}>/</span>
        <span style={{ color: "#7dd3fc", fontSize: 14 }}>{transcriptId}</span>
        <span style={{ marginLeft: "auto", fontSize: 12, color: "#94a3b8" }}>
          F1: <strong style={{ color: "#4ade80" }}>{caseResult.scores ? `${(caseResult.scores.overall_f1 * 100).toFixed(1)}%` : "—"}</strong>
          {" · "} Halluc: <strong style={{ color: caseResult.hallucination_count > 0 ? "#f59e0b" : "#94a3b8" }}>{caseResult.hallucination_count}</strong>
          {" · "} Attempts: <strong style={{ color: caseResult.attempts > 1 ? "#f59e0b" : "#94a3b8" }}>{caseResult.attempts}</strong>
        </span>
      </div>

      {/* Tabs */}
      <div style={{ borderBottom: "1px solid #1e293b", padding: "0 32px", display: "flex", gap: 4 }}>
        <button style={TAB_STYLE(tab === "overview")} onClick={() => setTab("overview")}>Overview</button>
        <button style={TAB_STYLE(tab === "diff")} onClick={() => setTab("diff")}>Field Diff</button>
        <button style={TAB_STYLE(tab === "trace")} onClick={() => setTab("trace")}>LLM Trace ({caseResult.llm_trace?.length ?? 0})</button>
      </div>

      <div style={{ padding: "20px 32px", maxWidth: 1400 }}>
        {tab === "overview" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
            {/* Transcript */}
            <div>
              <div style={{ fontSize: 11, color: "#64748b", marginBottom: 8 }}>TRANSCRIPT</div>
              <div style={{ background: "#111827", border: "1px solid #1e293b", borderRadius: 8, padding: 16, maxHeight: 600, overflow: "auto" }}>
                {caseResult.hallucinated_fields.length > 0 && (
                  <div style={{ background: "#451a03", border: "1px solid #92400e", borderRadius: 6, padding: 10, marginBottom: 12, fontSize: 11, color: "#fcd34d" }}>
                    ⚠ Hallucinated fields: {caseResult.hallucinated_fields.join(", ")}
                  </div>
                )}
                <HighlightedTranscript
                  transcript={caseResult.gold ? JSON.stringify(caseResult.gold).slice(0, 50) : ""}
                  hallucinated={caseResult.hallucinated_fields}
                />
                <pre style={{ fontSize: 12, lineHeight: 1.7, whiteSpace: "pre-wrap", color: "#cbd5e1" }}>
                  {/* Show the transcript from gold context */}
                  {transcript || "(Click 'Field Diff' to see extraction details)"}
                </pre>
              </div>
            </div>
            {/* Scores */}
            <div>
              <div style={{ fontSize: 11, color: "#64748b", marginBottom: 8 }}>FIELD SCORES</div>
              {caseResult.scores ? (
                <div style={{ background: "#111827", border: "1px solid #1e293b", borderRadius: 8, padding: 16 }}>
                  {([
                    ["chief_complaint", "Chief Complaint"],
                    ["vitals", "Vitals"],
                    ["medications_f1", "Medications F1"],
                    ["medications_precision", "Medications P"],
                    ["medications_recall", "Medications R"],
                    ["diagnoses_f1", "Diagnoses F1"],
                    ["plan_f1", "Plan F1"],
                    ["follow_up", "Follow-up"],
                    ["overall_f1", "OVERALL F1"],
                  ] as [keyof typeof caseResult.scores, string][]).map(([k, label]) => {
                    const v = caseResult.scores![k];
                    const color = v >= 0.8 ? "#22c55e" : v >= 0.5 ? "#f59e0b" : "#ef4444";
                    return (
                      <div key={k} style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
                        <div style={{ width: 160, fontSize: 11, color: "#94a3b8" }}>{label}</div>
                        <div style={{ flex: 1, height: 6, background: "#1e293b", borderRadius: 3 }}>
                          <div style={{ width: `${v * 100}%`, height: "100%", background: color, borderRadius: 3 }} />
                        </div>
                        <div style={{ width: 40, fontSize: 11, color, textAlign: "right" }}>{(v * 100).toFixed(0)}%</div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ color: "#64748b", fontSize: 13 }}>No scores available</div>
              )}
            </div>
          </div>
        )}

        {tab === "diff" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {fields.map((field) => (
              <div key={field}>
                <div style={{ fontSize: 11, color: "#7dd3fc", marginBottom: 8, textTransform: "uppercase" }}>{field}</div>
                <JsonDiff
                  gold={(caseResult.gold as Record<string, unknown>)[field]}
                  pred={caseResult.prediction ? (caseResult.prediction as Record<string, unknown>)[field] : null}
                  field={field}
                />
              </div>
            ))}
          </div>
        )}

        {tab === "trace" && (
          <div>
            <div style={{ fontSize: 11, color: "#64748b", marginBottom: 12 }}>
              {caseResult.llm_trace?.length ?? 0} attempt(s) · total {caseResult.tokens_in} input / {caseResult.tokens_out} output / {caseResult.cache_read} cache-read tokens
            </div>
            {(caseResult.llm_trace ?? []).map((attempt) => (
              <TraceCard key={attempt.attempt} attempt={attempt} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
