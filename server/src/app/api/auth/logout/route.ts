import { destroySession } from "@/lib/auth";
import { route } from "@/lib/errors";

export const POST = route(async () => {
  await destroySession();
  return { ok: true };
});
