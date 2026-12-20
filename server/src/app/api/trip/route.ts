import { requireUserId } from "@/lib/auth";
import { ApiError, readJson, route } from "@/lib/errors";
import { answerTrip, endTrip, extendTrip, startTrip } from "@/lib/trips";

/**
 * Get there safe.
 *   { action: "start", placeId | to: "partner" | pin: { lat, lng, name? }, minutes,
 *     mode?: "walk" | "cab" | "auto", plate? }               tell your partner you're on the way
 *   { action: "extend", minutes: 15 | 30 | 60 }             running late: add time
 *   { action: "answer", answer: "fine" | "help" }           answer "Everything okay?" (Help works any time)
 */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  const body = await readJson(req);
  if (body.action === "start") return { ok: true, ...(await startTrip(userId, body)) };
  if (body.action === "extend") {
    await extendTrip(userId, body.minutes);
    return { ok: true };
  }
  if (body.action === "answer") {
    await answerTrip(userId, body.answer);
    return { ok: true };
  }
  throw new ApiError(400, 'Send action: "start", "extend" or "answer".');
});

/** End your trip before you arrive. */
export const DELETE = route(async () => {
  const userId = await requireUserId();
  await endTrip(userId);
  return { ok: true };
});
