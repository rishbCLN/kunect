import { destroySession, requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { deleteAccount } from "@/lib/kunect";

/** Deletes the account, ends any connection and removes all of the user's data: { password }. */
export const DELETE = route(async (req) => {
  const userId = await requireUserId();
  const body = await readJson(req);
  await deleteAccount(userId, body.password);
  await destroySession();
  return { ok: true };
});
