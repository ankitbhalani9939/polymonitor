"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Filter, History, Loader2 } from "lucide-react";
import { fmtDollar, fmtSignedDollar } from "@/lib/format";
import { OutcomeChip } from "./ui";

interface HistoryLeg {
  coin: "BTC" | "ETH";
  outcome: "Up" | "Down";
  price: number;
  shares: number;
  costUsd: number;
}

interface HistoryTrade {
  id: number;
  createdTsMs: number;
  timeframe: number;
  candleStart: number;
  candleEnd: number;
  direction: "A" | "B";
  mode: string;
  source: string;
  status: string;
  legs: HistoryLeg[];
  stakeTotal: number;
  payout: number | null;
  pnl: number | null;
  note: string | null;
  resolvedTsMs: number | null;
}

interface HistoryResponse {
  trades: HistoryTrade[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function fmtDate(ms: number): string {
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function fmtDateTime(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${fmtDate(ms)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} UTC`;
}

function fmtCandleTime(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${fmtDate(unixSec * 1000)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

function SelectBtn({
  label,
  value,
  active,
  onClick,
}: {
  label: string;
  value: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-md border px-2 py-1 font-mono text-[9px] tracking-widest transition-all ${
        active
          ? "border-mint/50 bg-mint/15 text-mint"
          : "border-edge bg-white/[0.02] text-steel hover:text-ice"
      }`}
    >
      {label}
    </button>
  );
}

export function TradeHistory() {
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);

  // Filters
  const [tf, setTf] = useState<string>("");
  const [status, setStatus] = useState<string>("");
  const [direction, setDirection] = useState<string>("");
  const [mode, setMode] = useState<string>("");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", "25");
      if (tf) params.set("tf", tf);
      if (status) params.set("status", status);
      if (direction) params.set("direction", direction);
      if (mode) params.set("mode", mode);
      if (dateFrom) params.set("from", dateFrom);
      if (dateTo) params.set("to", dateTo);

      const r = await fetch(`/api/history?${params}`, { cache: "no-store" });
      if (r.status === 401) {
        window.location.href = "/login";
        return;
      }
      setData((await r.json()) as HistoryResponse);
    } catch {
      /* noop */
    } finally {
      setLoading(false);
    }
  }, [page, tf, status, direction, mode, dateFrom, dateTo]);

  useEffect(() => {
    load();
  }, [load]);

  const resetFilters = () => {
    setTf("");
    setStatus("");
    setDirection("");
    setMode("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  };

  const hasFilters = tf || status || direction || mode || dateFrom || dateTo;

  return (
    <section className="panel corner-ticks rise p-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="micro-label flex items-center gap-1.5">
          <History className="h-3 w-3 text-amber" />
          trade history
        </span>
        {data && (
          <span className="font-mono text-[9px] tracking-widest text-steel">
            {data.total} TOTAL
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          {hasFilters && (
            <button
              onClick={resetFilters}
              className="rounded-md border border-rose/35 bg-rose/10 px-2 py-1 font-mono text-[8.5px] tracking-widest text-rose transition-colors hover:bg-rose/20"
            >
              CLEAR
            </button>
          )}
          <button
            onClick={() => setShowFilters((v) => !v)}
            className={`flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[9px] tracking-widest transition-all ${
              showFilters || hasFilters
                ? "border-amber/50 bg-amber/15 text-amber"
                : "border-edge bg-white/[0.02] text-steel hover:text-ice"
            }`}
          >
            <Filter className="h-3 w-3" />
            FILTER
          </button>
        </div>
      </div>

      {/* Filters panel */}
      {showFilters && (
        <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg border border-edge bg-black/30 p-3 md:grid-cols-3 lg:grid-cols-6">
          {/* Timeframe */}
          <div>
            <div className="micro-label !text-[7.5px] mb-1.5">timeframe</div>
            <div className="flex gap-1">
              <SelectBtn label="ALL" value="" active={!tf} onClick={() => { setTf(""); setPage(1); }} />
              <SelectBtn label="5M" value="300" active={tf === "300"} onClick={() => { setTf("300"); setPage(1); }} />
              <SelectBtn label="15M" value="900" active={tf === "900"} onClick={() => { setTf("900"); setPage(1); }} />
            </div>
          </div>

          {/* Status */}
          <div>
            <div className="micro-label !text-[7.5px] mb-1.5">status</div>
            <div className="flex flex-wrap gap-1">
              <SelectBtn label="ALL" value="" active={!status} onClick={() => { setStatus(""); setPage(1); }} />
              <SelectBtn label="SETTLED" value="settled" active={status === "settled"} onClick={() => { setStatus("settled"); setPage(1); }} />
              <SelectBtn label="CLOSED" value="closed" active={status === "closed"} onClick={() => { setStatus("closed"); setPage(1); }} />
              <SelectBtn label="ERROR" value="error" active={status === "error"} onClick={() => { setStatus("error"); setPage(1); }} />
            </div>
          </div>

          {/* Direction */}
          <div>
            <div className="micro-label !text-[7.5px] mb-1.5">direction</div>
            <div className="flex gap-1">
              <SelectBtn label="ALL" value="" active={!direction} onClick={() => { setDirection(""); setPage(1); }} />
              <SelectBtn label="A" value="A" active={direction === "A"} onClick={() => { setDirection("A"); setPage(1); }} />
              <SelectBtn label="B" value="B" active={direction === "B"} onClick={() => { setDirection("B"); setPage(1); }} />
            </div>
          </div>

          {/* Mode */}
          <div>
            <div className="micro-label !text-[7.5px] mb-1.5">mode</div>
            <div className="flex gap-1">
              <SelectBtn label="ALL" value="" active={!mode} onClick={() => { setMode(""); setPage(1); }} />
              <SelectBtn label="PAPER" value="paper" active={mode === "paper"} onClick={() => { setMode("paper"); setPage(1); }} />
              <SelectBtn label="LIVE" value="live" active={mode === "live"} onClick={() => { setMode("live"); setPage(1); }} />
            </div>
          </div>

          {/* Date from */}
          <div>
            <div className="micro-label !text-[7.5px] mb-1.5">from date</div>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
              className="w-full rounded-md border border-edge bg-black/40 px-2 py-1 font-mono text-[10px] text-ice outline-none focus:border-mint/50"
            />
          </div>

          {/* Date to */}
          <div>
            <div className="micro-label !text-[7.5px] mb-1.5">to date</div>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
              className="w-full rounded-md border border-edge bg-black/40 px-2 py-1 font-mono text-[10px] text-ice outline-none focus:border-mint/50"
            />
          </div>
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="mt-4 flex items-center justify-center gap-2 py-8 font-mono text-[10px] tracking-widest text-steel">
          <Loader2 className="h-4 w-4 animate-spin" /> LOADING…
        </div>
      ) : !data || data.trades.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-edge py-8 text-center font-mono text-[9.5px] tracking-[0.25em] text-steel/70">
          NO TRADES FOUND
        </div>
      ) : (
        <>
          {/* Header row */}
          <div className="mt-4 hidden rounded-t-lg border border-b-0 border-edge bg-white/[0.03] px-3 py-2 font-mono text-[8.5px] tracking-widest text-steel md:flex">
            <span className="w-[140px]">DATE / CANDLE</span>
            <span className="w-[50px]">TF</span>
            <span className="w-[40px]">DIR</span>
            <span className="flex-1">PAIR</span>
            <span className="w-[60px] text-right">STAKE</span>
            <span className="w-[60px] text-right">PAYOUT</span>
            <span className="w-[70px] text-right">P&L</span>
            <span className="w-[55px] text-right">MODE</span>
            <span className="w-[65px] text-right">STATUS</span>
          </div>

          {/* Rows */}
          <div className="flex flex-col divide-y divide-white/[0.04] overflow-hidden rounded-lg border border-edge md:rounded-t-none md:border-t-0">
            {data.trades.map((t) => (
              <div
                key={t.id}
                title={t.note ?? undefined}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 bg-white/[0.015] px-3 py-2.5 font-mono text-[10px] tabular-nums transition-colors hover:bg-white/[0.03] md:flex-nowrap"
              >
                {/* Date + candle */}
                <div className="w-full md:w-[140px]">
                  <div className="text-ice/90">{fmtCandleTime(t.candleStart)}</div>
                  <div className="text-[8px] text-steel/60">
                    opened {fmtDateTime(t.createdTsMs)}
                  </div>
                </div>

                {/* Timeframe */}
                <span className="w-[50px] text-steel">{t.timeframe / 60}M</span>

                {/* Direction */}
                <span className={`w-[40px] font-semibold ${t.direction === "A" ? "text-mint" : "text-rose"}`}>
                  {t.direction}
                </span>

                {/* Pair chips */}
                <div className="flex flex-1 items-center gap-1">
                  {t.legs.map((l) => (
                    <OutcomeChip key={l.coin + l.outcome} coin={l.coin} outcome={l.outcome} />
                  ))}
                </div>

                {/* Stake */}
                <span className="w-[60px] text-right text-steel">{fmtDollar(t.stakeTotal, 0)}</span>

                {/* Payout */}
                <span className="w-[60px] text-right text-steel/80">
                  {t.payout !== null ? fmtDollar(t.payout) : "—"}
                </span>

                {/* PnL */}
                <span
                  className={`w-[70px] text-right text-[11px] font-semibold ${
                    t.status === "error"
                      ? "text-amber"
                      : (t.pnl ?? 0) > 0
                        ? "text-mint"
                        : (t.pnl ?? 0) < 0
                          ? "text-rose"
                          : "text-steel"
                  }`}
                >
                  {t.status === "error" ? "ERR" : fmtSignedDollar(t.pnl)}
                </span>

                {/* Mode */}
                <span className="w-[55px] text-right text-[8.5px] tracking-widest text-steel/60">
                  {t.mode.toUpperCase()}
                </span>

                {/* Status */}
                <span
                  className={`w-[65px] text-right text-[8.5px] tracking-widest ${
                    t.status === "settled"
                      ? "text-mint/70"
                      : t.status === "closed"
                        ? "text-steel/60"
                        : "text-amber/70"
                  }`}
                >
                  {t.status.toUpperCase()}
                </span>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {data.totalPages > 1 && (
            <div className="mt-3 flex items-center justify-between">
              <span className="font-mono text-[9px] tracking-widest text-steel">
                PAGE {data.page} / {data.totalPages} · {data.total} TRADES
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="rounded-md border border-edge p-1.5 text-steel transition-colors hover:text-ice disabled:opacity-30"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                  disabled={page >= data.totalPages}
                  className="rounded-md border border-edge p-1.5 text-steel transition-colors hover:text-ice disabled:opacity-30"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
