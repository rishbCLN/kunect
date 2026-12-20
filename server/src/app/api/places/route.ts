import { requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { addPlace, removePlace } from "@/lib/places";

/** Save a place for both of you: { name, emoji?, lat, lng, radius: 100 | 200 | 500 }. */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  return { ok: true, ...(await addPlace(userId, await readJson(req))) };
});

/** Remove a place: { id }. */
export const DELETE = route(async (req) => {
  const userId = await requireUserId();
  await removePlace(userId, (await readJson(req)).id);
  return { ok: true };
});
