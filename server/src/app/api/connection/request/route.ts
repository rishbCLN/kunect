import { clientIp, requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { requestConnection } from "@/lib/kunect";

/** Send a connection request to the person who owns this invite code. */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  const body = await readJson(req);
  await requestConnection(userId, body.code, await clientIp());
  return { ok: true };
});
