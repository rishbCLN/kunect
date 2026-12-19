import { requireUserId } from "@/lib/auth";
import { route } from "@/lib/errors";
import { disconnect } from "@/lib/kunect";

/** Either partner can end the connection at any time. Both are notified. */
export const POST = route(async () => {
  await disconnect(await requireUserId());
  return { ok: true };
});
