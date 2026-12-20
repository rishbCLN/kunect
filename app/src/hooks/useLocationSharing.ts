// While sharing is on and the app is open, sends one location each time the agreed
// interval has passed. The server enforces the interval too.
//
// Expo Go can only read location while the app is on screen (no background location),
// which matches Kunect's rule that sharing is visible and never hidden.
import * as Location from "expo-location";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { api, ApiError } from "../lib/api";
import { useAppActive } from "./useAppActive";

const TICK_MS = 15_000;
const RETRY_AFTER_ERROR_MS = 60_000;
/** If the phone never answers a location request, stop waiting after this long. */
const WATCHDOG_MS = 45_000;

export type LocationProblem = { message: string; canAsk: boolean } | null;

export function useLocationSharing({
  active,
  nextShareAt,
  clockOffset,
  onShared,
}: {
  active: boolean;
  nextShareAt: string | null;
  clockOffset: RefObject<number>;
  onShared: () => Promise<void>;
}) {
  const appActive = useAppActive();
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<LocationProblem>(null);
  const inFlightSince = useRef(0);
  const lastFailure = useRef(0);
  // Read when an answer comes back: a share that was refused because sharing was paused (or
  // the connection ended) in the meantime isn't a problem to show.
  const activeRef = useRef(active);
  activeRef.current = active;

  const shareNow = useCallback(async () => {
    if (inFlightSince.current && Date.now() - inFlightSince.current < WATCHDOG_MS) return;
    const attempt = (inFlightSince.current = Date.now());
    setLocating(true);
    try {
      let perm = await Location.getForegroundPermissionsAsync();
      if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        if (!activeRef.current) return;
        lastFailure.current = Date.now();
        setProblem({
          message: perm.canAskAgain
            ? "Kunect needs your location to share it at your agreed interval. Allow it, or pause sharing."
            : "Location is turned off for Kunect. Turn it on in your phone's settings, or pause sharing.",
          canAsk: perm.canAskAgain,
        });
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      if (attempt !== inFlightSince.current) return; // a newer attempt took over
      await api("/api/location", { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy });
      setProblem(null);
      await onShared();
    } catch (err) {
      if (!activeRef.current) return;
      lastFailure.current = Date.now();
      if (err instanceof ApiError && err.status === 429) await onShared();
      else if (err instanceof ApiError) setProblem({ message: err.message, canAsk: false });
      else setProblem({ message: "Kunect couldn't get your location just now. It will try again in a minute.", canAsk: false });
    } finally {
      if (attempt === inFlightSince.current) {
        inFlightSince.current = 0;
        setLocating(false);
      }
    }
  }, [onShared]);

  // Sharing switching on (accepted, resumed) starts clean: no leftover message from before,
  // and no wait left over from an earlier failure.
  useEffect(() => {
    setProblem(null);
    lastFailure.current = 0;
  }, [active]);

  useEffect(() => {
    if (!active || !appActive) return;
    const tick = () => {
      const serverNow = Date.now() + (clockOffset.current ?? 0);
      const due = !nextShareAt || serverNow >= new Date(nextShareAt).getTime();
      const cooling = Date.now() - lastFailure.current < RETRY_AFTER_ERROR_MS;
      if (due && !cooling) shareNow();
    };
    tick();
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, [active, appActive, nextShareAt, shareNow, clockOffset]);

  /** Asks for permission again (from the banner's button) and shares if allowed. */
  const retry = useCallback(() => {
    lastFailure.current = 0;
    shareNow();
  }, [shareNow]);

  return { locating, problem, retry };
}
