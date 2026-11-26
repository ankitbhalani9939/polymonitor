"use client";

import { Banknote, Loader2, X } from "lucide-react";
import type { PositionRow, TimeframeSnapshot } from "@/lib/types";
import { fmtCents, fmtDollar, fmtShares, fmtSignedDollar, hm, hms } from "@/lib/format";
import { OutcomeChip } from "./ui";

function StatChip({
  label,
  value,
  tone = "ice",
}: {
  label: string;
  value: string;
  tone?: "ice" | "mint" | "rose" | "amber";
}) {
  const color =
    tone === "mint" ? "text-mint" : tone === "rose" ? "text-rose" : tone === "amber" ? "text-amber" : "text-ice";
  return (
    <div className="rounded-lg border border-edge bg-white/[0.025] px-3 py-2">
      <div className="micro-label !text-[8.5px]">{label}</div>
      <div className={`mt-0.5 font-mono text-[15px] font-semibold tabular-nums ${color}`}>{value}</div>
    </div>
  );
}

export function Positions({
  positions,
  stats,
  closingId,
  onClose,
}: {
  positions: PositionRow[];
  stats: TimeframeSnapshot["stats"];
  closingId: number | null;
  onClose: (id: number) => void;
}) {
  const open = positions.filter((p) => p.status === "open");
  const history = positions.filter((p) => p.status !== "open");
  const wr = stats.wins + stats.losses > 0 ? (stats.wins / (stats.wins + stats.losses)) * 100 : null;

  return (
    <section className="panel corner-ticks rise p-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="micro-label flex items-center gap-1.5">
          <Banknote className="h-3 w-3 text-mint" />
          position book
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          <StatChip label="open" value={String(stats.openCount)} tone={stats.openCount ? "amber" : "ice"} />
          <StatChip
            label="realized p&l"
            value={fmtSignedDollar(stats.realizedPnl)}
            tone={stats.realizedPnl > 0 ? "mint" : stats.realizedPnl < 0 ? "rose" : "ice"}
          />
          <StatChip
            label="win rate"
            value={wr === null ? "—" : `${wr.toFixed(0)}%`}
            tone={wr !== null && wr >= 50 ? "mint" : "ice"}
          />
          <StatChip label="closed" value={String(stats.closedCount)} />
          <StatChip label="signals all-time" value={String(stats.signalsAll)} tone="amber" />
        </div>
      </div>

      {/* open positions */}
      {open.length > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {open.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-mint/25 bg-mint/[0.045] p-3 shadow-[inset_0_0_30px_-20px_rgba(45,245,164,0.5)]"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {p.legs.map((l) => (
                  <OutcomeChip key={l.coin + l.outcome} coin={l.coin} outcome={l.outcome} price={l.price} strong />
                ))}
                <span className="ml-1 rounded-sm border border-edge bg-white/[0.04] px-1.5 py-px font-mono text-[8.5px] tracking-widest text-steel">
                  {p.timeframe / 60}M · {p.mode.toUpperCase()} · {p.source.toUpperCase()}
                </span>
                <button
                  onClick={() => onClose(p.id)}
                  disabled={closingId === p.id}
                  className="ml-auto flex items-center gap-1 rounded-md border border-rose/35 bg-rose/10 px-2 py-1 font-mono text-[9px] tracking-[0.18em] text-rose transition-colors hover:bg-rose/20 disabled:opacity-40"
                >
                  {closingId === p.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
                  CLOSE
                </button>
              </div>
              <div className="mt-2.5 grid grid-cols-4 gap-2 font-mono text-[10.5px] tabular-nums">
                <div>
                  <div className="micro-label !text-[8px]">stake</div>
                  <div className="mt-0.5 text-ice">{fmtDollar(p.stakeTotal, 0)}</div>
                </div>
                <div>
                  <div className="micro-label !text-[8px]">shares × legs</div>
                  <div className="mt-0.5 text-ice">
                    {fmtShares(p.legs[0]?.shares)} sh
                    <span className="text-steel/60"> × {p.legs.length}</span>
                  </div>
                </div>
                <div>
                  <div className="micro-label !text-[8px]">mark now</div>
                  <div className="mt-0.5 text-steel">{p.mark === null ? "resolving…" : fmtDollar(p.mark)}</div>
                </div>
                <div className="text-right">
                  <div className="micro-label !text-[8px]">unrealized</div>
                  <div
                    className={`mt-0.5 text-[13px] font-semibold ${
                      p.unrealized === null
                        ? "text-steel"
                        : p.unrealized >= 0
                          ? "text-mint"
                          : "text-rose"
                    }`}
                  >
                    {p.unrealized === null ? "—" : fmtSignedDollar(p.unrealized)}
                  </div>
                </div>
              </div>
              <div className="mt-2 font-mono text-[8.5px] tracking-widest text-steel/70">
                opened {hms(p.createdTsMs)} · candle {hm(p.candleStart)}–{hm(p.candleEnd)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* history */}
      {history.length > 0 && (
        <div className="mt-4 flex flex-col divide-y divide-white/[0.045] overflow-hidden rounded-lg border border-edge">
          {history.map((p) => (
            <div
              key={p.id}
              title={p.note ?? undefined}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-white/[0.015] px-3 py-2 font-mono text-[10.5px] tabular-nums"
            >
              <span className="text-steel">{p.timeframe / 60}M</span>
              <span className="text-steel">{hm(p.candleStart)}</span>
              <span className="flex items-center gap-1">
                {p.legs.map((l) => (
                  <OutcomeChip key={l.coin + l.outcome} coin={l.coin} outcome={l.outcome} />
                ))}
              </span>
              <span className="text-steel">{fmtDollar(p.stakeTotal, 0)}</span>
              {p.payout !== null && (
                <span className="text-steel/80">→ {fmtDollar(p.payout)}</span>
              )}
              <span
                className={`ml-auto text-[12px] font-semibold ${
                  p.status === "error"
                    ? "text-amber"
                    : (p.pnl ?? 0) >= 0
                      ? "text-mint"
                      : "text-rose"
                }`}
              >
                {p.status === "error" ? "ERR" : fmtSignedDollar(p.pnl)}
              </span>
              <span className="text-[8.5px] tracking-widest text-steel/60">
                {p.status.toUpperCase()}
              </span>
            </div>
          ))}
        </div>
      )}

      {open.length === 0 && history.length === 0 && (
        <div className="mt-4 rounded-lg border border-dashed border-edge py-6 text-center font-mono text-[9.5px] tracking-[0.25em] text-steel/70">
          FLAT · NO POSITIONS ON THE BOOK
        </div>
      )}
    </section>
  );
}
