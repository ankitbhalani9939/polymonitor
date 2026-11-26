import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { scheduleSlots } from "@/db/schema";
import { invalidateTickCache } from "@/lib/engine";
import { requireAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

function parseTf(req: Request): number {
  const tf = Number(new URL(req.url).searchParams.get("tf") ?? "300");
  return tf === 900 ? 900 : 300;
}

function parseTimeToMinuteOfDay(time: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(time.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

function validateSlot(tf: number, minuteOfDay: number): string | null {
  if (!Number.isInteger(minuteOfDay) || minuteOfDay < 0 || minuteOfDay > 1439) {
    return "minuteOfDay must be 0-1439";
  }
  const step = tf === 900 ? 15 : 5;
  if (minuteOfDay % step !== 0) {
    return `time must align to ${step}-minute candles`;
  }
  return null;
}

export async function GET(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;
  const tf = parseTf(req);
  const rows = await db
    .select()
    .from(scheduleSlots)
    .where(eq(scheduleSlots.timeframe, tf))
    .orderBy(desc(scheduleSlots.enabled), scheduleSlots.minuteOfDay);
  return NextResponse.json(rows);
}

export async function POST(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;
  const tf = parseTf(req);

  let body: { time?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const minuteOfDay = parseTimeToMinuteOfDay(String(body.time ?? ""));
  if (minuteOfDay === null) {
    return NextResponse.json({ error: "time must be HH:MM in UTC" }, { status: 400 });
  }
  const invalid = validateSlot(tf, minuteOfDay);
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

  try {
    const row = await db
      .insert(scheduleSlots)
      .values({ timeframe: tf, minuteOfDay, enabled: true })
      .returning();
    invalidateTickCache();
    return NextResponse.json(row[0]);
  } catch (e) {
    return NextResponse.json({ error: "slot already exists" }, { status: 409 });
  }
}

export async function PATCH(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;
  let body: { id?: number; enabled?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const upd = await db
    .update(scheduleSlots)
    .set({ enabled: body.enabled ?? true })
    .where(eq(scheduleSlots.id, Number(body.id)))
    .returning();
  invalidateTickCache();
  return NextResponse.json(upd[0] ?? null);
}

export async function DELETE(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;
  let body: { id?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
  await db.delete(scheduleSlots).where(eq(scheduleSlots.id, Number(body.id)));
  invalidateTickCache();
  return NextResponse.json({ ok: true });
}
