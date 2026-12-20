// Get there safe on the phone: a first guess at how long a trip takes, number plates as they're
// painted, the lock on ending a trip, and the buttons on "Everything okay?".
//
// The server judges trips (server/src/lib/tripRules.ts); these are the phone's side of it.
import * as LocalAuthentication from "expo-local-authentication";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { TripMode } from "./types";

/**
 * A first guess at the trip's length from the straight-line distance. Roads wind, so the
 * distance is stretched by a third; speeds are what a city trip in India manages door to door
 * (a cab or auto also has to turn up). She can drag the guess either way before she starts.
 * With a Google Routes key on the server this could come from real traffic instead.
 */
export const SPEED_KMH: Record<TripMode, number> = { walk: 4.5, auto: 16, cab: 20 };
const ROAD_FACTOR = 1.35;
const PICKUP_MIN: Record<TripMode, number> = { walk: 0, auto: 4, cab: 5 };

export function estimateMinutes(metres: number, mode: TripMode): number {
  const raw = ((metres * ROAD_FACTOR) / 1000 / SPEED_KMH[mode]) * 60 + PICKUP_MIN[mode];
  return Math.min(240, Math.max(5, Math.ceil(raw / 5) * 5));
}

const STATES = new Set(
  "AN AP AR AS BR CG CH DD DL DN GA GJ HP HR JH JK KA KL LA LD MH ML MN MP MZ NL OD OR PB PY RJ SK TN TR TS UK UA UP WB".split(" "),
);

/**
 * How far along a plate is as she types it: its characters split into the groups painted on the
 * plate (BR · 01 · AB · 1234), and whether it's already a whole, valid plate. Mirrors the
 * server's normalizePlate, which has the final say.
 */
export function readPlate(raw: string): { groups: string[]; valid: boolean; clean: string } {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11);
  const bh = /^(\d{0,2})(B?H?)(\d{0,4})([A-Z]{0,2})/.exec(s);
  if (/^\d{2}BH/.test(s) && bh) {
    const groups = [bh[1], bh[2], bh[3], bh[4]].filter(Boolean);
    return { groups, clean: s, valid: /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(s) };
  }
  const m = /^([A-Z]{0,2})(\d{0,2})([A-Z]{0,3})(\d{0,4})/.exec(s)!;
  const groups = [m[1], m[2], m[3], m[4]].filter(Boolean);
  const valid = /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(s) && STATES.has(s.slice(0, 2));
  return { groups, clean: s, valid };
}

/**
 * Asks for Face ID, a fingerprint or the phone's passcode before a trip ends early, so someone
 * holding her phone can't quietly stop it. A phone with no lock set up can't be asked, so it
 * goes ahead (there's nothing to check against).
 */
export async function confirmIsHer(reason: string): Promise<boolean> {
  try {
    const [hasHardware, level] = await Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.getEnrolledLevelAsync()]);
    if (!hasHardware && level === LocalAuthentication.SecurityLevel.NONE) return true;
    if (level === LocalAuthentication.SecurityLevel.NONE) return true;
    const res = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: "Keep my trip on", disableDeviceFallback: false });
    return res.success;
  } catch {
    return true;
  }
}

/** The category the server's "Everything okay?" push names, with its two buttons. */
export const CHECK_CATEGORY = "trip_check";
export const ANSWER_FINE = "fine";
export const ANSWER_HELP = "help";

/**
 * Both buttons open Kunect, because a button that doesn't can't run anything once the app has
 * been closed (expo-notifications only hears it while the app runs). Opening also lets her see
 * what happens next. On iPhone the phone asks her to unlock first, which is what we want.
 */
export async function registerTripButtons(): Promise<void> {
  if (Platform.OS === "web") return;
  await Notifications.setNotificationCategoryAsync(CHECK_CATEGORY, [
    { identifier: ANSWER_FINE, buttonTitle: "I'm fine", options: { opensAppToForeground: true } },
    { identifier: ANSWER_HELP, buttonTitle: "Help", options: { opensAppToForeground: true, isDestructive: true } },
  ]).catch(() => {});
}
