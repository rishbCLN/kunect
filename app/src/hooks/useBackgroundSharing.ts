// Keeps sharing-while-closed in step with the connection: on while you want it and sharing is on,
// off the moment sharing is paused or ends, and the partner's screen told either way.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  askForAlways,
  backgroundSupport,
  hasAlwaysPermission,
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
  setFlag,
}: {
  connection: ConnectionView | null;
  nextShareAt: string | null;
  /** While a trip of yours runs, shares go every minute. */
  tripUntil?: string | null;
  /** Tells the server (and so your partner) whether this phone shares with the app closed. */
  setFlag: (on: boolean) => Promise<unknown>;
}) {
  const appActive = useAppActive();
  const [support, setSupport] = useState<BackgroundSupport | null>(null);
  const [wanted, setWanted] = useState(false);
  const [running, setRunning] = useState(false);
  const [denied, setDenied] = useState(false);
  const flagSent = useRef<boolean | null>(null);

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
    savePlan({ nextShareAt, battery: mine.battery, motion: mine.motion, tripUntil: tripUntil ?? null }).catch(() => {});
  }, [nextShareAt, mine?.battery, mine?.motion, tripUntil]);

  // Start or stop to match. Restarting on a new interval or partner updates the notification's words.
  useEffect(() => {
    if (support !== "ok") return;
    let cancelled = false;
    (async () => {
      const allowed = await hasAlwaysPermission();
      if (cancelled) return;
      if (wanted && active && allowed) {
        await startBackground(partner, interval).catch(() => {});
      } else {
        await stopBackground().catch(() => {});
      }
      if (!cancelled) setRunning(await isSharingInBackground());
      // Permission taken away in Settings while we weren't looking.
      if (wanted && !allowed && !cancelled) setDenied(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [support, wanted, active, partner, interval, appActive]);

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
