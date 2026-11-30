import { NextResponse } from "next/server";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { trades } from "@/db/schema";
import { requireAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const tf = searchParams.get("tf"); // "300" | "900" | null (all)
  const status = searchParams.get("status"); // "settled" | "closed" | "error" | "all" | null
  const direction = searchParams.get("direction"); // "A" | "B" | null
  const mode = searchParams.get("mode"); // "paper" | "live" | null
  const dateFrom = searchParams.get("from"); // ISO date "2026-01-15" or null
  const dateTo = searchParams.get("to"); // ISO date or null
  const page = Math.max(1, Number(searchParams.get("page") ?? "1"));
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? "50")));
  const offset = (page - 1) * limit;

  const conditions = [];

  // Only closed positions (not open)
  const statusFilter = status === "all"
    ? inArray(trades.status, ["settled", "closed", "error", "open"])
    : status
      ? eq(trades.status, status)
      : inArray(trades.status, ["settled", "closed", "error"]);
  conditions.push(statusFilter);

  if (tf) conditions.push(eq(trades.timeframe, Number(tf)));
  if (direction === "A" || direction === "B") conditions.push(eq(trades.direction, direction));
  if (mode === "paper" || mode === "live") conditions.push(eq(trades.mode, mode));

  if (dateFrom) {
    const fromMs = new Date(dateFrom).getTime();
    if (Number.isFinite(fromMs)) conditions.push(gte(trades.createdTsMs, fromMs));
  }
  if (dateTo) {
    const toMs = new Date(dateTo).getTime() + 86400000; // end of that day
    if (Number.isFinite(toMs)) conditions.push(lte(trades.createdTsMs, toMs));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, countResult] = await Promise.all([
    db
      .select()
      .from(trades)
      .where(where)
      .orderBy(desc(trades.createdTsMs))
      .limit(limit)
      .offset(offset),
    db
      .select({ cnt: sql<string>`count(*)` })
      .from(trades)
      .where(where),
  ]);

  const total = Number(countResult[0]?.cnt ?? 0);

  return NextResponse.json({
    trades: rows.map((r) => ({
      id: r.id,
      createdTsMs: r.createdTsMs,
      timeframe: r.timeframe,
      candleStart: r.candleStart,
      candleEnd: r.candleEnd,
      direction: r.direction,
      mode: r.mode,
      source: r.source,
      status: r.status,
      legs: r.legs,
      stakeTotal: Number(r.stakeTotal),
      payout: r.payout === null ? null : Number(r.payout),
      pnl: r.pnl === null ? null : Number(r.pnl),
      note: r.note,
      resolvedTsMs: r.resolvedTsMs,
    })),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  });
}
