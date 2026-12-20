/**
 * Get there safe: a trip mode for cabs, autos and walks home, modelled on Apple's Check In and on
 * what Ola Guardian and Uber RideCheck flag on their own rides.
 *
 * She picks where she's going (a saved place, her partner, or a pin), how she's travelling and,
 * for a cab or auto, the number plate. Her partner is told she set off. While the trip is on she
 * shares every minute, with her battery, and the server judges each trip by the rules in
 * tripRules.ts, on every share and every 30 seconds on its own (watch.ts):
 *
 *   arrived      inside the destination's circle: her partner is told, the trip ends
 *   late         past the time she gave           \
 *   moving away  1 km further away over 5 minutes  > she's asked "Everything okay?" first; no
 *   long stop    still 7 minutes, away from it     /  answer in 2 minutes (or Help) alerts her partner
 *   quiet        no share for 5 minutes: her partner is alerted at once (her phone may be dead)
 *   battery      10% or less: her partner is told once
 *
 * Asking her first keeps false alarms from wearing out the person watching. Ending a trip early
 * is behind Face ID or the passcode on her phone, so someone holding it can't quietly stop it.
 */
import { iso, newId, now, tx, type Db } from "./db";
import { distance, nameOf, notify, partnerOf, requireActive, type ConnectionRow } from "./core";
import { ApiError } from "./errors";
import { longStop, metres, MODES, minutesText, movingAway, normalizePlate, RULES, travelText, type Point, type TripMode } from "./tripRules";
import type { TripAlertReason, TripCheckReason, TripView } from "./types";

/** How often you share while a trip is on. */
export const TRIP_SHARE_MS = RULES.shareMs;
/** A trip nobody ended stops counting this long after it was due. */
const EXPIRE_AFTER_DUE_MS = 6 * 60 * 60_000;
const ADD_MINUTES = [15, 30, 60] as const;

export interface TripRow {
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
  mode: TripMode | null;
  plate: string | null;
  start_m: number | null;
  battery_pct: number | null;
  check_reason: TripCheckReason | null;
  check_asked_at: number | null;
  alert_reason: TripAlertReason | null;
  alerted_at: number | null;
  away_quiet_until: number | null;
  stop_quiet_until: number | null;
  quiet_notified: number;
  battery_notified: number;
}

const label = (t: Pick<TripRow, "dest_emoji" | "dest_name">) => (t.dest_emoji ? `${t.dest_emoji} ${t.dest_name}` : t.dest_name);
const mins = (ms: number) => Math.max(1, Math.round(ms / 60_000));
const first = (name: string) => name.split(" ")[0];

/** A time of day in the person's own time zone ("10:40 pm"), or null if their phone hasn't said. */
function clockFor(d: Db, userId: string, at: number): string | null {
  const tz = d.prepare("SELECT time_zone FROM users WHERE id = ?").pluck().get(userId) as string | null | undefined;
  if (!tz) return null;
  try {
    return new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(at).toLowerCase();
  } catch {
    return null;
  }
}

export function openTrip(d: Db, connectionId: string, userId: string): TripRow | undefined {
  return d.prepare("SELECT * FROM trips WHERE connection_id = ? AND user_id = ? AND ended_at IS NULL").get(connectionId, userId) as TripRow | undefined;
}

/** Her shares during this trip, newest first (the schema keeps her newest 20, so 20 minutes). */
function tripPoints(d: Db, t: TripRow): Point[] {
  return d
    .prepare("SELECT lat, lng, recorded_at AS at FROM locations WHERE connection_id = ? AND user_id = ? AND recorded_at >= ? ORDER BY recorded_at DESC, id DESC LIMIT 20")
    .all(t.connection_id, t.user_id, t.created_at) as Point[];
}

function end(d: Db, t: TripRow, reason: "arrived" | "cancelled" | "expired") {
  d.prepare("UPDATE trips SET ended_at = ?, end_reason = ? WHERE id = ?").run(now(), reason, t.id);
}

/** What her partner needs to act on: where she was last, how long ago, battery, how she travels. */
function facts(d: Db, t: TripRow, at: number): string {
  const last = tripPoints(d, t)[0];
  const parts: string[] = [];
  if (last) parts.push(`Last share ${mins(at - last.at)} min ago, ${metres(distance(last, t))} from ${t.dest_name}`);
  else parts.push("No share since the trip started");
  if (t.battery_pct != null) parts.push(`battery ${t.battery_pct}%`);
  const travel = travelText(t.mode, t.plate);
  return `${parts.join(", ")}.${travel ? ` ${travel[0].toUpperCase()}${travel.slice(1)}.` : ""}`;
}

// ---------------------------------------------------------------------------
// Starting, extending, ending, answering
// ---------------------------------------------------------------------------

function readPin(raw: unknown): { lat: number; lng: number; name: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as { lat?: unknown; lng?: unknown; name?: unknown };
  if (typeof p.lat !== "number" || typeof p.lng !== "number" || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return null;
  if (Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180) return null;
  const name = typeof p.name === "string" && p.name.trim() ? p.name.trim().slice(0, 40) : "Dropped pin";
  return { lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6, name };
}

export async function startTrip(userId: string, input: Record<string, unknown>): Promise<{ id: string; dueAt: string }> {
  const minutes = Number(input.minutes);
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 240) throw new ApiError(400, "Say how long it'll take: 5 minutes to 4 hours.");
  const mode = input.mode == null ? null : (input.mode as TripMode);
  if (mode !== null && !MODES.includes(mode)) throw new ApiError(400, "Say how you're travelling: walk, cab or auto.");
  let plate: string | null = null;
  if (mode !== "walk" && typeof input.plate === "string" && input.plate.trim()) {
    plate = normalizePlate(input.plate);
    if (!plate) throw new ApiError(400, "That doesn't look like a number plate. Type it like BR 01 AB 1234.");
  }
  return tx((d) => {
    const c = requireActive(d, userId);
    if (c.paused_by) throw new ApiError(409, "Sharing is paused. Resume it to start a trip.");
    if (openTrip(d, c.id, userId)) throw new ApiError(409, "You already have a trip on. End it first.");
    const partnerId = partnerOf(c, userId);
    let dest: { name: string; emoji: string | null; lat: number; lng: number; radius: number };
    const pin = readPin(input.pin);
    if (typeof input.placeId === "string") {
      const p = d.prepare("SELECT name, emoji, lat, lng, radius_m FROM places WHERE id = ? AND connection_id = ?").get(input.placeId, c.id) as
        | { name: string; emoji: string | null; lat: number; lng: number; radius_m: number }
        | undefined;
      if (!p) throw new ApiError(404, "That place isn't saved.");
      dest = { name: p.name, emoji: p.emoji, lat: p.lat, lng: p.lng, radius: p.radius_m };
    } else if (input.to === "partner") {
      const spot = d.prepare("SELECT lat, lng FROM locations WHERE connection_id = ? AND user_id = ? ORDER BY recorded_at DESC LIMIT 1").get(c.id, partnerId) as
        | { lat: number; lng: number }
        | undefined;
      if (!spot) throw new ApiError(409, `${nameOf(d, partnerId)} hasn't shared a spot yet.`);
      dest = { name: first(nameOf(d, partnerId)), emoji: "💗", lat: spot.lat, lng: spot.lng, radius: 150 };
    } else if (pin) {
      dest = { name: pin.name, emoji: "📍", lat: pin.lat, lng: pin.lng, radius: 150 };
    } else {
      throw new ApiError(400, "Pick one of your places, your partner, or drop a pin.");
    }
    const t = now();
    const id = newId();
    // Where she is now, if her phone shared in the last few minutes: the start of the progress bar.
    const here = d.prepare("SELECT lat, lng FROM locations WHERE connection_id = ? AND user_id = ? AND recorded_at > ? ORDER BY recorded_at DESC LIMIT 1").get(c.id, userId, t - 5 * 60_000) as
      | { lat: number; lng: number }
      | undefined;
    d.prepare(
      `INSERT INTO trips (id, connection_id, user_id, dest_name, dest_emoji, lat, lng, radius_m, created_at, due_at, mode, plate, start_m)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, c.id, userId, dest.name, dest.emoji, dest.lat, dest.lng, dest.radius, t, t + minutes * 60_000, mode, plate, here ? Math.round(distance(here, dest)) : null);
    const who = nameOf(d, userId);
    const travel = travelText(mode, plate);
    const due = clockFor(d, partnerId, t + minutes * 60_000);
    notify(
      d,
      partnerId,
      "trip_started",
      `${who} is heading to ${label({ dest_emoji: dest.emoji, dest_name: dest.name })}${travel ? ` ${travel}` : ""}, ${due ? `due by ${due}` : `due in about ${minutesText(minutes)}`}. You'll be told when they arrive, or if anything looks wrong.`,
      `${who} is on the way`,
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
    // Adding time answers a pending "you're late" check: she's clearly fine.
    d.prepare(
      `UPDATE trips SET due_at = ?, late_notified = 0,
         check_asked_at = CASE WHEN check_reason = 'late' THEN NULL ELSE check_asked_at END,
         check_reason = CASE WHEN check_reason = 'late' THEN NULL ELSE check_reason END
       WHERE id = ?`,
    ).run(from + minutes * 60_000, t.id);
    // Her partner was alerted that she's late: tell them she's still on the way.
    if (t.alert_reason === "late") {
      d.prepare("UPDATE trips SET alert_reason = NULL, alerted_at = NULL WHERE id = ?").run(t.id);
      notify(d, partnerOf(c, userId), "trip_fine", `${nameOf(d, userId)} is still on the way to ${label(t)} and added ${minutes} minutes.`, nameOf(d, userId));
    }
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

/** "I'm fine" or "Help", from the app or from the buttons on the notification. */
export async function answerTrip(userId: string, answer: unknown): Promise<void> {
  if (answer !== "fine" && answer !== "help") throw new ApiError(400, 'Answer "fine" or "help".');
  tx((d) => {
    const c = requireActive(d, userId);
    const t = openTrip(d, c.id, userId);
    if (!t) throw new ApiError(409, "You don't have a trip on.");
    const at = now();
    if (answer === "help") {
      alertPartner(d, c, t, "help", at);
      return;
    }
    if (!t.check_reason && !t.alert_reason) throw new ApiError(409, "Nothing's waiting on you. Your trip is fine.");
    const reason = t.check_reason ?? t.alert_reason;
    const late = reason === "late" ? 1 : 0;
    d.prepare(
      `UPDATE trips SET check_reason = NULL, check_asked_at = NULL, alert_reason = NULL, alerted_at = NULL,
         due_at = CASE WHEN ? THEN max(due_at, ?) + ? ELSE due_at END,
         late_notified = CASE WHEN ? THEN 0 ELSE late_notified END,
         away_quiet_until = CASE WHEN ? THEN ? ELSE away_quiet_until END,
         stop_quiet_until = CASE WHEN ? THEN ? ELSE stop_quiet_until END
       WHERE id = ?`,
    ).run(late, at, RULES.fineLateAddMs, late, reason === "away" ? 1 : 0, at + RULES.awayQuietMs, reason === "stopped" ? 1 : 0, at + RULES.stopQuietMs, t.id);
    // Only if her partner was already alerted: otherwise they never knew there was a question.
    if (t.alert_reason) {
      notify(
        d,
        partnerOf(c, userId),
        "trip_fine",
        `${nameOf(d, userId)} says they're fine${late ? " and added 15 minutes" : ""}. Their trip to ${label(t)} carries on.`,
        `${first(nameOf(d, userId))} is fine`,
      );
    }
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

// ---------------------------------------------------------------------------
// Judging a trip
// ---------------------------------------------------------------------------

function ask(d: Db, c: ConnectionRow, t: TripRow, reason: TripCheckReason, detail: string, at: number) {
  d.prepare(`UPDATE trips SET check_reason = ?, check_asked_at = ?${reason === "late" ? ", late_notified = 1" : ""} WHERE id = ?`).run(reason, at, t.id);
  const partner = first(nameOf(d, partnerOf(c, t.user_id)));
  notify(d, t.user_id, "trip_check", `${detail} Tap I'm fine, or we'll tell ${partner} in 2 minutes.`, "Everything okay?");
}

function alertPartner(d: Db, c: ConnectionRow, t: TripRow, reason: TripAlertReason, at: number) {
  const who = nameOf(d, t.user_id);
  const partnerId = partnerOf(c, t.user_id);
  const lead: Record<TripAlertReason, string> = {
    late: `${who} hasn't reached ${label(t)} and didn't answer our check. They were due ${mins(at - t.due_at)} min ago.`,
    away: `${who} seems to be heading away from ${label(t)} and didn't answer our check.`,
    stopped: `${who} has been stopped for a while, away from ${label(t)}, and didn't answer our check.`,
    help: `${who} tapped Help on their trip to ${label(t)}.`,
  };
  d.prepare(
    `UPDATE trips SET alert_reason = ?, alerted_at = ?, check_reason = NULL, check_asked_at = NULL,
       away_quiet_until = CASE WHEN ? THEN ? ELSE away_quiet_until END,
       stop_quiet_until = CASE WHEN ? THEN ? ELSE stop_quiet_until END
     WHERE id = ?`,
  ).run(reason, at, reason === "away" ? 1 : 0, at + RULES.awayQuietMs, reason === "stopped" ? 1 : 0, at + RULES.stopQuietMs, t.id);
  notify(d, partnerId, "trip_alert", `${lead[reason]} ${facts(d, t, at)} Call them now.`, reason === "help" ? `🆘 ${first(who)} needs help` : `⚠️ Check on ${first(who)}`);
  notify(d, t.user_id, "trip_told", `${first(nameOf(d, partnerId))} was told${reason === "help" ? " you need help" : ""}, with where you were last. Tap I'm fine in Kunect if you're okay.`);
}

/** After a share during a trip: arrived? back after going quiet? battery? */
export function afterShareForTrip(d: Db, c: ConnectionRow, userId: string, point: { lat: number; lng: number }, batteryPct: number | null = null) {
  const t = openTrip(d, c.id, userId);
  if (!t) return;
  const away = distance(t, point);
  const who = nameOf(d, userId);
  if (away <= t.radius_m) {
    end(d, t, "arrived");
    notify(d, partnerOf(c, userId), "trip_arrived", `${who} arrived at ${label(t)}. 🫶`, who);
    return;
  }
  d.prepare("UPDATE trips SET battery_pct = coalesce(?, battery_pct), start_m = coalesce(start_m, ?), quiet_notified = 0 WHERE id = ?").run(batteryPct, Math.round(away), t.id);
  if (t.quiet_notified) notify(d, partnerOf(c, userId), "trip_back", `${who}'s phone is back and sharing again, ${metres(away)} from ${label(t)}.`, `${first(who)} is back`);
}

/** Looks at one open trip and acts on what it finds. Safe to run as often as you like. */
export function checkTrip(d: Db, c: ConnectionRow, trip: TripRow, at = now()) {
  let t = trip;
  if (at > t.due_at + EXPIRE_AFTER_DUE_MS) {
    end(d, t, "expired");
    return;
  }
  const points = tripPoints(d, t);
  const lastAt = points[0]?.at ?? t.created_at;
  const who = nameOf(d, t.user_id);
  const partnerId = partnerOf(c, t.user_id);

  // Her phone went quiet: tell her partner straight away. Asking her first would ask a dead phone.
  if (!t.quiet_notified && at - lastAt >= RULES.quietMs) {
    d.prepare("UPDATE trips SET quiet_notified = 1 WHERE id = ?").run(t.id);
    notify(
      d,
      partnerId,
      "trip_quiet",
      `No update from ${who}'s phone for ${mins(at - lastAt)} min, on their trip to ${label(t)}. ${facts(d, t, at)} Their phone may be off or out of signal. Try calling them.`,
      `📵 ${first(who)} went quiet`,
    );
    notify(d, t.user_id, "trip_told", `Kunect hasn't had your location for ${mins(at - lastAt)} minutes, so ${first(nameOf(d, partnerId))} was told. Open Kunect to keep your trip going.`);
    t = { ...t, quiet_notified: 1 };
  }

  // Battery at 10% or less: once.
  if (!t.battery_notified && t.battery_pct != null && t.battery_pct <= RULES.lowBatteryPct) {
    d.prepare("UPDATE trips SET battery_notified = 1 WHERE id = ?").run(t.id);
    notify(d, partnerId, "trip_battery", `${who}'s battery is at ${t.battery_pct}% on their trip to ${label(t)}. If it dies, you'll be told when their phone goes quiet.`, `🪫 ${first(who)}'s battery is low`);
  }

  // A question she hasn't answered in 2 minutes becomes an alert.
  if (t.check_reason) {
    if (at - (t.check_asked_at ?? at) >= RULES.answerMs) alertPartner(d, c, t, t.check_reason, at);
    return;
  }

  if (at > t.due_at && !t.late_notified) {
    const due = clockFor(d, t.user_id, t.due_at);
    ask(d, c, t, "late", `You were due at ${label(t)}${due ? ` at ${due}` : ` ${mins(at - t.due_at)} min ago`}. I'm fine adds 15 minutes.`, at);
    return;
  }

  // Movement checks need fresh shares (tripRules ignores stale ones); a quiet phone is handled above.
  if (!t.away_quiet_until || at >= t.away_quiet_until) {
    const away = movingAway(points, t, at);
    if (away) {
      ask(d, c, t, "away", `You seem to be heading away from ${label(t)}: ${metres(away.grewM)} further in the last 5 minutes.`, at);
      return;
    }
  }
  if (!t.stop_quiet_until || at >= t.stop_quiet_until) {
    const stop = longStop(points, t, at);
    if (stop) ask(d, c, t, "stopped", `You've been stopped for ${stop.minutes} minutes, ${metres(distance(points[0], t))} from ${label(t)}.`, at);
  }
}

/** Both people's trips on one connection. Runs on each share, each look, and every 30 seconds. */
export function checkTrips(d: Db, c: ConnectionRow, at = now()) {
  for (const userId of [c.requester_id, c.addressee_id]) {
    const t = openTrip(d, c.id, userId);
    if (t) checkTrip(d, c, t, at);
  }
}

function view(d: Db, t: TripRow | undefined, mine: boolean): TripView | null {
  if (!t) return null;
  const at = now();
  const last = tripPoints(d, t)[0];
  return {
    id: t.id,
    to: t.dest_name,
    emoji: t.dest_emoji,
    lat: t.lat,
    lng: t.lng,
    radius: t.radius_m,
    startedAt: iso(t.created_at),
    dueAt: iso(t.due_at),
    late: at > t.due_at,
    mode: t.mode,
    plate: t.plate,
    battery: t.battery_pct,
    startDistance: t.start_m,
    distance: last ? Math.round(distance(last, t)) : null,
    lastShareAt: last ? iso(last.at) : null,
    quiet: t.quiet_notified === 1,
    // The question is between her and her phone; her partner only ever sees alerts.
    check: mine && t.check_reason ? { reason: t.check_reason, askedAt: iso(t.check_asked_at ?? at), answerBy: iso((t.check_asked_at ?? at) + RULES.answerMs) } : null,
    alert: t.alert_reason ? { reason: t.alert_reason, at: iso(t.alerted_at ?? at) } : null,
  };
}

export function tripsFor(d: Db, c: ConnectionRow, userId: string): { mine: TripView | null; partner: TripView | null } {
  return { mine: view(d, openTrip(d, c.id, userId), true), partner: view(d, openTrip(d, c.id, partnerOf(c, userId)), false) };
}
