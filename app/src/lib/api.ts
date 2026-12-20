// Talks to the Kunect server (the Next.js app in the folder above this one).
//
// Where the server is: EXPO_PUBLIC_API_URL if set, otherwise the computer that is running
// Expo (Expo Go already knows its address), on port 3000. It can also be changed on the
// sign-in screen. A phone can never reach "localhost": that would be the phone itself.
import Constants from "expo-constants";
import { storage } from "./storage";

const TOKEN_KEY = "kunect.session";
const SERVER_KEY = "kunect.server";
const DEFAULT_PORT = 3000;
const TIMEOUT_MS = 12_000;
const TIME_ZONE = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
})();

export class ApiError extends Error {
  constructor(message: string, public status: number, public data: Record<string, unknown> = {}) {
    super(message);
  }
}

/** The server address this app would use with no saved choice. */
export function guessServer(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/+$/, "");
  // e.g. "192.168.1.20:8081": the computer running `npx expo start`.
  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  return host ? `http://${host}:${DEFAULT_PORT}` : `http://localhost:${DEFAULT_PORT}`;
}

let server: string | null = null;
let token: string | null = null;
let resaved = false;

export async function loadSaved(): Promise<{ server: string; signedIn: boolean }> {
  server = (await storage.get(SERVER_KEY)) ?? guessServer();
  const saved = await storage.get(TOKEN_KEY);
  // Saved again once so a session from an older version moves to the after-first-unlock
  // setting the background share needs (rewriting it is harmless).
  if (saved && !resaved) {
    resaved = true;
    await storage.set(TOKEN_KEY, saved).catch(() => {});
  }
  token = saved;
  return { server, signedIn: !!token };
}

/** The session token, for the background task (which has no screen to ask). */
export function sessionToken(): string | null {
  return token;
}

export function currentServer(): string {
  return server ?? guessServer();
}

export async function setServer(value: string): Promise<string> {
  let s = value.trim().replace(/\/+$/, "");
  if (s && !/^https?:\/\//i.test(s)) s = `http://${s}`;
  server = s || guessServer();
  if (s) await storage.set(SERVER_KEY, server);
  else await storage.remove(SERVER_KEY);
  return server;
}

export async function saveToken(value: string | null): Promise<void> {
  token = value;
  if (value) await storage.set(TOKEN_KEY, value);
  else await storage.remove(TOKEN_KEY);
}

export async function api<T = unknown>(path: string, body?: unknown, method?: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${currentServer()}${path}`, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: {
        "X-Kunect-Client": "mobile",
        // So "today" (the daily question) turns over at your midnight.
        "X-Kunect-Time-Zone": TIME_ZONE,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(`Kunect can't reach the server at ${currentServer()}. Check that it's running and that your phone is on the same Wi-Fi.`, 0);
  } finally {
    clearTimeout(timer);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(String(data.error ?? "Something went wrong."), res.status, data);
  return data as T;
}
