// What an SOS carries: where you are right now (as fast as the phone can tell) and your battery.
// An SOS goes even if the location doesn't come in time.
import * as Location from "expo-location";
import { Linking, Platform } from "react-native";
import { readBattery } from "./signals";

export async function sosPayload(): Promise<Record<string, unknown>> {
  const battery = await readBattery();
  let spot: Record<string, number> = {};
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.granted) {
      // The last fix right away, then a fresh one if it comes within a few seconds.
      const last = await Location.getLastKnownPositionAsync({ maxAge: 120_000 });
      if (last) spot = { lat: last.coords.latitude, lng: last.coords.longitude, accuracy: last.coords.accuracy ?? 0 };
      const fresh = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<null>((r) => setTimeout(() => r(null), 6000)),
      ]);
      if (fresh) spot = { lat: fresh.coords.latitude, lng: fresh.coords.longitude, accuracy: fresh.coords.accuracy ?? 0 };
    }
  } catch {
    // Sent without a spot.
  }
  return { ...spot, ...(battery ? { battery } : {}) };
}

/** Opens the phone's maps app at a spot, for directions to your partner. */
export function openInMaps(lat: number, lng: number, label: string) {
  const q = encodeURIComponent(label);
  const url = Platform.OS === "ios" ? `http://maps.apple.com/?ll=${lat},${lng}&q=${q}` : `geo:${lat},${lng}?q=${lat},${lng}(${q})`;
  Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`));
}
