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
import { hash, compare } from "bcryptjs";
import crypto from "crypto";
import { db, iso, newId, now, tx, type Db } from "./db";
import { ApiError } from "./errors";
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

const MAX_PASSWORD_BYTES = 72;
/** A real bcrypt hash, compared against when an email doesn't exist, so sign-in takes the same time either way. */
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= hash(crypto.randomBytes(16).toString("hex"), 10));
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

export async function signUp(input: { name: unknown; email: unknown; password: unknown }): Promise<UserRow> {
  const name = cleanName(input.name);
  const email = cleanEmail(input.email);
  const password = typeof input.password === "string" ? input.password : "";
  if (password.length < 8) throw new ApiError(400, "Your password needs at least 8 characters.");
  // bcrypt ignores everything after 72 bytes (not characters), so longer passwords are refused.
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    throw new ApiError(400, "Your password is too long. Please use a shorter one.");
  }
  const passwordHash = await hash(password, 10);

  return tx((d) => {
    if (d.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
      throw new ApiError(409, "An account with this email already exists. Try signing in.");
    }
    const user: UserRow = { id: newId(), name, email, password_hash: passwordHash, invite_code: makeInviteCode(d), created_at: now(), emoji: null, vibe: null, mood: null };
    d.prepare(
      "INSERT INTO users (id, name, email, password_hash, invite_code, created_at, emoji, vibe, mood) VALUES (@id, @name, @email, @password_hash, @invite_code, @created_at, @emoji, @vibe, @mood)",
    ).run(user);
    return user;
  });
}

export async function logIn(input: { email: unknown; password: unknown }): Promise<UserRow> {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  const user = db().prepare("SELECT * FROM users WHERE email = ?").get(email) as UserRow | undefined;
  // Always run one bcrypt comparison and give the same message, so neither the
  // reply nor its timing reveals which emails have accounts.
  const tooLong = Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES;
  const matches = await compare(tooLong ? "" : password, user?.password_hash ?? (await getDummyHash()));
  if (!user || tooLong || !matches) throw new ApiError(401, "That email and password don't match.");
  return user;
}

export async function deleteAccount(userId: string): Promise<void> {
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

export async function requestConnection(userId: string, rawCode: unknown): Promise<void> {
  const code = typeof rawCode === "string" ? rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
  if (code.length !== 6) throw new ApiError(400, "Invite codes are 6 characters long.");

  tx((d) => {
    const me = getUser(d, userId);
    const target = d.prepare("SELECT * FROM users WHERE invite_code = ?").get(code) as UserRow | undefined;
    if (!target) throw new ApiError(404, "No one has that invite code. Check it and try again.");
    if (target.id === me.id) throw new ApiError(400, "That's your own invite code. Ask your partner for theirs.");
    if (openConnection(d, me.id)) throw new ApiError(409, "You already have a connection or a pending request.");
    if (openConnection(d, target.id)) {
      // Don't reveal the code owner's name or relationship status to whoever typed the code.
      throw new ApiError(409, "That code can't be used right now. Ask your partner to check their Kunect.");
    }
    d.prepare(
      "INSERT INTO connections (id, requester_id, addressee_id, status, interval_minutes, created_at) VALUES (?, ?, ?, 'pending', ?, ?)",
    ).run(newId(), me.id, target.id, DEFAULT_INTERVAL, now());
    notify(d, target.id, "request_received", `${me.name} wants to connect with you on Kunect. Nothing is shared unless you accept.`);
  });
}

export async function respondToRequest(userId: string, accept: boolean): Promise<void> {
  tx((d) => {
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
      notify(d, c.requester_id, "request_declined", `${me.name} declined your connection request.`);
    }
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

    return { serverTime: iso(now()), me: toPublic(me), connection, myLatest, partnerLatest, nextShareAt, notifications, unreadCount };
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
