/**
 * Kunect's rules live here. Every API route calls one of these functions.
 *
 * The consent rules this file enforces (the database enforces them too, see DATABASE.md):
 *  1. A connection is always between exactly two people, and both must say yes.
 *  2. While it is active, sharing is symmetric: both share, both see.
 *  3. Either partner can pause (pauses sharing for BOTH) or disconnect at any time.
 *  4. When a connection ends, both are notified, all shared locations are deleted,
 *     and it can only start again through a new request that the other person accepts.
 *  5. Locations are accepted only at the agreed interval, never continuously.
 *  6. Changing the interval needs both partners to agree.
 */
import crypto from "crypto";
import { db, iso, newId, now, tx, type Db } from "./db";
import { ApiError } from "./errors";
import { assertAllowed, clear, record, RULES, take } from "./limits";
import { checkNewPassword, dummyHash, hashPassword, needsUpgrade, verifyPassword } from "./passwords";
import {
  ALLOWED_INTERVALS,
  DEFAULT_INTERVAL,
  type EndReason,
  type NotificationType,
  type Persona,
  type PublicUser,
  type Vibe,
  VIBES,
  type SharedLocation,
  type StateResponse,
} from "./types";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** A request nobody answers ends by itself after this long, so no one is held "pending" forever. */
export const REQUEST_TTL_MS = 7 * DAY;
/** After a no, the same person can ask again only after this long (longer if they keep asking). */
const DECLINE_COOLDOWN_MS = DAY;
const REPEAT_DECLINE_COOLDOWN_MS = 7 * DAY;
/** Shown for every code that can't be used, so the reply never says why (busy, blocked, waiting). */
const CODE_UNAVAILABLE = "That code can't be used right now. Ask your partner to check their Kunect.";
/** A share is accepted up to this long before the interval is over (clock drift, timers). */
const EARLY_GRACE_MS = 30_000;
const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

// ---------------------------------------------------------------------------
// Rows, as stored
// ---------------------------------------------------------------------------

export interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  invite_code: string;
  created_at: number;
  emoji: string | null;
  vibe: Vibe | null;
  mood: string | null;
}

interface ConnectionRow {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "active" | "ended";
  interval_minutes: number;
  created_at: number;
  activated_at: number | null;
  sharing_since: number | null;
  paused_by: string | null;
  paused_at: number | null;
}

interface LocationRow {
  lat: number;
  lng: number;
  accuracy_m: number | null;
  recorded_at: number;
}

// ---------------------------------------------------------------------------
// Helpers (all run inside a transaction)
// ---------------------------------------------------------------------------

function makeInviteCode(d: Db): string {
  const taken = d.prepare("SELECT 1 FROM users WHERE invite_code = ?");
  for (;;) {
    let code = "";
    for (let i = 0; i < 6; i++) code += INVITE_ALPHABET[crypto.randomInt(INVITE_ALPHABET.length)];
    if (!taken.get(code)) return code;
  }
}

function toPersona(u: UserRow): Persona {
  return { id: u.id, name: u.name, emoji: u.emoji, vibe: u.vibe, mood: u.mood };
}

function toPublic(u: UserRow): PublicUser {
  return { ...toPersona(u), email: u.email, inviteCode: u.invite_code, joinedAt: iso(u.created_at) };
}

function getUser(d: Db, id: string): UserRow {
  const user = d.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
  if (!user) throw new ApiError(401, "Please sign in again.");
  return user;
}

/** The user's current (pending or active) connection, if any. The schema allows at most one. */
function openConnection(d: Db, userId: string): ConnectionRow | undefined {
  return d
    .prepare(
      `SELECT c.* FROM connections c
       JOIN connection_members m ON m.connection_id = c.id
       WHERE m.user_id = ? AND m.is_open = 1`,
    )
    .get(userId) as ConnectionRow | undefined;
}

function requireActive(d: Db, userId: string): ConnectionRow {
  const c = openConnection(d, userId);
  if (!c || c.status !== "active") throw new ApiError(409, "You don't have an active connection.");
  return c;
}

function partnerOf(c: ConnectionRow, userId: string): string {
  return c.requester_id === userId ? c.addressee_id : c.requester_id;
}

function nameOf(d: Db, id: string): string {
  return (d.prepare("SELECT name FROM users WHERE id = ?").pluck().get(id) as string | undefined) ?? "Your partner";
}

function notify(d: Db, userId: string, type: NotificationType, message: string) {
  // The schema keeps only the newest 50 per person.
  d.prepare("INSERT INTO notifications (id, user_id, type, message, created_at) VALUES (?, ?, ?, ?, ?)").run(
    newId(),
    userId,
    type,
    message,
    now(),
  );
}

function latestPoint(d: Db, connectionId: string, userId: string): LocationRow | undefined {
  return d
    .prepare(
      `SELECT lat, lng, accuracy_m, recorded_at FROM locations
       WHERE connection_id = ? AND user_id = ?
       ORDER BY recorded_at DESC, id DESC LIMIT 1`,
    )
    .get(connectionId, userId) as LocationRow | undefined;
}

function toShared(p: LocationRow | undefined): SharedLocation | null {
  return p ? { lat: p.lat, lng: p.lng, accuracy: p.accuracy_m, createdAt: iso(p.recorded_at) } : null;
}

/** Ends a connection. The schema then frees both people and deletes everything they shared. */
function endConnection(d: Db, c: ConnectionRow, by: string, reason: EndReason) {
  d.prepare(
    `UPDATE connections
     SET status = 'ended', ended_at = ?, ended_by = ?, end_reason = ?, paused_by = NULL, paused_at = NULL
     WHERE id = ?`,
  ).run(now(), by, reason, c.id);
}

function shareCount(d: Db, connectionId: string, userId: string): number {
  return (d.prepare("SELECT share_count FROM connection_members WHERE connection_id = ? AND user_id = ?").pluck().get(connectionId, userId) as number | undefined) ?? 0;
}

function cleanName(value: unknown): string {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (name.length < 1 || name.length > 40) throw new ApiError(400, "Please enter a name (up to 40 characters).");
  return name;
}

function cleanEmail(value: unknown): string {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    throw new ApiError(400, "Please enter a valid email address.");
  }
  return email;
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export async function signUp(input: { name: unknown; email: unknown; password: unknown }, ip: string | null): Promise<UserRow> {
  const signupKey = ip ? `signup:ip:${ip}` : null;
  if (signupKey) assertAllowed(signupKey, RULES.signupIp);
  assertAllowed("signup:all", RULES.signupAll);
  const name = cleanName(input.name);
  const email = cleanEmail(input.email);
  const password = checkNewPassword(input.password, { email, name });
  const passwordHash = await hashPassword(password);

  const user = tx((d) => {
    if (d.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
      throw new ApiError(409, "An account with this email already exists. Try signing in.");
    }
    const user: UserRow = { id: newId(), name, email, password_hash: passwordHash, invite_code: makeInviteCode(d), created_at: now(), emoji: null, vibe: null, mood: null };
    d.prepare(
      "INSERT INTO users (id, name, email, password_hash, invite_code, created_at, emoji, vibe, mood) VALUES (@id, @name, @email, @password_hash, @invite_code, @created_at, @emoji, @vibe, @mood)",
    ).run(user);
    return user;
  });
  // Only accounts actually made count toward the address's limit, not typos in the form.
  if (signupKey) record(signupKey, RULES.signupIp);
  record("signup:all", RULES.signupAll);
  return user;
}

export async function logIn(input: { email: unknown; password: unknown }, ip: string | null): Promise<UserRow> {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase().slice(0, 120) : "";
  const password = typeof input.password === "string" ? input.password : "";
  // Counted per email whether or not it has an account, so the limit itself reveals nothing.
  const emailKey = `login:email:${email}`;
  const ipKey = ip ? `login:ip:${ip}` : null;
  if (ipKey) assertAllowed(ipKey, RULES.loginIp);
  assertAllowed(emailKey, RULES.loginEmail);
  const user = db().prepare("SELECT * FROM users WHERE email = ?").get(email) as UserRow | undefined;
  // Always run one bcrypt comparison and give the same message, so neither the
  // reply nor its timing reveals which emails have accounts.
  const matches = await verifyPassword(password, user?.password_hash ?? (await dummyHash()));
  if (!user || !matches) {
    record(emailKey, RULES.loginEmail);
    if (ipKey) record(ipKey, RULES.loginIp);
    throw new ApiError(401, "That email and password don't match.");
  }
  clear(emailKey);
  if (needsUpgrade(user.password_hash)) {
    // Moves accounts from before long-password support onto the new hash, now that we know the password.
    db().prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(await hashPassword(password), user.id);
  }
  return user;
}

/** Checks the signed-in person's password again before something sensitive. */
async function reauthenticate(userId: string, password: unknown): Promise<UserRow> {
  const key = `reauth:user:${userId}`;
  assertAllowed(key, RULES.reauth);
  const user = getUser(db(), userId);
  if (typeof password !== "string" || !(await verifyPassword(password, user.password_hash))) {
    record(key, RULES.reauth);
    throw new ApiError(403, "That password isn't right.");
  }
  clear(key);
  return user;
}

/** Changes the password. The caller then signs out every other phone (see the route). */
export async function changePassword(userId: string, input: { current: unknown; password: unknown }): Promise<void> {
  const user = await reauthenticate(userId, input.current);
  const password = checkNewPassword(input.password, { email: user.email, name: user.name });
  if (await verifyPassword(password, user.password_hash)) throw new ApiError(400, "That's your current password. Pick a new one.");
  db().prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(await hashPassword(password), userId);
}

export async function deleteAccount(userId: string, password: unknown): Promise<void> {
  // Deleting can't be undone, so it asks for the password, like changing it does.
  await reauthenticate(userId, password);
  tx((d) => {
    const user = getUser(d, userId);
    const c = openConnection(d, userId);
    if (c) {
      const partnerId = partnerOf(c, userId);
      const wasActive = c.status === "active";
      endConnection(d, c, userId, "account_deleted");
      notify(
        d,
        partnerId,
        wasActive ? "disconnected" : "request_cancelled",
        wasActive
          ? `${user.name} deleted their Kunect account, so your connection has ended. Location sharing has stopped for both of you.`
          : `${user.name} deleted their Kunect account, so the connection request between you was cancelled.`,
      );
    }
    // Cascades to their sessions, alerts, locations and connections (see DATABASE.md).
    d.prepare("DELETE FROM users WHERE id = ?").run(userId);
  });
}

// ---------------------------------------------------------------------------
// Pairing
// ---------------------------------------------------------------------------

/**
 * Ends requests that have waited longer than REQUEST_TTL_MS. Runs whenever pairing state is
 * read or changed, so an old request is gone the moment anyone could notice it.
 */
function expireRequests(d: Db) {
  const stale = d
    .prepare("SELECT * FROM connections WHERE status = 'pending' AND created_at < ?")
    .all(now() - REQUEST_TTL_MS) as ConnectionRow[];
  for (const c of stale) {
    // No ended_by: nobody ended it, time did.
    d.prepare("UPDATE connections SET status = 'ended', ended_at = ?, end_reason = 'cancelled' WHERE id = ?").run(now(), c.id);
    notify(d, c.requester_id, "request_cancelled", `Your request to ${nameOf(d, c.addressee_id)} expired after 7 days without an answer. You can send a new one.`);
    notify(d, c.addressee_id, "request_cancelled", `The connection request from ${nameOf(d, c.requester_id)} expired after 7 days.`);
  }
}

const isBlocked = (d: Db, blocker: string, blocked: string) =>
  !!d.prepare("SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?").get(blocker, blocked);

/** When `fromId` may ask `toId` again after being declined, or null if they may now. */
function cooldownUntil(d: Db, fromId: string, toId: string): number | null {
  const declines = d
    .prepare(
      `SELECT ended_at FROM connections
       WHERE requester_id = ? AND addressee_id = ? AND end_reason = 'declined' AND ended_at > ?
       ORDER BY ended_at DESC`,
    )
    .pluck()
    .all(fromId, toId, now() - 30 * DAY) as number[];
  if (declines.length === 0) return null;
  const until = declines[0] + (declines.length >= 2 ? REPEAT_DECLINE_COOLDOWN_MS : DECLINE_COOLDOWN_MS);
  return until > now() ? until : null;
}

function waitText(ms: number): string {
  const hours = Math.ceil(ms / HOUR);
  return hours >= 24 ? `${Math.ceil(hours / 24)} day${hours > 24 ? "s" : ""}` : `${hours} hour${hours === 1 ? "" : "s"}`;
}

export async function requestConnection(userId: string, rawCode: unknown, ip: string | null): Promise<void> {
  const code = typeof rawCode === "string" ? rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
  if (code.length !== 6) throw new ApiError(400, "Invite codes are 6 characters long.");
  // Every lookup counts, right or wrong, so nobody can work through codes.
  if (ip) take(`pair:ip:${ip}`, RULES.pairIp);
  take(`pair:user:${userId}`, RULES.pairUser);

  tx((d) => {
    expireRequests(d);
    const me = getUser(d, userId);
    const target = d.prepare("SELECT * FROM users WHERE invite_code = ?").get(code) as UserRow | undefined;
    if (!target) throw new ApiError(404, "No one has that invite code. Check it and try again.");
    if (target.id === me.id) throw new ApiError(400, "That's your own invite code. Ask your partner for theirs.");
    if (openConnection(d, me.id)) throw new ApiError(409, "You already have a connection or a pending request.");
    if (isBlocked(d, me.id, target.id)) {
      throw new ApiError(409, "You blocked this person. Unblock them in your profile to send a request.");
    }
    // Busy or blocked: the same words, so whoever typed the code learns nothing about its owner.
    if (isBlocked(d, target.id, me.id) || openConnection(d, target.id)) throw new ApiError(409, CODE_UNAVAILABLE);
    const until = cooldownUntil(d, me.id, target.id);
    if (until) {
      // They already know they were declined (they got an alert), so this says nothing new.
      throw new ApiError(429, `They said no recently. You can ask again in ${waitText(until - now())}.`, {
        retryAfter: Math.ceil((until - now()) / 1000),
      });
    }
    d.prepare(
      "INSERT INTO connections (id, requester_id, addressee_id, status, interval_minutes, created_at) VALUES (?, ?, ?, 'pending', ?, ?)",
    ).run(newId(), me.id, target.id, DEFAULT_INTERVAL, now());
    notify(d, target.id, "request_received", `${me.name} wants to connect with you on Kunect. Nothing is shared unless you accept.`);
  });
}

/**
 * Accept or decline the waiting request. Declining with `block` also stops this person from
 * ever sending another request; they're told only that it was declined.
 */
export async function respondToRequest(userId: string, accept: boolean, block = false): Promise<void> {
  if (accept && block) throw new ApiError(400, "You can't accept and block at the same time.");
  tx((d) => {
    expireRequests(d);
    const c = openConnection(d, userId);
    if (!c || c.status !== "pending") throw new ApiError(409, "There's no request waiting for you.");
    if (c.requester_id === userId) throw new ApiError(403, "Your partner needs to answer this request.");
    const me = getUser(d, userId);
    if (accept) {
      const t = now();
      d.prepare("UPDATE connections SET status = 'active', activated_at = ?, sharing_since = ? WHERE id = ?").run(t, t, c.id);
      notify(d, c.requester_id, "request_accepted", `${me.name} accepted. You're connected, and location sharing is on for both of you every ${c.interval_minutes} minutes.`);
    } else {
      endConnection(d, c, userId, "declined");
      if (block) d.prepare("INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)").run(userId, c.requester_id, now());
      notify(d, c.requester_id, "request_declined", `${me.name} declined your connection request.`);
    }
  });
}

/** Removes a block, or every block with `all`. */
export async function unblock(userId: string, input: { id?: unknown; all?: unknown }): Promise<void> {
  if (input.all === true) {
    db().prepare("DELETE FROM blocks WHERE blocker_id = ?").run(userId);
    return;
  }
  if (typeof input.id !== "string") throw new ApiError(400, "Say who to unblock.");
  const res = db().prepare("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?").run(userId, input.id);
  if (res.changes === 0) throw new ApiError(404, "That person isn't blocked.");
}

/**
 * Gives you a new invite code. The old one stops working at once, so a code that got around
 * (a screenshot, a group chat) can't be used by anyone else. A request already sent stays.
 */
export async function newInviteCode(userId: string): Promise<string> {
  take(`code:user:${userId}`, RULES.newCode);
  return tx((d) => {
    getUser(d, userId);
    const code = makeInviteCode(d);
    d.prepare("UPDATE users SET invite_code = ? WHERE id = ?").run(code, userId);
    return code;
  });
}

export async function cancelRequest(userId: string): Promise<void> {
  tx((d) => {
    const c = openConnection(d, userId);
    if (!c || c.status !== "pending" || c.requester_id !== userId) {
      throw new ApiError(409, "You don't have a request to cancel.");
    }
    const partnerId = partnerOf(c, userId);
    endConnection(d, c, userId, "cancelled");
    notify(d, partnerId, "request_cancelled", `${nameOf(d, userId)} cancelled their connection request.`);
  });
}

export async function disconnect(userId: string): Promise<void> {
  tx((d) => {
    const c = requireActive(d, userId);
    const partnerId = partnerOf(c, userId);
    const myName = nameOf(d, userId);
    const partnerName = nameOf(d, partnerId);
    endConnection(d, c, userId, "disconnected");
    // Both partners are always told when the connection drops.
    notify(d, userId, "disconnected", `You disconnected from ${partnerName}. Location sharing has stopped for both of you, and your shared locations were deleted.`);
    notify(d, partnerId, "disconnected", `${myName} disconnected. Location sharing has stopped for both of you. You can connect again only if you both agree.`);
  });
}

// ---------------------------------------------------------------------------
// Pause / resume (always for both partners)
// ---------------------------------------------------------------------------

export async function setPaused(userId: string, paused: boolean): Promise<void> {
  tx((d) => {
    const c = requireActive(d, userId);
    const partnerId = partnerOf(c, userId);
    const myName = nameOf(d, userId);
    if (paused) {
      if (c.paused_by) throw new ApiError(409, "Sharing is already paused.");
      d.prepare("UPDATE connections SET paused_by = ?, paused_at = ? WHERE id = ?").run(userId, now(), c.id);
      notify(d, partnerId, "paused", `${myName} paused location sharing. Neither of you is sharing until they resume.`);
    } else {
      if (!c.paused_by) throw new ApiError(409, "Sharing isn't paused.");
      if (c.paused_by !== userId) {
        throw new ApiError(403, `${nameOf(d, c.paused_by)} paused sharing, so only they can resume it.`);
      }
      d.prepare("UPDATE connections SET paused_by = NULL, paused_at = NULL, sharing_since = ? WHERE id = ?").run(now(), c.id);
      d.prepare("UPDATE connection_members SET quiet_alert_sent = 0 WHERE connection_id = ?").run(c.id);
      notify(d, partnerId, "resumed", `${myName} resumed location sharing for both of you.`);
    }
  });
}

// ---------------------------------------------------------------------------
// Sharing interval (both must agree)
// ---------------------------------------------------------------------------

interface ProposalRow {
  proposed_by: string;
  minutes: number;
  created_at: number;
}

function getProposal(d: Db, connectionId: string): ProposalRow | undefined {
  return d.prepare("SELECT proposed_by, minutes, created_at FROM interval_proposals WHERE connection_id = ?").get(connectionId) as
    | ProposalRow
    | undefined;
}

/**
 * Sets the agreed interval. The "gone quiet" clock starts again from now: under the old interval
 * a partner may not have been due for a long time, and must not be reported as quiet for that.
 */
function changeInterval(d: Db, connectionId: string, minutes: number) {
  d.prepare("UPDATE connections SET interval_minutes = ?, sharing_since = ? WHERE id = ?").run(minutes, now(), connectionId);
  d.prepare("UPDATE connection_members SET quiet_alert_sent = 0 WHERE connection_id = ?").run(connectionId);
}

export async function proposeInterval(userId: string, rawMinutes: unknown): Promise<void> {
  const minutes = Number(rawMinutes);
  if (!ALLOWED_INTERVALS.includes(minutes as (typeof ALLOWED_INTERVALS)[number])) {
    throw new ApiError(400, `Choose one of: ${ALLOWED_INTERVALS.join(", ")} minutes.`);
  }
  tx((d) => {
    const c = requireActive(d, userId);
    const existing = getProposal(d, c.id);
    if (existing && existing.proposed_by !== userId && existing.minutes === minutes) {
      // Both partners now want the same interval: that's agreement.
      changeInterval(d, c.id, minutes);
      d.prepare("DELETE FROM interval_proposals WHERE connection_id = ?").run(c.id);
      notify(d, existing.proposed_by, "interval_accepted", `${nameOf(d, userId)} agreed. You now share every ${minutes} minutes.`);
      return;
    }
    if (minutes === c.interval_minutes) {
      if (existing && existing.proposed_by === userId) {
        throw new ApiError(400, "That's already your interval. Use Withdraw to take back your suggestion.");
      }
      if (existing) throw new ApiError(400, "That's already your interval. Use Keep current to decline the suggestion.");
      throw new ApiError(400, "That's already your interval.");
    }
    // A new suggestion replaces any earlier one: there is only ever one per connection.
    d.prepare("DELETE FROM interval_proposals WHERE connection_id = ?").run(c.id);
    d.prepare("INSERT INTO interval_proposals (connection_id, proposed_by, minutes, created_at) VALUES (?, ?, ?, ?)").run(c.id, userId, minutes, now());
    notify(d, partnerOf(c, userId), "interval_proposed", `${nameOf(d, userId)} suggested sharing every ${minutes} minutes instead of every ${c.interval_minutes}. It changes only if you accept.`);
  });
}

export async function respondToInterval(userId: string, accept: boolean): Promise<void> {
  tx((d) => {
    const c = requireActive(d, userId);
    const p = getProposal(d, c.id);
    if (!p) throw new ApiError(409, "There's no interval change waiting.");
    if (p.proposed_by === userId) {
      // The person who suggested it can withdraw it.
      if (accept) throw new ApiError(403, "Your partner needs to accept this change.");
      d.prepare("DELETE FROM interval_proposals WHERE connection_id = ?").run(c.id);
      notify(d, partnerOf(c, userId), "interval_declined", `${nameOf(d, userId)} withdrew their suggestion. You still share every ${c.interval_minutes} minutes.`);
      return;
    }
    d.prepare("DELETE FROM interval_proposals WHERE connection_id = ?").run(c.id);
    if (accept) {
      changeInterval(d, c.id, p.minutes);
      notify(d, p.proposed_by, "interval_accepted", `${nameOf(d, userId)} agreed. You now share every ${p.minutes} minutes.`);
    } else {
      notify(d, p.proposed_by, "interval_declined", `${nameOf(d, userId)} kept the interval at every ${c.interval_minutes} minutes.`);
    }
  });
}

// ---------------------------------------------------------------------------
// Locations
// ---------------------------------------------------------------------------

function nextShareTime(d: Db, c: ConnectionRow, userId: string): number | null {
  const last = latestPoint(d, c.id, userId);
  return last ? last.recorded_at + c.interval_minutes * 60_000 : null;
}

export async function shareLocation(
  userId: string,
  input: { lat: unknown; lng: unknown; accuracy: unknown },
): Promise<{ sentAt: string; nextShareAt: string }> {
  // Only real numbers count: Number(null), Number("") and Number(false) are all 0.
  const lat = typeof input.lat === "number" ? input.lat : NaN;
  const lng = typeof input.lng === "number" ? input.lng : NaN;
  const accuracy =
    typeof input.accuracy === "number" && Number.isFinite(input.accuracy) && input.accuracy >= 0 ? input.accuracy : null;
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new ApiError(400, "That location isn't valid.");
  }

  return tx((d) => {
    const c = requireActive(d, userId);
    if (c.paused_by) throw new ApiError(409, "Sharing is paused, so your location wasn't sent.");
    const next = nextShareTime(d, c, userId);
    if (next && now() < next - EARLY_GRACE_MS) {
      throw new ApiError(429, `Kunect shares every ${c.interval_minutes} minutes, so it's too early to send again.`, { nextShareAt: iso(next) });
    }
    const sentAt = now();
    // The schema checks consent again and keeps only the newest 20 points per person.
    d.prepare("INSERT INTO locations (connection_id, user_id, lat, lng, accuracy_m, recorded_at) VALUES (?, ?, ?, ?, ?, ?)").run(
      c.id,
      userId,
      Math.round(lat * 1e6) / 1e6,
      Math.round(lng * 1e6) / 1e6,
      accuracy == null ? null : Math.round(accuracy),
      sentAt,
    );
    d.prepare("UPDATE connection_members SET quiet_alert_sent = 0 WHERE connection_id = ? AND user_id = ?").run(c.id, userId);
    return { sentAt: iso(sentAt), nextShareAt: iso(sentAt + c.interval_minutes * 60_000) };
  });
}

/**
 * If a partner's updates stop arriving (their app was closed, their phone died,
 * location permission was turned off), BOTH partners get one alert.
 */
function checkQuietPartners(d: Db, c: ConnectionRow) {
  if (c.status !== "active" || c.paused_by) return;
  const limitMs = (c.interval_minutes * 2 + 2) * 60_000;
  const members = d
    .prepare("SELECT user_id, quiet_alert_sent FROM connection_members WHERE connection_id = ?")
    .all(c.id) as Array<{ user_id: string; quiet_alert_sent: number }>;
  for (const m of members) {
    if (m.quiet_alert_sent) continue;
    const since = Math.max(latestPoint(d, c.id, m.user_id)?.recorded_at ?? 0, c.sharing_since ?? 0);
    if (!since || now() - since < limitMs) continue;
    const mins = Math.round((now() - since) / 60_000);
    notify(d, partnerOf(c, m.user_id), "quiet", `No location update from ${nameOf(d, m.user_id)} for ${mins} minutes. Their Kunect app may be closed or offline.`);
    notify(d, m.user_id, "quiet", `Your location hasn't been shared for ${mins} minutes. Keep Kunect open so sharing continues, or pause it if you'd like a break.`);
    d.prepare("UPDATE connection_members SET quiet_alert_sent = 1 WHERE connection_id = ? AND user_id = ?").run(c.id, m.user_id);
  }
}

// ---------------------------------------------------------------------------
// Dashboard state
// ---------------------------------------------------------------------------

export async function getState(userId: string): Promise<StateResponse> {
  return tx((d) => {
    expireRequests(d);
    const me = getUser(d, userId);
    const c = openConnection(d, userId);
    if (c) checkQuietPartners(d, c);

    let connection: StateResponse["connection"] = null;
    let myLatest: SharedLocation | null = null;
    let partnerLatest: SharedLocation | null = null;
    let nextShareAt: string | null = null;

    if (c && c.status !== "ended") {
      const partnerId = partnerOf(c, userId);
      const proposal = getProposal(d, c.id);
      const partner = toPersona(getUser(d, partnerId));
      // A status line is for your partner. Whoever typed your code hasn't been accepted yet,
      // so they don't get to read it.
      if (c.status === "pending" && c.requester_id === userId) partner.mood = null;
      connection = {
        id: c.id,
        status: c.status,
        requestedByMe: c.requester_id === userId,
        partner,
        intervalMinutes: c.interval_minutes,
        shares: {
          mine: shareCount(d, c.id, userId),
          partner: shareCount(d, c.id, partnerId),
        },
        activatedAt: c.activated_at == null ? null : iso(c.activated_at),
        expiresAt: c.status === "pending" ? iso(c.created_at + REQUEST_TTL_MS) : null,
        paused: c.paused_by
          ? { byMe: c.paused_by === userId, byName: nameOf(d, c.paused_by), at: iso(c.paused_at ?? now()) }
          : null,
        intervalProposal: proposal
          ? { minutes: proposal.minutes, byMe: proposal.proposed_by === userId, at: iso(proposal.created_at) }
          : null,
      };
      if (c.status === "active") {
        myLatest = toShared(latestPoint(d, c.id, userId));
        // You only ever see your partner while sharing is on for both of you.
        if (!c.paused_by) partnerLatest = toShared(latestPoint(d, c.id, partnerId));
        const next = nextShareTime(d, c, userId);
        nextShareAt = next == null ? null : iso(next);
      }
    }

    const notifications = (
      d
        .prepare(
          `SELECT id, type, message, created_at, read_at FROM notifications
           WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 30`,
        )
        .all(userId) as Array<{ id: string; type: NotificationType; message: string; created_at: number; read_at: number | null }>
    ).map((n) => ({ id: n.id, type: n.type, message: n.message, createdAt: iso(n.created_at), read: n.read_at != null }));
    const unreadCount = d.prepare("SELECT count(*) FROM notifications WHERE user_id = ? AND read_at IS NULL").pluck().get(userId) as number;

    // Only what's needed to recognise them in the list. No status line: they aren't your partner.
    const blocked = (
      d
        .prepare("SELECT u.* FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ? ORDER BY b.created_at DESC")
        .all(userId) as UserRow[]
    ).map((u) => ({ ...toPersona(u), mood: null }));

    return { serverTime: iso(now()), me: toPublic(me), connection, myLatest, partnerLatest, nextShareAt, notifications, unreadCount, blocked };
  });
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

/** Counts what a person sees as characters, so one emoji (even a family or a flag) is one. */
function graphemes(text: string): string[] {
  return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map((s) => s.segment);
}

/**
 * Changes any of: name, emoji (one emoji, or null to clear), vibe (one of VIBES, or null),
 * mood (up to 40 characters, or null/"" to clear). Fields that are left out stay as they are.
 */
export async function updateProfile(userId: string, input: Record<string, unknown>): Promise<void> {
  const changes: Record<string, string | null> = {};
  if ("name" in input) changes.name = cleanName(input.name);
  if ("emoji" in input) {
    const raw = input.emoji;
    if (raw === null || raw === "") changes.emoji = null;
    else {
      const value = typeof raw === "string" ? raw.trim() : "";
      const parts = graphemes(value);
      if (parts.length !== 1 || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(value) || value.length > 16) {
        throw new ApiError(400, "Pick one emoji.");
      }
      changes.emoji = value;
    }
  }
  if ("vibe" in input) {
    const raw = input.vibe;
    if (raw === null || raw === "") changes.vibe = null;
    else if (typeof raw === "string" && (VIBES as readonly string[]).includes(raw)) changes.vibe = raw;
    else throw new ApiError(400, `Choose one of: ${VIBES.join(", ")}.`);
  }
  if ("mood" in input) {
    const raw = input.mood;
    const value = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : raw;
    if (value === null || value === "") changes.mood = null;
    else if (typeof value === "string" && [...value].length <= 40) changes.mood = value; // code points, as the database counts them
    else throw new ApiError(400, "Keep your status to 40 characters.");
  }
  const keys = Object.keys(changes);
  if (keys.length === 0) throw new ApiError(400, "Nothing to change.");
  tx((d) => {
    getUser(d, userId);
    d.prepare(`UPDATE users SET ${keys.map((k) => `${k} = @${k}`).join(", ")} WHERE id = @id`).run({ ...changes, id: userId });
  });
}

/**
 * Marks alerts read. With `upTo` (the time of the newest alert the phone showed), alerts that
 * arrived after it stay unread, so one that lands while the list is opening isn't lost.
 */
export async function markNotificationsRead(userId: string, upTo?: unknown): Promise<void> {
  const limit = typeof upTo === "string" ? Date.parse(upTo) : NaN;
  tx((d) => {
    if (Number.isFinite(limit)) {
      d.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND created_at <= ?").run(now(), userId, limit);
    } else {
      d.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL").run(now(), userId);
    }
  });
}
