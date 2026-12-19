import { requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { shareLocation } from "@/lib/kunect";

export const POST = route(async (req) => {
  const userId = await requireUserId();
  const body = await readJson(req);
  return shareLocation(userId, { lat: body.lat, lng: body.lng, accuracy: body.accuracy });
});
