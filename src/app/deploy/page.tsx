import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { DeployGuide } from "@/components/DeployGuide";

export const dynamic = "force-dynamic";

export default async function DeployPage() {
  let md = "";
  try {
    md = await readFile(path.join(process.cwd(), "DEPLOYMENT.md"), "utf8");
  } catch {
    md = "# Guide unavailable\n\nDEPLOYMENT.md could not be read from the server.";
  }
  const banner = `> **Also available:** [Cloudflare Workers + Neon DB](/deploy/cf) · [Hostinger KVM1 Lithuania](/deploy/hostinger)\n\n`;
  return <DeployGuide md={banner + md} />;
}
