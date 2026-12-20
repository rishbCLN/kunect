/**
 * "Get there safe": tell your partner where you're heading and roughly when you'll get there.
 * Modelled on Apple's Check In: they're told when you set off, when you arrive (worked out from
 * your shares), and, if you're not there by then, that you're late, with your last spot. You can
 * add time or end it whenever you like.
 *
 * While a trip is on, your shares go every minute instead of your agreed interval. That's your
 * choice for this trip only; it goes back by itself when you arrive or end it.
 */
import { iso, newId, now, tx, type Db } from "./db";
import { distance, latestPoint, nameOf, notify, partnerOf, requireActive, type ConnectionRow } from "./core";
import { ApiError } from "./errors";
import type { TripView } from "./types";

/** How often you share while a trip is on. */
export const TRIP_SHARE_MS = 60_000;
/** A trip nobody ended stops counting this long after it was due. */
const EXPIRE_AFTER_DUE_MS = 6 * 60 * 60_000;
const ADD_MINUTES = [15, 30, 60] as const;

interface TripRow {
  id: string;
  connection_id: string;
  user_id: string;
  dest_name: string;
  dest_emoji: string | null;
  lat: number;
  lng: number;
  radius_m: number;
  created_at: number;
  due_at: number;
  late_notified: number;
}

const label = (t: Pick<TripRow, "dest_emoji" | "dest_name">) => (t.dest_emoji ? `${t.dest_emoji} ${t.dest_name}` : t.dest_name);
const mins = (ms: number) => Math.max(1, Math.round(ms / 60_000));
const minutesText = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);

export function openTrip(d: Db, connectionId: string, userId: string): TripRow | undefined {
  return d.prepare("SELECT * FROM trips WHERE connection_id = ? AND user_id = ? AND ended_at IS NULL").get(connectionId, userId) as TripRow | undefined;
}

function end(d: Db, t: TripRow, reason: "arrived" | "cancelled" | "expired") {
  d.prepare("UPDATE trips SET ended_at = ?, end_reason = ? WHERE id = ?").run(now(), reason, t.id);
}

export async function startTrip(userId: string, input: Record<string, unknown>): Promise<{ id: string; dueAt: string }> {
  const minutes = Number(input.minutes);
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 240) throw new ApiError(400, "Say how long it'll take: 5 minutes to 4 hours.");
  return tx((d) => {
    const c = requireActive(d, userId);
    if (c.paused_by) throw new ApiError(409, "Sharing is paused. Resume it to start a trip.");
    if (openTrip(d, c.id, userId)) throw new ApiError(409, "You already have a trip on. End it first.");
    const partnerId = partnerOf(c, userId);
    let dest: { name: string; emoji: string | null; lat: number; lng: number; radius: number };
    if (typeof input.placeId === "string") {
      const p = d.prepare("SELECT name, emoji, lat, lng, radius_m FROM places WHERE id = ? AND connection_id = ?").get(input.placeId, c.id) as
        | { name: string; emoji: string | null; lat: number; lng: number; radius_m: number }
        | undefined;
      if (!p) throw new ApiError(404, "That place isn't saved.");
      dest = { name: p.name, emoji: p.emoji, lat: p.lat, lng: p.lng, radius: p.radius_m };
    } else if (input.to === "partner") {
      const spot = latestPoint(d, c.id, partnerId);
      if (!spot) throw new ApiError(409, `${nameOf(d, partnerId)} hasn't shared a spot yet.`);
      dest = { name: nameOf(d, partnerId).split(" ")[0], emoji: "💗", lat: spot.lat, lng: spot.lng, radius: 150 };
    } else {
      throw new ApiError(400, "Pick one of your places, or your partner.");
    }
    const t = now();
    const id = newId();
    d.prepare(
      "INSERT INTO trips (id, connection_id, user_id, dest_name, dest_emoji, lat, lng, radius_m, created_at, due_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(id, c.id, userId, dest.name, dest.emoji, dest.lat, dest.lng, dest.radius, t, t + minutes * 60_000);
    const who = nameOf(d, userId);
    notify(
      d,
      partnerId,
      "trip_started",
      `${who} is on the way to ${label({ dest_emoji: dest.emoji, dest_name: dest.name })} and expects to be there in about ${minutesText(minutes)}. You'll be told when they arrive, or if they don't.`,
      who,
    );
    return { id, dueAt: iso(t + minutes * 60_000) };
  });
}

export async function extendTrip(userId: string, rawMinutes: unknown): Promise<void> {
  const minutes = Number(rawMinutes);
  if (!ADD_MINUTES.includes(minutes as (typeof ADD_MINUTES)[number])) throw new ApiError(400, `Add ${ADD_MINUTES.join(", ")} minutes.`);
  tx((d) => {
    const c = requireActive(d, userId);
    const t = openTrip(d, c.id, userId);
    if (!t) throw new ApiError(409, "You don't have a trip on.");
    const from = Math.max(t.due_at, now());
    d.prepare("UPDATE trips SET due_at = ?, late_notified = 0 WHERE id = ?").run(from + minutes * 60_000, t.id);
    if (t.late_notified) notify(d, partnerOf(c, userId), "trip_started", `${nameOf(d, userId)} is still on the way to ${label(t)} and added ${minutes} minutes.`, nameOf(d, userId));
  });
}

export async function endTrip(userId: string): Promise<void> {
  tx((d) => {
    const c = requireActive(d, userId);
    const t = openTrip(d, c.id, userId);
    if (!t) throw new ApiError(409, "You don't have a trip on.");
    end(d, t, "cancelled");
    notify(d, partnerOf(c, userId), "trip_ended", `${nameOf(d, userId)} ended their trip to ${label(t)}.`);
  });
}

/** Pausing stops the minute-by-minute shares, so it ends both trips (and says so). */
export function endTripsOnPause(d: Db, c: ConnectionRow) {
  for (const userId of [c.requester_id, c.addressee_id]) {
    const t = openTrip(d, c.id, userId);
    if (!t) continue;
    end(d, t, "cancelled");
    notify(d, partnerOf(c, userId), "trip_ended", `${nameOf(d, userId)}'s trip to ${label(t)} ended because sharing was paused.`);
  }
}

/** After a share: arrived? */
export function afterShareForTrip(d: Db, c: ConnectionRow, userId: string, point: { lat: number; lng: number }) {
  const t = openTrip(d, c.id, userId);
  if (!t || distance(t, point) > t.radius_m) return;
  end(d, t, "arrived");
  const who = nameOf(d, userId);
  notify(d, partnerOf(c, userId), "trip_arrived", `${who} arrived at ${label(t)}. 🫶`, who);
}

/** Late or long forgotten? Runs whenever either of you looks, like the other time-based alerts. */
export function checkTrips(d: Db, c: ConnectionRow) {
  for (const userId of [c.requester_id, c.addressee_id]) {
    const t = openTrip(d, c.id, userId);
    if (!t) continue;
    if (now() > t.due_at + EXPIRE_AFTER_DUE_MS) {
      end(d, t, "expired");
      continue;
    }
    if (now() > t.due_at && !t.late_notified) {
      d.prepare("UPDATE trips SET late_notified = 1 WHERE id = ?").run(t.id);
      const who = nameOf(d, userId);
      const last = latestPoint(d, c.id, userId);
      const away = last ? `, about ${distance(t, last) < 1000 ? `${Math.round(distance(t, last))} m` : `${(distance(t, last) / 1000).toFixed(1)} km`} away at their last share` : "";
      notify(d, partnerOf(c, userId), "trip_late", `${who} hasn't reached ${label(t)} yet${away}. They expected to be there ${mins(now() - t.due_at)} min ago. Maybe give them a call.`, `${who} hasn't arrived yet`);
      notify(d, userId, "trip_late", `You were due at ${label(t)}. Add time or end the trip in Kunect, so ${nameOf(d, partnerOf(c, userId)).split(" ")[0]} isn't left wondering.`);
    }
  }
}

function view(t: TripRow | undefined): TripView | null {
  if (!t) return null;
  return { id: t.id, to: t.dest_name, emoji: t.dest_emoji, lat: t.lat, lng: t.lng, radius: t.radius_m, startedAt: iso(t.created_at), dueAt: iso(t.due_at), late: now() > t.due_at };
}

export function tripsFor(d: Db, c: ConnectionRow, userId: string): { mine: TripView | null; partner: TripView | null } {
  return { mine: view(openTrip(d, c.id, userId)), partner: view(openTrip(d, c.id, partnerOf(c, userId))) };
}
