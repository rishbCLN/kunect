import { requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { updateSharing } from "@/lib/signals";

/** Switch your own extras on or off: { battery?: boolean, motion?: boolean }. */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  const sharing = await updateSharing(userId, await readJson(req));
  return { ok: true, sharing };
});
