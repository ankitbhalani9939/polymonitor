"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wallet,
} from "lucide-react";
import { fmtDollar } from "@/lib/format";

interface Balances {
  depositAddress: string;
  cashUsd: number;
  pUsd: number;
  usdcE: number;
  usdcNative: number;
  isContract: boolean;
  positionsUsd: number | null;
  usingSignerAsDeposit: boolean;
}

interface WalletState {
  connected: boolean;
  address?: string | null;
  funderAddress?: string | null;
  walletType?: number | null;
  source?: "db" | "env";
  maskedKey?: string;
  balance?: Balances | null;
  balanceError?: string | null;
  geo?: {
    blocked: boolean;
    country: string | null;
    region: string | null;
    error: string | null;
  };
}

const TYPE_LABELS: Record<number, string> = {
  0: "EOA WALLET",
  1: "PROXY WALLET",
  2: "SAFE WALLET",
  3: "DEPOSIT WALLET",
};

function short(addr?: string | null): string {
  if (!addr) return "—";
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function WalletSection({ onChanged, timeframe }: { onChanged: () => void; timeframe: number }) {
  const [state, setState] = useState<WalletState | null>(null);
  const [loading, setLoading] = useState(true);
  const [pk, setPk] = useState("");
  const [funder, setFunder] = useState("");
  const [showPk, setShowPk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<{ code?: string; message?: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/wallet?tf=${timeframe}`, { cache: "no-store" });
      if (r.status === 401) {
        window.location.href = "/login";
        return;
      }
      setState((await r.json()) as WalletState);
    } catch {
      /* keep last state */
    } finally {
      setLoading(false);
    }
  }, [timeframe]);

  useEffect(() => {
    load();
  }, [load]);

  const connect = async () => {
    if (busy || !pk.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/wallet?tf=${timeframe}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          privateKey: pk.trim(),
          funderAddress: funder.trim() || undefined,
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        setError({ code: j.error, message: j.message });
        return;
      }
      setPk("");
      setFunder("");
      await load();
      onChanged();
    } catch {
      setError({ message: "NETWORK FAULT" });
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await fetch(`/api/wallet?tf=${timeframe}`, { method: "DELETE" });
      await load();
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const refreshBalance = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  // reload when timeframe switches
  useEffect(() => { load(); }, [load, timeframe]);

  const typeLabel = state?.walletType != null ? TYPE_LABELS[state.walletType] ?? "WALLET" : null;

  return (
    <div className="rounded-xl border border-edge bg-white/[0.02] p-4">
      <div className="flex items-center justify-between">
        <span className="micro-label flex items-center gap-1.5">
          <Wallet className="h-3 w-3 text-mint" />
          polymarket wallet · live exec
        </span>
        {!loading && state?.connected && (
          <span className="rounded-sm border border-mint/40 bg-mint/10 px-1.5 py-px font-mono text-[8.5px] tracking-widest text-mint">
            {state.source === "env" ? "ENV KEY" : "CONNECTED"}
          </span>
        )}
      </div>

      {loading ? (
        <div className="mt-3 flex items-center gap-2 font-mono text-[10px] tracking-widest text-steel">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> READING VAULT…
        </div>
      ) : state?.connected ? (
        <div className="mt-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between rounded-lg border border-mint/25 bg-mint/[0.05] px-3 py-2.5">
            <div>
              <div className="micro-label !text-[8px]">account wallet{typeLabel ? ` · ${typeLabel}` : ""}</div>
              <div className="mt-0.5 font-mono text-[12px] text-ice" title={state.funderAddress ?? ""}>
                {short(state.funderAddress ?? state.address)}
              </div>
              <div className="mt-1 font-mono text-[8.5px] tracking-widest text-steel/70">
                {state.maskedKey} · {state.walletType === 0 ? "KEY HOLDS FUNDS" : "SIGNER CONTROLS SMART WALLET"}
              </div>
            </div>
            <ShieldCheck className="h-5 w-5 text-mint" />
          </div>

          <div className="rounded-lg border border-edge bg-black/30 px-3 py-2.5">
            <div className="flex items-start justify-between">
              <div>
                <div className="micro-label !text-[8px]">cash · pUSD + USDC</div>
                <div className="mt-0.5 font-mono text-[22px] font-semibold tabular-nums text-mint">
                  {state.balance ? (
                    fmtDollar(state.balance.cashUsd)
                  ) : (
                    <span className="text-[11px] text-steel">UNAVAILABLE</span>
                  )}
                </div>
              </div>
              <button
                onClick={refreshBalance}
                className="rounded-md border border-edge p-1.5 text-steel transition-colors hover:border-mint/40 hover:text-mint"
                aria-label="Refresh balance"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              </button>
            </div>

            {state.balance && (
              <>
                <div className="mt-2 grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-2 font-mono text-[9px] tabular-nums">
                  <div>
                    <div className="micro-label !text-[7.5px]">open positions</div>
                    <div className="mt-0.5 text-ice">
                      {state.balance.positionsUsd === null ? "—" : fmtDollar(state.balance.positionsUsd)}
                    </div>
                  </div>
                  <div>
                    <div className="micro-label !text-[7.5px]">breakdown</div>
                    <div className="mt-0.5 text-steel">
                      pUSD {state.balance.pUsd.toFixed(2)} · USDC {state.balance.usdcE.toFixed(2)}
                      {state.balance.usdcNative > 0 ? ` · nUSDC ${state.balance.usdcNative.toFixed(2)}` : ""}
                    </div>
                  </div>
                </div>
                <div className="mt-2 font-mono text-[8px] leading-relaxed tracking-wider text-steel/70">
                  READ FROM {short(state.balance.depositAddress)}
                  {state.balance.isContract ? " · SMART WALLET ✓" : " · EOA"}
                </div>
              </>
            )}

            {state.balanceError && (
              <div className="mt-1.5 font-mono text-[8px] leading-relaxed text-amber/80">
                {state.balanceError}
              </div>
            )}
          </div>

          {state.geo && (
            <div
              className={`rounded-lg border px-3 py-2.5 ${
                state.geo.blocked
                  ? "border-rose/40 bg-rose/[0.07]"
                  : "border-mint/30 bg-mint/[0.05]"
              }`}
            >
              <div className="flex items-center gap-1.5">
                {state.geo.blocked ? (
                  <AlertTriangle className="h-3 w-3 text-rose" />
                ) : (
                  <ShieldCheck className="h-3 w-3 text-mint" />
                )}
                <span
                  className={`micro-label !text-[8px] ${
                    state.geo.blocked ? "text-rose" : "text-mint"
                  }`}
                >
                  {state.geo.blocked ? "LIVE ORDERS RESTRICTED" : "LIVE ORDERS ELIGIBLE"}
                </span>
              </div>
              <p className="mt-1.5 font-mono text-[8.5px] leading-relaxed text-steel">
                {state.geo.error
                  ? `Eligibility check failed: ${state.geo.error}`
                  : `Server region: ${[state.geo.country, state.geo.region]
                      .filter(Boolean)
                      .join("-") || "unknown"}. ${
                      state.geo.blocked
                        ? "Polymarket does not permit new orders from this region."
                        : "Polymarket permits order placement from this server region."
                    }`}
              </p>
              {state.geo.blocked && (
                <p className="mt-1.5 font-mono text-[8px] leading-relaxed text-steel/70">
                  Orders are placed by this app&apos;s server, so eligibility follows the
                  server&apos;s region — not your browser&apos;s. To trade live from your own
                  region, run Crosshair yourself (see README · “Running from your own region”).
                </p>
              )}
            </div>
          )}

          <button
            onClick={disconnect}
            disabled={busy}
            className="flex h-9 items-center justify-center gap-2 rounded-lg border border-rose/35 bg-rose/10 font-mono text-[10px] tracking-[0.22em] text-rose transition-colors hover:bg-rose/20 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" /> DISCONNECT WALLET
          </button>
          <p className="font-mono text-[8.5px] leading-relaxed tracking-wider text-steel/60">
            {state.source === "env"
              ? "KEY COMES FROM POLYMARKET_PRIVATE_KEY ENV — REMOVE THE ENV VAR TO DISCONNECT."
              : "KEY STORED AES-256-GCM ENCRYPTED — NEVER LEAVES THIS SERVER."}
          </p>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2.5">
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-steel/70" />
            <input
              type={showPk ? "text" : "password"}
              value={pk}
              onChange={(e) => setPk(e.target.value)}
              placeholder="0xPRIVATE KEY (64 hex)"
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-lg border border-edge bg-black/40 py-2.5 pl-9 pr-10 font-mono text-[11px] tracking-widest text-ice placeholder:text-steel/40 outline-none transition-all focus:border-mint/50"
            />
            <button
              type="button"
              onClick={() => setShowPk((s) => !s)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-steel/70 hover:text-ice"
              aria-label={showPk ? "Hide key" : "Show key"}
            >
              {showPk ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>

          <input
            value={funder}
            onChange={(e) => setFunder(e.target.value)}
            placeholder="DEPOSIT ADDRESS 0x… (OPTIONAL — LEGACY ACCOUNTS)"
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-lg border border-edge bg-black/40 px-3 py-2.5 font-mono text-[10px] tracking-wider text-ice placeholder:text-steel/40 outline-none transition-all focus:border-mint/50"
          />
          <p className="-mt-1 font-mono text-[8px] leading-relaxed tracking-wider text-steel/70">
            2026+ ACCOUNTS AUTO-RESOLVE THEIR DEPOSIT WALLET FROM THE KEY. LEGACY SAFE/PROXY
            ACCOUNTS: ALSO PASTE THE PROFILE ADDRESS.
          </p>

          {error && (
            <div className="rounded-md border border-rose/40 bg-rose/10 px-3 py-2.5">
              <div className="font-mono text-[9px] font-semibold tracking-[0.14em] text-rose">
                {error.code ?? "CONNECT FAILED"}
              </div>
              {error.message && (
                <div className="mt-1 font-mono text-[8.5px] leading-relaxed text-rose/80">
                  {error.message}
                </div>
              )}
            </div>
          )}

          <button
            onClick={connect}
            disabled={busy || !pk.trim()}
            className="flex h-10 items-center justify-center gap-2 rounded-lg border border-mint/50 bg-mint/15 font-mono text-[10px] font-semibold tracking-[0.24em] text-mint transition-all hover:bg-mint/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
            {busy ? "VERIFYING ON CLOB…" : "CONNECT WALLET"}
          </button>
          <p className="font-mono text-[8.5px] leading-relaxed tracking-wider text-steel/60">
            VERIFIED WITH A SIGNATURE AGAINST THE CLOB, THEN STORED AES-256-GCM ENCRYPTED.
          </p>
        </div>
      )}

      {state?.connected && state.balance?.usingSignerAsDeposit && state.walletType === 0 && (
        <div className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-amber/30 bg-amber/[0.05] px-3 py-2">
          <AlertTriangle className="mt-px h-3 w-3 shrink-0 text-amber/80" />
          <p className="font-mono text-[8px] leading-relaxed text-steel">
            Reading the signer key directly. If your funds sit in a Polymarket deposit/safe
            wallet, reconnect and paste that address so balances and orders hit the right
            account.
          </p>
        </div>
      )}
    </div>
  );
}
