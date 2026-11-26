import { NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  checkPassword,
  createSessionToken,
  sessionCookieOptions,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: { password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  if (!checkPassword(String(body.password ?? ""))) {
    // blunt brute-force pacing
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ error: "INVALID_PASSWORD" }, { status: 401 });
  }

  const { token, expires } = createSessionToken();
  const res = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(expires));
  return res;
}
