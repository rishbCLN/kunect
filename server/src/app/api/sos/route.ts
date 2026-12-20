import { requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { resolveSos, sendSos } from "@/lib/sos";

/** Send an SOS, or refresh the spot of the one that's on: { lat?, lng?, accuracy?, battery? }. */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  return { ok: true, ...(await sendSos(userId, await readJson(req))) };
});

/** "I'm safe": ends your SOS and tells your partner. */
export const DELETE = route(async () => {
  const userId = await requireUserId();
  await resolveSos(userId);
  return { ok: true };
});
