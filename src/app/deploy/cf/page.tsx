import { readFile } from "node:fs/promises";
import path from "node:path";
import { DeployGuide } from "@/components/DeployGuide";

export const dynamic = "force-dynamic";

export default async function CloudflareDeployPage() {
  let md = "";
  try {
    md = await readFile(
      path.join(process.cwd(), "DEPLOYMENT_CLOUDFLARE.md"),
      "utf8"
    );
  } catch {
    md =
      "# Guide unavailable\n\nDEPLOYMENT_CLOUDFLARE.md could not be read from the server.";
  }
  const banner = `> **Other guides:** [Local & VPS (generic)](/deploy) · [Hostinger KVM1 Lithuania](/deploy/hostinger)\n\n`;
  return <DeployGuide md={banner + md} />;
}
