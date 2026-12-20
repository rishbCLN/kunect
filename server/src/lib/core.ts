/**
 * The pieces every rule needs: rows as stored, finding a person's connection, alerts.
 * kunect.ts (accounts, pairing, sharing) and the feature modules beside it all build on these.
 */
import crypto from "crypto";
import { iso, newId, now, type Db } from "./db";
import { ApiError } from "./errors";
import { queuePush } from "./push";
import type { Activity, EndReason, NotificationType, Persona, PublicUser, SharedLocation, Vibe } from "./types";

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

export interface ConnectionRow {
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

export interface LocationRow {
  lat: number;
  lng: number;
  accuracy_m: number | null;
  recorded_at: number;
  battery_pct: number | null;
  charging: number | null;
  speed_mps: number | null;
  activity: Activity | null;
}

// ---------------------------------------------------------------------------
// Helpers (all run inside a transaction)
// ---------------------------------------------------------------------------

export function makeInviteCode(d: Db): string {
  const taken = d.prepare("SELECT 1 FROM users WHERE invite_code = ?");
  for (;;) {
    let code = "";
    for (let i = 0; i < 6; i++) code += INVITE_ALPHABET[crypto.randomInt(INVITE_ALPHABET.length)];
    if (!taken.get(code)) return code;
  }
}

export function toPersona(u: UserRow): Persona {
  return { id: u.id, name: u.name, emoji: u.emoji, vibe: u.vibe, mood: u.mood };
}

export function toPublic(u: UserRow): PublicUser {
  return { ...toPersona(u), email: u.email, inviteCode: u.invite_code, joinedAt: iso(u.created_at) };
}

export function getUser(d: Db, id: string): UserRow {
  const user = d.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
  if (!user) throw new ApiError(401, "Please sign in again.");
  return user;
}

/** The user's current (pending or active) connection, if any. The schema allows at most one. */
export function openConnection(d: Db, userId: string): ConnectionRow | undefined {
  return d
    .prepare(
      `SELECT c.* FROM connections c
       JOIN connection_members m ON m.connection_id = c.id
       WHERE m.user_id = ? AND m.is_open = 1`,
    )
    .get(userId) as ConnectionRow | undefined;
}

export function requireActive(d: Db, userId: string): ConnectionRow {
  const c = openConnection(d, userId);
  if (!c || c.status !== "active") throw new ApiError(409, "You don't have an active connection.");
  return c;
}

export function partnerOf(c: ConnectionRow, userId: string): string {
  return c.requester_id === userId ? c.addressee_id : c.requester_id;
}

export function nameOf(d: Db, id: string): string {
  return (d.prepare("SELECT name FROM users WHERE id = ?").pluck().get(id) as string | undefined) ?? "Your partner";
}

export function notify(d: Db, userId: string, type: NotificationType, message: string, title = "Kunect") {
  // The schema keeps only the newest 50 per person.
  d.prepare("INSERT INTO notifications (id, user_id, type, message, created_at) VALUES (?, ?, ?, ?, ?)").run(
    newId(),
    userId,
    type,
    message,
    now(),
  );
  // And to their phone, if Kunect is closed there. Sent once this transaction commits.
  queuePush(d, userId, type, title, message);
}

export function latestPoint(d: Db, connectionId: string, userId: string): LocationRow | undefined {
  return d
    .prepare(
      `SELECT lat, lng, accuracy_m, recorded_at, battery_pct, charging, speed_mps, activity FROM locations
       WHERE connection_id = ? AND user_id = ?
       ORDER BY recorded_at DESC, id DESC LIMIT 1`,
    )
    .get(connectionId, userId) as LocationRow | undefined;
}

export function toShared(p: LocationRow | undefined): SharedLocation | null {
  return p ? { lat: p.lat, lng: p.lng, accuracy: p.accuracy_m, createdAt: iso(p.recorded_at) } : null;
}

/** Ends a connection. The schema then frees both people and deletes everything they shared. */
export function endConnection(d: Db, c: ConnectionRow, by: string, reason: EndReason) {
  d.prepare(
    `UPDATE connections
     SET status = 'ended', ended_at = ?, ended_by = ?, end_reason = ?, paused_by = NULL, paused_at = NULL
     WHERE id = ?`,
  ).run(now(), by, reason, c.id);
}

export function shareCount(d: Db, connectionId: string, userId: string): number {
  return (d.prepare("SELECT share_count FROM connection_members WHERE connection_id = ? AND user_id = ?").pluck().get(connectionId, userId) as number | undefined) ?? 0;
}

/** Straight-line distance in metres (haversine). */
export function distance(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371e3;
  const rad = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
