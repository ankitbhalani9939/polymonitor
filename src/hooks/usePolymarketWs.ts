"use client";

import { useEffect, useState } from "react";

export interface WsQuote {
  bid: number | null;
  ask: number | null;
}

export type WsStatus = "idle" | "open" | "closed";

const WS_URL = "wss://ws-subscriptions-clob.polymarket.com/ws/market";

/**
 * Subscribes directly to Polymarket's public market channel for sub-second
 * best-bid/ask updates on the given outcome token ids.
 */
export function usePolymarketWs(tokens: string[]) {
  const [quotes, setQuotes] = useState<Record<string, WsQuote>>({});
  const [status, setStatus] = useState<WsStatus>("idle");
  const key = tokens.slice().sort().join(",");

  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (!list.length) return;

    let stopped = false;
    let ws: WebSocket | null = null;
    let ping: ReturnType<typeof setInterval> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;

    setQuotes({});

    const connect = () => {
      try {
        ws = new WebSocket(WS_URL);
      } catch {
        retry = setTimeout(connect, 3000);
        return;
      }
      ws.onopen = () => {
        setStatus("open");
        ws?.send(JSON.stringify({ type: "market", assets_ids: list }));
        ping = setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) ws.send("PING");
        }, 8000);
      };
      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(String(ev.data));
          const msgs: Record<string, unknown>[] = Array.isArray(data) ? data : [data];
          setQuotes((prev) => {
            let next: Record<string, WsQuote> | null = null;
            const upd = (id: string, patch: Partial<WsQuote>) => {
              if (!id) return;
              if (!next) next = { ...prev };
              const cur = next[id] ?? { bid: null, ask: null };
              next[id] = { bid: cur.bid, ask: cur.ask, ...patch };
            };
            for (const m of msgs) {
              if (!m || typeof m !== "object") continue;
              if (
                Array.isArray(m.bids) &&
                Array.isArray(m.asks) &&
                typeof m.asset_id === "string"
              ) {
                const bids = (m.bids as { price: string }[])
                  .map((b) => Number(b.price))
                  .filter(Number.isFinite);
                const asks = (m.asks as { price: string }[])
                  .map((a) => Number(a.price))
                  .filter(Number.isFinite);
                upd(m.asset_id, {
                  bid: bids.length ? Math.max(...bids) : null,
                  ask: asks.length ? Math.min(...asks) : null,
                });
              }
              const changes = m.price_changes;
              if (Array.isArray(changes)) {
                for (const pc of changes as Record<string, unknown>[]) {
                  if (typeof pc.asset_id !== "string") continue;
                  const patch: Partial<WsQuote> = {};
                  if (pc.best_bid !== undefined && pc.best_bid !== null)
                    patch.bid = Number(pc.best_bid);
                  if (pc.best_ask !== undefined && pc.best_ask !== null)
                    patch.ask = Number(pc.best_ask);
                  if (Object.keys(patch).length) upd(pc.asset_id, patch);
                }
              }
            }
            return next ?? prev;
          });
        } catch {
          /* non-JSON frame (PONG etc.) */
        }
      };
      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          /* noop */
        }
      };
      ws.onclose = () => {
        if (ping) clearInterval(ping);
        setStatus("closed");
        if (!stopped) retry = setTimeout(connect, 2500);
      };
    };

    connect();
    return () => {
      stopped = true;
      if (ping) clearInterval(ping);
      if (retry) clearTimeout(retry);
      try {
        ws?.close();
      } catch {
        /* noop */
      }
    };
  }, [key]);

  return { quotes, status };
}
