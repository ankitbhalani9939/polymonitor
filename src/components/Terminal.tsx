"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, TriangleAlert, Clock } from "lucide-react";
import type { Direction, Quote, SettingsDto, Snapshot, Snapshot as SnapshotType, TimeframeSnapshot } from "@/lib/types";
import { usePolymarketWs } from "@/hooks/usePolymarketWs";
import { Header } from "./Header";
import { MarketCard } from "./MarketCard";
import { StrategyCard } from "./StrategyCard";
import { SpreadDeck, type DisplaySpread } from "./SpreadDeck";
import { SpreadChart } from "./SpreadChart";
import { AlertsFeed } from "./AlertsFeed";
import { Positions } from "./Positions";
import { TradeHistory } from "./TradeHistory";
import { SettingsPanel } from "./SettingsPanel";

const BTC_ACCENT = "#f7931a";
const ETH_ACCENT = "#93a7ff";

function BootScreen({ error }: { error: string | null }) {
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden">
      <div className="noise pointer-events-none absolute inset-0" />
      <div className="flex flex-col items-center gap-5">
        <div className="relative grid h-16 w-16 place-items-center">
          <Crosshair className="spin-slow absolute h-16 w-16 text-mint/60" strokeWidth={0.7} />
          <span className="h-1.5 w-1.5 rounded-full bg-mint shadow-[0_0_14px_3px_rgba(45,245,164,0.8)]" />
        </div>
        <div className="text-center">
          <div className="text-xl font-bold tracking-[0.4em] text-ice">
            CROSS<span className="text-mint">HAIR</span>
          </div>
          <div className="micro-label mt-3 animate-pulse-soft">
            {error ? `ENGINE FAULT · ${error}` : "DIALING GAMMA + CLOB FEEDS…"}
          </div>
        </div>
      </div>
    </div>
  );
}

type Patch = Partial<{
  tf: number;
  threshold: number;
  autoTrade: boolean;
  tradeSize: number;
  mode: "paper" | "live";
  orderType: "FOK" | "FAK";
  fakSlippage: number;
}>;

export function Terminal() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [timeframe, setTimeframe] = useState<number>(300);
  const [connErr, setConnErr] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [executing, setExecuting] = useState<Direction | null>(null);
  const [closingId, setClosingId] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "err" } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toLogin = useCallback(() => {
    window.location.href = "/login";
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* noop */
    }
    toLogin();
  }, [toLogin]);

  const ws = usePolymarketWs(snap?.wsTokens ?? []);

  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(iv);
  }, []);

  const refresh = useCallback(
    async (force = false) => {
      try {
        const r = await fetch(`/api/tick${force ? "?force=1" : ""}`, { cache: "no-store" });
        if (r.status === 401) {
          toLogin();
          return;
        }
        if (!r.ok) throw new Error(`engine ${r.status}`);
        const j = (await r.json()) as Snapshot;
        setSnap(j);
        setConnErr(null);
      } catch (e) {
        setConnErr(e instanceof Error ? e.message : "offline");
      }
    },
    [toLogin]
  );

  useEffect(() => {
    refresh();
    const iv = setInterval(() => refresh(), 2000);
    return () => clearInterval(iv);
  }, [refresh]);

  const showToast = useCallback((msg: string, kind: "ok" | "err" = "ok") => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ msg, kind });
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);

  const execute = useCallback(
    async (dir: Direction) => {
      setExecuting(dir);
      try {
        const r = await fetch("/api/trades", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "open", direction: dir, timeframe }),
        });
        if (r.status === 401) return toLogin();
        const j = await r.json();
        if (!r.ok) showToast(j.error ?? "execution failed", "err");
        else showToast(`PAIR ${dir} OPENED · stake $${j.stakeTotal}`);
        await refresh(true);
      } catch {
        showToast("network error", "err");
      } finally {
        setExecuting(null);
      }
    },
    [refresh, showToast, toLogin, timeframe]
  );

  const close = useCallback(
    async (id: number) => {
      setClosingId(id);
      try {
        const r = await fetch("/api/trades", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "close", id }),
        });
        if (r.status === 401) return toLogin();
        const j = await r.json();
        if (!r.ok) showToast(j.error ?? "close failed", "err");
        else if (j.status === "closed") showToast(`POSITION #${id} CLOSED`);
        else showToast(`POSITION #${id} — SELL ORDERS PLACED ON POLYMARKET`);
        await refresh(true);
      } catch {
        showToast("network error", "err");
      } finally {
        setClosingId(null);
      }
    },
    [refresh, showToast, toLogin]
  );

  const saveSettings = useCallback(
    async (
      patch: Patch
    ): Promise<string | null> => {
      try {
        const r = await fetch("/api/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (r.status === 401) {
          toLogin();
          return "session expired";
        }
        const j = await r.json();
        if (!r.ok) {
          if (j.error === "WALLET_NOT_CONNECTED" || j.error === "LIVE_KEYS_MISSING") {
            return "Connect the Polymarket wallet in settings first";
          }
          if (j.error === "REGION_RESTRICTED") {
            const place = [j.country, j.region].filter(Boolean).join("-");
            return `Live orders are restricted by Polymarket${place ? ` in ${place}` : " from this server region"}`;
          }
          return j.message ?? j.error ?? "save failed";
        }
        // Update the settings in the correct timeframe slot
        setSnap((prev) => {
          if (!prev) return prev;
          const tf = (patch as any).tf ?? timeframe;
          return {
            ...prev,
            timeframes: {
              ...prev.timeframes,
              [tf]: { ...prev.timeframes[tf], settings: j as SettingsDto },
            },
          };
        });
        return null;
      } catch {
        return "network error";
      }
    },
    [toLogin]
  );

  // ---- merged quotes: WS (fast) layered over engine poll (authoritative) ----
  const quoteFor = useCallback(
    (tokenId: string | undefined, fallback?: Quote): Quote => {
      const w = tokenId ? ws.quotes[tokenId] : undefined;
      return { bid: w?.bid ?? fallback?.bid ?? null, ask: w?.ask ?? fallback?.ask ?? null };
    },
    [ws.quotes]
  );

  const tfSnap = snap?.timeframes[timeframe];

  const spreads = useMemo((): { A: DisplaySpread; B: DisplaySpread } | null => {
    if (!tfSnap) return null;
    const merge = (dir: Direction): DisplaySpread => {
      const s = tfSnap.spreads[dir];
      const legs = s.legs.map((l: any) => {
        const w = ws.quotes[l.tokenId];
        return { coin: l.coin, outcome: l.outcome, price: w?.ask ?? l.price };
      });
      const cost = legs.every((l: any) => l.price !== null)
        ? legs.reduce((acc: number, l: any) => acc + (l.price as number), 0)
        : null;
      return { direction: dir, cost, legs };
    };
    return { A: merge("A"), B: merge("B") };
  }, [tfSnap, ws.quotes]);

  if (!snap || !tfSnap || !spreads) return <BootScreen error={connErr} />;

  const secsLeft = Math.max(0, tfSnap.candle.end - Math.floor(now / 1000));
  const progress = 1 - secsLeft / timeframe;
  const openDirs = tfSnap.positions
    .filter((p) => p.status === "open" && p.candleStart === tfSnap.candle.start)
    .map((p) => p.direction as Direction);

  const btc = tfSnap.markets.BTC;
  const eth = tfSnap.markets.ETH;

  return (
    <div className="relative min-h-screen overflow-x-clip">
      {/* backdrop */}
      <div className="pointer-events-none fixed inset-0">
        <div className="stage-grid absolute inset-0" />
        <div className="stage-glow-mint absolute -left-40 -top-40 h-[560px] w-[560px]" />
        <div className="stage-glow-rose absolute -bottom-48 -right-40 h-[560px] w-[560px]" />
        <div className="stage-glow-blue absolute left-1/2 top-1/3 h-[700px] w-[700px] -translate-x-1/2" />
        <div className="noise absolute inset-0" />
        <div className="scanlines absolute inset-0" />
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-[1560px] flex-col gap-3 p-3 md:p-4">
        <Header 
          snap={snap} 
          timeframe={timeframe}
          wsStatus={ws.status} 
          now={now} 
          onOpenSettings={() => setSettingsOpen(true)} 
          onLogout={logout}
        />

        {connErr && (
          <div className="rise flex items-center gap-2 rounded-lg border border-rose/40 bg-rose/10 px-4 py-2 font-mono text-[10px] tracking-[0.18em] text-rose">
            <TriangleAlert className="h-3.5 w-3.5" />
            ENGINE LINK DEGRADED — {connErr.toUpperCase()} · SHOWING LAST GOOD FRAME
          </div>
        )}

        {!connErr && snap.stale && snap.feedError && (
          <div className="rise flex items-center gap-2 rounded-lg border border-amber/40 bg-amber/10 px-4 py-2 font-mono text-[10px] tracking-[0.18em] text-amber">
            <TriangleAlert className="h-3.5 w-3.5" />
            ENGINE STALE — {snap.feedError.toUpperCase()}
          </div>
        )}

        {/* Timeframe Selector */}
        <div className="rise flex items-center gap-2 rounded-lg border border-edge bg-white/[0.03] p-1 h-11">
          <button
            onClick={() => setTimeframe(300)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-md font-mono text-[11px] tracking-[0.2em] transition-all ${
              timeframe === 300
                ? "bg-mint/15 text-mint shadow-[0_0_12px_-3px_rgba(45,245,164,0.4)]"
                : "text-steel hover:text-ice hover:bg-white/[0.05]"
            }`}
          >
            <Clock className="h-3.5 w-3.5" /> 5 MIN DESK
          </button>
          <button
            onClick={() => setTimeframe(900)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-md font-mono text-[11px] tracking-[0.2em] transition-all ${
              timeframe === 900
                ? "bg-amber/15 text-amber shadow-[0_0_12px_-3px_rgba(245,192,68,0.4)]"
                : "text-steel hover:text-ice hover:bg-white/[0.05]"
            }`}
          >
            <Clock className="h-3.5 w-3.5" /> 15 MIN DESK
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
          {/* left rail */}
          <div className="flex flex-col gap-3 xl:col-span-3">
            <MarketCard
              coin="BTC"
              name="BITCOIN"
              slug={btc?.slug ?? null}
              accent={BTC_ACCENT}
              up={quoteFor(btc?.upTokenId, btc?.quotes.up)}
              down={quoteFor(btc?.downTokenId, btc?.quotes.down)}
            />
            <MarketCard
              coin="ETH"
              name="ETHEREUM"
              slug={eth?.slug ?? null}
              accent={ETH_ACCENT}
              up={quoteFor(eth?.upTokenId, eth?.quotes.up)}
              down={quoteFor(eth?.downTokenId, eth?.quotes.down)}
            />
            <StrategyCard
              settings={tfSnap.settings}
              onToggleAuto={async () => {
                const err = await saveSettings({ tf: timeframe, autoTrade: !tfSnap.settings.autoTrade });
                if (err) showToast(err, "err");
                else showToast(tfSnap.settings.autoTrade ? "AUTO-EXEC DISARMED" : "AUTO-EXEC ARMED");
              }}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          </div>

          {/* center stage */}
          <div className="flex flex-col gap-3 xl:col-span-6">
            <SpreadDeck
              spreadA={spreads.A}
              spreadB={spreads.B}
              threshold={tfSnap.settings.threshold}
              shares={tfSnap.settings.tradeSize}
              autoTrade={tfSnap.settings.autoTrade}
              secsLeft={secsLeft}
              stale={snap.stale}
              openDirections={openDirs}
              executing={executing}
              onExecute={execute}
            />
            <SpreadChart history={tfSnap.history} alerts={tfSnap.alerts} threshold={tfSnap.settings.threshold} />
          </div>

          {/* right rail */}
          <div className="flex flex-col gap-3 xl:col-span-3 xl:min-h-0">
            <AlertsFeed alerts={tfSnap.alerts} />
          </div>
        </div>

        <Positions positions={tfSnap.positions} stats={tfSnap.stats} closingId={closingId} onClose={close} />

        <TradeHistory />

        <footer className="flex flex-wrap items-center justify-between gap-2 px-1 pb-2 pt-1">
          <span className="micro-label !text-[8.5px]">
            crosshair desk · gamma-api + clob.polymarket.com · ws market channel
          </span>
          <span className="micro-label !text-[8.5px]">
            resolution via chainlink data streams · not financial advice
          </span>
        </footer>
      </div>

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={tfSnap.settings}
        onSave={(patch) => saveSettings({ ...patch, tf: timeframe })}
        onWalletChanged={() => refresh(true)}
      />

      {/* toast */}
      {toast && (
        <div
          className={`rise fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border px-4 py-2.5 font-mono text-[10.5px] tracking-[0.18em] backdrop-blur-md ${
            toast.kind === "ok"
              ? "border-mint/40 bg-mint/12 text-mint"
              : "border-rose/40 bg-rose/12 text-rose"
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
