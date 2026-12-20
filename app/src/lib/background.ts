// Sharing while Kunect is closed.
//
// Kunect shares on its own only in a development or store build: Expo Go can't run background
// location. When it does, it's never hidden:
//  - Android shows a notification for as long as it runs ("Kunect is sharing your location"),
//    which Google Play requires of any app that shares location with another person.
//  - iPhone shows its blue location pill in the status bar while Kunect uses location.
//  - The partner sees "shares when closed" in What you share, and pausing stops it on both phones.
//
// The task runs with no screen, so it reads what it needs (server, session, when the next share
// is due, which extras to send) from secure storage, where the app keeps it up to date.
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { currentServer, loadSaved, sessionToken } from "./api";
import { readActivity, readBattery } from "./signals";
import { storage } from "./storage";

export const BACKGROUND_TASK = "kunect-background-share";
const PLAN_KEY = "kunect.backgroundPlan";
/** A share is sent up to this long before it's due, like the server's own grace. */
const EARLY_MS = 30_000;

/** What the task needs to know, written by the app whenever it changes. */
export interface BackgroundPlan {
  nextShareAt: string | null;
  battery: boolean;
  motion: boolean;
  /** During a trip, shares go every minute until you arrive (see Get there safe). */
  tripUntil?: string | null;
}

export type BackgroundSupport = "ok" | "expo-go" | "unsupported";

/** Whether this build can share with the app closed at all. */
export async function backgroundSupport(): Promise<BackgroundSupport> {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return "expo-go";
  if (Platform.OS === "web") return "unsupported";
  try {
    return (await TaskManager.isAvailableAsync()) ? "ok" : "unsupported";
  } catch {
    return "unsupported";
  }
}

export async function savePlan(plan: BackgroundPlan): Promise<void> {
  await storage.set(PLAN_KEY, JSON.stringify(plan));
}

async function readPlan(): Promise<BackgroundPlan | null> {
  try {
    const raw = await storage.get(PLAN_KEY);
    return raw ? (JSON.parse(raw) as BackgroundPlan) : null;
  } catch {
    return null;
  }
}

export async function isSharingInBackground(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(BACKGROUND_TASK);
  } catch {
    return false;
  }
}

/** True if the phone allows location "Always" (iPhone) or "All the time" (Android). */
export async function hasAlwaysPermission(): Promise<boolean> {
  try {
    return (await Location.getBackgroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * Asks for "Always" location. Call only after showing the in-app explanation (Google Play's
 * prominent disclosure): the system prompt itself says little. On Android 11 and later the
 * phone opens Kunect's location settings, where "Allow all the time" is chosen.
 */
export async function askForAlways(): Promise<boolean> {
  let fg = await Location.getForegroundPermissionsAsync();
  if (!fg.granted) fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return false;
  const bg = await Location.requestBackgroundPermissionsAsync();
  return bg.granted;
}

/** Starts (or restarts, to update the notification's words) sharing with the app closed. */
export async function startBackground(partner: string, intervalMinutes: number): Promise<void> {
  if (await isSharingInBackground()) await Location.stopLocationUpdatesAsync(BACKGROUND_TASK);
  await Location.startLocationUpdatesAsync(BACKGROUND_TASK, {
    accuracy: Location.Accuracy.Balanced,
    // Android: ask for a fix about once a share. iPhone ignores this and reports as you move.
    timeInterval: Math.max(60_000, (intervalMinutes * 60_000) / 2),
    distanceInterval: 0,
    showsBackgroundLocationIndicator: true,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.Other,
    foregroundService: {
      notificationTitle: "Kunect is sharing your location",
      notificationBody: `With ${partner}, every ${intervalMinutes === 60 ? "hour" : `${intervalMinutes} min`}. Open Kunect to pause or stop.`,
      notificationColor: "#FF3D8B",
      killServiceOnDestroy: false,
    },
  });
}

export async function stopBackground(): Promise<void> {
  if (await isSharingInBackground()) await Location.stopLocationUpdatesAsync(BACKGROUND_TASK);
}

/** One background run: sends the newest fix if a share is due. Exported for the task below. */
export async function backgroundShare(locations: Location.LocationObject[]): Promise<void> {
  const pos = locations[locations.length - 1];
  if (!pos) return;
  const plan = await readPlan();
  if (!plan) return;
  const tripping = plan.tripUntil && Date.now() < new Date(plan.tripUntil).getTime();
  if (!tripping && plan.nextShareAt && Date.now() < new Date(plan.nextShareAt).getTime() - EARLY_MS) return;
  await loadSaved();
  const token = sessionToken();
  if (!token) return;
  const [battery, activity] = await Promise.all([plan.battery ? readBattery() : null, plan.motion ? readActivity() : null]);
  try {
    const res = await fetch(`${currentServer()}/api/location`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Kunect-Client": "mobile-background" },
      body: JSON.stringify({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        ...(plan.motion && pos.coords.speed != null && pos.coords.speed >= 0 ? { speed: pos.coords.speed } : {}),
        ...(activity ? { activity } : {}),
        ...(battery ? { battery } : {}),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { nextShareAt?: string };
    // Sent (200) or too early (429): either way the server says when the next one is due.
    if (data.nextShareAt) await savePlan({ ...plan, nextShareAt: data.nextShareAt });
    // Signed out, disconnected or paused: stop, so the notification never says "sharing" while
    // nothing is, and tell the partner's screen. Opening the app decides again.
    if (res.status === 401 || res.status === 409) {
      await stopBackground();
      if (res.status === 409) {
        await fetch(`${currentServer()}/api/sharing`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ background: false }),
        }).catch(() => {});
      }
    }
  } catch {
    // No signal: the next fix tries again.
  }
}

// Background tasks must be defined when the JavaScript first loads, before any screen.
if (Platform.OS !== "web") {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(BACKGROUND_TASK, async ({ data, error }) => {
    if (error || !data) return;
    await backgroundShare(data.locations);
  });
}
