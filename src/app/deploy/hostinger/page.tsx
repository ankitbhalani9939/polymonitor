import { readFile } from "node:fs/promises";
import path from "node:path";
import { DeployGuide } from "@/components/DeployGuide";

export const dynamic = "force-dynamic";

export default async function HostingerDeployPage() {
  let md = "";
  try {
    md = await readFile(
      path.join(process.cwd(), "DEPLOYMENT_HOSTINGER.md"),
      "utf8"
    );
  } catch {
    md =
      "# Guide unavailable\n\nDEPLOYMENT_HOSTINGER.md could not be read from the server.";
  }
  const banner = `> **Other guides:** [Local & generic VPS](/deploy) · [Cloudflare Workers + Neon DB](/deploy/cf)\n\n`;
  return <DeployGuide md={banner + md} />;
}
