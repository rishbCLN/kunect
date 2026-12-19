import { requireUserId } from "@/lib/auth";
import { route } from "@/lib/errors";
import { cancelRequest } from "@/lib/kunect";

export const POST = route(async () => {
  await cancelRequest(await requireUserId());
  return { ok: true };
});
