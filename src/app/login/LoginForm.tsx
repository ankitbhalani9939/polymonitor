"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Crosshair, Eye, EyeOff, KeyRound, Loader2, Lock, ShieldCheck } from "lucide-react";

export function LoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const submit = async () => {
    if (busy || !password) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        setError(j.error === "INVALID_PASSWORD" ? "ACCESS DENIED · WRONG PASSWORD" : "AUTH FAULT");
        setShakeKey((k) => k + 1);
        setBusy(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("NETWORK FAULT");
      setShakeKey((k) => k + 1);
      setBusy(false);
    }
  };

  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden px-4">
      {/* backdrop */}
      <div className="pointer-events-none fixed inset-0">
        <div className="stage-grid absolute inset-0" />
        <div className="stage-glow-mint absolute -left-40 top-0 h-[520px] w-[520px]" />
        <div className="stage-glow-rose absolute -right-40 bottom-0 h-[520px] w-[520px]" />
        <div className="noise absolute inset-0" />
        <div className="scanlines absolute inset-0" />
      </div>

      <div className="relative z-10 flex w-full max-w-[380px] flex-col items-center gap-7">
        {/* brand */}
        <div className="flex flex-col items-center gap-4">
          <div className="relative grid h-[72px] w-[72px] place-items-center">
            <Crosshair className="spin-slow absolute h-[72px] w-[72px] text-mint/60" strokeWidth={0.55} />
            <span className="h-2 w-2 rounded-full bg-mint shadow-[0_0_16px_4px_rgba(45,245,164,0.75)]" />
          </div>
          <div className="text-center">
            <div className="text-[22px] font-bold tracking-[0.42em] text-ice">
              CROSS<span className="text-mint">HAIR</span>
            </div>
            <div className="micro-label mt-2">polymarket · 5m spread desk</div>
          </div>
        </div>

        {/* card */}
        <form
          key={shakeKey}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className={`panel corner-ticks rise w-full p-6 ${shakeKey > 0 && error ? "shake" : ""}`}
        >
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 text-amber" />
            <span className="micro-label !text-[10px]">restricted terminal · admin only</span>
          </div>

          <label className="micro-label mt-5 block !text-[9px]" htmlFor="pwd">
            admin password
          </label>
          <div className="relative mt-2">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel/70" />
            <input
              id="pwd"
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              autoComplete="current-password"
              placeholder="••••••••••••"
              className="w-full rounded-lg border border-edge bg-black/40 py-3 pl-10 pr-11 font-mono text-[14px] tracking-[0.3em] text-ice placeholder:text-steel/40 outline-none transition-all focus:border-mint/50 focus:shadow-[0_0_0_1px_rgba(45,245,164,0.35),0_0_24px_-6px_rgba(45,245,164,0.5)]"
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-steel/70 transition-colors hover:text-ice"
              aria-label={show ? "Hide password" : "Show password"}
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {error && (
            <div className="mt-3 rounded-md border border-rose/40 bg-rose/10 px-3 py-2 font-mono text-[9.5px] tracking-[0.18em] text-rose">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !password}
            className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-mint/50 bg-mint/15 font-mono text-[11px] font-semibold tracking-[0.28em] text-mint transition-all hover:bg-mint/25 hover:shadow-[0_0_28px_-6px_rgba(45,245,164,0.7)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> VERIFYING…
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4" /> AUTHORIZE
              </>
            )}
          </button>
        </form>

        <p className="micro-label !text-[8.5px] !tracking-[0.18em] text-steel/60">
          session 7d · httpOnly cookie · set ADMIN_PASSWORD to override default
        </p>

        <div className="flex flex-col items-center gap-1.5">
          <a href="/deploy" className="font-mono text-[9px] tracking-[0.2em] text-steel/70 underline-offset-4 transition-colors hover:text-mint hover:underline">
            ↳ LOCAL / VPS DEPLOYMENT GUIDE
          </a>
          <a href="/deploy/hostinger" className="font-mono text-[9px] tracking-[0.2em] text-steel/70 underline-offset-4 transition-colors hover:text-mint hover:underline">
            ↳ HOSTINGER KVM1 GUIDE (LITHUANIA)
          </a>
          <a href="/deploy/cf" className="font-mono text-[9px] tracking-[0.2em] text-steel/70 underline-offset-4 transition-colors hover:text-mint hover:underline">
            ↳ CLOUDFLARE WORKERS + NEON GUIDE
          </a>
        </div>
      </div>
    </div>
  );
}
