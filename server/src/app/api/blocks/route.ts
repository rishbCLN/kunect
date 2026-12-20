import { requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { unblock } from "@/lib/kunect";

/** Unblock someone: { id } for one person, or { all: true } for everyone you blocked. */
export const DELETE = route(async (req) => {
  const userId = await requireUserId();
  await unblock(userId, await readJson(req));
  return { ok: true };
});
