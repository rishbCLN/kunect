import { endSessions, requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { changePassword } from "@/lib/kunect";

/**
 * Change your password: { current, password }. Every other phone is signed out, so someone
 * who knew the old password loses access; this phone stays signed in.
 */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  const body = await readJson(req);
  await changePassword(userId, { current: body.current, password: body.password });
  const signedOut = await endSessions(userId, { keepCurrent: true });
  return { ok: true, signedOut };
});
