import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// AES-256-GCM envelope encryption for secrets stored in the database wallet row.
// Key is derived from SESSION_SECRET (recommended) or falls back to the admin
// password — rotating whichever was used invalidates stored secrets (by design).

function vaultKey(): Buffer {
  const material =
    process.env.SESSION_SECRET ?? `vault:v1:${process.env.ADMIN_PASSWORD ?? "crosshair"}`;
  return createHash("sha256").update(material).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", vaultKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${data.toString("base64url")}`;
}

export function decryptSecret(payload: string): string {
  const [v, ivB, tagB, dataB] = payload.split(".");
  if (v !== "v1" || !ivB || !tagB || !dataB) throw new Error("bad vault payload");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    vaultKey(),
    Buffer.from(ivB, "base64url")
  );
  decipher.setAuthTag(Buffer.from(tagB, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function maskKey(pk: string): string {
  const clean = pk.startsWith("0x") ? pk : `0x${pk}`;
  if (clean.length < 12) return "0x••••";
  return `${clean.slice(0, 6)}…${clean.slice(-4)}`;
}
