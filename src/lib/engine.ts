import { db } from "@/db";
import { alerts, scheduleSlots, settings as settingsTbl, ticks, trades, type TradeLeg } from "@/db/schema";
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import {
  candleLabel,
  candleStartFor,
  fetchBookPrices,
  fetchUpDownMarket,
  type BookSidePrices,
  type FiveMinMarket,
} from "./polymarket";
import { buildSecureClient, cancelLiveOrder, checkDepth, executeLiveBuy, executeLiveSell, getGeoEligibility, getLiveConfig, liveReady, type LiveOrderType } from "./live";
import type {
  AlertRow,
  Coin,
  Direction,
  Outcome,
  PositionRow,
  Quote,
  SettingsDto,
  Snapshot,
  SpreadSnapshot,
  TickPoint,
  TimeframeSnapshot,
} from "./types";

// ----------------------------------------------------------------------------
// settings
// ----------------------------------------------------------------------------

export interface SettingsRow {
  id: number;
  threshold: string;
  autoTrade: boolean;
  tradeSize: string;
  mode: string;
  orderType: string;
  fakSlippage: string;
}

export async function getSettings(timeframe: number): Promise<SettingsRow> {
  const rows = await db.select().from(settingsTbl).where(eq(settingsTbl.id, timeframe)).limit(1);
  if (rows[0]) return rows[0] as SettingsRow;
  // seed default row for this timeframe on first access
  await db.insert(settingsTbl).values({ id: timeframe }).onConflictDoNothing();
  const again = await db.select().from(settingsTbl).where(eq(settingsTbl.id, timeframe)).limit(1);
  return again[0] as SettingsRow;
}

export async function toSettingsDto(s: SettingsRow): Promise<SettingsDto> {
  return {
    timeframe: s.id,
    threshold: Number(s.threshold),
    autoTrade: s.autoTrade,
    tradeSize: Number(s.tradeSize),
    mode: s.mode === "live" ? "live" : "paper",
    orderType: s.orderType === "FAK" ? "FAK" : "FOK",
    fakSlippage: Number(s.fakSlippage ?? 0.03),
    liveConfigured: await liveReady(s.id),
  };
}

export async function getScheduleSlots(timeframe: number) {
  const rows = await db
    .select()
    .from(scheduleSlots)
    .where(eq(scheduleSlots.timeframe, timeframe))
    .orderBy(scheduleSlots.minuteOfDay);
  return rows.map((r) => ({
    id: r.id,
    timeframe: r.timeframe,
    minuteOfDay: r.minuteOfDay,
    enabled: r.enabled,
  }));
}

function minuteOfDayFromCandleStart(candleStart: number): number {
  const d = new Date(candleStart * 1000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function isScheduledCandle(candleStart: number, slots: { minuteOfDay: number; enabled: boolean }[]): boolean {
  const minuteOfDay = minuteOfDayFromCandleStart(candleStart);
  return slots.some((s) => s.enabled && s.minuteOfDay === minuteOfDay);
}

// ----------------------------------------------------------------------------
// market discovery + resolution caches (module scope, per server process)
// ----------------------------------------------------------------------------

interface Bundle {
  start: number;
  timeframe: number;
  btc: FiveMinMarket | null;
  eth: FiveMinMarket | null;
  error?: string;
}

const bundleCaches = new Map<number, Bundle>();

async function discoverBundle(start: number, timeframe: number): Promise<Bundle> {
  const cached = bundleCaches.get(timeframe);
  if (cached && cached.start === start) return cached;
  const [btc, eth] = await Promise.all([
    fetchUpDownMarket("BTC", start, timeframe),
    fetchUpDownMarket("ETH", start, timeframe),
  ]);
  const bundle = { 
    start, 
    timeframe,
    btc: btc.market, 
    eth: eth.market,
    error: btc.error || eth.error,
  };
  bundleCaches.set(timeframe, bundle);
  return bundle;
}

const outcomeCache = new Map<string, { outcome: Outcome | null; fetchedAt: number }>();

async function resolveOutcome(coin: Coin, candleStart: number, timeframe: number): Promise<Outcome | null> {
  const key = `${coin}:${candleStart}:${timeframe}`;
  const hit = outcomeCache.get(key);
  if (hit && hit.outcome) return hit.outcome;
  if (hit && Date.now() - hit.fetchedAt < 10_000) return null; // refetch every 10s until resolved
  const res = await fetchUpDownMarket(coin, candleStart, timeframe);
  const outcome = res.market?.outcome ?? null;
  outcomeCache.set(key, { outcome, fetchedAt: Date.now() });
  return outcome;
}

// ----------------------------------------------------------------------------
// quote bundle
// ----------------------------------------------------------------------------

export interface CurrentView {
  timeframe: number;
  start: number;
  end: number;
  btc: FiveMinMarket | null;
  eth: FiveMinMarket | null;
  prices: Record<string, BookSidePrices>;
  feedError: string | null;
}

export async function getCurrentView(timeframe: number): Promise<CurrentView> {
  const now = Math.floor(Date.now() / 1000);
  const start = now - (now % timeframe);
  const bundle = await discoverBundle(start, timeframe);
  const tokenIds = [bundle.btc, bundle.eth]
    .filter((m): m is FiveMinMarket => Boolean(m))
    .flatMap((m) => [m.upTokenId, m.downTokenId]);

  let prices: Record<string, BookSidePrices> = {};
  let feedError: string | null = null;

  if (tokenIds.length > 0) {
    try {
      prices = await fetchBookPrices(tokenIds);
      // If we got NO prices but have tokens, try one more time after a short delay
      if (Object.keys(prices).length === 0) {
        await new Promise((r) => setTimeout(r, 400));
        prices = await fetchBookPrices(tokenIds);
      }
    } catch (e) {
      feedError = e instanceof Error ? e.message : "clob error";
    }
  }

  if (!bundle.btc || !bundle.eth) {
    if (!feedError) feedError = bundle.error ? `market discovery failed: ${bundle.error}` : "market discovery failed (gamma api)";
  }

  return { 
    timeframe,
    start, 
    end: start + timeframe, 
    btc: bundle.btc, 
    eth: bundle.eth, 
    prices, 
    feedError 
  };
}

function legPrice(view: CurrentView, coin: Coin, outcome: Outcome): number | null {
  const m = coin === "BTC" ? view.btc : view.eth;
  if (!m) return null;
  const tokenId = outcome === "Up" ? m.upTokenId : m.downTokenId;
  return view.prices[tokenId]?.ask ?? null;
}

function legToken(view: CurrentView, coin: Coin, outcome: Outcome): string {
  const m = coin === "BTC" ? view.btc : view.eth;
  if (!m) return "";
  return outcome === "Up" ? m.upTokenId : m.downTokenId;
}

export const DIRECTION_LEGS: Record<Direction, [Coin, Outcome][]> = {
  A: [
    ["BTC", "Up"],
    ["ETH", "Down"],
  ],
  B: [
    ["BTC", "Down"],
    ["ETH", "Up"],
  ],
};

function computeSpread(view: CurrentView, dir: Direction, threshold: number): SpreadSnapshot {
  const legs = DIRECTION_LEGS[dir].map(([coin, outcome]) => ({
    coin,
    outcome,
    price: legPrice(view, coin, outcome),
    tokenId: legToken(view, coin, outcome),
  }));
  const cost = legs.every((l) => l.price !== null)
    ? legs.reduce((s, l) => s + (l.price as number), 0)
    : null;
  return {
    direction: dir,
    cost,
    edge: cost === null ? null : threshold - cost,
    signal: cost !== null && cost <= threshold,
    legs,
  };
}

// ----------------------------------------------------------------------------
// trade execution
// ----------------------------------------------------------------------------

const MIN_SECONDS_LEFT_TO_ENTER = 12;
// auto-entries below this combined cost mean one leg is priced ~0 (dead book),
// a pricing artifact rather than a genuine dislocation.
const AUTO_MIN_COST_FLOOR = 0.5;

export async function openTrade(opts: {
  direction: Direction;
  shares: number; // same share count on both legs
  source: "auto" | "manual";
  timeframe: number;
  alertId?: number;
  view?: CurrentView;
}): Promise<PositionRow | { error: string }> {
  const settings = await getSettings(opts.timeframe);
  const view = opts.view ?? (await getCurrentView(opts.timeframe));
  const spread = computeSpread(view, opts.direction, Number(settings.threshold));

  if (!view.btc || !view.eth) return { error: "MARKETS_UNAVAILABLE" };
  if (spread.legs.some((l) => l.price === null)) return { error: "QUOTES_UNAVAILABLE" };
  // CLOB reports 0 for buy-side when a book is momentarily empty (fresh candle
  // activation / shell orders) — never size a position off dead quotes.
  if (spread.legs.some((l) => (l.price as number) < 0.005 || (l.price as number) > 0.999)) {
    return { error: "QUOTES_UNSTABLE" };
  }

  const secsLeft = view.end - Math.floor(Date.now() / 1000);
  if (secsLeft < MIN_SECONDS_LEFT_TO_ENTER && opts.source === "auto") {
    return { error: "TOO_LATE_IN_CANDLE" };
  }

  // one open position per candle+direction maximum
  const existing = await db
    .select({ id: trades.id })
    .from(trades)
    .where(
      and(
        eq(trades.timeframe, opts.timeframe),
        eq(trades.candleStart, view.start),
        eq(trades.direction, opts.direction),
        eq(trades.status, "open")
      )
    )
    .limit(1);
  if (existing[0]) return { error: "POSITION_ALREADY_OPEN" };

  const shares = Math.min(Math.max(Math.round(opts.shares), 1), 100_000);
  const mode: "paper" | "live" = settings.mode === "live" ? "live" : "paper";
  // equal share size on both legs; cost = shares × ask → pair stake = shares × spread
  const legs: TradeLeg[] = spread.legs.map((l) => ({
    coin: l.coin,
    outcome: l.outcome,
    tokenId: l.tokenId,
    price: l.price as number,
    shares,
    costUsd: shares * (l.price as number),
  }));
  const stakeTotal = legs.reduce((acc, l) => acc + l.costUsd, 0);

  let status: string = "open";
  let note: string | null = null;
  const orderType: LiveOrderType = settings.orderType === "FAK" ? "FAK" : "FOK";

  if (mode === "live") {
    if (!(await liveReady(opts.timeframe))) return { error: "WALLET_NOT_CONNECTED" };

    // ── ONE geo check for the whole pair ──────────────────────────────────
    const geo = await getGeoEligibility(true);
    if (geo.blocked) {
      const place = [geo.country, geo.region].filter(Boolean).join("-") || "unknown";
      return { error: `REGION_RESTRICTED: ${geo.error ?? `Polymarket blocks orders from ${place}`}` };
    }

    note = "";
    const slippage = Number(settings.fakSlippage ?? 0.03);

    if (orderType === "FOK") {
      // ── LIMIT (GTC) MODE ──────────────────────────────────────────────
      // For Limit orders, we use the tight +3 cent buffer as the resting limit price.
      const caps = legs.map((l) => Math.min(0.99, Math.ceil((l.price + 0.03) * 100) / 100));
      note += "[PRE-FLIGHT] ";
      const depthChecks = await Promise.all(
        legs.map(async (leg, i) => {
          try {
            const d = await checkDepth(leg.tokenId, leg.costUsd, caps[i]);
            return { ok: true, leg, bestAsk: d.bestAsk, availableUsd: d.availableUsd };
          } catch (e) {
            return { ok: false, leg, err: e instanceof Error ? e.message : "depth check failed" };
          }
        })
      );

      const depthFailed = depthChecks.find((d) => !d.ok);
      if (depthFailed) {
        status = "error";
        for (const d of depthChecks) {
          if (!d.ok) {
            note += `[${d.leg.coin} ${d.leg.outcome}: DEPTH FAIL — ${d.err}] `;
          } else {
            note += `[${d.leg.coin} ${d.leg.outcome}: depth OK $${(d as { availableUsd: number }).availableUsd.toFixed(2)}] `;
          }
        }
        note += "[PAIR ABORTED — insufficient book depth, nothing sent to exchange] ";
      } else {
        // PHASE 2 — both legs have depth, proceed sequentially
        for (const d of depthChecks) {
          note += `[${d.leg.coin} ${d.leg.outcome}: book $${(d as { availableUsd: number }).availableUsd?.toFixed(2)} ask ${((d as { bestAsk: number }).bestAsk * 100).toFixed(0)}¢] `;
        }

        const results: { leg: TradeLeg; ok: boolean; result?: Awaited<ReturnType<typeof executeLiveBuy>>; err?: string }[] = [];
        let abortPair = false;

        for (let i = 0; i < legs.length; i++) {
          const leg = legs[i];
          if (abortPair) {
            note += `[${leg.coin} ${leg.outcome}: SKIPPED — prior leg failed] `;
            results.push({ leg, ok: false, err: "skipped" });
            continue;
          }

          try {
            const r = await executeLiveBuy(leg.tokenId, leg.costUsd, leg.shares, caps[i], "FOK", opts.timeframe);
            results.push({ leg, ok: true, result: r });
            leg.orderId = r.orderId ?? undefined;
            leg.orderStatus = r.status;
            note += `[${leg.coin} ${leg.outcome}: ${r.status} filled=${r.takingAmount ?? "0"}] `;
          } catch (e) {
            const msg = e instanceof Error ? e.message : "err";
            results.push({ leg, ok: false, err: msg });
            note += `[${leg.coin} ${leg.outcome}: FAILED ${msg}] `;
            console.error(`[BUY FAILED] ${leg.coin} ${leg.outcome}:`, e);
            abortPair = true;
            status = "error";
          }
        }

        const allOk = results.every((r) => r.ok);
        if (!allOk) {
          status = "error";
          for (const r of results) {
            if (r.ok && r.result?.orderId) {
              try {
                await cancelLiveOrder(r.result.orderId);
                note += `[CANCEL ${r.leg.coin} ${r.leg.outcome}: unwind sent] `;
              } catch {
                note += `[CANCEL ${r.leg.coin} ${r.leg.outcome}: unwind FAILED — check manually] `;
              }
            }
          }
          note += "[PAIR ABORTED] ";
        }
      }
    } else {
      // ── FAK (MARKET) MODE ─────────────────────────────────────────────
      // Uses the user-defined slippage setting from the panel.
      for (const leg of legs) {
        try {
          const cap = Math.min(0.99, Math.ceil((leg.price + slippage) * 100) / 100);
          const r = await executeLiveBuy(leg.tokenId, leg.costUsd, leg.shares, cap, "FAK", opts.timeframe);
          leg.orderId = r.orderId ?? undefined;
          leg.orderStatus = r.status;
          note += `[${leg.coin} ${leg.outcome}: ${r.status} filled=${r.takingAmount ?? "0"}] `;
        } catch (e) {
          const msg = e instanceof Error ? e.message : "err";
          note += `[${leg.coin} ${leg.outcome}: FAILED ${msg}] `;
          console.error(`[BUY FAK FAILED] ${leg.coin} ${leg.outcome}:`, e);
          if (!legs.some((l) => l.orderId)) status = "error";
        }
      }
    }
  }

  const inserted = await db
    .insert(trades)
    .values({
      createdTsMs: Date.now(),
      timeframe: opts.timeframe,
      candleStart: view.start,
      candleEnd: view.end,
      direction: opts.direction,
      mode,
      source: opts.source,
      status,
      legs,
      stakeTotal: stakeTotal.toFixed(2),
      alertId: opts.alertId ?? null,
      note: note?.trim() || null,
    })
    .returning();

  return rowToPosition(inserted[0], null, null);
}

export async function closeTrade(id: number): Promise<PositionRow | { error: string }> {
  const rows = await db.select().from(trades).where(eq(trades.id, id)).limit(1);
  const row = rows[0];
  if (!row) return { error: "NOT_FOUND" };
  if (row.status !== "open") return { error: "NOT_OPEN" };

  // ── PAPER MODE ──────────
  if (row.mode !== "live") {
    const legs = row.legs;
    let prices: Record<string, BookSidePrices> = {};
    try {
      prices = await fetchBookPrices(legs.map((l) => l.tokenId));
    } catch (e) {
      return { error: e instanceof Error ? e.message : "clob error" };
    }
    let payout = 0;
    for (const leg of legs) {
      const pricesBid = prices[leg.tokenId]?.bid;
      if (pricesBid === null || pricesBid === undefined) return { error: "QUOTES_UNAVAILABLE" };
      payout += leg.shares * pricesBid;
    }
    const stake = Number(row.stakeTotal);
    const pnl = payout - stake;
    const upd = await db
      .update(trades)
      .set({
        status: "closed",
        payout: payout.toFixed(4),
        pnl: pnl.toFixed(4),
        resolvedTsMs: Date.now(),
        note: ((row.note ?? "") + " [manual paper close]").trim(),
      })
      .where(eq(trades.id, id))
      .returning();
    return rowToPosition(upd[0], null, null);
  }

  // ── LIVE MODE ──────────
  const closeGeo = await getGeoEligibility(true);
  if (closeGeo.blocked) {
    const place = [closeGeo.country, closeGeo.region].filter(Boolean).join("-") || "unknown";
    return { error: `REGION_RESTRICTED: ${closeGeo.error ?? `Polymarket blocks orders from ${place}`}` };
  }

  const workingLegs = row.legs.map((l) => ({ ...l }));
  let note = `${row.note ?? ""} [manual live close]`.trim();
  const cfg = await getLiveConfig(row.timeframe);
  const client = cfg ? await buildSecureClient(cfg) : undefined;
  if (!client) return { error: "WALLET_NOT_CONNECTED" };

  let prices: Record<string, BookSidePrices> = {};
  try {
    prices = await fetchBookPrices(workingLegs.map((l) => l.tokenId));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "clob error" };
  }

  let isFirst = true;
  for (const leg of workingLegs) {
    if (leg.shares < 0.000001) {
      note += ` [${leg.coin} ${leg.outcome}: no shares to sell]`;
      continue;
    }
    if (!isFirst) await new Promise((r) => setTimeout(r, 150));
    isFirst = false;
    const bid = prices[leg.tokenId]?.bid;
    const limitPrice = Math.max(0.01, Math.floor((bid ?? 0.01) * 100) / 100);

    try {
      note += ` [${leg.coin} ${leg.outcome}: GTC SELL ${leg.shares.toFixed(2)} sh @ ${(limitPrice * 100).toFixed(0)}¢`;
      const r = await executeLiveSell(leg.tokenId, leg.shares, limitPrice, "FOK", row.timeframe, client);
      leg.orderId = r.orderId ?? undefined;
      leg.orderStatus = `close:${r.status}`;
      note += ` → ${r.status} orderId=${r.orderId?.slice(0, 12) ?? "null"}]`;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "sell failed";
      note += ` FAILED: ${msg}]`;
      console.error(`[SELL FAILED] ${leg.coin} ${leg.outcome}:`, e);
    }
  }

  const upd = await db
    .update(trades)
    .set({ legs: workingLegs, note })
    .where(eq(trades.id, id))
    .returning();
  return rowToPosition(upd[0], null, null);
}

/** Mark-to-market + Chainlink-resolution settlement of open positions. */
async function settleOpenTrades(currentStart: number, view: CurrentView): Promise<void> {
  const open = await db
    .select()
    .from(trades)
    .where(and(eq(trades.status, "open"), eq(trades.timeframe, view.timeframe)));
  const nowSec = Math.floor(Date.now() / 1000);
  for (const t of open) {
    if (t.candleStart >= currentStart) continue; // still live in current candle
    if (nowSec < t.candleEnd + 2) continue;
    const btcOut = await resolveOutcome("BTC", t.candleStart, t.timeframe);
    const ethOut = await resolveOutcome("ETH", t.candleStart, t.timeframe);
    if (!btcOut || !ethOut) continue; // retry next tick
    let payout = 0;
    const wonLegs: string[] = [];
    for (const leg of t.legs) {
      const winner = leg.coin === "BTC" ? btcOut : ethOut;
      if (winner === leg.outcome) {
        payout += leg.shares;
        wonLegs.push(`${leg.coin} ${leg.outcome}`);
      }
    }
    const stake = Number(t.stakeTotal);
    const pnl = payout - stake;
    await db
      .update(trades)
      .set({
        status: "settled",
        payout: payout.toFixed(4),
        pnl: pnl.toFixed(4),
        resolvedTsMs: Date.now(),
        note: ((t.note ?? "") + ` [resolved BTC=${btcOut} ETH=${ethOut}${wonLegs.length ? ` won:${wonLegs.join(",")}` : " all legs lost"}]`).trim(),
      })
      .where(eq(trades.id, t.id));
  }
}

function rowToPosition(
  row: typeof trades.$inferSelect,
  mark: number | null,
  unrealized: number | null
): PositionRow {
  return {
    id: row.id,
    createdTsMs: row.createdTsMs,
    timeframe: row.timeframe,
    candleStart: row.candleStart,
    candleEnd: row.candleEnd,
    direction: row.direction as Direction,
    mode: row.mode,
    source: row.source,
    status: row.status,
    legs: row.legs.map((l) => ({
      coin: l.coin,
      outcome: l.outcome,
      tokenId: l.tokenId,
      price: l.price,
      shares: l.shares,
      costUsd: l.costUsd ?? l.shares * l.price, // back-compat with old rows
    })),
    stakeTotal: Number(row.stakeTotal),
    payout: row.payout === null ? null : Number(row.payout),
    pnl: row.pnl === null ? null : Number(row.pnl),
    note: row.note,
    mark,
    unrealized,
  };
}

let isTicking = false;
let lastTick: { at: number; snap: Snapshot } | null = null;
const TICK_TTL_MS = 1200;

/** Drop the cached snapshot so the next poll reflects settings/wallet changes immediately. */
export function invalidateTickCache(): void {
  lastTick = null;
}

export async function runTick(force = false): Promise<Snapshot> {
  const now = Date.now();
  if (!force && lastTick && now - lastTick.at < TICK_TTL_MS) return lastTick.snap;

  // Prevent concurrent ticks (browser + background runner)
  if (isTicking) return lastTick?.snap || ({} as any);
  isTicking = true;

  try {
    const timeframes = [300, 900];
    const results: Record<number, TimeframeSnapshot> = {};
    let anyStale = false;
    let feedError: string | null = null;
    const allWsTokens: string[] = [];

    for (const tf of timeframes) {
      const tfSettings = await getSettings(tf);
      const dto = await toSettingsDto(tfSettings);
      const slots = await getScheduleSlots(tf);
      const view = await getCurrentView(tf);
      const spreadA = computeSpread(view, "A", dto.threshold);
      const spreadB = computeSpread(view, "B", dto.threshold);
      if (!view.btc || !view.eth || Boolean(view.feedError)) {
        anyStale = true;
        if (view.feedError) feedError = view.feedError;
      }

      // --- persist tick (only when we could price all four outcomes) ----------
      if (spreadA.cost !== null && spreadB.cost !== null) {
        await db.insert(ticks).values({
          tsMs: now,
          timeframe: tf,
          candleStart: view.start,
          btcUpAsk: String(legPrice(view, "BTC", "Up")),
          btcDownAsk: String(legPrice(view, "BTC", "Down")),
          ethUpAsk: String(legPrice(view, "ETH", "Up")),
          ethDownAsk: String(legPrice(view, "ETH", "Down")),
          spreadA: spreadA.cost.toFixed(4),
          spreadB: spreadB.cost.toFixed(4),
        });
      }

      // --- signal detection + auto execution -----------------------------------
      const secsLeft = view.end - Math.floor(now / 1000);
      const shouldAttemptAuto =
        dto.autoTrade &&
        isScheduledCandle(view.start, slots) &&
        secsLeft >= MIN_SECONDS_LEFT_TO_ENTER &&
        view.btc?.acceptingOrders &&
        view.eth?.acceptingOrders;

      for (const spread of [spreadA, spreadB]) {
        if (!spread.signal) continue;

        // Look for an existing alert for this candle/direction.
        const existing = await db
          .select()
          .from(alerts)
          .where(
            and(
              eq(alerts.timeframe, tf),
              eq(alerts.candleStart, view.start),
              eq(alerts.direction, spread.direction)
            )
          )
          .limit(1);

        let alertRow = existing[0];
        if (!alertRow) {
          const btcLeg = spread.legs.find((l) => l.coin === "BTC")!;
          const ethLeg = spread.legs.find((l) => l.coin === "ETH")!;
          const inserted = await db
            .insert(alerts)
            .values({
              tsMs: now,
              timeframe: tf,
              candleStart: view.start,
              direction: spread.direction,
              combined: (spread.cost as number).toFixed(4),
              btcPrice: String(btcLeg.price),
              ethPrice: String(ethLeg.price),
              threshold: String(dto.threshold),
              acted: false,
            })
            .returning();
          alertRow = inserted[0];
        }

        // Keep attempting auto-open for this alert until it succeeds or the candle is over.
        if (
          shouldAttemptAuto &&
          (spread.cost as number) >= AUTO_MIN_COST_FLOOR &&
          alertRow &&
          !alertRow.acted
        ) {
          const result = await openTrade({
            direction: spread.direction,
            shares: dto.tradeSize,
            source: "auto",
            timeframe: tf,
            alertId: alertRow.id,
            view,
          });
          if (!("error" in result)) {
            await db
              .update(alerts)
              .set({ acted: true, tradeId: result.id })
              .where(eq(alerts.id, alertRow.id));
          }
        }
      }

      // --- settle previous-candle positions ------------------------------------
      await settleOpenTrades(view.start, view);

      // --- assemble snapshot parts ----------------------------------------------
      const historyRows = await db
        .select()
        .from(ticks)
        .where(and(eq(ticks.timeframe, tf), gte(ticks.tsMs, now - tf * 2000)))
        .orderBy(desc(ticks.tsMs))
        .limit(100);
      const history: TickPoint[] = historyRows
        .map((r) => ({
          t: r.tsMs,
          tf: r.timeframe,
          c: r.candleStart,
          a: r.spreadA === null ? null : Number(r.spreadA),
          b: r.spreadB === null ? null : Number(r.spreadB),
        }))
        .reverse();

      const alertRows = await db
        .select()
        .from(alerts)
        .where(eq(alerts.timeframe, tf))
        .orderBy(desc(alerts.id))
        .limit(12);
      const alertDtos: AlertRow[] = alertRows.map((r) => ({
        id: r.id,
        tsMs: r.tsMs,
        timeframe: r.timeframe,
        candleStart: r.candleStart,
        direction: r.direction as Direction,
        combined: Number(r.combined),
        btcPrice: Number(r.btcPrice),
        ethPrice: Number(r.ethPrice),
        threshold: Number(r.threshold),
        acted: r.acted,
        tradeId: r.tradeId,
      }));

      const openRows = await db
        .select()
        .from(trades)
        .where(and(eq(trades.timeframe, tf), eq(trades.status, "open")))
        .orderBy(desc(trades.id));
      const doneRows = await db
        .select()
        .from(trades)
        .where(and(eq(trades.timeframe, tf), inArray(trades.status, ["settled", "closed", "error"])))
        .orderBy(desc(trades.id))
        .limit(8);

      const positions: PositionRow[] = [
        ...openRows.map((r) => {
          let mark: number | null = null;
          let unrealized: number | null = null;
          if (r.candleStart === view.start) {
            let acc = 0;
            let ok = true;
            for (const leg of r.legs) {
              const bid = view.prices[leg.tokenId]?.bid;
              if (bid === null || bid === undefined) {
                ok = false;
                break;
              }
              acc += leg.shares * bid;
            }
            if (ok) {
              mark = acc;
              unrealized = acc - Number(r.stakeTotal);
            }
          }
          return rowToPosition(r, mark, unrealized);
        }),
        ...doneRows.map((r) => rowToPosition(r, null, null)),
      ];

      const agg = await db
        .select({
          realized: sql<string>`coalesce(sum(${trades.pnl}), 0)`,
          wins: sql<string>`count(*) filter (where ${trades.pnl}::numeric > 0)`,
          losses: sql<string>`count(*) filter (where ${trades.pnl}::numeric <= 0)`,
          cnt: sql<string>`count(*)`,
        })
        .from(trades)
        .where(and(eq(trades.timeframe, tf), inArray(trades.status, ["settled", "closed"])));
      const sigCount = await db
        .select({ cnt: sql<string>`count(*)` })
        .from(alerts)
        .where(eq(alerts.timeframe, tf));

      const mkQuotes = (
        m: FiveMinMarket | null
      ): {
        slug: string;
        quotes: { up: Quote; down: Quote };
        upTokenId: string;
        downTokenId: string;
      } | null =>
        m
          ? {
              slug: m.slug,
              upTokenId: m.upTokenId,
              downTokenId: m.downTokenId,
              quotes: {
                up: view.prices[m.upTokenId] ?? { bid: null, ask: null },
                down: view.prices[m.downTokenId] ?? { bid: null, ask: null },
              },
            }
          : null;

      results[tf] = {
        candle: { start: view.start, end: view.end, label: candleLabel(view.start, tf) },
        settings: dto,
        schedule: slots,
        markets: { BTC: mkQuotes(view.btc), ETH: mkQuotes(view.eth) },
        spreads: { A: spreadA, B: spreadB },
        history,
        alerts: alertDtos,
        positions,
        stats: {
          realizedPnl: Number(agg[0]?.realized ?? 0),
          wins: Number(agg[0]?.wins ?? 0),
          losses: Number(agg[0]?.losses ?? 0),
          closedCount: Number(agg[0]?.cnt ?? 0),
          openCount: openRows.length,
          signalsAll: Number(sigCount[0]?.cnt ?? 0),
        },
      };

      if (view.btc) allWsTokens.push(view.btc.upTokenId, view.btc.downTokenId);
      if (view.eth) allWsTokens.push(view.eth.upTokenId, view.eth.downTokenId);
    }

    if (Math.random() < 0.05) {
      await db.delete(ticks).where(lt(ticks.tsMs, now - 36 * 3600 * 1000));
    }

    const snap: Snapshot = {
      serverNow: now,
      stale: anyStale,
      feedError,
      // A runner is considered active if the flag is set OR if we have ticked
      // recently (the instrumentation hook fires on first request, so the flag
      // may be true even before the first poll returns).
      backgroundRunning: backgroundStarted,
      wsTokens: [...new Set(allWsTokens)],
      timeframes: results,
    };

    lastTick = { at: now, snap };
    return snap;
  } finally {
    isTicking = false;
  }
}

let backgroundStarted = false;

/**
 * Start the background runner. This allows the system to monitor slots
 * and execute trades even when the browser is closed or logged out.
 */
export function startBackgroundRunner() {
  if (backgroundStarted) return;
  backgroundStarted = true;
  console.log("🚀 [CROSSHAIR] Background runner started — engine will tick every 2s regardless of browser state.");

  // Kick off the first tick immediately so markets load before the
  // background interval fires its first scheduled tick.
  runTick(true).catch((e) => console.error("Background tick (initial):", e));

  setInterval(async () => {
    try {
      await runTick(true);
    } catch (e) {
      console.error("[CROSSHAIR] Background tick error:", e);
    }
  }, 2000);
}
