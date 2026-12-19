// GET / tells whoever opens the server's address (for example the phone app's
// "Test connection" button, or you in a browser) that the Kunect API is running.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ service: "kunect-api", ok: true, time: new Date().toISOString() });
}
