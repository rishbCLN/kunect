import { requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { proposeInterval, respondToInterval } from "@/lib/kunect";

/**
 * { action: "propose", minutes: 5 | 10 | 15 | 30 | 60 }
 * { action: "accept" } | { action: "decline" }   (decline by the proposer withdraws it)
 */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  const body = await readJson(req);
  if (body.action === "propose") await proposeInterval(userId, body.minutes);
  else if (body.action === "accept") await respondToInterval(userId, true);
  else if (body.action === "decline") await respondToInterval(userId, false);
  else return Response.json({ error: "Unknown action." }, { status: 400 });
  return { ok: true };
});
