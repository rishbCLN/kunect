import { currentSessionHash, requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { registerToken, removeToken } from "@/lib/push";

/** This phone's Expo push token: { token, platform: "ios" | "android" }. Tied to this session. */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  registerToken(userId, await currentSessionHash(), await readJson(req));
  return { ok: true };
});

/** Stop pushes to this phone: { token }. */
export const DELETE = route(async (req) => {
  const userId = await requireUserId();
  removeToken(userId, await readJson(req));
  return { ok: true };
});
