"use client";

import { ArrowRight, Boxes } from "lucide-react";
import type { SettingsDto } from "@/lib/types";
import { fmtCents } from "@/lib/format";

export function StrategyCard({
  settings,
  onToggleAuto,
  onOpenSettings,
}: {
  settings: SettingsDto;
  onToggleAuto: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <section className="panel corner-ticks rise p-4">
      <div className="flex items-center justify-between">
        <span className="micro-label flex items-center gap-1.5">
          <Boxes className="h-3 w-3 text-mint" />
          strategy
        </span>
        <button
          onClick={onOpenSettings}
          className="flex items-center gap-1 font-mono text-[9px] tracking-[0.18em] text-steel transition-colors hover:text-mint"
        >
          TUNE <ArrowRight className="h-3 w-3" />
        </button>
      </div>

      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <div className="micro-label !text-[8.5px]">trigger</div>
          <div className="font-mono text-[34px] font-semibold leading-none tabular-nums text-amber">
            {fmtCents(settings.threshold)}
          </div>
        </div>
        <div className="text-right">
          <div className="micro-label !text-[8.5px]">shares / leg</div>
          <div className="font-mono text-[16px] tabular-nums text-ice">
            {settings.tradeSize}
            <span className="ml-0.5 text-[10px] text-steel">SH</span>
          </div>
        </div>
      </div>

      <div className="mt-3 rounded-lg border border-edge bg-white/[0.02] px-3 py-2 font-mono text-[9.5px] leading-relaxed tracking-wider text-steel">
        <span className="text-mint">BTC↑ + ETH↓</span> ≤ {fmtCents(settings.threshold, 0)} &nbsp;OR&nbsp;{" "}
        <span className="text-rose">BTC↓ + ETH↑</span> ≤ {fmtCents(settings.threshold, 0)}
        <div className="mt-1 text-steel/60">
          {settings.tradeSize} sh each leg · stake = shares × spread
        </div>
      </div>

      <button
        onClick={onToggleAuto}
        className="mt-3 flex w-full items-center justify-between rounded-lg border border-edge bg-white/[0.02] px-3 py-2.5"
      >
        <span className="font-mono text-[10px] tracking-[0.18em] text-ice/85">AUTO-EXECUTE</span>
        <span className="switch" data-on={settings.autoTrade} />
      </button>
    </section>
  );
}
