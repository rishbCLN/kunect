/**
 * What else a share can carry, beyond where you are: your battery, and whether you're still,
 * walking or driving (and how long you've been at this spot). Each is switched on by the person
 * it's about, in "What you share", and is off until they turn it on.
 *
 * Movement comes from the phone's motion chip (Core Motion, Android activity recognition) when
 * its owner allowed it, and otherwise from the speed the GPS reports (or the distance between two
 * shares), the way Life360 and Find My infer "driving".
 */
import { iso, tx, type Db } from "./db";
import { distance, latestPoint, nameOf, notify, partnerOf, requireActive, type ConnectionRow, type LocationRow } from "./core";
import { seedPresence } from "./places";
import { ApiError } from "./errors";
import { ACTIVITIES, type Activity, type Motion, type SignalSettings, type Signals } from "./types";

/** A low battery alert goes out once each time the phone drops to this or below (not charging). */
export const LOW_BATTERY_PCT = 15;
/** Two shares this close count as the same spot for "here since". */
const SAME_SPOT_M = 120;
/** A speed worked out from two shares is only trusted if they're this close in time. */
const DERIVE_SPEED_WITHIN_MS = 20 * 60_000;

export interface MemberRow {
  share_battery: number;
  share_motion: number;
  share_background: number;
  share_places: number;
  allow_ring: number;
}

const SETTING_COLUMNS: Record<keyof SignalSettings, keyof MemberRow> = {
  battery: "share_battery",
  motion: "share_motion",
  background: "share_background",
  places: "share_places",
  ring: "allow_ring",
};

export function memberRow(d: Db, connectionId: string, userId: string): MemberRow {
  return (d.prepare("SELECT * FROM connection_members WHERE connection_id = ? AND user_id = ?").get(connectionId, userId) as MemberRow | undefined) ?? {
    share_battery: 0,
    share_motion: 0,
    share_background: 0,
    share_places: 0,
    allow_ring: 0,
  };
}

export function settingsOf(row: MemberRow): SignalSettings {
  return { battery: row.share_battery === 1, motion: row.share_motion === 1, background: row.share_background === 1, places: row.share_places === 1, ring: row.allow_ring === 1 };
}

/**
 * Turns your own signals on or off: { battery?, motion?, background?, places?, ring? }, each true or false.
 * background is set by the phone itself when it starts or stops sharing with the app closed.
 */
export async function updateSharing(userId: string, input: Record<string, unknown>): Promise<SignalSettings> {
  const changes: Array<[keyof MemberRow, number]> = [];
  for (const [key, column] of Object.entries(SETTING_COLUMNS) as Array<[keyof SignalSettings, keyof MemberRow]>) {
    if (!(key in input)) continue;
    // Only a real true or false: a garbled value must never switch something on.
    if (typeof input[key] !== "boolean") throw new ApiError(400, `Send ${key}: true or false.`);
    changes.push([column, input[key] ? 1 : 0]);
  }
  if (changes.length === 0) throw new ApiError(400, "Nothing to change.");
  return tx((d) => {
    const c = requireActive(d, userId);
    const before = memberRow(d, c.id, userId);
    for (const [column, value] of changes) {
      d.prepare(`UPDATE connection_members SET ${column} = ? WHERE connection_id = ? AND user_id = ?`).run(value, c.id, userId);
    }
    // Turning place alerts on notes where you already are, so it doesn't announce an "arrival".
    if (!before.share_places && memberRow(d, c.id, userId).share_places) seedPresence(d, c, userId);
    return settingsOf(memberRow(d, c.id, userId));
  });
}

export interface SignalInput {
  batteryPct: number | null;
  charging: boolean | null;
  speed: number | null;
  activity: Activity | null;
}

/** Reads the optional extras of a share. Anything malformed is dropped, never guessed. */
export function readSignals(input: { battery?: unknown; speed?: unknown; activity?: unknown }): SignalInput {
  let batteryPct: number | null = null;
  let charging: boolean | null = null;
  const b = input.battery;
  if (b && typeof b === "object") {
    const level = (b as Record<string, unknown>).level;
    const ch = (b as Record<string, unknown>).charging;
    // expo-battery reports 0..1, or -1 when it can't tell (simulators).
    if (typeof level === "number" && level >= 0 && level <= 1) batteryPct = Math.round(level * 100);
    if (typeof ch === "boolean" && batteryPct != null) charging = ch;
  }
  // The GPS reports -1 or null when it has no speed.
  const speed = typeof input.speed === "number" && Number.isFinite(input.speed) && input.speed >= 0 && input.speed < 150 ? input.speed : null;
  const activity = typeof input.activity === "string" && (ACTIVITIES as readonly string[]).includes(input.activity) ? (input.activity as Activity) : null;
  return { batteryPct, charging, speed, activity };
}


/** The speed to store with a share: the GPS's, or one worked out from the share before. */
export function speedFor(sig: SignalInput, prev: LocationRow | undefined, point: { lat: number; lng: number }, at: number): number | null {
  if (sig.speed != null) return Math.round(sig.speed * 10) / 10;
  if (!prev || at - prev.recorded_at > DERIVE_SPEED_WITHIN_MS || at <= prev.recorded_at) return null;
  return Math.round((distance(prev, point) / ((at - prev.recorded_at) / 1000)) * 10) / 10;
}

/** Walking tops out near 2 m/s (7 km/h); past about 25 km/h it's almost always a vehicle. */
export function classify(speed: number): Motion {
  if (speed < 0.6) return "still";
  if (speed < 2.2) return "walking";
  if (speed < 7) return "moving";
  return "driving";
}

/** Tells the partner once when this person's battery runs low, if they share their battery. */
export function afterShare(d: Db, c: ConnectionRow, userId: string, prev: LocationRow | undefined, sig: SignalInput, sharesBattery: boolean) {
  if (!sharesBattery || sig.batteryPct == null || sig.charging) return;
  const wasLow = prev?.battery_pct != null && prev.battery_pct <= LOW_BATTERY_PCT && !prev.charging;
  if (sig.batteryPct <= LOW_BATTERY_PCT && !wasLow) {
    notify(d, partnerOf(c, userId), "battery_low", `${nameOf(d, userId)}'s phone is at ${sig.batteryPct}%. If they go quiet, that may be why.`);
  }
}

/** What a person's shares say about them right now, limited to what they chose to share. */
export function signalsFor(d: Db, c: ConnectionRow, userId: string): Signals {
  const settings = settingsOf(memberRow(d, c.id, userId));
  const latest = latestPoint(d, c.id, userId);
  const out: Signals = { battery: null, motion: null };
  if (!latest) return out;
  if (settings.battery && latest.battery_pct != null) out.battery = { pct: latest.battery_pct, charging: latest.charging === 1, at: iso(latest.recorded_at) };
  if (settings.motion && (latest.speed_mps != null || latest.activity != null)) {
    const kind: Motion = latest.activity ?? classify(latest.speed_mps ?? 0);
    // "Here since": walk back through the recent shares while they're at the same spot.
    let since = latest.recorded_at;
    if (kind === "still") {
      const recent = d
        .prepare("SELECT lat, lng, recorded_at FROM locations WHERE connection_id = ? AND user_id = ? ORDER BY recorded_at DESC, id DESC")
        .all(c.id, userId) as Array<{ lat: number; lng: number; recorded_at: number }>;
      for (const p of recent) {
        if (distance(p, latest) > SAME_SPOT_M) break;
        since = p.recorded_at;
      }
    }
    out.motion = { kind, speed: latest.speed_mps, hereSince: since < latest.recorded_at ? iso(since) : null, at: iso(latest.recorded_at) };
  }
  return out;
}

