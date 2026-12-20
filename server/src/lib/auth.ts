/**
 * Sessions: a random token per signed-in phone. The app sends it as
 * `Authorization: Bearer <token>`; the server stores only its SHA-256 hash in the
 * `sessions` table, so signing out (or deleting the account) ends it at once.
 *
 * Passwords are hashed with bcrypt and never stored or returned in plain text.
 */
import crypto from "crypto";
import { headers } from "next/headers";
import { db, now, tx } from "./db";
import { ApiError } from "./errors";
import type { UserRow } from "./kunect";

const DAY = 24 * 60 * 60 * 1000;
/** A session ends after 30 days without use, and in any case a year after sign-in. */
const SESSION_MS = 30 * DAY;
const SESSION_MAX_MS = 365 * DAY;
/** last_seen_at is refreshed at most this often, so reads don't turn into writes. */
const TOUCH_EVERY = 60 * 60 * 1000;

const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/** Starts a session and returns its token, for the app to keep in secure storage. */
export async function createSession(userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString("base64url");
  const t = now();
  tx((d) => {
    d.prepare("DELETE FROM sessions WHERE expires_at < ?").run(t); // tidy up while we're here
    d.prepare("INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?)").run(
      hashToken(token),
      userId,
      t,
      t,
      t + SESSION_MS,
    );
  });
  return token;
}

async function requestToken(): Promise<string | null> {
  const auth = (await headers()).get("authorization");
  return auth?.startsWith("Bearer ") ? auth.slice(7).trim() || null : null;
}

/** Ends this phone's session. */
export async function destroySession(): Promise<void> {
  const token = await requestToken();
  if (token) db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}

/**
 * Ends the user's sessions on every phone. With `keepCurrent`, the phone making this request
 * stays signed in (used after a password change).
 */
export async function endSessions(userId: string, { keepCurrent = false } = {}): Promise<number> {
  const token = keepCurrent ? await requestToken() : null;
  const res = token
    ? db().prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?").run(userId, hashToken(token))
    : db().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  return res.changes;
}

/**
 * The address a request came from, for per-address rate limits, or null when it can't be known.
 *
 * Next.js only fills in X-Forwarded-For when the caller didn't send one, so on a server that
 * phones reach directly, anyone can write any address there. The address is therefore only used
 * behind a reverse proxy that adds the real one (nginx's $proxy_add_x_forwarded_for, Caddy,
 * a cloud load balancer): set KUNECT_TRUST_PROXY=1 there, and the last entry, which the proxy
 * wrote, is used. Without it, the per-account limits and the overall sign-up limit still apply.
 */
export async function clientIp(): Promise<string | null> {
  if (process.env.KUNECT_TRUST_PROXY !== "1") return null;
  const h = await headers();
  const chain = (h.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return (chain[chain.length - 1] ?? h.get("x-real-ip"))?.slice(0, 64) || null;
}

/** The signed-in user, or null. */
export async function getCurrentUser(): Promise<UserRow | null> {
  const token = await requestToken();
  if (!token) return null;
  const row = db()
    .prepare(
      `SELECT u.*, s.last_seen_at AS session_seen FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(hashToken(token), now()) as (UserRow & { session_seen: number }) | undefined;
  if (!row) return null;
  if (now() - row.session_seen > TOUCH_EVERY) {
    // Using the app keeps you signed in, the way phone apps usually work, up to the one-year cap.
    db()
      .prepare("UPDATE sessions SET last_seen_at = ?1, expires_at = min(created_at + ?2, ?1 + ?3) WHERE token_hash = ?4")
      .run(now(), SESSION_MAX_MS, SESSION_MS, hashToken(token));
  }
  const { session_seen: _seen, ...user } = row;
  return user;
}

/** The hash of this request's session, to tie a phone's push token to it. */
export async function currentSessionHash(): Promise<string> {
  const token = await requestToken();
  if (!token) throw new ApiError(401, "Please sign in again.");
  return hashToken(token);
}

/** The signed-in user's id; throws 401 when not signed in. */
export async function requireUserId(): Promise<string> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "Please sign in again.");
  return user.id;
}
