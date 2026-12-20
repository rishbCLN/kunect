/**
 * Nudges: the smallest way to say "I'm here". One tap sends your partner thinking-of-you, a hug,
 * a kiss or a wave; their phone plays a matching haptic pattern and the screen bursts with it.
 * The idea behind Widgetable's and Locket's daily taps: low effort, so it happens often.
 *
 * Nudges don't go in the alerts list (they'd bury the important ones), but they do reach a
 * closed phone as a push on its own quiet channel. They share nothing about where you are, so
 * they work while paused. At most 30 an hour.
 */
import { iso, now, tx, type Db } from "./db";
import { nameOf, partnerOf, requireActive, type ConnectionRow } from "./core";
import { ApiError } from "./errors";
import { RULES, take } from "./limits";
import { queuePush } from "./push";
import type { NudgeKind, NudgeState } from "./types";

export const NUDGES: Record<NudgeKind, { emoji: string; text: (who: string) => string }> = {
  thinking: { emoji: "💗", text: (who) => `${who} is thinking of you` },
  hug: { emoji: "🫂", text: (who) => `${who} sent you a hug` },
  kiss: { emoji: "😘", text: (who) => `${who} sent you a kiss` },
  wave: { emoji: "👋", text: (who) => `${who} says hi` },
};

export async function sendNudge(userId: string, rawKind: unknown): Promise<void> {
  if (typeof rawKind !== "string" || !(rawKind in NUDGES)) throw new ApiError(400, `Send one of: ${Object.keys(NUDGES).join(", ")}.`);
  const kind = rawKind as NudgeKind;
  tx((d) => requireActive(d, userId)); // refuse before counting
  take(`nudge:user:${userId}`, RULES.nudge);
  tx((d) => {
    const c = requireActive(d, userId);
    d.prepare("INSERT INTO nudges (connection_id, from_id, kind, created_at) VALUES (?, ?, ?, ?)").run(c.id, userId, kind, now());
    const who = nameOf(d, userId);
    queuePush(d, partnerOf(c, userId), "nudge", `${NUDGES[kind].emoji} ${who}`, NUDGES[kind].text(who));
  });
}

export function nudgesFor(d: Db, c: ConnectionRow, userId: string): NudgeState {
  const partnerId = partnerOf(c, userId);
  const last = d
    .prepare("SELECT id, kind, created_at FROM nudges WHERE connection_id = ? AND from_id = ? ORDER BY id DESC LIMIT 1")
    .get(c.id, partnerId) as { id: number; kind: NudgeKind; created_at: number } | undefined;
  const count = (who: string) =>
    d.prepare("SELECT count(*) FROM nudges WHERE connection_id = ? AND from_id = ? AND created_at > ?").pluck().get(c.id, who, now() - 24 * 60 * 60_000) as number;
  return {
    lastFromPartner: last ? { id: last.id, kind: last.kind, at: iso(last.created_at) } : null,
    day: { mine: count(userId), partner: count(partnerId) },
  };
}
