"use client";

import { Crosshair, LogOut, Settings2, Zap } from "lucide-react";
import type { Snapshot } from "@/lib/types";
import type { WsStatus } from "@/hooks/usePolymarketWs";
import { StatusDot } from "./ui";

export function Header({
  snap,
  timeframe,
  wsStatus,
  now,
  onOpenSettings,
  onLogout,
}: {
  snap: Snapshot;
  timeframe: number;
  wsStatus: WsStatus;
  now: number;
  onOpenSettings: () => void;
  onLogout: () => void;
}) {
  const tfSnap = snap.timeframes[timeframe];
  const secsLeft = Math.max(0, (tfSnap?.candle.end ?? 0) - Math.floor(now / 1000));
  const clockDiff = Math.abs(snap.serverNow - now);
  const drift = clockDiff > 5000;
  const progress = 1 - secsLeft / timeframe;
  const clock = new Date(now);
  const p = (n: number) => String(n).padStart(2, "0");
  const trackClass = secsLeft <= 20 ? "danger" : secsLeft <= 60 ? "warn" : "";

  return (
    <header className="panel corner-ticks rise relative z-10 flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-3.5">
      {/* brand */}
      <div className="flex items-center gap-3">
        <div className="relative grid h-9 w-9 place-items-center">
          <Crosshair className="spin-slow absolute h-9 w-9 text-mint/70" strokeWidth={1} />
          <span className="h-1.5 w-1.5 rounded-full bg-mint shadow-[0_0_10px_2px_rgba(45,245,164,0.8)]" />
        </div>
        <div className="leading-none">
          <div className="text-[17px] font-bold tracking-[0.28em] text-ice">
            CROSS<span className="text-mint">HAIR</span>
          </div>
          <div className="micro-label mt-1.5">Polymarket · {timeframe / 60}m spread desk</div>
        </div>
      </div>

      {/* candle countdown */}
      <div className="mx-auto flex min-w-[260px] flex-1 flex-col gap-1.5 sm:max-w-md">
        <div className="flex items-baseline justify-between">
          <span className="micro-label">
            candle window · {tfSnap?.candle.label ?? "—"}
          </span>
          <span className="font-mono text-[13px] tabular-nums text-ice/90">
            T-{p(Math.floor(secsLeft / 60))}:{p(secsLeft % 60)}
            <span className="ml-1 text-[10px] text-steel">to close</span>
          </span>
        </div>
        <div className="relative h-[5px] overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className={`countdown-track absolute inset-y-0 left-0 rounded-full transition-[width] duration-300 ease-linear ${trackClass}`}
            style={{ width: `${(progress * 100).toFixed(1)}%` }}
          />
        </div>
      </div>

      {/* status cluster */}
      <div className="ml-auto flex items-center gap-5">
        <div className="hidden flex-col items-end gap-1 md:flex">
          {/* Background runner status */}
          <div className="flex items-center gap-1.5">
            <StatusDot ok={snap.backgroundRunning} warn={!snap.backgroundRunning} />
            <span className={`micro-label ${snap.backgroundRunning ? "" : "text-amber"}`}>
              {snap.backgroundRunning ? "bg runner active" : "bg runner off"}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <StatusDot ok={wsStatus === "open"} warn={wsStatus === "closed" || wsStatus === "idle"} />
            <span className="micro-label">
              clob feed {wsStatus === "open" ? "live" : wsStatus === "idle" ? "waiting" : "retry"}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <StatusDot ok={!snap.stale} warn={snap.stale || drift} />
            <span className={`micro-label ${drift ? "text-amber" : ""}`}>
              engine {snap.stale ? "stale" : drift ? "clock drift" : "ticking"}
            </span>
          </div>
        </div>

        <div className="font-mono text-[13px] tabular-nums text-steel">
          {p(clock.getUTCHours())}:{p(clock.getUTCMinutes())}
          <span className="text-ice/80">:{p(clock.getUTCSeconds())}</span>
          <span className="ml-1 text-[9px] tracking-[0.2em] text-steel/70">UTC</span>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[10px] tracking-[0.18em] ${
            snap.timeframes[timeframe]?.settings?.mode === "live"
              ? "border-amber/40 bg-amber/10 text-amber"
              : "border-mint/30 bg-mint/10 text-mint"
          }`}
        >
          <Zap className="h-3 w-3" />
          {snap.timeframes[timeframe]?.settings?.mode === "live" ? "LIVE" : "PAPER"}
        </span>

        <button
          onClick={onOpenSettings}
          className="group rounded-lg border border-edge bg-white/[0.03] p-2 transition-colors hover:border-mint/40 hover:bg-mint/10"
          aria-label="Open strategy settings"
        >
          <Settings2 className="h-4 w-4 text-steel transition-colors group-hover:text-mint" />
        </button>

        <button
          onClick={onLogout}
          className="group rounded-lg border border-edge bg-white/[0.03] p-2 transition-colors hover:border-rose/40 hover:bg-rose/10"
          aria-label="Log out"
          title="Log out"
        >
          <LogOut className="h-4 w-4 text-steel transition-colors group-hover:text-rose" />
        </button>
      </div>
    </header>
  );
}
