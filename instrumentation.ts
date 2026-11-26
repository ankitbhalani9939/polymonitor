/**
 * Next.js Instrumentation Hook — loaded once when the server process starts.
 *
 * Boots the background engine tick loop so market monitoring, scheduled
 * auto-exec, and trade settlement all keep running even when no browser
 * is connected.
 */
export async function register() {
  // The instrumentation hook runs in the Node.js runtime only.
  // process.env.NEXT_RUNTIME is "nodejs" in the app server and
  // "edge" in edge workers — we only want Node.js.
  if (process.env.NEXT_RUNTIME === "edge") return;

  const { startBackgroundRunner } = await import("./src/lib/engine");
  startBackgroundRunner();
}
