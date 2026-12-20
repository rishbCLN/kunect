import { requireUserId } from "@/lib/auth";
import { route } from "@/lib/errors";
import { ringPartner, stopRing } from "@/lib/ring";

/** Ring your partner's phone (if they allowed it). */
export const POST = route(async () => {
  const userId = await requireUserId();
  return { ok: true, ...(await ringPartner(userId)) };
});

/** Stop the ring: "Found it" on the phone that rings, or cancel on the one that rang. */
export const DELETE = route(async () => {
  const userId = await requireUserId();
  await stopRing(userId);
  return { ok: true };
});
