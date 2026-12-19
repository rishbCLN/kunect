import { requireUserId } from "@/lib/auth";
import { route } from "@/lib/errors";
import { markNotificationsRead } from "@/lib/kunect";

export const POST = route(async () => {
  await markNotificationsRead(await requireUserId());
  return { ok: true };
});
