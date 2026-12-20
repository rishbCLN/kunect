/**
 * The daily question: one question a day for the two of you, the habit at the heart of Paired
 * (4.6 stars, an App Store Editors' Choice). You answer first; your partner's answer appears once
 * you have. A streak counts the days in a row you both answered.
 *
 * The questions are light on purpose: easy to answer in a minute, fun to read back.
 */
import crypto from "crypto";
import { db, now, tx, type Db } from "./db";
import { nameOf, notify, partnerOf, requireActive, type ConnectionRow } from "./core";
import { ApiError } from "./errors";
import type { QuestionState } from "./types";

export const QUESTIONS = [
  "What's one small thing I did recently that made your day?",
  "If we had a free Saturday with no plans, how would you want to spend it?",
  "What song reminds you of us?",
  "What's a place you'd love to go together, and why there?",
  "What were you most proud of this week?",
  "What's a food you could eat every day with me?",
  "What's something you've wanted to tell me but haven't yet?",
  "Which memory of us do you replay the most?",
  "What's one thing on your mind today?",
  "What would your perfect morning look like?",
  "What's a habit of mine you secretly like?",
  "If we started a tiny business together, what would it be?",
  "What made you laugh the hardest lately?",
  "What's something you're looking forward to this month?",
  "Which three words describe us right now?",
  "What's a skill you'd love us to learn together?",
  "When do you feel most like yourself?",
  "What's the best gift you've ever been given?",
  "What would you like more of from me this week?",
  "If today had a colour, what would it be?",
  "What's a movie we should watch together next?",
  "What did you dream about recently?",
  "What's one thing that stressed you out today?",
  "What's your favourite thing about where you live?",
  "What's a tiny tradition we should start?",
  "When did you last feel really cared for?",
  "If you could relive one day of ours, which would it be?",
  "What's something you changed your mind about this year?",
  "Who's someone you'd like us to spend more time with?",
  "What would you title this chapter of your life?",
  "What's your go-to comfort snack?",
  "What's one goal you'd like my help with?",
  "What do you think we're really good at together?",
  "What's a question you'd like to ask me?",
  "Which season feels most like us?",
  "What's a little luxury you love?",
  "Where were you happiest as a kid?",
  "What's the most spontaneous thing you'd do with me?",
  "What's something new you learned this week?",
  "What would make tomorrow great?",
  "Which photo of us is your favourite, and why?",
  "What's one thing you're grateful for today?",
  "If we swapped lives for a day, what would surprise you?",
  "What's your idea of a perfect date night in?",
  "What's a fear you've gotten over?",
  "What's one word for how you feel right now?",
  "What's something you'd like us to do less of?",
  "Which fictional couple are we most like?",
  "What's a compliment you'll never forget?",
  "If you had an extra hour today, what would you do with it?",
  "What's a city you'd love to live in for a month?",
  "What's one thing about me that surprised you?",
  "What does a good weekend need, for you?",
  "What would you put in a time capsule for us?",
  "What's a small win from today?",
  "Which smell instantly makes you happy?",
  "What's one thing you'd like to try this year?",
  "What do you need more of lately: rest, fun or company?",
  "What's your favourite way to be comforted?",
  "What's a song you'd dedicate to me today?",
] as const;

/** Today's date (YYYY-MM-DD) in a time zone, falling back to UTC. */
export function dayIn(timeZone: string | null, at = now()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timeZone ?? "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  } catch {
    return new Date(at).toISOString().slice(0, 10);
  }
}

/** Keeps the phone's time zone, so "today" turns over at its midnight. Ignores anything invalid. */
export function rememberTimeZone(userId: string, tz: string | null) {
  if (!tz || tz.length > 64) return;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
  } catch {
    return;
  }
  db().prepare("UPDATE users SET time_zone = ? WHERE id = ? AND time_zone IS NOT ?").run(tz, userId, tz);
}

function dayOf(d: Db, c: ConnectionRow): string {
  return dayIn(d.prepare("SELECT time_zone FROM users WHERE id = ?").pluck().get(c.requester_id) as string | null);
}

/** The same question for both of you on a given day; each couple goes through them in its own order. */
export function questionFor(connectionId: string, day: string): string {
  const offset = crypto.createHash("sha256").update(connectionId).digest().readUInt32BE(0);
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  return QUESTIONS[(offset + n) % QUESTIONS.length];
}

function answerOf(d: Db, connectionId: string, day: string, userId: string): string | null {
  return (d.prepare("SELECT answer FROM question_answers WHERE connection_id = ? AND day = ? AND user_id = ?").pluck().get(connectionId, day, userId) as string | undefined) ?? null;
}

export async function answerQuestion(userId: string, raw: unknown): Promise<void> {
  const answer = typeof raw === "string" ? raw.trim() : "";
  if (answer.length < 1 || [...answer].length > 500) throw new ApiError(400, "Write an answer (up to 500 characters).");
  tx((d) => {
    const c = requireActive(d, userId);
    const day = dayOf(d, c);
    if (answerOf(d, c.id, day, userId)) throw new ApiError(409, "You've already answered today's question.");
    d.prepare("INSERT INTO question_answers (connection_id, day, user_id, answer, created_at) VALUES (?, ?, ?, ?, ?)").run(c.id, day, userId, answer, now());
    const partnerId = partnerOf(c, userId);
    const who = nameOf(d, userId);
    notify(
      d,
      partnerId,
      "question_answered",
      answerOf(d, c.id, day, partnerId) ? `${who} answered today's question too. See what they said.` : `${who} answered today's question. Answer yours to see theirs.`,
      who,
    );
  });
}

export function questionStateFor(d: Db, c: ConnectionRow, userId: string): QuestionState {
  const partnerId = partnerOf(c, userId);
  const day = dayOf(d, c);
  const mine = answerOf(d, c.id, day, userId);
  const theirs = answerOf(d, c.id, day, partnerId);
  // Days in a row you both answered, counting back from today (or yesterday, if today isn't done).
  const both = new Set(
    d
      .prepare("SELECT day FROM question_answers WHERE connection_id = ? GROUP BY day HAVING count(*) = 2")
      .pluck()
      .all(c.id) as string[],
  );
  let streak = 0;
  let cursor = Date.parse(`${day}T00:00:00Z`);
  if (!both.has(day)) cursor -= 86_400_000;
  while (both.has(new Date(cursor).toISOString().slice(0, 10))) {
    streak++;
    cursor -= 86_400_000;
  }
  return { day, text: questionFor(c.id, day), mine, partner: mine ? theirs : null, partnerAnswered: theirs != null, streak };
}
