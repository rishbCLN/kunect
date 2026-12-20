import { requireUserId } from "@/lib/auth";
import { route } from "@/lib/errors";
import { newInviteCode } from "@/lib/kunect";

/** Swaps your invite code for a new one. The old code stops working at once. */
export const POST = route(async () => {
  const userId = await requireUserId();
  return { ok: true, inviteCode: await newInviteCode(userId) };
});
