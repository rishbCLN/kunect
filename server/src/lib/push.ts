/**
 * Push notifications, so an alert reaches a phone while Kunect is closed.
 *
 * Every alert (see notify in core.ts) also goes into push_outbox, in the same transaction as the
 * change it describes, so a push is never sent for something that was rolled back. After each
 * request the server sends what's waiting to Expo's push service, which hands it to Apple or
 * Google. Set KUNECT_PUSH=off to send nothing, or KUNECT_PUSH_URL to send elsewhere (the checks
 * point it at a local stand-in).
 *
 * What goes out is the alert's own words. The kinds that can't wait (a ring, an SOS) go as
 * high priority on their own Android channel, and as "time sensitive" on iPhone, which lets them
 * through Focus if the person allows it for Kunect.
 */
import { db, now, tx, type Db } from "./db";
import { ApiError } from "./errors";

const EXPO_PUSH = "https://exp.host/--/api/v2/push/send";
const MAX_ATTEMPTS = 3;
/** A push that couldn't go out in this long is stale: the alert is still in the app. */
const STALE_MS = 10 * 60_000;

/** Android notification channels the app creates (see app/src/lib/push.ts). */
export type PushChannel = "alerts" | "urgent" | "ring" | "nudges";

const URGENT = new Set(["ring", "sos", "trip_late", "trip_check", "trip_alert", "trip_quiet", "sos_quiet"]);
const CHANNEL: Record<string, PushChannel> = {
  ring: "ring",
  nudge: "nudges",
  ...Object.fromEntries([...URGENT].filter((k) => k !== "ring").map((k) => [k, "urgent" as const])),
};
/** Kinds whose notification carries buttons (see the categories in app/src/lib/push.ts). */
const CATEGORY: Record<string, string> = { trip_check: "trip_check" };

export function queuePush(d: Db, userId: string, kind: string, title: string, body: string) {
  d.prepare("INSERT INTO push_outbox (user_id, kind, title, body, urgent, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
    userId,
    kind,
    title.slice(0, 80),
    body.slice(0, 500),
    URGENT.has(kind) ? 1 : 0,
    now(),
  );
}

/** Saves this phone's Expo push token under the current session. */
export function registerToken(userId: string, sessionHash: string, input: { token?: unknown; platform?: unknown }) {
  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (!/^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]{8,180}\]$/.test(token)) throw new ApiError(400, "That isn't an Expo push token.");
  if (input.platform !== "ios" && input.platform !== "android") throw new ApiError(400, "Send platform: ios or android.");
  tx((d) => {
    // A phone has one token: if someone else signed in on it before, it's theirs no longer.
    d.prepare(
      `INSERT INTO push_tokens (token, user_id, session_hash, platform, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (token) DO UPDATE SET user_id = excluded.user_id, session_hash = excluded.session_hash,
         platform = excluded.platform, updated_at = excluded.updated_at`,
    ).run(token, userId, sessionHash, input.platform, now());
  });
}

export function removeToken(userId: string, input: { token?: unknown }) {
  if (typeof input.token !== "string") throw new ApiError(400, "Say which token.");
  db().prepare("DELETE FROM push_tokens WHERE token = ? AND user_id = ?").run(input.token, userId);
}

interface OutRow {
  id: number;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  urgent: number;
}

let flushing: Promise<void> | null = null;

/** Sends what's waiting. Safe to call after every request: one send runs at a time. */
export function flushPush(): Promise<void> {
  if (process.env.KUNECT_PUSH === "off") return Promise.resolve();
  flushing ??= send().finally(() => {
    flushing = null;
  });
  return flushing;
}

async function send(): Promise<void> {
  const d = db();
  const rows = d
    .prepare("SELECT id, user_id, kind, title, body, urgent FROM push_outbox WHERE sent_at IS NULL AND attempts < ? AND created_at > ? ORDER BY id LIMIT 100")
    .all(MAX_ATTEMPTS, now() - STALE_MS) as OutRow[];
  if (rows.length === 0) return;
  const tokensOf = d.prepare("SELECT token FROM push_tokens WHERE user_id = ?").pluck();
  const messages: Array<Record<string, unknown>> = [];
  const owners: string[] = [];
  for (const r of rows) {
    for (const to of tokensOf.all(r.user_id) as string[]) {
      messages.push({
        to,
        title: r.title,
        body: r.body,
        data: { kind: r.kind },
        sound: r.kind === "ring" ? "ring.wav" : "default",
        channelId: CHANNEL[r.kind] ?? "alerts",
        priority: r.urgent ? "high" : "default",
        ...(r.urgent ? { interruptionLevel: "time-sensitive" } : {}),
        ...(CATEGORY[r.kind] ? { categoryId: CATEGORY[r.kind] } : {}),
      });
      owners.push(to);
    }
  }
  const ids = rows.map((r) => r.id);
  const mark = (column: "sent_at" | "attempts") =>
    d.prepare(`UPDATE push_outbox SET ${column === "sent_at" ? "sent_at = ?" : "attempts = attempts + 1"} WHERE id IN (${ids.map(() => "?").join(",")})`);
  if (messages.length === 0) {
    mark("sent_at").run(now(), ...ids); // nobody to send to: nothing to retry
    return;
  }
  try {
    const res = await fetch(process.env.KUNECT_PUSH_URL || EXPO_PUSH, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`push service answered ${res.status}`);
    const reply = (await res.json().catch(() => ({}))) as { data?: Array<{ status?: string; details?: { error?: string } }> };
    // A phone that uninstalled Kunect or turned notifications off: stop sending to it.
    (reply.data ?? []).forEach((ticket, i) => {
      if (ticket?.details?.error === "DeviceNotRegistered" && owners[i]) d.prepare("DELETE FROM push_tokens WHERE token = ?").run(owners[i]);
    });
    mark("sent_at").run(now(), ...ids);
  } catch (err) {
    mark("attempts").run(...ids);
    console.warn("[kunect] push not sent:", (err as Error).message);
  }
  d.prepare("DELETE FROM push_outbox WHERE created_at < ?").run(now() - 24 * 60 * 60_000);
}
