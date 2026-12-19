import { requireUserId } from "@/lib/auth";
import { ApiError, readJson, route } from "@/lib/errors";
import { setPaused } from "@/lib/kunect";

/** Pause or resume sharing for both partners: { paused: boolean } */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  const body = await readJson(req);
  // Only a real true or false counts: a missing or garbled value must never decline or resume.
  if (typeof body.paused !== "boolean") throw new ApiError(400, "Send paused: true or false.");
  await setPaused(userId, body.paused);
  return { ok: true };
});
