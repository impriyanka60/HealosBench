"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { fetchRun, fetchRunCases, fetchRunSummary, getStreamUrl } from "../../../lib/api";
import type { Run, CaseResult, FieldScores } from "@healosbench/shared";

function pct(v: number | null | undefined) {
  if (v == null) return "—";
  return `${(v * 100).toFixed(1)}%`;
}

function ScoreBar({ value, width = 80 }: { value: number; width?: number }) {
  const color = value >= 0.8 ? "#22c55e" : value >= 0.5 ? "#f59e0b" : "#ef4444";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <div style={{ width, height: 6, background: "#1e293b", borderRadius: 3, overflow: "hidden" }}>
        <div style={{ width: `${value * 100}%`, height: "100%", background: color, borderRadius: 3 }} />
      </div>
      <span style={{ fontSize: 11, color, width: 36 }}>{(value * 100).toFixed(0)}%</span>
    </div>
  );
}

export default function RunDetailPage() {
  const params = useParams();
  const runId = params.id as string;

  const [run, setRun] = useState<Run | null>(null);
  const [cases, setCases] = useState<CaseResult[]>([]);
  const [summary, setSummary] = useState<{ field_aggregates: FieldScores; schema_failure_count: number; hallucination_count: number } | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const [r, c, s] = await Promise.all([
      fetchRun(runId),
      fetchRunCases(runId),
      fetchRunSummary(runId),
    ]);
    setRun(r);
    setCases(c);
    setSummary(s);
    setLoading(false);
  }, [runId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // SSE for live updates
  useEffect(() => {
    if (!run || run.status === "completed" || run.status === "failed") return;
    const es = new EventSource(getStreamUrl(runId));
    es.onmessage = (e) => {
      const event = JSON.parse(e.data);
      if (event.type === "case_complete") {
        setCases((prev) => {
          const idx = prev.findIndex((c) => c.transcript_id === event.data.transcript_id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = event.data;
            return next;
          }
          return [...prev, event.data];
        });
      }
      if (event.type === "run_complete") {
        setRun(event.data);
        refresh();
        es.close();
      }
    };
    return () => es.close();
  }, [run?.status, runId, refresh]);

  if (loading) return <div style={{ padding: 32, color: "#64748b" }}>Loading…</div>;
  if (!run) return <div style={{ padding: 32, color: "#ef4444" }}>Run not found</div>;

  const FIELD_LABELS: [keyof FieldScores, string][] = [
    ["chief_complaint", "Chief Complaint"],
    ["vitals", "Vitals"],
    ["medications_f1", "Medications F1"],
    ["diagnoses_f1", "Diagnoses F1"],
    ["plan_f1", "Plan F1"],
    ["follow_up", "Follow-up"],
    ["overall_f1", "Overall F1"],
  ];

  return (
    <div style={{ minHeight: "100vh", background: "#0f1117", color: "#e2e8f0", fontFamily: "'JetBrains Mono', monospace" }}>
      {/* Header */}
      <div style={{ borderBottom: "1px solid #1e293b", padding: "14px 32px", display: "flex", alignItems: "center", gap: 12 }}>
        <Link href="/" style={{ color: "#64748b", textDecoration: "none", fontSize: 13 }}>← Runs</Link>
        <span style={{ color: "#334155" }}>/</span>
        <span style={{ color: "#7dd3fc", fontSize: 14 }}>{runId.slice(0, 8)}</span>
        <span style={{ color: "#a5b4fc", fontSize: 12, marginLeft: 4 }}>{run.strategy}</span>
        <span style={{
          color: run.status === "completed" ? "#22c55e" : run.status === "running" ? "#3b82f6" : "#ef4444",
          fontSize: 11, marginLeft: 8
        }}>● {run.status}</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 16, fontSize: 12, color: "#94a3b8" }}>
          <span>F1: <strong style={{ color: "#4ade80" }}>{pct(run.aggregate_f1)}</strong></span>
          <span>Cost: <strong style={{ color: "#fcd34d" }}>${run.total_cost_usd?.toFixed(4) ?? "—"}</strong></span>
          <span>Cache: <strong style={{ color: "#7dd3fc" }}>{run.total_cache_read ?? 0} tok</strong></span>
          <span>{run.completed_cases}/{run.total_cases} cases</span>
        </div>
      </div>

      <div style={{ padding: "20px 32px", maxWidth: 1400 }}>
        {/* Field aggregate scores */}
        {summary && (
          <div style={{ background: "#111827", border: "1px solid #1e293b", borderRadius: 8, padding: 16, marginBottom: 20, display: "flex", gap: 24, flexWrap: "wrap" }}>
            {FIELD_LABELS.map(([k, label]) => (
              <div key={k} style={{ minWidth: 160 }}>
                <div style={{ fontSize: 10, color: "#64748b", marginBottom: 4 }}>{label}</div>
                <ScoreBar value={summary.field_aggregates[k] ?? 0} width={100} />
              </div>
            ))}
            <div style={{ marginLeft: "auto", fontSize: 11, color: "#94a3b8", display: "flex", flexDirection: "column", gap: 4, justifyContent: "center" }}>
              <div>Schema errors: <span style={{ color: "#ef4444" }}>{summary.schema_failure_count}</span></div>
              <div>Hallucinations: <span style={{ color: "#f59e0b" }}>{summary.hallucination_count}</span></div>
            </div>
          </div>
        )}

        {/* Cases table */}
        <div style={{ border: "1px solid #1e293b", borderRadius: 8, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: "#1e293b", color: "#94a3b8" }}>
                {["Case", "Status", "CC", "Vitals", "Meds F1", "Dx F1", "Plan F1", "Follow-up", "Overall", "Halluc.", "Attempts", "Cost"].map(h => (
                  <th key={h} style={{ padding: "8px 12px", textAlign: "left", fontWeight: 500, borderBottom: "1px solid #334155", whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cases.length === 0 && (
                <tr><td colSpan={12} style={{ padding: 24, textAlign: "center", color: "#475569" }}>Waiting for cases…</td></tr>
              )}
              {cases.sort((a, b) => a.transcript_id.localeCompare(b.transcript_id)).map((c, i) => {
                const s = c.scores;
                return (
                  <tr key={c.transcript_id} style={{ background: i % 2 === 0 ? "#0f1117" : "#111827", borderBottom: "1px solid #1e293b" }}>
                    <td style={{ padding: "8px 12px" }}>
                      <Link href={`/runs/${runId}/cases/${c.transcript_id}`} style={{ color: "#7dd3fc", textDecoration: "none" }}>
                        {c.transcript_id}
                      </Link>
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      <span style={{ color: c.status === "success" ? "#22c55e" : "#ef4444", fontSize: 10 }}>
                        {c.status === "success" ? "✓" : "✗"} {c.status}
                      </span>
                    </td>
                    {s ? (
                      <>
                        <td style={{ padding: "8px 12px" }}><ScoreBar value={s.chief_complaint} width={50} /></td>
                        <td style={{ padding: "8px 12px" }}><ScoreBar value={s.vitals} width={50} /></td>
                        <td style={{ padding: "8px 12px" }}><ScoreBar value={s.medications_f1} width={50} /></td>
                        <td style={{ padding: "8px 12px" }}><ScoreBar value={s.diagnoses_f1} width={50} /></td>
                        <td style={{ padding: "8px 12px" }}><ScoreBar value={s.plan_f1} width={50} /></td>
                        <td style={{ padding: "8px 12px" }}><ScoreBar value={s.follow_up} width={50} /></td>
                        <td style={{ padding: "8px 12px" }}><ScoreBar value={s.overall_f1} width={50} /></td>
                      </>
                    ) : (
                      <td colSpan={7} style={{ padding: "8px 12px", color: "#475569" }}>no scores</td>
                    )}
                    <td style={{ padding: "8px 12px", color: c.hallucination_count > 0 ? "#f59e0b" : "#94a3b8" }}>
                      {c.hallucination_count}
                    </td>
                    <td style={{ padding: "8px 12px", color: c.attempts > 1 ? "#f59e0b" : "#94a3b8" }}>{c.attempts}</td>
                    <td style={{ padding: "8px 12px", color: "#64748b" }}>${c.cost_usd.toFixed(4)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
