"use client";

import { TrendingDown, TrendingUp } from "lucide-react";
import type { Quote } from "@/lib/types";
import { fmtCents } from "@/lib/format";
import { CoinGlyph, useFlash } from "./ui";

function OutcomeBlock({
  outcome,
  quote,
}: {
  outcome: "Up" | "Down";
  quote: Quote;
}) {
  const up = outcome === "Up";
  const flash = useFlash(quote.ask);
  const color = up ? "text-mint" : "text-rose";
  const Icon = up ? TrendingUp : TrendingDown;

  return (
    <div
      className={`relative flex-1 rounded-xl border p-3 ${
        up ? "border-mint/15 bg-mint/[0.045]" : "border-rose/15 bg-rose/[0.045]"
      }`}
    >
      <div className="flex items-center justify-between">
        <span className={`flex items-center gap-1 font-mono text-[10px] tracking-[0.2em] ${color}`}>
          <Icon className="h-3.5 w-3.5" strokeWidth={2.4} />
          {up ? "UP" : "DOWN"}
        </span>
        <span className="font-mono text-[9px] tracking-widest text-steel/70">
          BID {quote.bid === null ? "—" : fmtCents(quote.bid, 1)}
        </span>
      </div>
      <div
        className={`mt-1.5 font-mono text-[26px] font-semibold tabular-nums leading-none ${color} ${
          flash === "up" ? "flash-up" : flash === "down" ? "flash-down" : ""
        }`}
      >
        {quote.ask === null ? "—.--" : (quote.ask * 100).toFixed(2)}
        <span className="ml-0.5 text-[13px] opacity-70">¢</span>
      </div>
      <div className="micro-label mt-1 !text-[8.5px]">ask / cost to buy</div>
    </div>
  );
}

export function MarketCard({
  coin,
  name,
  slug,
  up,
  down,
  accent,
}: {
  coin: "BTC" | "ETH";
  name: string;
  slug: string | null;
  up: Quote;
  down: Quote;
  accent: string;
}) {
  const overround =
    up.ask !== null && down.ask !== null ? up.ask + down.ask : null;

  return (
    <section className="panel corner-ticks rise p-4">
      <div className="mb-3 flex items-center gap-2.5">
        <span
          className="grid h-8 w-8 place-items-center rounded-lg border"
          style={{ color: accent, borderColor: `${accent}33`, background: `${accent}0f` }}
        >
          <CoinGlyph coin={coin} className="h-[18px] w-[18px]" />
        </span>
        <div className="leading-tight">
          <div className="text-[13px] font-bold tracking-[0.18em]">{name}</div>
          <div className="micro-label mt-0.5 !text-[8.5px]">
            up/down · 5m · {slug ? slug.split("-").pop() : "no market"}
          </div>
        </div>
        {overround !== null && (
          <div className="ml-auto text-right">
            <div className="micro-label !text-[8.5px]">book overround</div>
            <div
              className={`font-mono text-[11px] tabular-nums ${
                overround > 1.02 ? "text-amber" : "text-steel"
              }`}
            >
              {fmtCents(overround, 1)}
            </div>
          </div>
        )}
      </div>
      <div className="flex gap-2.5">
        <OutcomeBlock outcome="Up" quote={up} />
        <OutcomeBlock outcome="Down" quote={down} />
      </div>
    </section>
  );
}
