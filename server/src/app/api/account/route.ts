import { destroySession, requireUserId } from "@/lib/auth";
import { route } from "@/lib/errors";
import { deleteAccount } from "@/lib/kunect";

/** Deletes the account, ends any connection and removes all of the user's data. */
export const DELETE = route(async () => {
  const userId = await requireUserId();
  await deleteAccount(userId);
  await destroySession();
  return { ok: true };
});
