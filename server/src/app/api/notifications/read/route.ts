import { requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { markNotificationsRead } from "@/lib/kunect";

/** Mark alerts read: {} for all of them, or { upTo: ISO time } for those up to the newest one shown. */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  const body = await readJson(req);
  await markNotificationsRead(userId, body.upTo);
  return { ok: true };
});
