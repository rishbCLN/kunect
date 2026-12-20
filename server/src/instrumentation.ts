// Runs once when the server starts (Next.js calls register before serving requests).
// Starts the watch that checks every open trip and SOS on its own: see src/lib/watch.ts.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startWatch } = await import("./lib/watch");
  startWatch();
}
