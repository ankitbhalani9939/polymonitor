// Direct Polygon reads for USDC collateral held by a Polymarket deposit wallet.
// The CLOB's balance endpoint only reports the *funder* it was configured with,
// so we also read the token contracts directly — that always works for a
// correct address, regardless of API-credential state.

const RPCS = [
  process.env.POLYGON_RPC_URL,
  "https://polygon-bor-rpc.publicnode.com",
  "https://1rpc.io/matic",
  "https://polygon.drpc.org",
].filter((u): u is string => Boolean(u));

// Polymarket collateral tokens. New accounts (2026+) hold pUSD — the
// CollateralToken v2 — while legacy accounts hold bridged USDC.e.
export const PUSD = "0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB";
export const USDC_E = "0x2791bca1f2de4661ed88a30c99a7a9449aa84174";
export const USDC_NATIVE = "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359";

const HEADERS = {
  "Content-Type": "application/json",
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
};

async function rpcCall(method: string, params: unknown[]): Promise<string> {
  let lastErr: unknown = null;
  for (const url of RPCS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: HEADERS,
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        cache: "no-store",
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) throw new Error(`rpc ${res.status}`);
      const json = (await res.json()) as { result?: string; error?: { message?: string } };
      if (json.error) throw new Error(json.error.message ?? "rpc error");
      if (typeof json.result === "string") return json.result;
      throw new Error("empty rpc result");
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(lastErr instanceof Error ? lastErr.message : "all polygon rpcs failed");
}

function hexToUsd(hex: string, decimals = 6): number {
  if (!hex || hex === "0x") return 0;
  return Number(BigInt(hex)) / 10 ** decimals;
}

/** ERC-20 balanceOf(address) for a token, in human units. */
export async function erc20Balance(token: string, owner: string): Promise<number> {
  const data = `0x70a08231000000000000000000000000${owner.replace(/^0x/, "").toLowerCase()}`;
  return hexToUsd(await rpcCall("eth_call", [{ to: token, data }, "latest"]));
}

/** True when the address is a deployed contract (i.e. a real proxy/deposit wallet). */
export async function isContract(address: string): Promise<boolean> {
  try {
    const code = await rpcCall("eth_getCode", [address, "latest"]);
    return typeof code === "string" && code.length > 2;
  } catch {
    return false;
  }
}

export interface OnChainBalances {
  address: string;
  pUsd: number;
  usdcE: number;
  usdcNative: number;
  total: number;
  isContract: boolean;
}

export async function readUsdcBalances(address: string): Promise<OnChainBalances> {
  const [pUsd, usdcE, usdcNative, contract] = await Promise.all([
    erc20Balance(PUSD, address).catch(() => 0),
    erc20Balance(USDC_E, address).catch(() => 0),
    erc20Balance(USDC_NATIVE, address).catch(() => 0),
    isContract(address),
  ]);
  return {
    address,
    pUsd,
    usdcE,
    usdcNative,
    total: pUsd + usdcE + usdcNative,
    isContract: contract,
  };
}

/** Open-position market value from Polymarket's data API. */
export async function readPositionsValue(address: string): Promise<number | null> {
  try {
    const res = await fetch(
      `https://data-api.polymarket.com/value?user=${address.toLowerCase()}`,
      { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(9000) }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { value?: number }[];
    const v = Array.isArray(json) ? json[0]?.value : undefined;
    return typeof v === "number" ? v : null;
  } catch {
    return null;
  }
}
