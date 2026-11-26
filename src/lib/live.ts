// Live execution through the unified Polymarket SDK (@polymarket/client).
// Supports 2026+ Deposit Wallets (pUSD collateral, POLY_1271 signing) and
// legacy Safe/Proxy/EOA wallets. Credential order: panel wallet (DB) → env.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { walletConfig } from "@/db/schema";
import { decryptSecret, maskKey } from "./vault";
import { requestJson } from "./http";

export interface LiveConfig {
  privateKey: string;
  funderAddress?: string;
  walletType?: number; // 0 EOA · 1 proxy · 2 safe · 3 deposit wallet
  source: "db" | "env";
  address?: string;
}

export async function getLiveConfig(timeframe?: number): Promise<LiveConfig | null> {
  // Try DB wallet for the specific timeframe first, then fall back to env
  if (timeframe !== undefined) {
    try {
      const rows = await db
        .select()
        .from(walletConfig)
        .where(eq(walletConfig.id, timeframe))
        .limit(1);
      const row = rows[0];
      if (row?.pkEnc) {
        return {
          privateKey: decryptSecret(row.pkEnc),
          funderAddress: row.funderAddress ?? undefined,
          walletType: row.signatureType,
          source: "db",
          address: row.address ?? undefined,
        };
      }
    } catch {
      /* vault key rotated or DB issue */
    }
  }
  // Env fallback (used when no tf-specific wallet is configured)
  const env = process.env.POLYMARKET_PRIVATE_KEY;
  if (env) {
    return {
      privateKey: env,
      funderAddress: process.env.POLYMARKET_FUNDER_ADDRESS || undefined,
      source: "env",
    };
  }
  return null;
}

export async function liveReady(timeframe?: number): Promise<boolean> {
  return (await getLiveConfig(timeframe)) !== null;
}

export function normalizePrivateKey(input: string): string {
  let pk = String(input ?? "").trim();
  if (pk && !pk.startsWith("0x")) pk = `0x${pk}`;
  return pk;
}

// ---------------------------------------------------------------------------
// official geographic eligibility + unified SDK client
// ---------------------------------------------------------------------------

export interface GeoEligibility {
  blocked: boolean;
  ip: string | null;
  country: string | null;
  region: string | null;
  checkedAt: number;
  error: string | null;
}

let geoCache: GeoEligibility | null = null;
const GEO_TTL_MS = 60_000;

/** Polymarket's official order-placement eligibility check for this server IP. */
export async function getGeoEligibility(force = false): Promise<GeoEligibility> {
  if (!force && geoCache && Date.now() - geoCache.checkedAt < GEO_TTL_MS) return geoCache;
  try {
    const json = await requestJson<{
      blocked?: boolean;
      ip?: string;
      country?: string;
      region?: string;
    }>("https://polymarket.com/api/geoblock", {
      method: "GET",
      headers: { Accept: "application/json" },
      timeoutMs: 10_000,
    });
    geoCache = {
      blocked: json.blocked === true,
      ip: json.ip ?? null,
      country: json.country ?? null,
      region: json.region ?? null,
      checkedAt: Date.now(),
      error: null,
    };
  } catch (e) {
    // Fail closed: an unknown eligibility state must never place a real order.
    geoCache = {
      blocked: true,
      ip: null,
      country: null,
      region: null,
      checkedAt: Date.now(),
      error: e instanceof Error ? e.message : "eligibility check failed",
    };
  }
  return geoCache;
}

export interface UnifiedClient {
  account: { signer?: string; wallet?: string; walletType?: number };
  placeMarketOrder: (req: Record<string, unknown>) => Promise<unknown>;
}

export async function buildSecureClient(cfg: LiveConfig): Promise<UnifiedClient> {
  const [{ createSecureClient }, { privateKey }] = await Promise.all([
    import("@polymarket/client"),
    import("@polymarket/client/viem"),
  ]);
  const opts: Record<string, unknown> = { signer: privateKey(cfg.privateKey) };
  if (cfg.funderAddress) opts.wallet = cfg.funderAddress;
  const client = (await createSecureClient(opts as never)) as unknown as UnifiedClient;
  return client;
}

// ---------------------------------------------------------------------------
// connect validation
// ---------------------------------------------------------------------------

export interface WalletResolution {
  address: string; // signer
  wallet: string; // account/deposit wallet
  walletType: number; // 0 EOA · 1 proxy · 2 safe · 3 deposit wallet
}

export class WalletConnectError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * Validate a key and resolve its Polymarket account. Deposit-wallet flow is
 * tried first (the default for 2026+ accounts); legacy accounts resolve via an
 * explicit deposit address.
 */
export async function validateWalletConfig(cfg: {
  privateKey: string;
  funderAddress?: string;
}): Promise<WalletResolution> {
  const { ethers } = await import("ethers");
  let signerAddress: string;
  try {
    signerAddress = new ethers.Wallet(cfg.privateKey).address as string;
  } catch {
    throw new WalletConnectError("INVALID_KEY", "Invalid private key");
  }

  let client: UnifiedClient;
  try {
    client = await buildSecureClient({ privateKey: cfg.privateKey, funderAddress: cfg.funderAddress, source: "db" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/deployment requires/i.test(msg)) {
      throw new WalletConnectError(
        "WALLET_NOT_DEPLOYED",
        "No Polymarket deposit wallet exists for this key yet — open a Polymarket account first, or paste your existing deposit address below."
      );
    }
    if (cfg.funderAddress && (/not owned|owner/i.test(msg) || /does not match/i.test(msg))) {
      throw new WalletConnectError("FUNDER_NOT_OWNED", "This key does not control the given deposit address");
    }
    throw new WalletConnectError("CLOB_HANDSHAKE_FAILED", msg.slice(0, 200));
  }

  const wallet = client.account?.wallet ?? signerAddress;
  const walletType = client.account?.walletType ?? 0;
  if (cfg.funderAddress && wallet.toLowerCase() !== cfg.funderAddress.toLowerCase()) {
    throw new WalletConnectError(
      "FUNDER_NOT_OWNED",
      "This key does not control the given deposit address"
    );
  }
  return { address: signerAddress, wallet, walletType };
}

// ---------------------------------------------------------------------------
// order execution
// ---------------------------------------------------------------------------

export interface LiveOrderResult {
  orderId: string | null;
  status: string;
  makingAmount: string | null;
  takingAmount: string | null;
  raw: unknown;
}

export type LiveOrderType = "FOK" | "FAK";

/**
 * Get the current best ask for a token.
 */
export async function getBestAsk(tokenId: string): Promise<number> {
  const { requestJson } = await import("./http");
  const CLOB = process.env.POLYMARKET_CLOB_URL ?? "https://clob.polymarket.com";

  const book = (await requestJson<{
    asks?: { price: string; size: string }[];
  }>(`${CLOB}/book?token_id=${tokenId}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    timeoutMs: 8_000,
  }));

  const asks = (book.asks ?? [])
    .map((a) => ({ price: Number(a.price), size: Number(a.size) }))
    .filter((a) => Number.isFinite(a.price) && Number.isFinite(a.size))
    .sort((a, b) => a.price - b.price);

  if (asks.length === 0) {
    throw new WalletConnectError("NO_ASKS", "Order book has no asks");
  }

  return asks[0].price;
}

/**
 * Verify that the order book has enough depth to fill `costUsd` at up to
 * `maxPrice` per share. Returns the real available cost at that price, or
 * throws INSUFFICIENT_DEPTH when the book cannot fill the order.
 */
export async function checkDepth(
  tokenId: string,
  costUsd: number,
  maxPrice: number
): Promise<{ availableUsd: number; bestAsk: number }> {
  const { requestJson } = await import("./http");
  const CLOB = process.env.POLYMARKET_CLOB_URL ?? "https://clob.polymarket.com";

  const book = (await requestJson<{
    asks?: { price: string; size: string }[];
  }>(`${CLOB}/book?token_id=${tokenId}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    timeoutMs: 8_000,
  }));

  const asks = (book.asks ?? [])
    .map((a) => ({ price: Number(a.price), size: Number(a.size) }))
    .filter((a) => Number.isFinite(a.price) && Number.isFinite(a.size) && a.price <= maxPrice)
    .sort((a, b) => a.price - b.price);

  if (asks.length === 0) {
    throw new WalletConnectError(
      "INSUFFICIENT_DEPTH",
      `No asks ≤ ${(maxPrice * 100).toFixed(0)}¢ in the order book`
    );
  }

  const bestAsk = asks[0].price;
  let availableUsd = 0;
  for (const level of asks) {
    availableUsd += level.price * level.size;
    if (availableUsd >= costUsd) break;
  }

  if (availableUsd < costUsd * 0.95) {
    // allow 5% slippage tolerance — partial book snapshots are normal
    throw new WalletConnectError(
      "INSUFFICIENT_DEPTH",
      `Book shows only $${availableUsd.toFixed(2)} depth but order needs $${costUsd.toFixed(2)}`
    );
  }

  return { availableUsd, bestAsk };
}

async function executeLiveOrder(
  req: { tokenId: string; side: "BUY" | "SELL"; amountUsd?: number; shares?: number; maxPrice?: number; minPrice?: number; orderType?: LiveOrderType; timeframe?: number },
  prebuiltClient?: UnifiedClient
): Promise<LiveOrderResult> {
  const cfg = await getLiveConfig(req.timeframe);
  if (!cfg) throw new WalletConnectError("WALLET_NOT_CONNECTED", "wallet not connected");

  // Use the CACHED geo result only — do NOT force a fresh check on every leg.
  // The forced check is done ONCE per pair at the trade entry point (openTrade /
  // closeTrade). Calling with force=true here causes a Cloudflare HTTP round-trip
  // between leg 1 and leg 2, which triggers rate-limiting and incorrectly blocks leg 2.
  const geo = await getGeoEligibility(false);
  if (geo.blocked) {
    const place = [geo.country, geo.region].filter(Boolean).join("-") || "unknown region";
    throw new WalletConnectError(
      "REGION_RESTRICTED",
      geo.error
        ? `Could not verify order eligibility: ${geo.error}`
        : `Polymarket blocks order placement from ${place}`
    );
  }

  const { OrderSide, OrderType } = await import("@polymarket/client");
  const client = prebuiltClient ?? (await buildSecureClient(cfg));

  const isLimit = req.orderType === "FOK";
  const body: Record<string, unknown> = {
    assetId: req.tokenId,
    side: req.side === "BUY" ? OrderSide.BUY : OrderSide.SELL,
    orderType: isLimit ? OrderType.GTC : OrderType.FAK,
  };
  if (req.side === "BUY") {
    if (isLimit) {
      if ((req.shares ?? 0) < 5) throw new WalletConnectError("ORDER_TOO_SMALL", "order below 5 shares minimum");
      // For limit BUY: shares + price are set; the limit path handles it
    } else {
      if ((req.amountUsd ?? 0) < 1) throw new WalletConnectError("ORDER_TOO_SMALL", "order below $1 minimum");
      body.amount = req.amountUsd;
      if (req.maxPrice !== undefined && Number.isFinite(req.maxPrice)) body.maxPrice = req.maxPrice;
    }
  } else {
    if ((req.shares ?? 0) < 0.000001) throw new WalletConnectError("ORDER_TOO_SMALL", "sell shares too small");
    if (!isLimit) {
      // FAK market sell
      body.shares = req.shares;
      if (req.minPrice !== undefined && Number.isFinite(req.minPrice)) body.minPrice = req.minPrice;
    }
    // For limit SELL: shares + price are set via the limit path below
  }

  type OrderResp = {
    ok?: boolean;
    orderId?: string;
    status?: string;
    makingAmount?: string;
    takingAmount?: string;
    message?: string;
    errorMsg?: string;
    code?: string;
  };

  let resp: OrderResp;
  if (isLimit) {
    // GTC LIMIT ORDER (BUY or SELL)
    const limitBody: Record<string, unknown> = {
      assetId: req.tokenId,
      side: req.side === "BUY" ? OrderSide.BUY : OrderSide.SELL,
      size: req.shares as number,
      price: req.side === "BUY" ? req.maxPrice : req.minPrice,
    };
    if (limitBody.price === undefined) {
      throw new WalletConnectError("MISSING_PRICE", "limit order needs a price");
    }
    resp = (await (client as any).placeLimitOrder(limitBody)) as OrderResp;
  } else {
    // FAK MARKET ORDER
    resp = (await client.placeMarketOrder(body)) as OrderResp;
  }

  if (resp?.ok === false) {
    throw new WalletConnectError(resp.code ?? "ORDER_REJECTED", resp.message ?? "order rejected by exchange");
  }
  if (resp?.errorMsg) {
    throw new WalletConnectError("ORDER_REJECTED", resp.errorMsg);
  }

  return {
    orderId: resp?.orderId ?? null,
    status: resp?.status ?? "unknown",
    makingAmount: resp?.makingAmount ?? null,
    takingAmount: resp?.takingAmount ?? null,
    raw: resp,
  };
}

export async function executeLiveBuy(
  tokenId: string,
  amountUsd: number,
  shares: number,
  maxPrice?: number,
  orderType: LiveOrderType = "FOK",
  timeframe?: number,
  prebuiltClient?: UnifiedClient
): Promise<LiveOrderResult> {
  return executeLiveOrder({
    tokenId,
    side: "BUY",
    amountUsd,
    shares,
    maxPrice,
    orderType,
    timeframe,
  }, prebuiltClient);
}

export async function executeLiveSell(
  tokenId: string,
  shares: number,
  minPrice?: number,
  orderType: LiveOrderType = "FAK",
  timeframe?: number,
  prebuiltClient?: UnifiedClient
): Promise<LiveOrderResult> {
  return executeLiveOrder({
    tokenId,
    side: "SELL",
    shares,
    minPrice,
    orderType,
    timeframe,
  }, prebuiltClient);
}

/**
 * Cancel an open order on the CLOB by orderId.
 * Used to unwind one leg when the other leg of a FOK pair fails.
 */
export async function cancelLiveOrder(orderId: string): Promise<void> {
  const cfg = await getLiveConfig();
  if (!cfg) return;
  try {
    const client = await buildSecureClient(cfg);
    await (client as unknown as { cancelOrder: (r: Record<string, unknown>) => Promise<unknown> })
      .cancelOrder({ orderId });
  } catch {
    // Best-effort cancel — if it fails, the order may have already fully filled
  }
}

// ---------------------------------------------------------------------------
// balances
// ---------------------------------------------------------------------------

export interface WalletBalances {
  depositAddress: string;
  cashUsd: number; // pUSD + USDC.e + native USDC at the deposit address
  pUsd: number;
  usdcE: number;
  usdcNative: number;
  isContract: boolean;
  positionsUsd: number | null;
  usingSignerAsDeposit: boolean;
}

/** Collateral snapshot. pUSD (2026+ accounts) + USDC.e (legacy), read on-chain. */
export async function getWalletBalances(timeframe?: number): Promise<WalletBalances> {
  const cfg = await getLiveConfig(timeframe);
  if (!cfg) throw new WalletConnectError("WALLET_NOT_CONNECTED", "wallet not connected");

  const { ethers } = await import("ethers");
  const signerAddress = cfg.address ?? new ethers.Wallet(cfg.privateKey).address;
  const depositAddress = cfg.funderAddress || signerAddress;

  const { readPositionsValue, readUsdcBalances } = await import("./chain");
  const [onchain, positionsUsd] = await Promise.all([
    readUsdcBalances(depositAddress),
    readPositionsValue(depositAddress),
  ]);

  return {
    depositAddress,
    cashUsd: onchain.total,
    pUsd: onchain.pUsd,
    usdcE: onchain.usdcE,
    usdcNative: onchain.usdcNative,
    isContract: onchain.isContract,
    positionsUsd,
    usingSignerAsDeposit: !cfg.funderAddress,
  };
}

export { maskKey };
