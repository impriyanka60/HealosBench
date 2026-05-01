import Anthropic from "@anthropic-ai/sdk";

let _client: Anthropic | null = null;

export function getClient(): Anthropic {
  if (!_client) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY not set");
    _client = new Anthropic({ apiKey });
  }
  return _client;
}

export const DEFAULT_MODEL = "claude-haiku-4-5-20251001";

// Haiku pricing (per million tokens) — update if pricing changes
export const PRICING = {
  "claude-haiku-4-5-20251001": {
    input: 0.8,
    output: 4.0,
    cache_write: 1.0,
    cache_read: 0.08,
  },
  "claude-sonnet-4-6": {
    input: 3.0,
    output: 15.0,
    cache_write: 3.75,
    cache_read: 0.3,
  },
};

export function calcCost(
  model: string,
  tokens_in: number,
  tokens_out: number,
  cache_read: number,
  cache_write: number
): number {
  const p = PRICING[model as keyof typeof PRICING] ?? PRICING["claude-haiku-4-5-20251001"];
  return (
    ((tokens_in - cache_read - cache_write) * p.input +
      tokens_out * p.output +
      cache_read * p.cache_read +
      cache_write * p.cache_write) /
    1_000_000
  );
}
