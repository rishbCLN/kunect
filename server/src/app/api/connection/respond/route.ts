import { requireUserId } from "@/lib/auth";
import { ApiError, readJson, route } from "@/lib/errors";
import { respondToRequest } from "@/lib/kunect";

/** Accept or decline a connection request: { accept: boolean } */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  const body = await readJson(req);
  // Only a real true or false counts: a missing or garbled value must never decline or resume.
  if (typeof body.accept !== "boolean") throw new ApiError(400, "Send accept: true or false.");
  await respondToRequest(userId, body.accept);
  return { ok: true };
});
