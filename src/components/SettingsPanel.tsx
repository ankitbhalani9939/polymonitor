"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Info, Lock, Minus, Plus, RotateCcw, Save, Sliders, X } from "lucide-react";
import type { SettingsDto } from "@/lib/types";
import { fmtCents, fmtDollar } from "@/lib/format";
import { WalletSection } from "./WalletSection";
import { ScheduleSection } from "./ScheduleSection";

type Patch = Partial<{
  tf: number;
  threshold: number;
  autoTrade: boolean;
  tradeSize: number;
  mode: "paper" | "live";
  orderType: "FOK" | "FAK";
  fakSlippage: number;
}>;

const SHARE_PRESETS = [25, 50, 100, 250, 500];

export function SettingsPanel({
  open,
  onClose,
  settings,
  onSave,
  onWalletChanged,
}: {
  open: boolean;
  onClose: () => void;
  settings: SettingsDto;
  onSave: (patch: Patch) => Promise<string | null>;
  onWalletChanged: () => void;
}) {
  const timeframe = settings.timeframe;
  const [threshold, setThreshold] = useState(settings.threshold);
  const [autoTrade, setAutoTrade] = useState(settings.autoTrade);
  const [tradeSize, setTradeSize] = useState(settings.tradeSize);
  const [mode, setMode] = useState<"paper" | "live">(settings.mode);
  const [orderType, setOrderType] = useState<"FOK" | "FAK">(settings.orderType);
  const [fakSlippage, setFakSlippage] = useState(settings.fakSlippage ?? 0.03);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Baseline = server values captured when the panel opened. Live engine polls
  // refresh `settings` every ~2s; syncing off that would wipe the draft mid-edit,
  // so we only re-seed on the closed→open transition.
  const [baseline, setBaseline] = useState<SettingsDto>(settings);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setThreshold(settings.threshold);
      setAutoTrade(settings.autoTrade);
      setTradeSize(settings.tradeSize);
      setMode(settings.mode);
      setOrderType(settings.orderType);
      setFakSlippage(settings.fakSlippage ?? 0.03);
      setBaseline(settings);
      setError(null);
      setSavedFlash(false);
    }
    wasOpen.current = open;
  }, [open, settings]);

  // Esc to close
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;

  const dirty =
    threshold !== baseline.threshold ||
    autoTrade !== baseline.autoTrade ||
    tradeSize !== baseline.tradeSize ||
    mode !== baseline.mode ||
    orderType !== baseline.orderType ||
    fakSlippage !== (baseline.fakSlippage ?? 0.03);

  const apply = async () => {
    setSaving(true);
    setError(null);
    const err = await onSave({ threshold, autoTrade, tradeSize, mode, orderType, fakSlippage });
    setSaving(false);
    if (err) {
      setError(err);
      return;
    }
    // committed values become the new baseline so the panel stays settled
    setBaseline({ ...baseline, threshold, autoTrade, tradeSize, mode, orderType, fakSlippage });
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1600);
  };

  const revert = () => {
    setThreshold(baseline.threshold);
    setAutoTrade(baseline.autoTrade);
    setTradeSize(baseline.tradeSize);
    setMode(baseline.mode);
    setOrderType(baseline.orderType);
    setFakSlippage(baseline.fakSlippage ?? 0.03);
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink/95 backdrop-blur-md">
      {/* backdrop texture */}
      <div className="pointer-events-none absolute inset-0">
        <div className="stage-grid absolute inset-0" />
        <div className="stage-glow-mint absolute -left-40 -top-40 h-[520px] w-[520px]" />
        <div className="stage-glow-rose absolute -bottom-48 -right-40 h-[520px] w-[520px]" />
        <div className="scanlines absolute inset-0" />
      </div>

      {/* header */}
      <header className="relative z-10 flex shrink-0 items-center gap-3 border-b border-edge px-5 py-4 md:px-8">
        <Sliders className="h-4 w-4 text-mint" />
        <div className="leading-none">
          <div className="text-[14px] font-bold tracking-[0.3em] text-ice">STRATEGY CONSOLE</div>
          <div className="micro-label mt-1.5">crosshair · configuration &amp; execution</div>
        </div>
        {dirty && (
          <span className="ml-3 hidden items-center gap-1.5 rounded-md border border-amber/40 bg-amber/10 px-2 py-1 font-mono text-[9px] tracking-[0.18em] text-amber sm:inline-flex">
            <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-amber" />
            UNSAVED CHANGES
          </span>
        )}
        <button
          onClick={onClose}
          className="ml-auto flex items-center gap-2 rounded-lg border border-edge bg-white/[0.03] px-3 py-2 font-mono text-[10px] tracking-[0.18em] text-steel transition-colors hover:border-rose/40 hover:text-rose"
        >
          <X className="h-4 w-4" />
          <span className="hidden sm:inline">CLOSE · ESC</span>
        </button>
      </header>

      {/* scrollable body */}
      <div className="relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto grid w-full max-w-[1180px] grid-cols-1 gap-4 p-5 md:p-8 lg:grid-cols-2 xl:grid-cols-3">
          {/* threshold */}
          <div className="panel corner-ticks p-5">
            <div className="flex items-baseline justify-between">
              <span className="micro-label">spread trigger</span>
              <span className="font-mono text-[34px] font-semibold leading-none tabular-nums text-amber">
                {fmtCents(threshold)}
              </span>
            </div>
            <input
              type="range"
              min={0.8}
              max={0.98}
              step={0.005}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="threshold-range mt-4"
            />
            <div className="mt-2 flex justify-between font-mono text-[9px] tracking-widest text-steel">
              <span>80¢ LOOSE</span>
              <span>98¢ TIGHT</span>
            </div>
            <div className="mt-3 grid grid-cols-5 gap-1.5">
              {[0.85, 0.88, 0.9, 0.92, 0.95].map((v) => (
                <button
                  key={v}
                  onClick={() => setThreshold(v)}
                  className={`h-7 rounded-md border font-mono text-[9px] tracking-wider transition-all ${
                    Math.abs(threshold - v) < 0.0001
                      ? "border-amber/60 bg-amber/15 text-amber"
                      : "border-edge bg-white/[0.02] text-steel hover:text-ice"
                  }`}
                >
                  {(v * 100).toFixed(0)}¢
                </button>
              ))}
            </div>
            <p className="mt-3 font-mono text-[10px] leading-relaxed text-steel">
              Fires when <span className="text-mint">BTC↑ + ETH↓</span> or{" "}
              <span className="text-rose">BTC↓ + ETH↑</span> combined ask ≤ trigger, same candle.
            </p>
          </div>

          {/* size */}
          <div className="panel corner-ticks p-5">
            <div className="flex items-baseline justify-between">
              <span className="micro-label">shares per leg</span>
              <span className="font-mono text-[34px] font-semibold leading-none tabular-nums text-ice">
                {tradeSize}
                <span className="ml-1 text-[12px] text-steel">SH</span>
              </span>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                onClick={() => setTradeSize((s) => Math.max(1, s - 25))}
                className="rounded-md border border-edge p-2 text-steel transition-colors hover:border-ice/30 hover:text-ice"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <input
                type="number"
                min={1}
                max={10000}
                value={tradeSize}
                onChange={(e) => {
                  const v = Math.round(Number(e.target.value));
                  if (Number.isFinite(v)) setTradeSize(Math.min(Math.max(v, 1), 10000));
                }}
                className="min-w-0 flex-1 rounded-lg border border-edge bg-black/40 px-3 py-2 text-center font-mono text-[18px] font-semibold tabular-nums text-ice outline-none transition-all focus:border-mint/50"
              />
              <button
                onClick={() => setTradeSize((s) => Math.min(10000, s + 25))}
                className="rounded-md border border-edge p-2 text-steel transition-colors hover:border-ice/30 hover:text-ice"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-5 gap-1.5">
              {SHARE_PRESETS.map((v) => (
                <button
                  key={v}
                  onClick={() => setTradeSize(v)}
                  className={`h-7 rounded-md border font-mono text-[9px] tracking-wider transition-all ${
                    tradeSize === v
                      ? "border-mint/50 bg-mint/15 text-mint"
                      : "border-edge bg-white/[0.02] text-steel hover:text-ice"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
            <p className="mt-3 font-mono text-[10px] leading-relaxed text-steel">
              Both legs buy <span className="text-ice">{tradeSize}</span> shares · pair cost ≈{" "}
              <span className="text-ice">{fmtDollar(tradeSize * threshold, 0)}</span> at{" "}
              {fmtCents(threshold, 0)} · max payout{" "}
              <span className="text-mint">{fmtDollar(tradeSize, 0)}</span>.
            </p>
          </div>

          {/* auto-exec */}
          <div className="panel corner-ticks flex flex-col p-5">
            <span className="micro-label">auto-execute</span>
            <button
              className="mt-4 flex items-center justify-between rounded-xl border border-edge bg-white/[0.02] px-4 py-3.5 transition-colors hover:border-mint/30"
              onClick={() => setAutoTrade((v) => !v)}
            >
              <span
                className={`font-mono text-[12px] tracking-[0.2em] ${
                  autoTrade ? "text-mint" : "text-steel"
                }`}
              >
                {autoTrade ? "ARMED" : "DISARMED"}
              </span>
              <span className="switch" data-on={autoTrade} />
            </button>
            <p className="mt-3 font-mono text-[10px] leading-relaxed text-steel">
              Enters the pair instantly when the trigger crosses. Max one position per candle per
              direction. Skips the final 12s of a candle and ignores dead-book quotes.
            </p>
            <div className="mt-auto rounded-lg border border-edge bg-black/30 px-3 py-2.5 font-mono text-[9px] leading-relaxed tracking-wider text-steel">
              RISK / CANDLE ≤{" "}
              <span className="text-ice">{fmtDollar(tradeSize * threshold * 2, 0)}</span> (BOTH
              PAIRS)
            </div>
          </div>

          {/* order type */}
          <div className="panel corner-ticks flex flex-col p-5">
            <span className="micro-label">order fill mode</span>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                onClick={() => setOrderType("FOK")}
                className={`flex flex-col items-center gap-1 rounded-lg border py-3 font-mono text-[11px] tracking-[0.2em] transition-all ${
                  orderType === "FOK"
                    ? "border-mint/50 bg-mint/15 text-mint"
                    : "border-edge bg-white/[0.02] text-steel hover:text-ice"
                }`}
              >
                <span className="text-[13px] font-bold">LIMIT</span>
                <span className="text-[8px] tracking-[0.15em] opacity-80">GOOD TILL CANCELLED</span>
              </button>
              <button
                onClick={() => setOrderType("FAK")}
                className={`flex flex-col items-center gap-1 rounded-lg border py-3 font-mono text-[11px] tracking-[0.2em] transition-all ${
                  orderType === "FAK"
                    ? "border-amber/50 bg-amber/15 text-amber"
                    : "border-edge bg-white/[0.02] text-steel hover:text-ice"
                }`}
              >
                <span className="text-[13px] font-bold">FAK</span>
                <span className="text-[8px] tracking-[0.15em] opacity-80">FILL AND KILL</span>
              </button>
            </div>
            <div className="mt-3 rounded-lg border border-edge bg-black/30 px-3 py-2.5 font-mono text-[9px] leading-relaxed tracking-wider text-steel">
              {orderType === "FOK" ? (
                <>
                  <span className="text-mint">LIMIT (GTC) — RESTING PAIR.</span> Places both legs
                  into the order book at exact limit prices. If the book moves, your orders
                  <span className="text-ice"> wait on the book</span> to be filled. Best for pair
                  trading because it does not race the matching engine.
                </>
              ) : (
                <>
                  <span className="text-amber">FAK — AGGRESSIVE MARKET.</span> Each leg posts as
                  fill-and-kill. <span className="text-rose">Partial fills are accepted</span> — you
                  may end up with only one leg if the other side has no liquidity. Use when
                  immediacy is more important than completing the pair.
                </>
              )}
            </div>

            {orderType === "FAK" && (
              <div className="mt-4 flex items-center justify-between border-t border-edge pt-4">
                <div>
                  <div className="micro-label !text-[8.5px]">FAK max price cap</div>
                  <div className="mt-1 font-mono text-[9px] tracking-wider text-steel/80">
                    per-leg execution ceiling
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[14px] font-semibold text-amber">
                    ask + {Math.round(fakSlippage * 100)}¢
                  </span>
                  <input
                    type="range"
                    min={0.01}
                    max={0.15}
                    step={0.01}
                    value={fakSlippage}
                    onChange={(e) => setFakSlippage(Number(e.target.value))}
                    className="w-24 accent-amber"
                  />
                </div>
              </div>
            )}
          </div>

          {/* schedule slots */}
          <ScheduleSection
            timeframe={timeframe}
            autoTrade={autoTrade}
            onChanged={onWalletChanged}
          />

          {/* wallet */}
          <div className="lg:col-span-2 xl:col-span-1">
            <WalletSection onChanged={onWalletChanged} timeframe={timeframe} />
          </div>

          {/* mode */}
          <div className="panel corner-ticks p-5">
            <span className="micro-label">execution mode</span>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                onClick={() => setMode("paper")}
                className={`h-10 rounded-lg border font-mono text-[11px] tracking-[0.2em] transition-all ${
                  mode === "paper"
                    ? "border-mint/50 bg-mint/15 text-mint"
                    : "border-edge bg-white/[0.02] text-steel hover:text-ice"
                }`}
              >
                PAPER
              </button>
              <button
                onClick={() => settings.liveConfigured && setMode("live")}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-lg border font-mono text-[11px] tracking-[0.2em] transition-all ${
                  mode === "live"
                    ? "border-amber/60 bg-amber/15 text-amber"
                    : settings.liveConfigured
                      ? "border-edge bg-white/[0.02] text-steel hover:text-ice"
                      : "cursor-not-allowed border-edge bg-white/[0.01] text-steel/40"
                }`}
              >
                {!settings.liveConfigured && <Lock className="h-3 w-3" />}
                LIVE
              </button>
            </div>
            <p className="mt-3 font-mono text-[9.5px] leading-relaxed text-steel/85">
              {settings.liveConfigured ? (
                mode === "live" ? (
                  <span className="text-amber">
                    ⚠ REAL FOK MARKET ORDERS WILL BE SIGNED &amp; POSTED TO THE CLOB FROM THE
                    CONNECTED WALLET.
                  </span>
                ) : (
                  "Wallet connected — flip to LIVE to route real orders."
                )
              ) : (
                "Live locked. Connect your Polymarket wallet to enable real orders."
              )}
            </p>
          </div>

          {/* notes */}
          <div className="panel corner-ticks p-5">
            <span className="micro-label flex items-center gap-1.5">
              <Info className="h-3 w-3" /> desk notes
            </span>
            <ul className="mt-3 flex flex-col gap-1.5 font-mono text-[9.5px] leading-relaxed text-steel">
              <li>· Markets: btc-updown-5m &amp; eth-updown-5m, same 5-minute candle.</li>
              <li>· Equal shares on both legs — pair stake = shares × combined price.</li>
              <li>· Prices: live best-ask from the CLOB (cost to buy).</li>
              <li>· Resolution: Chainlink BTC/USD &amp; ETH/USD streams; ties resolve UP.</li>
              <li>· Book edge: pair prices near 100¢; sub-trigger entries capture dislocation.</li>
              <li>· Max loss per pair = both legs (divergent candle).</li>
              <li>· Live: each leg routes as an FOK market buy of ≈ shares × ask ($).</li>
              <li>· LIVE is enabled only when Polymarket’s official geoblock check permits orders from this server region.</li>
            </ul>
          </div>
        </div>
      </div>

      {/* sticky action bar */}
      <footer className="relative z-10 shrink-0 border-t border-edge bg-black/50 px-5 py-4 md:px-8">
        <div className="mx-auto flex w-full max-w-[1180px] items-center gap-3">
          <div className="hidden min-w-0 flex-1 font-mono text-[9px] leading-relaxed tracking-wider text-steel sm:block">
            TRIGGER <span className="text-amber">{fmtCents(threshold, 0)}</span> · SIZE{" "}
            <span className="text-ice">{tradeSize} SH</span> · AUTO{" "}
            <span className={autoTrade ? "text-mint" : "text-steel"}>
              {autoTrade ? "ON" : "OFF"}
            </span>{" "}
            · FILL{" "}
            <span className={orderType === "FOK" ? "text-mint" : "text-amber"}>
              {orderType === "FOK" ? "LIMIT" : "FAK"}
            </span>{" "}
            · MODE{" "}
            <span className={mode === "live" ? "text-amber" : "text-mint"}>
              {mode.toUpperCase()}
            </span>
          </div>

          {error && (
            <span className="font-mono text-[9.5px] leading-tight text-rose">{error}</span>
          )}

          {dirty && (
            <button
              onClick={revert}
              className="flex h-11 items-center gap-2 rounded-lg border border-edge bg-white/[0.03] px-4 font-mono text-[10px] tracking-[0.2em] text-steel transition-colors hover:text-ice"
            >
              <RotateCcw className="h-3.5 w-3.5" /> REVERT
            </button>
          )}

          <button
            onClick={apply}
            disabled={!dirty || saving}
            className={`flex h-11 min-w-[200px] items-center justify-center gap-2 rounded-lg border font-mono text-[11px] font-semibold tracking-[0.22em] transition-all ${
              savedFlash
                ? "border-mint/60 bg-mint/25 text-mint"
                : "border-mint/50 bg-mint/15 text-mint hover:bg-mint/25 hover:shadow-[0_0_28px_-6px_rgba(45,245,164,0.7)]"
            } disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:shadow-none`}
          >
            {savedFlash ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {saving ? "APPLYING…" : savedFlash ? "SAVED ✓" : "APPLY STRATEGY"}
          </button>
        </div>
      </footer>
    </div>
  );
}
