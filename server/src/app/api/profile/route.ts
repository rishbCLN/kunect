import { requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { updateProfile } from "@/lib/kunect";

/**
 * Change your profile: { name?, emoji?, vibe?, mood? }. Only the fields you send change;
 * send null (or "") for emoji, vibe or mood to clear it.
 */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  await updateProfile(userId, await readJson(req));
  return { ok: true };
});
