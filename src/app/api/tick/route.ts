import { NextResponse } from "next/server";
import { runTick } from "@/lib/engine";
import { requireAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { searchParams } = new URL(req.url);
    const force = searchParams.get("force") === "1";
    const snap = await runTick(force);
    return NextResponse.json(snap, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "tick failed" },
      { status: 502 }
    );
  }
}
