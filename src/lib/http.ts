import { execFile as execFileCb } from "node:child_process";
import { promisify } from "node:util";

const execFile = promisify(execFileCb);

export interface JsonRequestOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

function headerEntries(headers?: Record<string, string>): [string, string][] {
  return Object.entries(headers ?? {}).filter(([, v]) => v !== undefined && v !== "");
}

/**
 * Some local Node installations/TLS stacks fail with a bare `fetch failed`
 * against Polymarket while `curl` works normally. This helper tries native
 * fetch first, then falls back to curl automatically.
 */
export async function requestJson<T = unknown>(
  url: string,
  opts: JsonRequestOptions = {}
): Promise<T> {
  const method = opts.method ?? "GET";
  const timeoutMs = opts.timeoutMs ?? 12_000;

  let fetchError: string | null = null;
  try {
    const res = await fetch(url, {
      method,
      headers: opts.headers,
      body: opts.body,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`http ${res.status}`);
    return (await res.json()) as T;
  } catch (e) {
    fetchError = e instanceof Error ? e.message : String(e);
  }

  try {
    const args = ["-sS", "-L", "--fail", "--max-time", String(Math.ceil(timeoutMs / 1000))];
    if (method === "POST") args.push("-X", "POST");
    for (const [k, v] of headerEntries(opts.headers)) args.push("-H", `${k}: ${v}`);
    if (opts.body !== undefined) args.push("--data-binary", opts.body);
    args.push(url);

    const { stdout } = await execFile("curl", args, {
      timeout: timeoutMs + 2_000,
      maxBuffer: 8 * 1024 * 1024,
    });
    return JSON.parse(stdout) as T;
  } catch (e) {
    const curlError = e instanceof Error ? e.message : String(e);
    throw new Error(`fetch failed: ${fetchError ?? "unknown"}; curl failed: ${curlError}`);
  }
}
