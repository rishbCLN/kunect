/**
 * The rules Get there safe judges a trip by, kept free of the database so they can be tested on
 * their own (tests/tripRules.test.ts). trips.ts applies them to stored trips and shares.
 *
 * The numbers come from the vetting doc (Dec 20): moving away is the distance to the destination
 * growing by more than 1 km over 5 minutes; a long stop is 7 minutes still, away from the
 * destination; a phone that sends nothing for 5 minutes has gone quiet (5, not 2, so a metro
 * tunnel or a dead zone doesn't raise a false alarm). She has 2 minutes to answer a check.
 */
import { distance } from "./geo";

export const RULES = {
  /** A trip shares every minute. */
  shareMs: 60_000,
  /** How often the server looks at every open trip and SOS. */
  watchMs: 30_000,
  /** No share for this long during a trip or SOS: tell her partner. */
  quietMs: 5 * 60_000,
  /** She has this long to answer "Everything okay?" before her partner is told. */
  answerMs: 2 * 60_000,
  /** Moving away: the distance to the destination grew by more than this... */
  awayGrowM: 1000,
  /** ...over at least this long. */
  awayOverMs: 5 * 60_000,
  /** Long stop: still for this long... */
  stopMs: 7 * 60_000,
  /** ...within this many metres of where she stopped (GPS drifts a little even when still)... */
  stillM: 100,
  /** ...and at least this far outside the destination's circle. */
  stopAwayM: 150,
  /** A share older than this is too stale to judge movement by. */
  freshMs: 150_000,
  /** After "I'm fine" about moving away or a long stop, don't ask about it again for a while. */
  awayQuietMs: 10 * 60_000,
  stopQuietMs: 15 * 60_000,
  /** After "I'm fine" when late, her trip gets this much more time. */
  fineLateAddMs: 15 * 60_000,
  /** Tell her partner once when her battery falls to this. */
  lowBatteryPct: 10,
} as const;

export type TripMode = "walk" | "cab" | "auto";
export const MODES: readonly TripMode[] = ["walk", "cab", "auto"];

export interface Point {
  lat: number;
  lng: number;
  at: number;
}

export interface Destination {
  lat: number;
  lng: number;
  radius_m: number;
}

/** Newest share, if it's fresh enough to judge movement by. */
function freshest(points: Point[], now: number): Point | null {
  const latest = points[0];
  return latest && now - latest.at <= RULES.freshMs ? latest : null;
}

/**
 * Heading away from the destination? `points` is newest first. Compares the newest share with
 * the newest one at least 5 minutes older (but not more than 8, so an old point after a gap
 * doesn't count). Distance only, so a detour through traffic that still brings her closer over
 * five minutes never trips it, and no routing service is needed.
 */
export function movingAway(points: Point[], dest: Destination, now: number): { grewM: number } | null {
  const latest = freshest(points, now);
  if (!latest) return null;
  const base = points.find((p) => p.at <= latest.at - RULES.awayOverMs);
  if (!base || latest.at - base.at > RULES.awayOverMs + 3 * 60_000) return null;
  const grew = distance(latest, dest) - distance(base, dest);
  return grew > RULES.awayGrowM ? { grewM: Math.round(grew) } : null;
}

/**
 * Stopped for a long time, away from the destination? `points` is newest first. She counts as
 * still while each share stays within 100 m of the newest one, and the stop needs at least three
 * shares across 7 minutes, so a gap in sharing (which the quiet check covers) can't pass for one.
 */
export function longStop(points: Point[], dest: Destination, now: number): { minutes: number } | null {
  const latest = freshest(points, now);
  if (!latest) return null;
  if (distance(latest, dest) <= dest.radius_m + RULES.stopAwayM) return null;
  let since = latest.at;
  let count = 0;
  for (const p of points) {
    if (distance(p, latest) > RULES.stillM) break;
    // A gap longer than the quiet limit breaks the run: we don't know what happened in it.
    if (since - p.at > RULES.quietMs) break;
    since = p.at;
    count++;
  }
  const still = latest.at - since;
  return count >= 3 && still >= RULES.stopMs ? { minutes: Math.round(still / 60_000) } : null;
}

// ---------------------------------------------------------------------------
// Number plates
// ---------------------------------------------------------------------------

const STATES = new Set(
  "AN AP AR AS BR CG CH DD DL DN GA GJ HP HR JH JK KA KL LA LD MH ML MN MP MZ NL OD OR PB PY RJ SK TN TR TS UK UA UP WB".split(" "),
);

/**
 * An Indian number plate, tidied to the way it's painted (BR 01 AB 1234), or null if it can't be
 * one. Takes spaces, dashes and dots anywhere, any case, and the newer Bharat series
 * (22 BH 1234 AA). The last group is padded to four digits, as plates are.
 */
export function normalizePlate(raw: string): string | null {
  const s = raw.toUpperCase().replace(/[\s.\-]/g, "");
  const bh = /^(\d{2})BH(\d{4})([A-Z]{1,2})$/.exec(s);
  if (bh) return `${bh[1]} BH ${bh[2]} ${bh[3]}`;
  const m = /^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/.exec(s);
  if (!m || !STATES.has(m[1])) return null;
  const num = m[4].padStart(4, "0");
  // Delhi paints a one-digit district with its category letter: DL 3C AB 1234.
  if (m[1] === "DL" && m[2].length === 1 && m[3].length >= 1) return [m[1], `${m[2]}${m[3][0]}`, m[3].slice(1), num].filter(Boolean).join(" ");
  return [m[1], m[2].padStart(2, "0"), m[3], num].filter(Boolean).join(" ");
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

export function metres(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}

export function minutesText(m: number): string {
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
}

/** "in a cab, BR 01 AB 1234" / "in an auto" / "on foot" / "" */
export function travelText(mode: TripMode | null, plate: string | null): string {
  if (mode === "walk") return "on foot";
  if (mode === "cab") return plate ? `in a cab, ${plate}` : "in a cab";
  if (mode === "auto") return plate ? `in an auto, ${plate}` : "in an auto";
  return "";
}
