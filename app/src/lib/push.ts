// Push notifications: alerts that reach you while Kunect is closed.
//
// Works in a development or store build. It needs an Expo project id (run `npx eas init` once,
// which writes it into app.json), and on Android, Expo Go can't receive pushes at all; there
// alerts still arrive whenever the app is open.
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";

export type PushSupport = "ok" | "no-project" | "expo-go-android" | "simulator";

/** While Kunect is open, its own toasts show alerts, so the system banner stays quiet. */
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

function projectId(): string | null {
  return (Constants.expoConfig?.extra?.eas?.projectId as string | undefined) ?? Constants.easConfig?.projectId ?? null;
}

export function pushSupport(): PushSupport {
  if (!Device.isDevice) return "simulator";
  if (Platform.OS === "android" && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return "expo-go-android";
  if (!projectId()) return "no-project";
  return "ok";
}

/** Android groups notifications into channels the person can tune in Settings. */
async function createChannels() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("alerts", { name: "Alerts", importance: Notifications.AndroidImportance.DEFAULT });
  await Notifications.setNotificationChannelAsync("urgent", {
    name: "SOS and late arrivals",
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400, 200, 800],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
  await Notifications.setNotificationChannelAsync("ring", {
    name: "Ring my phone",
    importance: Notifications.AndroidImportance.MAX,
    sound: "ring.wav",
    vibrationPattern: [0, 600, 300, 600, 300, 600],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
  await Notifications.setNotificationChannelAsync("nudges", {
    name: "Nudges",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 120, 90, 120],
  });
}

export async function pushPermission(): Promise<"granted" | "undetermined" | "denied"> {
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.granted ? "granted" : p.canAskAgain ? "undetermined" : "denied";
  } catch {
    return "denied";
  }
}

/**
 * Registers this phone with the server, asking for permission first when `ask` is set.
 * Returns whether pushes will now reach this phone.
 */
export async function registerForPush(ask: boolean): Promise<boolean> {
  if (pushSupport() !== "ok") return false;
  try {
    await createChannels();
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && ask && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
    if (!perm.granted) return false;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: projectId()! });
    await api("/api/push", { token, platform: Platform.OS });
    return true;
  } catch {
    return false;
  }
}

/** Calls `onKind` whenever a push arrives while the app is open, so the screen can refresh. */
export function onPushReceived(onKind: (kind: string) => void): () => void {
  const sub = Notifications.addNotificationReceivedListener((n) => onKind(String(n.request.content.data?.kind ?? "")));
  return () => sub.remove();
}
