// The extras a share can carry (battery, movement) and how they read on screen.
import * as Battery from "expo-battery";
import * as Location from "expo-location";
import type { Activity, Motion, Signals } from "./types";

/** The phone's battery as the server takes it, or null if the phone can't tell (simulators). */
export async function readBattery(): Promise<{ level: number; charging: boolean } | null> {
  try {
    const [level, state] = await Promise.all([Battery.getBatteryLevelAsync(), Battery.getBatteryStateAsync()]);
    if (level < 0) return null;
    return { level, charging: state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL };
  } catch {
    return null;
  }
}

/**
 * What the phone's motion chip (Core Motion, Android activity recognition) says right now, if its
 * owner allowed it and it's fairly sure. Null otherwise: the server then goes by GPS speed.
 */
export async function readActivity(): Promise<Activity | null> {
  try {
    const perm = await Location.getMotionActivityPermissionsAsync();
    if (!perm.granted) return null;
    const { activities: a } = await Location.getMotionActivityAsync({ timeout: 2500 });
    const sure = (k: Location.MotionActivityType) => a[k]?.detected && a[k].confidence >= Location.MotionActivityConfidence.Medium;
    if (sure(Location.MotionActivityType.Automotive)) return "driving";
    if (sure(Location.MotionActivityType.Cycling)) return "cycling";
    if (sure(Location.MotionActivityType.Running)) return "running";
    if (sure(Location.MotionActivityType.Walking)) return "walking";
    if (sure(Location.MotionActivityType.Stationary)) return "still";
    return null;
  } catch {
    return null; // not available here (Expo Go on some phones), or no reading in time
  }
}

/** Asks for Motion & Fitness (iOS) or physical activity (Android) access. Sharing movement works without it. */
export async function askForActivity(): Promise<void> {
  try {
    const perm = await Location.getMotionActivityPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) await Location.requestMotionActivityPermissionsAsync();
  } catch {
    // Speed alone still works.
  }
}

export const MOTION: Record<Motion, { emoji: string; label: string }> = {
  still: { emoji: "🧘", label: "still" },
  walking: { emoji: "🚶", label: "walking" },
  running: { emoji: "🏃", label: "running" },
  cycling: { emoji: "🚴", label: "cycling" },
  moving: { emoji: "💨", label: "on the move" },
  driving: { emoji: "🚗", label: "driving" },
};

export function batteryEmoji(b: NonNullable<Signals["battery"]>): string {
  return b.charging ? "⚡" : b.pct <= 15 ? "🪫" : "🔋";
}

/** "here 2 h", "here 25 min" while still at one spot. */
export function hereFor(since: string | null, now: number): string | null {
  if (!since) return null;
  const m = Math.max(1, Math.round((now - new Date(since).getTime()) / 60_000));
  return m < 60 ? `here ${m} min` : `here ${Math.floor(m / 60)} h${m % 60 >= 30 ? "+" : ""}`;
}
