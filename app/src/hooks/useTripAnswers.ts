// The buttons on "Everything okay?" (I'm fine, Help) open Kunect; this hears which one she
// pressed, including when the press launched the app from closed, and answers the server once.
import * as Notifications from "expo-notifications";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { ANSWER_FINE, ANSWER_HELP, CHECK_CATEGORY, registerTripButtons } from "../lib/trip";

export function useTripAnswers({ ready, onAnswer }: { ready: boolean; onAnswer: (answer: "fine" | "help") => void }) {
  const handled = useRef(new Set<string>());
  const answer = useRef(onAnswer);
  answer.current = onAnswer;

  useEffect(() => {
    registerTripButtons();
  }, []);

  useEffect(() => {
    if (!ready || Platform.OS === "web") return;
    const take = (r: Notifications.NotificationResponse | null) => {
      if (!r) return;
      const id = r.notification.request.identifier;
      const kind = String(r.notification.request.content.data?.kind ?? "");
      const category = r.notification.request.content.categoryIdentifier;
      if (handled.current.has(id) || (kind !== CHECK_CATEGORY && category !== CHECK_CATEGORY)) return;
      handled.current.add(id);
      Notifications.clearLastNotificationResponseAsync().catch(() => {});
      if (r.actionIdentifier === ANSWER_FINE) answer.current("fine");
      else if (r.actionIdentifier === ANSWER_HELP) answer.current("help");
      // A plain tap just opens Kunect, where the question is waiting on screen.
    };
    Notifications.getLastNotificationResponseAsync().then(take).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(take);
    return () => sub.remove();
  }, [ready]);
}
