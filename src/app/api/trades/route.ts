import { NextResponse } from "next/server";
import { db } from "@/db";
import { trades } from "@/db/schema";
import { desc } from "drizzle-orm";
import { closeTrade, getSettings, openTrade, runTick } from "@/lib/engine";
import type { Direction } from "@/lib/types";
import { requireAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireAuth();
  if (denied) return denied;
  const rows = await db.select().from(trades).orderBy(desc(trades.id)).limit(50);
  return NextResponse.json(rows);
}

export async function POST(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;
  let body: { action?: string; direction?: Direction; timeframe?: number; shares?: number; id?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  if (body.action === "open") {
    if (body.direction !== "A" && body.direction !== "B") {
      return NextResponse.json({ error: "direction must be A|B" }, { status: 400 });
    }
    if (body.timeframe !== 300 && body.timeframe !== 900) {
      return NextResponse.json({ error: "invalid timeframe" }, { status: 400 });
    }
    const s = await getSettings(body.timeframe);
    const result = await openTrade({
      direction: body.direction,
      timeframe: body.timeframe,
      shares: Number.isFinite(Number(body.shares)) ? Number(body.shares) : Number(s.tradeSize),
      source: "manual",
    });
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 409 });
    }
    await runTick(true);
    return NextResponse.json(result);
  }

  if (body.action === "close") {
    if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
    const result = await closeTrade(Number(body.id));
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 409 });
    }
    await runTick(true);
    return NextResponse.json(result);
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
