import { requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { shareLocation } from "@/lib/kunect";

/** { lat, lng, accuracy, speed?, activity?, battery?: { level: 0..1, charging } }. The extras count only if you share them. */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  const body = await readJson(req);
  return shareLocation(userId, { lat: body.lat, lng: body.lng, accuracy: body.accuracy, speed: body.speed, battery: body.battery, activity: body.activity });
});
