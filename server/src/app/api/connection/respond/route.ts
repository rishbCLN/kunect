import { requireUserId } from "@/lib/auth";
import { ApiError, readJson, route } from "@/lib/errors";
import { respondToRequest } from "@/lib/kunect";

/** Accept or decline a connection request: { accept: boolean, block?: boolean } (block only with a decline). */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  const body = await readJson(req);
  // Only a real true or false counts: a missing or garbled value must never decline or resume.
  if (typeof body.accept !== "boolean") throw new ApiError(400, "Send accept: true or false.");
  if (body.block !== undefined && typeof body.block !== "boolean") throw new ApiError(400, "Send block: true or false.");
  await respondToRequest(userId, body.accept, body.block === true);
  return { ok: true };
});
