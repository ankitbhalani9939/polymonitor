import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const SESSION_COOKIE = "ch_admin_session";
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000; // 7 days

/** Admin password: set ADMIN_PASSWORD in env (default shown in-app logs only). */
export function adminPassword(): string {
  return process.env.ADMIN_PASSWORD ?? "crosshair";
}

function secret(): string {
  return (
    process.env.SESSION_SECRET ?? `crosshair-session:v1:${adminPassword()}`
  );
}

function hmac(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

export function createSessionToken(): { token: string; expires: number } {
  const expires = Date.now() + SESSION_TTL_MS;
  const payload = `admin.${expires}`;
  return { token: `${payload}.${hmac(payload)}`, expires };
}

export function verifySessionToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "admin") return false;
  const [, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = hmac(`admin.${expStr}`);
  if (sig.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(sig, "utf8"), Buffer.from(expected, "utf8"));
  } catch {
    return false;
  }
}

export function checkPassword(input: string): boolean {
  const expected = adminPassword();
  const a = Buffer.from(String(input ?? ""));
  const b = Buffer.from(expected);
  if (a.length !== b.length) {
    // still burn an HMAC to keep timing roughly constant
    hmac(String(input ?? ""));
    return false;
  }
  return timingSafeEqual(a, b);
}

/** Server-side session check (server components / route handlers). */
export async function isAuthenticated(): Promise<boolean> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

export function sessionCookieOptions(expires: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expires),
  };
}

/** Guard for API route handlers — returns a 401 response when unauthenticated. */
export async function requireAuth(): Promise<NextResponse | null> {
  if (await isAuthenticated()) return null;
  return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
}
