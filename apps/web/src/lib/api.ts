const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787";

export async function fetchRuns() {
  const r = await fetch(`${API_BASE}/api/v1/runs`);
  return r.json();
}

export async function fetchRun(id: string) {
  const r = await fetch(`${API_BASE}/api/v1/runs/${id}`);
  return r.json();
}

export async function fetchRunSummary(id: string) {
  const r = await fetch(`${API_BASE}/api/v1/runs/${id}/summary`);
  return r.json();
}

export async function fetchRunCases(id: string) {
  const r = await fetch(`${API_BASE}/api/v1/runs/${id}/cases`);
  return r.json();
}

export async function fetchCase(runId: string, transcriptId: string) {
  const r = await fetch(`${API_BASE}/api/v1/runs/${runId}/cases/${transcriptId}`);
  return r.json();
}

export async function fetchCompare(runA: string, runB: string) {
  const r = await fetch(`${API_BASE}/api/v1/compare?run_a=${runA}&run_b=${runB}`);
  return r.json();
}

export async function startRun(strategy: string, model?: string) {
  const r = await fetch(`${API_BASE}/api/v1/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ strategy, model: model ?? "claude-haiku-4-5-20251001" }),
  });
  return r.json();
}

export function getStreamUrl(runId: string) {
  return `${API_BASE}/api/v1/runs/${runId}/stream`;
}
