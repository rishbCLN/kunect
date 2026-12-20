// Keeps this phone registered for pushes, offers to turn them on once you're connected (asking
// in Kunect's own words before the phone's prompt), and refreshes the screen when one arrives.
import { useCallback, useEffect, useState } from "react";
import { onPushReceived, pushPermission, pushSupport, registerForPush } from "../lib/push";
import { storage } from "../lib/storage";

const DISMISSED_KEY = "kunect.pushOfferDismissed";

export function usePush({ signedIn, connected, onPush }: { signedIn: boolean; connected: boolean; onPush: () => void }) {
  const [offer, setOffer] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!signedIn || pushSupport() !== "ok") return;
    let cancelled = false;
    (async () => {
      const perm = await pushPermission();
      if (perm === "granted") await registerForPush(false); // a new sign-in is a new session to tie it to
      const dismissed = (await storage.get(DISMISSED_KEY)) === "1";
      if (!cancelled) setOffer(connected && perm === "undetermined" && !dismissed);
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn, connected]);

  useEffect(() => onPushReceived(() => onPush()), [onPush]);

  const accept = useCallback(async () => {
    setBusy(true);
    await registerForPush(true);
    setBusy(false);
    setOffer(false);
  }, []);

  const dismiss = useCallback(async () => {
    setOffer(false);
    await storage.set(DISMISSED_KEY, "1");
  }, []);

  return { offer, busy, accept, dismiss };
}
