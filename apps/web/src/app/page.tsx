"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchRuns, startRun } from "../lib/api";
import type { Run } from "@healosbench/shared";

function pct(v: number | null | undefined) {
  if (v === null || v === undefined) return "—";
  return `${(v * 100).toFixed(1)}%`;
}

function cost(v: number | null | undefined) {
  if (v === null || v === undefined) return "—";
  return `$${v.toFixed(4)}`;
}

function dur(ms: number | null | undefined) {
  if (!ms) return "—";
  return ms < 60_000 ? `${(ms / 1000).toFixed(1)}s` : `${(ms / 60_000).toFixed(1)}m`;
}

const STATUS_COLORS: Record<string, string> = {
  completed: "#22c55e",
  running: "#3b82f6",
  failed: "#ef4444",
  pending: "#94a3b8",
  partial: "#f59e0b",
};

export default function HomePage() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [strategy, setStrategy] = useState("zero_shot");
  const [compareA, setCompareA] = useState("");
  const [compareB, setCompareB] = useState("");

  useEffect(() => {
    fetchRuns().then((data) => {
      setRuns(data);
      setLoading(false);
    });
    const interval = setInterval(() => {
      fetchRuns().then(setRuns);
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  async function handleStart() {
    setStarting(true);
    await startRun(strategy);
    const updated = await fetchRuns();
    setRuns(updated);
    setStarting(false);
  }

  return (
    <div style={{ minHeight: "100vh", background: "#0f1117", color: "#e2e8f0", fontFamily: "'JetBrains Mono', 'Fira Code', monospace" }}>
      {/* Header */}
      <div style={{ borderBottom: "1px solid #1e293b", padding: "16px 32px", display: "flex", alignItems: "center", gap: 16 }}>
        <div style={{ fontSize: 20, fontWeight: 700, color: "#7dd3fc", letterSpacing: "-0.5px" }}>
          ⚕ HealOSBench
        </div>
        <div style={{ fontSize: 12, color: "#64748b" }}>Clinical Extraction Eval Harness</div>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
          <select
            value={strategy}
            onChange={(e) => setStrategy(e.target.value)}
            style={{ background: "#1e293b", color: "#e2e8f0", border: "1px solid #334155", borderRadius: 6, padding: "6px 12px", fontSize: 13 }}
          >
            <option value="zero_shot">zero_shot</option>
            <option value="few_shot">few_shot</option>
            <option value="cot">cot</option>
          </select>
          <button
            onClick={handleStart}
            disabled={starting}
            style={{
              background: starting ? "#334155" : "#3b82f6",
              color: "#fff",
              border: "none",
              borderRadius: 6,
              padding: "7px 16px",
              fontSize: 13,
              cursor: starting ? "default" : "pointer",
              fontFamily: "inherit",
            }}
          >
            {starting ? "Starting…" : "▶ New Run"}
          </button>
        </div>
      </div>

      <div style={{ padding: "24px 32px", maxWidth: 1200 }}>
        {/* Compare bar */}
        <div style={{ background: "#1e293b", borderRadius: 8, padding: "12px 16px", marginBottom: 24, display: "flex", gap: 12, alignItems: "center" }}>
          <span style={{ fontSize: 12, color: "#94a3b8" }}>Compare:</span>
          <select
            value={compareA}
            onChange={(e) => setCompareA(e.target.value)}
            style={{ background: "#0f172a", color: "#e2e8f0", border: "1px solid #334155", borderRadius: 6, padding: "4px 8px", fontSize: 12 }}
          >
            <option value="">Run A</option>
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.strategy} • {r.id.slice(0, 8)} • {pct(r.aggregate_f1)}
              </option>
            ))}
          </select>
          <span style={{ color: "#475569" }}>vs</span>
          <select
            value={compareB}
            onChange={(e) => setCompareB(e.target.value)}
            style={{ background: "#0f172a", color: "#e2e8f0", border: "1px solid #334155", borderRadius: 6, padding: "4px 8px", fontSize: 12 }}
          >
            <option value="">Run B</option>
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.strategy} • {r.id.slice(0, 8)} • {pct(r.aggregate_f1)}
              </option>
            ))}
          </select>
          {compareA && compareB && compareA !== compareB && (
            <Link
              href={`/compare?a=${compareA}&b=${compareB}`}
              style={{ background: "#7c3aed", color: "#fff", borderRadius: 6, padding: "4px 12px", fontSize: 12, textDecoration: "none" }}
            >
              Compare →
            </Link>
          )}
        </div>

        {/* Runs table */}
        <div style={{ fontSize: 12, color: "#64748b", marginBottom: 8 }}>
          {loading ? "Loading…" : `${runs.length} run${runs.length !== 1 ? "s" : ""}`}
        </div>
        <div style={{ border: "1px solid #1e293b", borderRadius: 8, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#1e293b", color: "#94a3b8" }}>
                {["ID", "Strategy", "Model", "Status", "Progress", "Overall F1", "Cost", "Duration", "Prompt Hash"].map((h) => (
                  <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontWeight: 500, borderBottom: "1px solid #334155" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {runs.length === 0 && !loading && (
                <tr>
                  <td colSpan={9} style={{ padding: 32, textAlign: "center", color: "#475569" }}>
                    No runs yet — start one above
                  </td>
                </tr>
              )}
              {runs.map((r, i) => (
                <tr
                  key={r.id}
                  style={{ background: i % 2 === 0 ? "#0f1117" : "#111827", borderBottom: "1px solid #1e293b" }}
                >
                  <td style={{ padding: "10px 14px" }}>
                    <Link href={`/runs/${r.id}`} style={{ color: "#7dd3fc", textDecoration: "none" }}>
                      {r.id.slice(0, 8)}
                    </Link>
                  </td>
                  <td style={{ padding: "10px 14px", color: "#a5b4fc" }}>{r.strategy}</td>
                  <td style={{ padding: "10px 14px", color: "#94a3b8", fontSize: 11 }}>{r.model.split("-").slice(-2).join("-")}</td>
                  <td style={{ padding: "10px 14px" }}>
                    <span style={{ color: STATUS_COLORS[r.status] ?? "#94a3b8", fontSize: 11 }}>● {r.status}</span>
                  </td>
                  <td style={{ padding: "10px 14px", color: "#94a3b8", fontSize: 11 }}>
                    {r.completed_cases}/{r.total_cases}
                  </td>
                  <td style={{ padding: "10px 14px", color: "#4ade80", fontWeight: 600 }}>{pct(r.aggregate_f1)}</td>
                  <td style={{ padding: "10px 14px", color: "#fcd34d" }}>{cost(r.total_cost_usd)}</td>
                  <td style={{ padding: "10px 14px", color: "#94a3b8" }}>{dur(r.wall_time_ms)}</td>
                  <td style={{ padding: "10px 14px", color: "#475569", fontSize: 11 }}>{r.prompt_hash}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
