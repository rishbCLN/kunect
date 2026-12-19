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

const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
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
    db().prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?").run(now(), hashToken(token));
  }
  const { session_seen: _seen, ...user } = row;
  return user;
}

/** The signed-in user's id; throws 401 when not signed in. */
export async function requireUserId(): Promise<string> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "Please sign in again.");
  return user.id;
}
