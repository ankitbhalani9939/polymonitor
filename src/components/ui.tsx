"use client";

import { useEffect, useRef, useState } from "react";
import { Bitcoin } from "lucide-react";
import { fmtCents } from "@/lib/format";
import type { Outcome } from "@/lib/types";

/* -------- number flash hook -------- */
export function useFlash(value: number | null): "up" | "down" | null {
  const [flash, setFlash] = useState<"up" | "down" | null>(null);
  const prev = useRef<number | null>(null);
  useEffect(() => {
    if (value === null || !Number.isFinite(value)) return;
    if (prev.current !== null && value !== prev.current) {
      setFlash(value > prev.current ? "up" : "down");
      const t = setTimeout(() => setFlash(null), 600);
      prev.current = value;
      return () => clearTimeout(t);
    }
    prev.current = value;
  }, [value]);
  return flash;
}

/* -------- coin glyphs -------- */
export function EthGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M12 1.8 6.6 11.9 12 15.3 17.4 11.9Z" />
      <path d="M6.6 13.3 12 22.2 17.4 13.3 12 16.7Z" opacity="0.62" />
    </svg>
  );
}

export function CoinGlyph({ coin, className }: { coin: "BTC" | "ETH"; className?: string }) {
  if (coin === "BTC") return <Bitcoin className={className} strokeWidth={1.8} />;
  return <EthGlyph className={className} />;
}

/* -------- outcome chip -------- */
export function OutcomeChip({
  coin,
  outcome,
  price,
  strong = false,
}: {
  coin: "BTC" | "ETH";
  outcome: Outcome;
  price?: number | null;
  strong?: boolean;
}) {
  const up = outcome === "Up";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] tracking-wider ${
        up
          ? "border-mint/30 bg-mint/10 text-mint"
          : "border-rose/30 bg-rose/10 text-rose"
      } ${strong ? "shadow-[0_0_12px_-2px_currentColor]" : ""}`}
    >
      <span className="font-semibold">{coin}</span>
      <span className="opacity-90">{up ? "▲UP" : "▼DN"}</span>
      {price !== undefined && (
        <span className="opacity-95">{price === null ? "—" : fmtCents(price, 1)}</span>
      )}
    </span>
  );
}

/* -------- status dot -------- */
export function StatusDot({ ok, warn }: { ok: boolean; warn?: boolean }) {
  return (
    <span className="relative flex h-1.5 w-1.5">
      <span
        className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${
          ok ? "bg-mint" : warn ? "bg-amber" : "bg-rose"
        }`}
      />
      <span
        className={`relative inline-flex h-1.5 w-1.5 rounded-full ${
          ok ? "bg-mint" : warn ? "bg-amber" : "bg-rose"
        }`}
      />
    </span>
  );
}
