// The signed-in app's single source of truth: polls the server while the app is open,
// runs actions, and turns new alerts into toasts.
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState } from "react";
import { Vibration } from "react-native";
import { useToast } from "../components/ui/Toast";
import { api, ApiError } from "../lib/api";
import type { NudgeKind, SignalSettings, StateResponse, TripMode, Vibe } from "../lib/types";
import { useAppActive } from "./useAppActive";

const POLL_MS = 10_000;

export interface KunectActions {
  request: (code: string) => Promise<boolean>;
  /** `block` with a decline stops this person from sending another request. */
  respond: (accept: boolean, block?: boolean) => Promise<boolean>;
  cancel: () => Promise<boolean>;
  disconnect: () => Promise<boolean>;
  setPaused: (paused: boolean) => Promise<boolean>;
  proposeInterval: (minutes: number) => Promise<boolean>;
  answerInterval: (accept: boolean) => Promise<boolean>;
  /** `upTo`: the time of the newest alert on screen, so newer ones stay unread. */
  markAllRead: (upTo?: string) => Promise<void>;
  /** Resolves null when done, or the reason it wasn't (shown in the form, not a toast). */
  deleteAccount: (password: string) => Promise<string | null>;
  updateProfile: (changes: ProfileChanges) => Promise<boolean>;
  newCode: () => Promise<boolean>;
  unblock: (id: string | "all") => Promise<boolean>;
  /** Resolves null when done, or the reason it wasn't. Other phones are signed out. */
  changePassword: (current: string, next: string) => Promise<string | null>;
  signOutEverywhere: () => Promise<boolean>;
  /** Turns your own extras (battery, movement, ...) on or off. */
  setSharing: (changes: Partial<SignalSettings>) => Promise<boolean>;
  addPlace: (place: { name: string; emoji: string | null; lat: number; lng: number; radius: number }) => Promise<boolean>;
  removePlace: (id: string) => Promise<boolean>;
  ring: () => Promise<boolean>;
  /** "Found it" on the ringing phone, or cancel on the one that rang. */
  stopRing: () => Promise<boolean>;
  /** Sends an SOS (or refreshes the spot of the one that's on). */
  sendSos: (payload: Record<string, unknown>) => Promise<boolean>;
  /** "I'm safe": ends your SOS. */
  resolveSos: () => Promise<boolean>;
  startTrip: (trip: TripPlan) => Promise<boolean>;
  /** "I'm fine" or "Help" on a trip that looks wrong. */
  answerTrip: (answer: "fine" | "help") => Promise<boolean>;
  extendTrip: (minutes: number) => Promise<boolean>;
  endTrip: () => Promise<boolean>;
  /** Sends a nudge; quick and quiet, no busy state. */
  nudge: (kind: NudgeKind) => Promise<boolean>;
  answerQuestion: (answer: string) => Promise<boolean>;
  /** Quietly records whether this phone shares with the app closed (no toast, no busy state). */
  setBackgroundFlag: (on: boolean) => Promise<void>;
}

export interface TripPlan {
  placeId?: string;
  to?: "partner";
  pin?: { lat: number; lng: number; name?: string };
  minutes: number;
  mode: TripMode;
  plate?: string;
}

export interface ProfileChanges {
  name?: string;
  emoji?: string | null;
  vibe?: Vibe | null;
  mood?: string | null;
}

export function useKunect({ onSignedOut }: { onSignedOut: () => void }) {
  const toast = useToast();
  const appActive = useAppActive();
  const [state, setState] = useState<StateResponse | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [offline, setOffline] = useState<string | null>(null);
  const clockOffset = useRef(0); // server time minus phone time
  const requestSeq = useRef(0);
  const appliedSeq = useRef(0);
  const seen = useRef<Set<string> | null>(null);

  const refresh = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      const s = await api<StateResponse>("/api/state");
      // Polls and actions overlap: an older answer never replaces a newer one.
      if (seq < appliedSeq.current) return;
      appliedSeq.current = seq;
      clockOffset.current = new Date(s.serverTime).getTime() - Date.now();
      setOffline(null);
      setState(s);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onSignedOut();
      // A slow poll that times out after a newer one already got through says nothing new.
      else if (err instanceof ApiError && err.status === 0 && seq > appliedSeq.current) setOffline(err.message);
    }
  }, [onSignedOut]);

  // Poll only while the app is on screen; refresh as soon as it comes back.
  useEffect(() => {
    if (!appActive) return;
    refresh();
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, [appActive, refresh]);

  // New alerts become toasts. The first load only records what exists.
  useEffect(() => {
    if (!state) return;
    if (!seen.current) {
      seen.current = new Set(state.notifications.map((n) => n.id));
      return;
    }
    const fresh = state.notifications.filter((n) => !seen.current!.has(n.id) && !n.read).reverse();
    for (const n of state.notifications) seen.current.add(n.id);
    for (const n of fresh) toast(n.message, n.type === "disconnected" || n.type === "quiet" || n.type === "sos" ? "error" : "info");
    // An SOS from your partner shakes the phone hard enough to notice in a pocket.
    if (fresh.some((n) => n.type === "sos")) Vibration.vibrate([0, 400, 200, 400, 200, 800]);
    else if (fresh.length) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  }, [state, toast]);

  /** Runs one action; resolves true only when it succeeded. */
  const run = useCallback(
    async (key: string, path: string, body: unknown = {}, success?: string, method?: string): Promise<boolean> => {
      setPending(key);
      try {
        await api(path, body, method);
        await refresh();
        if (success) toast(success, "success");
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        return true;
      } catch (err) {
        toast((err as Error).message, "error");
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        await refresh(); // the screen may be out of date, which is often why an action fails
        return false;
      } finally {
        setPending(null);
      }
    },
    [refresh, toast],
  );

  const actions: KunectActions = {
    request: (code) => run("request", "/api/connection/request", { code }, "Request sent"),
    respond: (accept, block = false) =>
      run(accept ? "accept" : "decline", "/api/connection/respond", block ? { accept, block } : { accept }, block ? "Declined and blocked" : undefined),
    cancel: () => run("cancel", "/api/connection/cancel", {}, "Request cancelled"),
    disconnect: () => run("disconnect", "/api/connection/disconnect"),
    setPaused: (paused) =>
      run(paused ? "pause" : "resume", "/api/connection/pause", { paused }, paused ? "Sharing paused for both of you" : "Sharing is back on"),
    proposeInterval: (minutes) => run("interval", "/api/connection/interval", { action: "propose", minutes }, "Suggestion sent"),
    answerInterval: (accept) => run("interval", "/api/connection/interval", { action: accept ? "accept" : "decline" }),
    // Runs in the background: it must not block other buttons or show an error.
    markAllRead: async (upTo) => {
      try {
        await api("/api/notifications/read", upTo ? { upTo } : {});
        await refresh();
      } catch {
        // Marking alerts read can wait for the next try.
      }
    },
    updateProfile: (changes) => run("profile", "/api/profile", changes),
    deleteAccount: async (password) => {
      try {
        await api("/api/account", { password }, "DELETE");
        onSignedOut();
        return null;
      } catch (err) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        return (err as Error).message;
      }
    },
    newCode: () => run("code", "/api/profile/code", {}, "New invite code ready. The old one no longer works."),
    unblock: (id) => run("unblock", "/api/blocks", id === "all" ? { all: true } : { id }, "Unblocked", "DELETE"),
    changePassword: async (current, password) => {
      setPending("password");
      try {
        const res = await api<{ signedOut: number }>("/api/account/password", { current, password });
        toast(res.signedOut > 0 ? `Password changed. Signed out ${res.signedOut} other ${res.signedOut === 1 ? "phone" : "phones"}.` : "Password changed", "success");
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        return null;
      } catch (err) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        return (err as Error).message;
      } finally {
        setPending(null);
      }
    },
    setSharing: (changes) => {
      const key = Object.keys(changes)[0];
      return run(`sharing:${key}`, "/api/sharing", changes);
    },
    addPlace: (place) => run("place", "/api/places", place, `Saved ${place.emoji ?? ""} ${place.name}`.replace("  ", " ")),
    removePlace: (id) => run(`place:${id}`, "/api/places", { id }, "Place removed", "DELETE"),
    ring: () => run("ring", "/api/ring", {}),
    stopRing: () => run("ring-stop", "/api/ring", undefined, undefined, "DELETE"),
    sendSos: (payload) => run("sos", "/api/sos", payload, "SOS sent"),
    resolveSos: () => run("sos-safe", "/api/sos", undefined, "Your SOS is off", "DELETE"),
    startTrip: (trip) => run("trip", "/api/trip", { action: "start", ...trip }, "On your way. You'll share every minute until you arrive."),
    extendTrip: (minutes) => run("trip", "/api/trip", { action: "extend", minutes }, `Added ${minutes} minutes`),
    endTrip: () => run("trip-end", "/api/trip", undefined, "Trip ended", "DELETE"),
    answerTrip: (answer) =>
      run("trip-answer", "/api/trip", { action: "answer", answer }, answer === "help" ? "Your partner has been told, with where you are" : "Glad you're okay"),
    nudge: async (kind) => {
      try {
        await api("/api/nudge", { kind });
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        await refresh();
        return true;
      } catch (err) {
        toast((err as Error).message, "error");
        return false;
      }
    },
    answerQuestion: (answer) => run("question", "/api/question", { answer }),
    setBackgroundFlag: async (on) => {
      try {
        await api("/api/sharing", { background: on });
        await refresh();
      } catch {
        // Tried again the next time the app looks.
      }
    },
    signOutEverywhere: async () => {
      setPending("signout-all");
      try {
        await api("/api/auth/logout-all", {});
        onSignedOut();
        return true;
      } catch (err) {
        toast((err as Error).message, "error");
        return false;
      } finally {
        setPending(null);
      }
    },
  };

  return { state, refresh, actions, pending, offline, clockOffset };
}
