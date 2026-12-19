import { endSessions, requireUserId } from "@/lib/auth";
import { route } from "@/lib/errors";

/** Signs you out on every phone, this one included. */
export const POST = route(async () => {
  const userId = await requireUserId();
  const signedOut = await endSessions(userId);
  return { ok: true, signedOut };
});
