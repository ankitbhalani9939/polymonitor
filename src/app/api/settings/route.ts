import { NextResponse } from "next/server";
import { db } from "@/db";
import { settings as settingsTbl } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSettings, invalidateTickCache, toSettingsDto } from "@/lib/engine";
import { getGeoEligibility, liveReady } from "@/lib/live";
import { requireAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;
  const { searchParams } = new URL(req.url);
  const tf = Number(searchParams.get("tf") ?? "300");
  if (tf !== 300 && tf !== 900) {
    return NextResponse.json({ error: "invalid tf" }, { status: 400 });
  }
  const s = await getSettings(tf);
  return NextResponse.json(await toSettingsDto(s));
}

export async function POST(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;
  let body: {
    tf?: number;
    threshold?: number;
    autoTrade?: boolean;
    tradeSize?: number;
    mode?: "paper" | "live";
    orderType?: "FOK" | "FAK";
    fakSlippage?: number;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const tf = body.tf ?? 300;
  if (tf !== 300 && tf !== 900) {
    return NextResponse.json({ error: "invalid tf" }, { status: 400 });
  }

  const patch: Partial<{
    threshold: string;
    autoTrade: boolean;
    tradeSize: string;
    mode: string;
    orderType: string;
    fakSlippage: string;
    updatedAt: Date;
  }> = { updatedAt: new Date() };

  if (body.threshold !== undefined) {
    const t = Number(body.threshold);
    if (!Number.isFinite(t) || t < 0.7 || t > 0.99) {
      return NextResponse.json({ error: "threshold must be 0.70–0.99" }, { status: 400 });
    }
    patch.threshold = t.toFixed(4);
  }
  if (body.tradeSize !== undefined) {
    const s = Math.round(Number(body.tradeSize));
    if (!Number.isFinite(s) || s < 1 || s > 10_000) {
      return NextResponse.json({ error: "share size must be 1–10,000" }, { status: 400 });
    }
    patch.tradeSize = s.toFixed(0);
  }
  if (body.autoTrade !== undefined) patch.autoTrade = Boolean(body.autoTrade);
  if (body.orderType !== undefined) {
    if (body.orderType !== "FOK" && body.orderType !== "FAK") {
      return NextResponse.json({ error: "orderType must be FOK|FAK" }, { status: 400 });
    }
    patch.orderType = body.orderType;
  }
  if (body.fakSlippage !== undefined) {
    const slip = Number(body.fakSlippage);
    if (!Number.isFinite(slip) || slip < 0.01 || slip > 0.15) {
      return NextResponse.json({ error: "fakSlippage must be 0.01-0.15" }, { status: 400 });
    }
    patch.fakSlippage = slip.toFixed(4);
  }
  if (body.mode !== undefined) {
    if (body.mode !== "paper" && body.mode !== "live") {
      return NextResponse.json({ error: "mode must be paper|live" }, { status: 400 });
    }
    if (body.mode === "live") {
      if (!(await liveReady(tf))) {
        return NextResponse.json({ error: "WALLET_NOT_CONNECTED" }, { status: 400 });
      }
      const geo = await getGeoEligibility(true);
      if (geo.blocked) {
        return NextResponse.json(
          {
            error: "REGION_RESTRICTED",
            country: geo.country,
            region: geo.region,
            message: geo.error ?? "Polymarket blocks new orders from this server region",
          },
          { status: 403 }
        );
      }
    }
    patch.mode = body.mode;
  }

  await db
    .insert(settingsTbl)
    .values({ id: tf, ...patch })
    .onConflictDoUpdate({ target: settingsTbl.id, set: patch });

  invalidateTickCache();
  const s = await getSettings(tf);
  return NextResponse.json(await toSettingsDto(s));
}
