/**
 * Rate limits: how many tries a person (or a network address) gets in a window.
 *
 * Counts live in the `rate_limits` table, so they hold across restarts and across server
 * processes sharing the database. Each key is a fixed window: the first try starts it, and
 * when it has passed the count starts again from zero.
 *
 * Why these numbers (OWASP Authentication Cheat Sheet, NIST SP 800-63B):
 *  - Failed sign-ins are counted per account, so rotating addresses doesn't help a guesser,
 *    and per address, so one address can't spray many accounts. The account limit is a
 *    temporary slow-down, never a permanent lock that a stranger could trigger on purpose.
 *  - Invite codes are 6 characters from 32 (about a billion codes). At 10 tries an hour per
 *    account, guessing anyone's code would take tens of thousands of years.
 */
import { db, now } from "./db";
import { ApiError } from "./errors";

export interface Rule {
  max: number;
  windowMs: number;
}

const MIN = 60_000;
const HOUR = 60 * MIN;

export const RULES = {
  /** Wrong passwords for one email. Cleared by a successful sign-in. */
  loginEmail: { max: 10, windowMs: 15 * MIN },
  /** Wrong passwords from one address, across all emails. */
  loginIp: { max: 50, windowMs: 15 * MIN },
  /** New accounts from one address (only known behind a proxy, see clientIp), and from everyone. */
  signupIp: { max: 10, windowMs: HOUR },
  signupAll: { max: 300, windowMs: HOUR },
  /** Connection requests (each one looks up an invite code) per person and per address. */
  pairUser: { max: 10, windowMs: HOUR },
  pairIp: { max: 30, windowMs: HOUR },
  /** New invite codes per person. */
  newCode: { max: 5, windowMs: 24 * HOUR },
  /** Ringing your partner's phone. */
  ring: { max: 3, windowMs: 10 * MIN },
  /** New SOS alerts (refreshing the spot of one that's on doesn't count). */
  sos: { max: 5, windowMs: HOUR },
  /** Nudges (thinking of you, hugs...). */
  nudge: { max: 30, windowMs: HOUR },
  /** Wrong current password when changing it or deleting the account. */
  reauth: { max: 5, windowMs: 15 * MIN },
} satisfies Record<string, Rule>;

interface Row {
  count: number;
  window_start: number;
}

function read(key: string, rule: Rule): Row | null {
  const row = db().prepare("SELECT count, window_start FROM rate_limits WHERE key = ?").get(key) as Row | undefined;
  if (!row || now() >= row.window_start + rule.windowMs) return null;
  return row;
}

function tooMany(row: Row, rule: Rule): never {
  const seconds = Math.max(1, Math.ceil((row.window_start + rule.windowMs - now()) / 1000));
  const minutes = Math.ceil(seconds / 60);
  const wait = minutes >= 60 ? `${Math.ceil(minutes / 60)} hour${minutes > 60 ? "s" : ""}` : `${minutes} minute${minutes === 1 ? "" : "s"}`;
  throw new ApiError(429, `Too many tries. Please wait ${wait} and try again.`, { retryAfter: seconds });
}

/** Throws 429 if `key` has used up its tries. Doesn't count this try. */
export function assertAllowed(key: string, rule: Rule): void {
  const row = read(key, rule);
  if (row && row.count >= rule.max) tooMany(row, rule);
}

/** Counts one try against `key`. */
export function record(key: string, rule: Rule): void {
  const t = now();
  const row = read(key, rule);
  if (!row) {
    db().prepare("INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT (key) DO UPDATE SET count = 1, window_start = excluded.window_start").run(key, t);
    // Old windows are useless; drop a few while we're here so the table stays small.
    db().prepare("DELETE FROM rate_limits WHERE window_start < ?").run(t - 2 * 24 * HOUR);
  } else {
    db().prepare("UPDATE rate_limits SET count = count + 1 WHERE key = ?").run(key);
  }
}

/** Checks and counts in one step: for limits on every try, not only failed ones. */
export function take(key: string, rule: Rule): void {
  assertAllowed(key, rule);
  record(key, rule);
}

/** Forgets the tries for `key` (after a successful sign-in, for example). */
export function clear(key: string): void {
  db().prepare("DELETE FROM rate_limits WHERE key = ?").run(key);
}
