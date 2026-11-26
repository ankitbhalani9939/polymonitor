import type { Coin, Outcome } from "./types";
import { requestJson } from "./http";

export const CANDLE_SECONDS = 300;

const GAMMA = process.env.POLYMARKET_GAMMA_URL ?? "https://gamma-api.polymarket.com";
const CLOB = process.env.POLYMARKET_CLOB_URL ?? "https://clob.polymarket.com";

// Different environments trigger Cloudflare differently. A completely standard
// fetch without a spoofed browser User-Agent often passes through better than
// a Node.js TLS fingerprint paired with a Chrome UA.
const HEADERS: Record<string, string> = {
  Accept: "application/json",
};

export interface FiveMinMarket {
  coin: Coin;
  candleStart: number;
  candleEnd: number;
  slug: string;
  conditionId: string | null;
  upTokenId: string;
  downTokenId: string;
  closed: boolean;
  acceptingOrders: boolean;
  outcome: Outcome | null;
}

export interface BookSidePrices {
  bid: number | null;
  ask: number | null;
}

export function candleStartFor(ms: number): number {
  const s = Math.floor(ms / 1000);
  return s - (s % CANDLE_SECONDS);
}

export function candleLabel(start: number, timeframeSeconds: number): string {
  const d = new Date(start * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const e = new Date((start + timeframeSeconds) * 1000);
  const hh2 = String(e.getUTCHours()).padStart(2, "0");
  const mm2 = String(e.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}–${hh2}:${mm2} UTC`;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function parseJsonArray<T = unknown>(v: unknown): T[] {
  if (typeof v !== "string") return Array.isArray(v) ? (v as T[]) : [];
  try {
    const p = JSON.parse(v);
    return Array.isArray(p) ? (p as T[]) : [];
  } catch {
    return [];
  }
}

async function gammaFetch(path: string): Promise<unknown> {
  const res = await fetch(`${GAMMA}${path}`, { headers: HEADERS, cache: "no-store" });
  if (!res.ok) throw new Error(`gamma ${res.status} for ${path}`);
  return res.json();
}

/** Discover one Up/Down market for a coin at a candle start (unix seconds). */
export async function fetchUpDownMarket(
  coin: Coin,
  candleStart: number,
  timeframeSeconds: number
): Promise<{ market: FiveMinMarket | null; error?: string }> {
  const timeframeLabel = timeframeSeconds === 900 ? "15m" : "5m";
  // First try the deterministic slug (fastest)
  const slug = `${coin.toLowerCase()}-updown-${timeframeLabel}-${candleStart}`;
  let events: any;
  let lastError: string | undefined;

  try {
    events = await gammaFetch(`/events?slug=${slug}`);
  } catch (e) {
    lastError = e instanceof Error ? e.message : String(e);
    events = [];
  }

  let ev = Array.isArray(events) && events.length > 0 ? events[0] : null;

  // Fallback: search the series for the market that covers this candleStart
  if (!ev || !ev.markets || ev.markets.length === 0) {
    try {
      const seriesSlug = `${coin.toLowerCase()}-up-or-down-${timeframeLabel}`;
      const seriesEvents = (await gammaFetch(
        `/events?series_slug=${seriesSlug}&closed=false&active=true&limit=10`
      )) as any[];
      ev =
        seriesEvents.find((e) => {
          const m = e.markets?.[0];
          if (!m) return false;
          const mStart = Math.floor(new Date(m.startDate).getTime() / 1000);
          const mEnd = Math.floor(new Date(m.endDate).getTime() / 1000);
          return candleStart >= mStart - 60 && candleStart < mEnd;
        }) || null;
    } catch (e) {
      return { market: null, error: e instanceof Error ? e.message : String(e) };
    }
  }

  const m = ev?.markets?.[0];
  if (!m) return { market: null, error: lastError ?? "Market not found" };

  const outcomes = parseJsonArray<string>(m.outcomes);
  const tokenIds = parseJsonArray<string>(m.clobTokenIds);
  const rawPrices = parseJsonArray<unknown>(m.outcomePrices).map(numOrNull);
  if (outcomes.length < 2 || tokenIds.length < 2) return { market: null, error: "Invalid market tokens" };

  const upIdx = outcomes.indexOf("Up");
  const downIdx = outcomes.indexOf("Down");
  if (upIdx < 0 || downIdx < 0) return { market: null, error: "Up/Down outcomes not found" };

  const closed = Boolean(m.closed);
  let outcome: Outcome | null = null;
  if (closed) {
    const upP = rawPrices[upIdx] ?? 0;
    const downP = rawPrices[downIdx] ?? 0;
    if (upP > 0.99) outcome = "Up";
    else if (downP > 0.99) outcome = "Down";
  }

  return {
    market: {
      coin,
      candleStart,
      candleEnd: candleStart + CANDLE_SECONDS,
      slug,
      conditionId: m.conditionId ?? null,
      upTokenId: tokenIds[upIdx],
      downTokenId: tokenIds[downIdx],
      closed,
      acceptingOrders: Boolean(m.acceptingOrders),
      outcome,
    },
  };
}

/** Best bid/ask for a set of CLOB token ids. `ask` = price to BUY, `bid` = price to SELL. */
export async function fetchBookPrices(
  tokenIds: string[]
): Promise<Record<string, BookSidePrices>> {
  const out: Record<string, BookSidePrices> = {};
  if (!tokenIds.length) return out;
  const body = tokenIds.flatMap((id) => [
    { token_id: id, side: "BUY" },
    { token_id: id, side: "SELL" },
  ]);
  const json = await requestJson<Record<string, { BUY?: string; SELL?: string }>>(
    `${CLOB}/prices`,
    {
      method: "POST",
      headers: { ...HEADERS, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      timeoutMs: 12_000,
    }
  );
  for (const id of tokenIds) {
    const row = json[id] ?? {};
    out[id] = { ask: numOrNull(row.BUY), bid: numOrNull(row.SELL) };
  }
  return out;
}
