"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { fetchCompare } from "../../lib/api";
import type { CompareResult, FieldScores } from "@healosbench/shared";

function Delta({ val }: { val: number }) {
  const abs = Math.abs(val);
  const isPos = val > 0.001;
  const isNeg = val < -0.001;
  return (
    <span style={{
      color: isPos ? "#22c55e" : isNeg ? "#ef4444" : "#64748b",
      fontWeight: isPos || isNeg ? 600 : 400,
      fontSize: 12,
    }}>
      {isPos ? "+" : ""}{(val * 100).toFixed(1)}%
    </span>
  );
}

function WinnerBadge({ winner }: { winner: "a" | "b" | "tie" }) {
  const cfg = {
    a: { label: "A wins", bg: "#1e3a5f", color: "#7dd3fc" },
    b: { label: "B wins", bg: "#14532d", color: "#4ade80" },
    tie: { label: "Tie", bg: "#1e293b", color: "#64748b" },
  }[winner];
  return (
    <span style={{ background: cfg.bg, color: cfg.color, borderRadius: 4, padding: "2px 8px", fontSize: 10, fontWeight: 600 }}>
      {cfg.label}
    </span>
  );
}

function MiniBar({ val, max = 1 }: { val: number; max?: number }) {
  const pct = Math.min(1, val / max);
  const color = pct >= 0.8 ? "#22c55e" : pct >= 0.5 ? "#f59e0b" : "#ef4444";
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 4, width: 100 }}>
      <div style={{ flex: 1, height: 5, background: "#1e293b", borderRadius: 3 }}>
        <div style={{ width: `${pct * 100}%`, height: "100%", background: color, borderRadius: 3 }} />
      </div>
      <span style={{ fontSize: 10, color, width: 32 }}>{(val * 100).toFixed(0)}%</span>
    </div>
  );
}

const FIELD_LABELS: [keyof FieldScores, string][] = [
  ["chief_complaint", "Chief Complaint"],
  ["vitals", "Vitals"],
  ["medications_f1", "Medications F1"],
  ["medications_precision", "Medications P"],
  ["medications_recall", "Medications R"],
  ["diagnoses_f1", "Diagnoses F1"],
  ["diagnoses_precision", "Diagnoses P"],
  ["diagnoses_recall", "Diagnoses R"],
  ["plan_f1", "Plan F1"],
  ["follow_up", "Follow-up"],
  ["overall_f1", "OVERALL F1"],
];

export default function ComparePage() {
  const params = useSearchParams();
  const runA = params.get("a") ?? "";
  const runB = params.get("b") ?? "";

  const [result, setResult] = useState<CompareResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<"delta" | "id">("delta");

  useEffect(() => {
    if (runA && runB) {
      fetchCompare(runA, runB).then((data) => {
        setResult(data);
        setLoading(false);
      });
    }
  }, [runA, runB]);

  if (loading) return <div style={{ padding: 32, color: "#64748b" }}>Loading comparison…</div>;
  if (!result) return <div style={{ padding: 32, color: "#ef4444" }}>Failed to load</div>;

  const { run_a, run_b, field_deltas, winner_by_field, per_case_comparison } = result;

  const sortedCases = [...per_case_comparison].sort((a, b) =>
    sortBy === "delta" ? Math.abs(b.delta) - Math.abs(a.delta) : a.transcript_id.localeCompare(b.transcript_id)
  );

  const aWins = Object.values(winner_by_field).filter((v) => v === "a").length;
  const bWins = Object.values(winner_by_field).filter((v) => v === "b").length;
  const ties = Object.values(winner_by_field).filter((v) => v === "tie").length;

  // Who has the better overall F1?
  const overallWinner = winner_by_field["overall_f1"];

  return (
    <div style={{ minHeight: "100vh", background: "#0f1117", color: "#e2e8f0", fontFamily: "'JetBrains Mono', monospace" }}>
      {/* Header */}
      <div style={{ borderBottom: "1px solid #1e293b", padding: "14px 32px", display: "flex", alignItems: "center", gap: 16 }}>
        <Link href="/" style={{ color: "#64748b", textDecoration: "none", fontSize: 13 }}>← Runs</Link>
        <span style={{ color: "#334155" }}>/</span>
        <span style={{ color: "#7dd3fc", fontSize: 14 }}>Compare</span>
      </div>

      <div style={{ padding: "24px 32px", maxWidth: 1400 }}>
        {/* Run headers */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 24 }}>
          {[
            { run: run_a, label: "A", color: "#7dd3fc", wins: aWins },
            { run: run_b, label: "B", color: "#4ade80", wins: bWins },
          ].map(({ run, label, color, wins }) => (
            <div key={run.id} style={{ background: "#111827", border: `1px solid ${color}22`, borderRadius: 10, padding: 20 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                <div style={{
                  width: 28, height: 28, borderRadius: "50%", background: color + "22",
                  border: `2px solid ${color}`, display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 12, fontWeight: 700, color
                }}>{label}</div>
                <div>
                  <div style={{ fontSize: 13, color }}>{run.strategy}</div>
                  <div style={{ fontSize: 10, color: "#64748b" }}>{run.id.slice(0, 8)} · {run.model.split("-").slice(-2).join("-")}</div>
                </div>
                <div style={{ marginLeft: "auto", textAlign: "right" }}>
                  <div style={{ fontSize: 20, fontWeight: 700, color }}>{((run.aggregate_f1 ?? 0) * 100).toFixed(1)}%</div>
                  <div style={{ fontSize: 10, color: "#64748b" }}>overall F1</div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 16, fontSize: 11, color: "#94a3b8" }}>
                <span>Cost: ${run.total_cost_usd?.toFixed(4) ?? "—"}</span>
                <span>Cache: {run.total_cache_read ?? 0} tok</span>
                <span>{run.completed_cases}/{run.total_cases} cases</span>
                <span style={{ marginLeft: "auto", color }}>Field wins: {wins}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Overall verdict */}
        <div style={{
          background: overallWinner === "b" ? "#14532d22" : overallWinner === "a" ? "#1e3a5f22" : "#1e293b",
          border: `1px solid ${overallWinner === "b" ? "#166534" : overallWinner === "a" ? "#1e40af" : "#334155"}`,
          borderRadius: 8, padding: "14px 20px", marginBottom: 24, display: "flex", alignItems: "center", gap: 16
        }}>
          <span style={{ fontSize: 18 }}>{overallWinner === "tie" ? "🤝" : "🏆"}</span>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: overallWinner === "b" ? "#4ade80" : overallWinner === "a" ? "#7dd3fc" : "#94a3b8" }}>
              {overallWinner === "tie" ? "Tied on overall F1" : `Strategy ${overallWinner.toUpperCase()} wins overall`}
            </div>
            <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
              A wins {aWins} fields · B wins {bWins} fields · {ties} ties · {per_case_comparison.length} shared cases
            </div>
          </div>
          <div style={{ marginLeft: "auto", fontSize: 12, color: "#94a3b8" }}>
            Delta: <Delta val={field_deltas["overall_f1"] ?? 0} />
          </div>
        </div>

        {/* Field-by-field breakdown — the key view */}
        <div style={{ background: "#111827", border: "1px solid #1e293b", borderRadius: 8, overflow: "hidden", marginBottom: 24 }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #1e293b", fontSize: 11, color: "#64748b" }}>
            FIELD-BY-FIELD BREAKDOWN — per-field winner signals which strategy to ship
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: "#1e293b", color: "#94a3b8" }}>
                <th style={{ padding: "8px 16px", textAlign: "left", fontWeight: 500 }}>Field</th>
                <th style={{ padding: "8px 16px", textAlign: "left", fontWeight: 500 }}>A ({run_a.strategy})</th>
                <th style={{ padding: "8px 16px", textAlign: "left", fontWeight: 500 }}>B ({run_b.strategy})</th>
                <th style={{ padding: "8px 16px", textAlign: "left", fontWeight: 500 }}>Delta (B−A)</th>
                <th style={{ padding: "8px 16px", textAlign: "left", fontWeight: 500 }}>Winner</th>
              </tr>
            </thead>
            <tbody>
              {FIELD_LABELS.map(([k, label], i) => {
                const aVal = ((run_a as unknown as Record<string, number>)[k] as number) ?? 0;
                const bVal = ((run_b as unknown as Record<string, number>)[k] as number) ?? 0;
                // We get these from field_deltas
                const delta = field_deltas[k] ?? 0;
                const winner = winner_by_field[k];
                const isOverall = k === "overall_f1";
                return (
                  <tr key={k} style={{
                    background: isOverall ? "#0d1f0d" : i % 2 === 0 ? "#0f1117" : "#111827",
                    borderBottom: "1px solid #1e293b",
                    fontWeight: isOverall ? 600 : 400,
                  }}>
                    <td style={{ padding: "10px 16px", color: isOverall ? "#4ade80" : "#94a3b8" }}>{label}</td>
                    <td style={{ padding: "10px 16px" }}>
                      <MiniBar val={aVal} />
                    </td>
                    <td style={{ padding: "10px 16px" }}>
                      <MiniBar val={bVal} />
                    </td>
                    <td style={{ padding: "10px 16px" }}>
                      <Delta val={delta} />
                    </td>
                    <td style={{ padding: "10px 16px" }}>
                      <WinnerBadge winner={winner} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Per-case comparison */}
        <div style={{ background: "#111827", border: "1px solid #1e293b", borderRadius: 8, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #1e293b", display: "flex", alignItems: "center", gap: 16 }}>
            <span style={{ fontSize: 11, color: "#64748b" }}>PER-CASE COMPARISON</span>
            <div style={{ marginLeft: "auto", display: "flex", gap: 8, fontSize: 11 }}>
              <button
                onClick={() => setSortBy("delta")}
                style={{ background: sortBy === "delta" ? "#1e40af" : "#1e293b", color: "#94a3b8", border: "none", borderRadius: 4, padding: "3px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 11 }}
              >
                Sort by Δ
              </button>
              <button
                onClick={() => setSortBy("id")}
                style={{ background: sortBy === "id" ? "#1e40af" : "#1e293b", color: "#94a3b8", border: "none", borderRadius: 4, padding: "3px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 11 }}
              >
                Sort by ID
              </button>
            </div>
          </div>
          <div style={{ maxHeight: 500, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead style={{ position: "sticky", top: 0 }}>
                <tr style={{ background: "#1e293b", color: "#94a3b8" }}>
                  <th style={{ padding: "8px 16px", textAlign: "left", fontWeight: 500 }}>Case</th>
                  <th style={{ padding: "8px 16px", textAlign: "left", fontWeight: 500 }}>A F1</th>
                  <th style={{ padding: "8px 16px", textAlign: "left", fontWeight: 500 }}>B F1</th>
                  <th style={{ padding: "8px 16px", textAlign: "left", fontWeight: 500 }}>Δ (B−A)</th>
                  <th style={{ padding: "8px 16px", textAlign: "left", fontWeight: 500 }}>Visual</th>
                </tr>
              </thead>
              <tbody>
                {sortedCases.map((c, i) => {
                  const delta = c.score_b - c.score_a;
                  const maxScore = Math.max(c.score_a, c.score_b, 0.001);
                  return (
                    <tr key={c.transcript_id} style={{ background: i % 2 === 0 ? "#0f1117" : "#111827", borderBottom: "1px solid #1e293b" }}>
                      <td style={{ padding: "8px 16px", color: "#7dd3fc" }}>{c.transcript_id}</td>
                      <td style={{ padding: "8px 16px", color: "#94a3b8" }}>{(c.score_a * 100).toFixed(1)}%</td>
                      <td style={{ padding: "8px 16px", color: "#94a3b8" }}>{(c.score_b * 100).toFixed(1)}%</td>
                      <td style={{ padding: "8px 16px" }}><Delta val={delta} /></td>
                      <td style={{ padding: "8px 16px" }}>
                        {/* Side-by-side mini bars */}
                        <div style={{ display: "flex", gap: 3, alignItems: "center" }}>
                          <div style={{ width: `${c.score_a * 60}px`, height: 6, background: "#7dd3fc", borderRadius: 2, minWidth: 2 }} />
                          <span style={{ fontSize: 9, color: "#475569" }}>|</span>
                          <div style={{ width: `${c.score_b * 60}px`, height: 6, background: "#4ade80", borderRadius: 2, minWidth: 2 }} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
