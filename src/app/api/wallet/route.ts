import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { walletConfig } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { invalidateTickCache } from "@/lib/engine";
import { encryptSecret, maskKey } from "@/lib/vault";
import {
  getLiveConfig,
  getWalletBalances,
  getGeoEligibility,
  normalizePrivateKey,
  validateWalletConfig,
  WalletConnectError,
  type WalletBalances,
} from "@/lib/live";

export const dynamic = "force-dynamic";

function getTf(url: string): number {
  const tf = Number(new URL(url).searchParams.get("tf") ?? "300");
  return tf === 900 ? 900 : 300;
}

export async function GET(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;

  const tf = getTf(req.url);
  const cfg = await getLiveConfig(tf);
  if (!cfg) return NextResponse.json({ connected: false, tf });

  let balance: WalletBalances | null = null;
  let balanceError: string | null = null;
  const [geo] = await Promise.all([
    getGeoEligibility(),
    getWalletBalances(tf)
      .then((v) => { balance = v; })
      .catch((e) => { balanceError = e instanceof Error ? e.message : "balance read failed"; }),
  ]);

  return NextResponse.json({
    connected: true,
    tf,
    address: cfg.address ?? null,
    funderAddress: cfg.funderAddress ?? null,
    walletType: cfg.walletType ?? null,
    source: cfg.source,
    maskedKey: maskKey(cfg.privateKey),
    balance,
    balanceError,
    geo,
  });
}

export async function POST(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;

  const tf = getTf(req.url);

  let body: { privateKey?: string; funderAddress?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const privateKey = normalizePrivateKey(String(body.privateKey ?? ""));
  if (!/^0x[0-9a-fA-F]{64}$/.test(privateKey)) {
    return NextResponse.json({ error: "INVALID_KEY" }, { status: 400 });
  }
  const funder = String(body.funderAddress ?? "").trim();
  const funderAddress = /^0x[0-9a-fA-F]{40}$/.test(funder) ? funder : null;

  let resolution: Awaited<ReturnType<typeof validateWalletConfig>>;
  try {
    resolution = await validateWalletConfig({ privateKey, funderAddress: funderAddress ?? undefined });
  } catch (e) {
    if (e instanceof WalletConnectError) {
      return NextResponse.json({ error: e.code, message: e.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: "VALIDATION_FAILED", message: e instanceof Error ? e.message : "failed" },
      { status: 400 }
    );
  }

  const resolvedFunder = resolution.wallet;
  const walletType = resolution.walletType;

  await db
    .insert(walletConfig)
    .values({
      id: tf,
      pkEnc: encryptSecret(privateKey),
      address: resolution.address,
      funderAddress: resolvedFunder,
      signatureType: walletType,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: walletConfig.id,
      set: {
        pkEnc: encryptSecret(privateKey),
        address: resolution.address,
        funderAddress: resolvedFunder,
        signatureType: walletType,
        updatedAt: new Date(),
      },
    });

  invalidateTickCache();
  return NextResponse.json({
    connected: true,
    tf,
    address: resolution.address,
    funderAddress: resolvedFunder,
    walletType,
    maskedKey: maskKey(privateKey),
  });
}

export async function PATCH(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;

  const tf = getTf(req.url);

  let body: { funderAddress?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const rows = await db.select().from(walletConfig).where(eq(walletConfig.id, tf)).limit(1);
  if (!rows[0]) return NextResponse.json({ error: "WALLET_NOT_CONNECTED" }, { status: 409 });

  const patch: { funderAddress?: string; updatedAt: Date } = { updatedAt: new Date() };
  if (body.funderAddress !== undefined) {
    const addr = String(body.funderAddress).trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) {
      return NextResponse.json({ error: "INVALID_ADDRESS" }, { status: 400 });
    }
    patch.funderAddress = addr;
  }

  await db.update(walletConfig).set(patch).where(eq(walletConfig.id, tf));
  invalidateTickCache();
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;
  const tf = getTf(req.url);
  await db.delete(walletConfig).where(eq(walletConfig.id, tf));
  invalidateTickCache();
  return NextResponse.json({ ok: true });
}
