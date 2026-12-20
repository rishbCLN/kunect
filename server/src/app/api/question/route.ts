import { requireUserId } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { answerQuestion } from "@/lib/questions";

/** Answer today's question: { answer }. */
export const POST = route(async (req) => {
  const userId = await requireUserId();
  await answerQuestion(userId, (await readJson(req)).answer);
  return { ok: true };
});
