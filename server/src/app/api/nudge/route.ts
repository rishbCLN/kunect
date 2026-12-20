import { requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { sendNudge } from "@/lib/nudges";

/** Send your partner a nudge: { kind: "thinking" | "hug" | "kiss" | "wave" }. */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  await sendNudge(userId, (await readJson(req)).kind);
  return { ok: true };
});
