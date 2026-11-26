"use client";

import { BellRing, Radar } from "lucide-react";
import type { AlertRow } from "@/lib/types";
import { fmtCents, hm, hms } from "@/lib/format";
import { OutcomeChip } from "./ui";

export function AlertsFeed({ alerts }: { alerts: AlertRow[] }) {
  return (
    <section className="panel corner-ticks rise flex min-h-0 flex-1 flex-col p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="micro-label flex items-center gap-1.5">
          <BellRing className="h-3 w-3 text-amber" />
          signal log
        </span>
        <span className="font-mono text-[9px] tracking-widest text-steel">
          {alerts.length} EVENT{alerts.length === 1 ? "" : "S"}
        </span>
      </div>

      <div className="-mr-1 flex min-h-[120px] flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
        {alerts.length === 0 && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-edge py-8 text-center">
            <Radar className="h-5 w-5 text-steel/60" />
            <p className="font-mono text-[9.5px] leading-relaxed tracking-[0.2em] text-steel/80">
              SCANNING BOOKS…
              <br />
              <span className="text-steel/50">
                alerts fire when a cross pair ≤ trigger
              </span>
            </p>
          </div>
        )}
        {alerts.map((al, i) => (
          <div
            key={al.id}
            className={`rise rounded-lg border px-3 py-2 ${
              i === 0
                ? al.acted
                  ? "border-amber/40 bg-amber/[0.07]"
                  : "border-mint/30 bg-mint/[0.06]"
                : "border-edge bg-white/[0.02]"
            }`}
            style={{ animationDelay: `${Math.min(i * 40, 200)}ms` }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {al.direction === "A" ? (
                  <>
                    <OutcomeChip coin="BTC" outcome="Up" price={al.btcPrice} />
                    <span className="font-mono text-[9px] text-steel">+</span>
                    <OutcomeChip coin="ETH" outcome="Down" price={al.ethPrice} />
                  </>
                ) : (
                  <>
                    <OutcomeChip coin="BTC" outcome="Down" price={al.btcPrice} />
                    <span className="font-mono text-[9px] text-steel">+</span>
                    <OutcomeChip coin="ETH" outcome="Up" price={al.ethPrice} />
                  </>
                )}
              </div>
              <span className="font-mono text-[13px] font-semibold tabular-nums text-ice">
                {fmtCents(al.combined)}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between font-mono text-[9px] tracking-widest text-steel">
              <span>
                {hms(al.tsMs)} · {al.timeframe / 60}M candle {hm(al.candleStart)}
              </span>
              {al.acted ? (
                <span className="rounded-sm border border-amber/40 bg-amber/10 px-1.5 py-px text-[8.5px] text-amber">
                  EXECUTED
                </span>
              ) : (
                <span className="rounded-sm border border-edge bg-white/[0.04] px-1.5 py-px text-[8.5px]">
                  LOGGED
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
