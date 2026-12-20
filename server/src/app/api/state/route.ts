import { requireUserId } from "@/lib/auth";
import { route } from "@/lib/errors";
import { getState } from "@/lib/kunect";
import { rememberTimeZone } from "@/lib/questions";

export const dynamic = "force-dynamic";

/** Everything the app shows. X-Kunect-Time-Zone (the phone's zone) sets when "today" starts. */
export const GET = route(async (req) => {
  const userId = await requireUserId();
  rememberTimeZone(userId, req.headers.get("x-kunect-time-zone"));
  return getState(userId);
});
