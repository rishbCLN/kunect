// Keeps sharing-while-closed in step with the connection: on while you want it and sharing is on,
// off the moment sharing is paused or ends, and the partner's screen told either way.
//
// A trip runs its own session too, with only "While using" location: it starts while Kunect is
// on screen (both platforms allow that), says "Sharing your trip to…" in its notification, and
// stops when the trip ends, or carries on at the agreed interval if she shares while closed.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  askForAlways,
  backgroundSupport,
  hasAlwaysPermission,
  hasForegroundPermission,
  isSharingInBackground,
  savePlan,
  startBackground,
  stopBackground,
  type BackgroundSupport,
} from "../lib/background";
import { storage } from "../lib/storage";
import { firstName } from "../lib/theme";
import type { ConnectionView } from "../lib/types";
import { useAppActive } from "./useAppActive";

const WANTED_KEY = "kunect.backgroundWanted";

export function useBackgroundSharing({
  connection,
  nextShareAt,
  tripUntil,
  trip,
  setFlag,
}: {
  connection: ConnectionView | null;
  nextShareAt: string | null;
  /** While a trip of yours runs, shares go every minute. */
  tripUntil?: string | null;
  /** Your trip that's on, if any: it runs its own session with "While using" location. */
  trip?: { to: string } | null;
  /** Tells the server (and so your partner) whether this phone shares with the app closed. */
  setFlag: (on: boolean) => Promise<unknown>;
}) {
  const appActive = useAppActive();
  const [support, setSupport] = useState<BackgroundSupport | null>(null);
  const [wanted, setWanted] = useState(false);
  const [running, setRunning] = useState(false);
  const [denied, setDenied] = useState(false);
  const flagSent = useRef<boolean | null>(null);
  /** What the running session was started for, so it's only restarted when that changes. */
  const startedFor = useRef<string | null>(null);

  useEffect(() => {
    (async () => {
      setSupport(await backgroundSupport());
      setWanted((await storage.get(WANTED_KEY)) === "1");
      setRunning(await isSharingInBackground());
    })();
  }, []);

  const active = connection?.status === "active" && !connection.paused;
  const partner = connection ? firstName(connection.partner.name) : "";
  const interval = connection?.intervalMinutes ?? 15;
  const mine = connection?.status === "active" ? connection.sharing.mine : null;

  // The task reads this when it wakes with the app closed.
  useEffect(() => {
    if (!mine) return;
    savePlan({ nextShareAt, battery: mine.battery, motion: mine.motion, tripUntil: tripUntil ?? null, backgroundWanted: wanted }).catch(() => {});
  }, [nextShareAt, mine?.battery, mine?.motion, tripUntil, wanted]);

  // Start or stop to match. A session is only (re)started while Kunect is on screen, because both
  // platforms refuse to start one from the background; going to the background never touches a
  // running one. Restarting on a new interval, partner or trip updates the notification's words.
  const tripTo = trip?.to ?? null;
  useEffect(() => {
    if (support !== "ok") return;
    let cancelled = false;
    (async () => {
      const [always, whileUsing] = await Promise.all([hasAlwaysPermission(), hasForegroundPermission()]);
      if (cancelled) return;
      const want = active && tripTo && whileUsing ? `trip:${partner}:${tripTo}` : wanted && active && always ? `bg:${partner}:${interval}` : null;
      if (!want) {
        await stopBackground().catch(() => {});
        startedFor.current = null;
      } else if (appActive && (startedFor.current !== want || !(await isSharingInBackground()))) {
        try {
          await startBackground(partner, interval, tripTo ? { to: tripTo } : null);
          startedFor.current = want;
        } catch {
          startedFor.current = null;
        }
      }
      if (!cancelled) setRunning(await isSharingInBackground());
      // Permission taken away in Settings while we weren't looking.
      if (wanted && !always && !cancelled) setDenied(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [support, wanted, active, partner, interval, appActive, tripTo]);

  // The server's flag follows what this phone actually does.
  useEffect(() => {
    if (!connection || connection.status !== "active" || support === null) return;
    if (connection.sharing.mine.background === running || flagSent.current === running) return;
    flagSent.current = running;
    setFlag(running).finally(() => {
      flagSent.current = null;
    });
  }, [running, connection?.sharing.mine.background, connection?.status, support]);

  /** After the in-app explanation: asks for "Always" and turns it on if allowed. */
  const enable = useCallback(async (): Promise<boolean> => {
    const ok = await askForAlways().catch(() => false);
    setDenied(!ok);
    if (!ok) return false;
    await storage.set(WANTED_KEY, "1");
    setWanted(true);
    return true;
  }, []);

  const disable = useCallback(async () => {
    await storage.set(WANTED_KEY, "0");
    setWanted(false);
    setDenied(false);
    await stopBackground().catch(() => {});
    setRunning(false);
  }, []);

  return { support, wanted, running, denied, enable, disable };
}
