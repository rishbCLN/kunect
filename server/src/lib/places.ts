/**
 * Places the two of you save (Home, Work, College...), and an alert when one of you arrives at or
 * leaves one: the "arrive and leave" alerts Life360 and Find My are known for.
 *
 * Arrivals are worked out on the server from the shares you already send, so they need no extra
 * permission or geofencing on the phone. They follow the agreed interval: with 15 minutes, an
 * arrival is noticed at the first share after it. Only people who turned on place alerts about
 * themselves are watched, and either of you can add or remove a place (the other is told).
 */
import { iso, newId, now, tx, type Db } from "./db";
import { distance, latestPoint, nameOf, notify, partnerOf, requireActive, type ConnectionRow } from "./core";
import { ApiError } from "./errors";
import type { PlaceView } from "./types";

const MAX_PLACES = 10;
const RADII = [100, 200, 500] as const;
/** Leaving needs this much past the edge, so a share at the edge doesn't flip in and out. */
const LEAVE_MARGIN_M = 75;

interface PlaceRow {
  id: string;
  connection_id: string;
  created_by: string;
  name: string;
  emoji: string | null;
  lat: number;
  lng: number;
  radius_m: number;
  created_at: number;
}

const label = (p: Pick<PlaceRow, "emoji" | "name">) => (p.emoji ? `${p.emoji} ${p.name}` : p.name);

function placesOf(d: Db, connectionId: string): PlaceRow[] {
  return d.prepare("SELECT * FROM places WHERE connection_id = ? ORDER BY created_at").all(connectionId) as PlaceRow[];
}

const sharesPlaces = (d: Db, connectionId: string, userId: string) =>
  (d.prepare("SELECT share_places FROM connection_members WHERE connection_id = ? AND user_id = ?").pluck().get(connectionId, userId) as number | undefined) === 1;

function presence(d: Db, placeId: string, userId: string): number | null {
  return (d.prepare("SELECT since FROM place_presence WHERE place_id = ? AND user_id = ?").pluck().get(placeId, userId) as number | undefined) ?? null;
}

/** Records where a person already is, without alerts: when a place is added or alerts turned on. */
export function seedPresence(d: Db, c: ConnectionRow, userId: string, only?: PlaceRow) {
  if (!sharesPlaces(d, c.id, userId)) return;
  const at = latestPoint(d, c.id, userId);
  if (!at) return;
  for (const p of only ? [only] : placesOf(d, c.id)) {
    if (distance(p, at) <= p.radius_m) d.prepare("INSERT OR IGNORE INTO place_presence (place_id, user_id, since) VALUES (?, ?, ?)").run(p.id, userId, at.recorded_at);
  }
}

/** After a share: tells the partner about arrivals and departures, for someone who shares them. */
export function afterShareForPlaces(d: Db, c: ConnectionRow, userId: string, point: { lat: number; lng: number }, accuracy: number | null, at: number) {
  if (!sharesPlaces(d, c.id, userId)) return;
  const partnerId = partnerOf(c, userId);
  const who = nameOf(d, userId);
  for (const p of placesOf(d, c.id)) {
    // A fix much blurrier than the place can't say whether you're in it.
    if (accuracy != null && accuracy > p.radius_m * 2) continue;
    const dist = distance(p, point);
    const inside = presence(d, p.id, userId) != null;
    if (!inside && dist <= p.radius_m) {
      d.prepare("INSERT INTO place_presence (place_id, user_id, since) VALUES (?, ?, ?)").run(p.id, userId, at);
      notify(d, partnerId, "place_arrived", `${who} arrived at ${label(p)}.`, who);
    } else if (inside && dist > p.radius_m + LEAVE_MARGIN_M) {
      d.prepare("DELETE FROM place_presence WHERE place_id = ? AND user_id = ?").run(p.id, userId);
      notify(d, partnerId, "place_left", `${who} left ${label(p)}.`, who);
    }
  }
}

function cleanPlace(input: Record<string, unknown>) {
  const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 1 || [...name].length > 30) throw new ApiError(400, "Give the place a name (up to 30 characters).");
  const emoji = input.emoji == null || input.emoji === "" ? null : typeof input.emoji === "string" ? input.emoji.trim() : "";
  if (emoji !== null && (emoji.length === 0 || emoji.length > 16 || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(emoji))) {
    throw new ApiError(400, "Pick one emoji, or none.");
  }
  const lat = typeof input.lat === "number" ? input.lat : NaN;
  const lng = typeof input.lng === "number" ? input.lng : NaN;
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) throw new ApiError(400, "That spot isn't valid.");
  const radius = Number(input.radius ?? 200);
  if (!RADII.includes(radius as (typeof RADII)[number])) throw new ApiError(400, `Choose a size of ${RADII.join(", ")} metres.`);
  return { name, emoji, lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, radius };
}

export async function addPlace(userId: string, input: Record<string, unknown>): Promise<{ id: string }> {
  const p = cleanPlace(input);
  return tx((d) => {
    const c = requireActive(d, userId);
    if (placesOf(d, c.id).length >= MAX_PLACES) throw new ApiError(409, `You can save up to ${MAX_PLACES} places. Remove one first.`);
    if (placesOf(d, c.id).some((x) => x.name.toLowerCase() === p.name.toLowerCase())) throw new ApiError(409, "You already have a place with that name.");
    const row: PlaceRow = { id: newId(), connection_id: c.id, created_by: userId, name: p.name, emoji: p.emoji, lat: p.lat, lng: p.lng, radius_m: p.radius, created_at: now() };
    d.prepare(
      "INSERT INTO places (id, connection_id, created_by, name, emoji, lat, lng, radius_m, created_at) VALUES (@id, @connection_id, @created_by, @name, @emoji, @lat, @lng, @radius_m, @created_at)",
    ).run(row);
    // Whoever is already there is simply there: no "arrived" for standing still.
    seedPresence(d, c, userId, row);
    seedPresence(d, c, partnerOf(c, userId), row);
    const who = nameOf(d, userId);
    notify(d, partnerOf(c, userId), "place_added", `${who} saved a place: ${label(row)}. You both see it, and arrivals there are shared only by whoever turns on place alerts.`, who);
    return { id: row.id };
  });
}

export async function removePlace(userId: string, id: unknown): Promise<void> {
  if (typeof id !== "string") throw new ApiError(400, "Say which place.");
  tx((d) => {
    const c = requireActive(d, userId);
    const p = d.prepare("SELECT * FROM places WHERE id = ? AND connection_id = ?").get(id, c.id) as PlaceRow | undefined;
    if (!p) throw new ApiError(404, "That place isn't saved.");
    d.prepare("DELETE FROM places WHERE id = ?").run(p.id);
    const who = nameOf(d, userId);
    notify(d, partnerOf(c, userId), "place_removed", `${who} removed ${label(p)} from your places.`, who);
  });
}

/** The places, and who's at each, as the viewer may see it. */
export function placesFor(d: Db, c: ConnectionRow, viewerId: string): PlaceView[] {
  const partnerId = partnerOf(c, viewerId);
  // While paused, nobody's whereabouts show, places included.
  const partnerVisible = !c.paused_by && sharesPlaces(d, c.id, partnerId);
  return placesOf(d, c.id).map((p) => {
    const mine = presence(d, p.id, viewerId);
    const theirs = partnerVisible ? presence(d, p.id, partnerId) : null;
    return {
      id: p.id,
      name: p.name,
      emoji: p.emoji,
      lat: p.lat,
      lng: p.lng,
      radius: p.radius_m,
      byMe: p.created_by === viewerId,
      createdAt: iso(p.created_at),
      hereSince: { me: mine == null ? null : iso(mine), partner: theirs == null ? null : iso(theirs) },
    };
  });
}
