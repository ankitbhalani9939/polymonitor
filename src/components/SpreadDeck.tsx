"use client";

import { Loader2, MousePointerClick, Scan } from "lucide-react";
import { fmtCents, fmtDollar } from "@/lib/format";
import type { Direction } from "@/lib/types";
import { OutcomeChip, useFlash } from "./ui";

export interface DisplaySpread {
  direction: Direction;
  cost: number | null;
  legs: { coin: "BTC" | "ETH"; outcome: "Up" | "Down"; price: number | null }[];
}

const GAUGE_MIN = 0.8;
const GAUGE_MAX = 1.0;

function SpreadPanel({
  spread,
  title,
  threshold,
  shares,
  autoTrade,
  secsLeft,
  stale,
  hasOpen,
  executing,
  onExecute,
}: {
  spread: DisplaySpread;
  title: string;
  threshold: number;
  shares: number;
  autoTrade: boolean;
  secsLeft: number;
  stale: boolean;
  hasOpen: boolean;
  executing: boolean;
  onExecute: (d: Direction) => void;
}) {
  const flash = useFlash(spread.cost);
  const signal = spread.cost !== null && spread.cost <= threshold;
  const tooLate = secsLeft < 12;
  const dist = spread.cost === null ? null : spread.cost - threshold;

  const needlePos =
    spread.cost === null
      ? null
      : Math.min(Math.max((spread.cost - GAUGE_MIN) / (GAUGE_MAX - GAUGE_MIN), 0), 1);
  const thresholdPos = (threshold - GAUGE_MIN) / (GAUGE_MAX - GAUGE_MIN);

  const disabled =
    stale || spread.cost === null || hasOpen || tooLate || executing;

  return (
    <div
      className={`panel corner-ticks relative flex-1 overflow-hidden p-5 transition-colors duration-500 ${
        signal ? "panel-signal" : ""
      }`}
    >
      {signal && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px overflow-hidden">
          <div className="shimmer-line h-full w-1/2" />
        </div>
      )}

      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="micro-label">{title}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {spread.legs.map((l) => (
              <OutcomeChip key={l.coin + l.outcome} coin={l.coin} outcome={l.outcome} price={l.price} />
            ))}
          </div>
        </div>
        <div
          className={`flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[9px] tracking-[0.18em] ${
            signal
              ? "border-mint/50 bg-mint/15 text-mint"
              : "border-white/10 bg-white/[0.03] text-steel"
          }`}
        >
          {signal ? (
            <>
              <span className="h-1.5 w-1.5 animate-ping rounded-full bg-mint" />
              SIGNAL LIVE
            </>
          ) : (
            <>
              <Scan className="h-3 w-3" />
              SCANNING
            </>
          )}
        </div>
      </div>

      {/* giant cost readout */}
      <div className="mt-4 flex items-end justify-between gap-4">
        <div
          className={`font-mono text-[54px] font-semibold leading-none tabular-nums tracking-tight ${
            signal ? "text-mint drop-shadow-[0_0_18px_rgba(45,245,164,0.45)]" : "text-ice"
          } ${flash === "up" ? "flash-up" : flash === "down" ? "flash-down" : ""}`}
        >
          {spread.cost === null ? (
            <span className="text-steel/60">——.——</span>
          ) : (
            <>
              {(spread.cost * 100).toFixed(2)}
              <span className="text-[22px] text-steel">¢</span>
            </>
          )}
        </div>
        <div className="text-right">
          <div className="micro-label !text-[8.5px]">vs {fmtCents(threshold, 0)} trigger</div>
          <div
            className={`font-mono text-[15px] tabular-nums ${
              signal ? "text-mint" : "text-rose/90"
            }`}
          >
            {dist === null ? "—" : `${dist > 0 ? "+" : ""}${(dist * 100).toFixed(2)}¢`}
          </div>
          <div className="micro-label mt-1 !text-[8.5px]">
            {signal ? "inside band" : "outside band"}
          </div>
        </div>
      </div>

      {/* gauge */}
      <div className="mt-5">
        <div className="relative h-[26px]">
          {/* track zones */}
          <div className="absolute inset-x-0 top-[10px] h-[6px] overflow-hidden rounded-full bg-white/[0.05]">
            <div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-mint/25 to-mint/45"
              style={{ width: `${thresholdPos * 100}%` }}
            />
          </div>
          {/* threshold marker */}
          <div
            className="absolute top-[6px] h-[14px] w-px bg-amber"
            style={{ left: `${thresholdPos * 100}%` }}
          >
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 font-mono text-[8.5px] tracking-widest text-amber">
              {fmtCents(threshold, 0)}
            </span>
          </div>
          {/* needle */}
          {needlePos !== null && (
            <div
              className="absolute top-[4px] h-[18px] w-[3px] rounded-full transition-all duration-300 ease-out"
              style={{
                left: `calc(${needlePos * 100}% - 1px)`,
                background: signal ? "var(--color-mint)" : "var(--color-ice)",
                boxShadow: signal
                  ? "0 0 12px rgba(45,245,164,0.9)"
                  : "0 0 8px rgba(220,235,245,0.5)",
              }}
            />
          )}
          {/* scale labels */}
          <div className="absolute -bottom-3.5 left-0 font-mono text-[8.5px] text-steel/60">80¢</div>
          <div className="absolute -bottom-3.5 right-0 font-mono text-[8.5px] text-steel/60">$1.00</div>
        </div>
      </div>

      {/* action row */}
      <div className="mt-6 flex items-center gap-3">
        {hasOpen ? (
          <div className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-mint/30 bg-mint/10 font-mono text-[11px] tracking-[0.18em] text-mint">
            <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-mint" />
            POSITION OPEN · {spread.direction === "A" ? "PAIR A" : "PAIR B"}
          </div>
        ) : (
          <button
            onClick={() => onExecute(spread.direction)}
            disabled={disabled}
            className={`group flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border font-mono text-[11px] tracking-[0.18em] transition-all ${
              signal
                ? "border-mint/60 bg-mint/15 text-mint hover:bg-mint/25 hover:shadow-[0_0_24px_-4px_rgba(45,245,164,0.6)]"
                : "border-edge bg-white/[0.03] text-ice/80 hover:border-ice/30"
            } disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:shadow-none`}
          >
            {executing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <MousePointerClick className="h-3.5 w-3.5" />
            )}
            {executing
              ? "ROUTING…"
              : `EXECUTE PAIR · ${shares} SH${
                  spread.cost !== null ? ` ≈ ${fmtDollar(spread.cost * shares, 0)}` : ""
                }`}
          </button>
        )}
        <div className="text-right font-mono text-[9px] leading-relaxed tracking-widest text-steel">
          {autoTrade ? (
            <span className="text-mint">AUTO-EXEC ARMED</span>
          ) : (
            <span>AUTO-EXEC OFF</span>
          )}
          <br />
          <span>{shares} sh / leg</span>
          <br />
          {tooLate ? <span className="text-amber">CANDLE CLOSING</span> : <span>T-{secsLeft}s</span>}
        </div>
      </div>
    </div>
  );
}

export function SpreadDeck(props: {
  spreadA: DisplaySpread;
  spreadB: DisplaySpread;
  threshold: number;
  shares: number;
  autoTrade: boolean;
  secsLeft: number;
  stale: boolean;
  openDirections: Direction[];
  executing: Direction | null;
  onExecute: (d: Direction) => void;
}) {
  return (
    <section className="flex flex-col gap-3 lg:flex-row">
      <SpreadPanel
        spread={props.spreadA}
        title="PAIR A · long BTC-up + long ETH-down"
        threshold={props.threshold}
        shares={props.shares}
        autoTrade={props.autoTrade}
        secsLeft={props.secsLeft}
        stale={props.stale}
        hasOpen={props.openDirections.includes("A")}
        executing={props.executing === "A"}
        onExecute={props.onExecute}
      />
      <SpreadPanel
        spread={props.spreadB}
        title="PAIR B · long BTC-down + long ETH-up"
        threshold={props.threshold}
        shares={props.shares}
        autoTrade={props.autoTrade}
        secsLeft={props.secsLeft}
        stale={props.stale}
        hasOpen={props.openDirections.includes("B")}
        executing={props.executing === "B"}
        onExecute={props.onExecute}
      />
    </section>
  );
}
