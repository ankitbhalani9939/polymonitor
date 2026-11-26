"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Clock3, Loader2, Plus, Trash2 } from "lucide-react";
import type { ScheduleSlot } from "@/lib/types";

function toHHMM(minuteOfDay: number): string {
  const hh = String(Math.floor(minuteOfDay / 60)).padStart(2, "0");
  const mm = String(minuteOfDay % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function ScheduleSection({
  timeframe,
  autoTrade,
  onChanged,
}: {
  timeframe: number;
  autoTrade: boolean;
  onChanged: () => void;
}) {
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);
  const [time, setTime] = useState(timeframe === 900 ? "00:00" : "00:00");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stepSecs = timeframe;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/schedule?tf=${timeframe}`, { cache: "no-store" });
      if (r.status === 401) {
        window.location.href = "/login";
        return;
      }
      const j = (await r.json()) as ScheduleSlot[];
      setSlots(j);
      setError(null);
    } catch {
      setError("failed to load slots");
    } finally {
      setLoading(false);
    }
  }, [timeframe]);

  useEffect(() => {
    load();
  }, [load]);

  const addSlot = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/schedule?tf=${timeframe}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ time }),
      });
      const j = await r.json();
      if (!r.ok) {
        setError(j.error ?? "failed to add slot");
      } else {
        await load();
        onChanged();
      }
    } catch {
      setError("network error");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (slot: ScheduleSlot) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/schedule?tf=${timeframe}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: slot.id, enabled: !slot.enabled }),
      });
      const j = await r.json();
      if (!r.ok) setError(j.error ?? "failed to toggle slot");
      else {
        await load();
        onChanged();
      }
    } catch {
      setError("network error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/schedule?tf=${timeframe}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const j = await r.json();
      if (!r.ok) setError(j.error ?? "failed to delete slot");
      else {
        await load();
        onChanged();
      }
    } catch {
      setError("network error");
    } finally {
      setBusy(false);
    }
  };

  const sorted = useMemo(
    () => [...slots].sort((a, b) => a.minuteOfDay - b.minuteOfDay),
    [slots]
  );

  return (
    <div className="panel corner-ticks p-5 lg:col-span-2 xl:col-span-1">
      <div className="flex items-center justify-between">
        <span className="micro-label flex items-center gap-1.5">
          <Clock3 className="h-3 w-3 text-amber" /> auto-exec slots · UTC
        </span>
        <span className="font-mono text-[9px] tracking-widest text-steel">
          {timeframe / 60}M DESK
        </span>
      </div>

      <div className="mt-3 rounded-lg border border-edge bg-black/30 px-3 py-2.5 font-mono text-[9px] leading-relaxed tracking-wider text-steel">
        Add repeating daily UTC candle starts for this desk. When <span className={autoTrade ? "text-mint" : "text-amber"}>{autoTrade ? "AUTO-EXEC is armed" : "AUTO-EXEC is off"}</span>, the engine only fires on these enabled slots.
      </div>

      <div className="mt-4 flex items-center gap-2">
        <input
          type="time"
          step={stepSecs}
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-edge bg-black/40 px-3 py-2 font-mono text-[13px] text-ice outline-none focus:border-amber/60"
        />
        <button
          onClick={addSlot}
          disabled={busy}
          className="flex h-10 items-center gap-2 rounded-lg border border-amber/50 bg-amber/15 px-3 font-mono text-[10px] tracking-[0.2em] text-amber transition-colors hover:bg-amber/25 disabled:opacity-35"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          ADD SLOT
        </button>
      </div>

      {error && <div className="mt-2 font-mono text-[9px] text-rose">{error}</div>}

      <div className="mt-4 flex min-h-[120px] flex-col gap-2 rounded-lg border border-edge bg-white/[0.02] p-3">
        {loading ? (
          <div className="flex items-center gap-2 font-mono text-[9px] tracking-widest text-steel">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> LOADING SLOTS…
          </div>
        ) : sorted.length === 0 ? (
          <div className="grid flex-1 place-items-center text-center font-mono text-[9px] tracking-[0.18em] text-steel/70">
            NO SLOTS ADDED
          </div>
        ) : (
          sorted.map((slot) => (
            <div key={slot.id} className="flex items-center gap-2 rounded-md border border-edge bg-black/30 px-3 py-2">
              <button
                onClick={() => toggle(slot)}
                className={`switch ${slot.enabled ? "" : "opacity-60"}`}
                data-on={slot.enabled}
                aria-label="Toggle slot"
              />
              <span className={`font-mono text-[12px] tracking-[0.18em] ${slot.enabled ? "text-ice" : "text-steel"}`}>
                {toHHMM(slot.minuteOfDay)} UTC
              </span>
              <button
                onClick={() => remove(slot.id)}
                className="ml-auto rounded-md border border-rose/35 bg-rose/10 p-1.5 text-rose transition-colors hover:bg-rose/20"
                aria-label="Delete slot"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
