"use client";

import { useEffect, useRef } from "react";
import type { AlertRow, TickPoint } from "@/lib/types";
import { hm } from "@/lib/format";

const MINT = "#2df5a4";
const ROSE = "#ff5470";
const AMBER = "#f5c044";

export function SpreadChart({
  history,
  alerts,
  threshold,
}: {
  history: TickPoint[];
  alerts: AlertRow[];
  threshold: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    let raf = 0;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const W = wrap.clientWidth;
      const H = wrap.clientHeight;
      if (W === 0) return;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, W, H);

      const padL = 4;
      const padR = 52;
      const padT = 12;
      const padB = 18;
      const pw = W - padL - padR;
      const ph = H - padT - padB;

      if (history.length < 2) return;

      const tMin = history[0].t;
      const tMax = history[history.length - 1].t;
      let vMin = threshold - 0.012;
      let vMax = threshold + 0.012;
      for (const p of history) {
        for (const v of [p.a, p.b]) {
          if (v === null) continue;
          vMin = Math.min(vMin, v - 0.005);
          vMax = Math.max(vMax, v + 0.005);
        }
      }
      vMin = Math.max(0.55, vMin);
      vMax = Math.min(1.15, vMax);

      const X = (t: number) => padL + ((t - tMin) / Math.max(1, tMax - tMin)) * pw;
      const Y = (v: number) => padT + (1 - (v - vMin) / (vMax - vMin)) * ph;

      // candle separators
      ctx.font = '8.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textBaseline = "top";
      for (let i = 1; i < history.length; i++) {
        if (history[i].c !== history[i - 1].c) {
          const x = X(history[i].t);
          ctx.strokeStyle = "rgba(148,180,210,0.16)";
          ctx.setLineDash([3, 4]);
          ctx.beginPath();
          ctx.moveTo(x, padT);
          ctx.lineTo(x, padT + ph);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = "rgba(114,136,160,0.85)";
          ctx.fillText(`▸ ${hm(history[i].c)}`, x + 4, padT + 1);
        }
      }

      // horizontal grid + labels
      const step = 0.02;
      for (let v = Math.ceil(vMin / step) * step; v < vMax; v += step) {
        const y = Y(v);
        ctx.strokeStyle = "rgba(148,180,210,0.07)";
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + pw, y);
        ctx.stroke();
        ctx.fillStyle = "rgba(114,136,160,0.7)";
        ctx.fillText(`${(v * 100).toFixed(0)}¢`, padL + pw + 8, y - 4);
      }

      // threshold line
      const ty = Y(threshold);
      ctx.strokeStyle = AMBER;
      ctx.globalAlpha = 0.85;
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, ty);
      ctx.lineTo(padL + pw, ty);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = AMBER;
      ctx.fillText(`${(threshold * 100).toFixed(0)}¢ ✦`, padL + pw + 8, ty - 4);

      // series
      const drawLine = (key: "a" | "b", color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.lineJoin = "round";
        ctx.shadowColor = color;
        ctx.shadowBlur = 7;
        ctx.beginPath();
        let started = false;
        for (const p of history) {
          const v = p[key];
          if (v === null) {
            started = false;
            continue;
          }
          const x = X(p.t);
          const y = Y(v);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;

        // endpoint dot + tag
        for (let i = history.length - 1; i >= 0; i--) {
          const v = history[i][key];
          if (v !== null) {
            const x = X(history[i].t);
            const y = Y(v);
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(x, y, 2.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = color;
            ctx.fillText(`${(v * 100).toFixed(1)}`, Math.min(x + 6, padL + pw - 4), y - 4);
            break;
          }
        }
      };

      drawLine("a", MINT);
      drawLine("b", ROSE);

      // alert diamonds
      for (const al of alerts) {
        if (al.tsMs < tMin || al.tsMs > tMax) continue;
        const x = X(al.tsMs);
        const y = Y(al.combined);
        const c = al.direction === "A" ? MINT : ROSE;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = al.acted ? AMBER : c;
        ctx.shadowColor = al.acted ? AMBER : c;
        ctx.shadowBlur = 8;
        ctx.fillRect(-3, -3, 6, 6);
        ctx.restore();
        ctx.shadowBlur = 0;
      }
    };

    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    });
    ro.observe(wrap);
    raf = requestAnimationFrame(draw);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [history, alerts, threshold]);

  return (
    <section className="panel corner-ticks rise p-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <span className="micro-label">spread trajectory · rolling window</span>
        <div className="ml-auto flex items-center gap-4 font-mono text-[9px] tracking-widest text-steel">
          <span className="flex items-center gap-1.5">
            <span className="h-px w-4 bg-mint shadow-[0_0_6px_#2df5a4]" /> PAIR A
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-px w-4 bg-rose shadow-[0_0_6px_#ff5470]" /> PAIR B
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-px w-4 border-t border-dashed border-amber" /> TRIGGER
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-1.5 rotate-45 bg-amber" /> EXECUTED ALERT
          </span>
        </div>
      </div>
      <div ref={wrapRef} className="relative mt-3 h-[190px] w-full">
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
        {history.length < 2 && (
          <div className="absolute inset-0 grid place-items-center">
            <span className="font-mono text-[10px] tracking-[0.3em] text-steel animate-pulse-soft">
              COLLECTING TICKS…
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
