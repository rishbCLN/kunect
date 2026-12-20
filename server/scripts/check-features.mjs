// End-to-end checks for the features on top of sharing: shared signals, places, ringing, SOS,
// trips, nudges, time together and the daily question.
//   npm run check:features                      (against http://localhost:3000)
//   npm run check:features -- http://host:port  (against another server)
// Start the server first on a throwaway database, with KUNECT_DATA_DIR set, and set the same
// KUNECT_DATA_DIR for these checks: they move clocks in the database (a share's time, a trip's
// due time) so nothing has to wait for real minutes to pass.
import path from "node:path";
import Database from "better-sqlite3";

const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/+$/, "");
if (!process.env.KUNECT_DATA_DIR) {
  console.log("Set KUNECT_DATA_DIR to the server's data folder: these checks need to move clocks.");
  process.exit(1);
}
const file = new Database(path.join(path.resolve(process.env.KUNECT_DATA_DIR), "kunect.db"));
file.pragma("busy_timeout = 5000");

// A stand-in for Expo's push service: the server is started with KUNECT_PUSH_URL pointing here.
import http from "node:http";
const pushed = [];
const pushServer = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const messages = JSON.parse(body || "[]");
    pushed.push(...messages);
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ data: messages.map((m) => (m.to.includes("Gone") ? { status: "error", details: { error: "DeviceNotRegistered" } } : { status: "ok", id: "x" })) }));
  });
});
await new Promise((r) => pushServer.listen(3999, "127.0.0.1", r));
const settle = () => new Promise((r) => setTimeout(r, 400));

let passed = 0;
let failed = 0;
function ok(name, got, want) {
  const good = JSON.stringify(got) === JSON.stringify(want);
  if (good) passed++;
  else failed++;
  if (!good) console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

const rnd = () => 1 + Math.floor(Math.random() * 250);
const IP = `10.${rnd()}.${rnd()}.${rnd()}`;
async function call(p, { token, body, method } = {}) {
  const res = await fetch(BASE + p, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      "X-Forwarded-For": IP,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const status = async (...a) => (await call(...a)).status;
const state = async (token) => (await call("/api/state", { token })).body;

const tag = Date.now().toString(36);
const PW = "warm otter 42";
let n = 0;
async function signup(name) {
  const res = await call("/api/auth/signup", { body: { name, email: `${name.toLowerCase()}-${tag}-${n++}@example.com`, password: PW } });
  return res.body.token;
}
/** Two new people, connected. */
async function pair(a = "Ann", b = "Ben") {
  const A = await signup(a);
  const B = await signup(b);
  await call("/api/connection/request", { token: A, body: { code: (await state(B)).me.inviteCode } });
  await call("/api/connection/respond", { token: B, body: { accept: true } });
  const conn = (await state(A)).connection.id;
  const ids = { A: (await state(A)).me.id, B: (await state(B)).me.id };
  return { A, B, conn, ids };
}
/** Moves a person's shares back in time, as if `ms` had passed since. */
function age(conn, userId, ms) {
  file.prepare("UPDATE locations SET recorded_at = recorded_at - ? WHERE connection_id = ? AND user_id = ?").run(ms, conn, userId);
}
const MIN = 60_000;
const share = (token, body) => call("/api/location", { token, body: { accuracy: 10, ...body } });
const lastAlert = async (token) => (await state(token)).notifications[0];

// ---------------------------------------------------------------------------
// Shared signals: battery and movement, each switched on by the person it's about
// ---------------------------------------------------------------------------
{
  const { A, B, conn, ids } = await pair("Sig", "Nal");
  const sA = await state(A);
  const off = { battery: false, motion: false, background: false };
  ok("signals start off for both", sA.connection.sharing, { mine: off, partner: off });
  ok("a garbled switch is refused", await status("/api/sharing", { token: A, body: { battery: "yes" } }), 400);
  ok("an empty change is refused", await status("/api/sharing", { token: A, body: {} }), 400);
  ok("switches need a connection", await status("/api/sharing", { token: await signup("Solo"), body: { battery: true } }), 409);

  await share(A, { lat: 12.97, lng: 77.59, speed: 12, battery: { level: 0.64, charging: true } });
  ok("while off, battery and speed aren't kept", (await state(B)).partnerSignals, { battery: null, motion: null });
  ok("nor stored", file.prepare("SELECT battery_pct, speed_mps FROM locations WHERE user_id = ?").get(ids.A), { battery_pct: null, speed_mps: null });

  const on = await call("/api/sharing", { token: A, body: { battery: true, motion: true } });
  ok("turn battery and movement on", [on.status, on.body.sharing], [200, { battery: true, motion: true, background: false }]);
  ok("the partner sees what you share", (await state(B)).connection.sharing.partner, { battery: true, motion: true, background: false });
  age(conn, ids.A, 15 * MIN);
  await share(A, { lat: 12.97, lng: 77.59, speed: 12.34, battery: { level: 0.64, charging: true } });
  const pB = (await state(B)).partnerSignals;
  ok("partner sees battery", [pB.battery.pct, pB.battery.charging], [64, true]);
  ok("12 m/s reads as driving", [pB.motion.kind, pB.motion.speed], ["driving", 12.3]);
  ok("you see what your partner sees about you", (await state(A)).mySignals.battery.pct, 64);

  // No GPS speed: worked out from the share before.
  age(conn, ids.A, 15 * MIN);
  await share(A, { lat: 12.97 + 0.015, lng: 77.59, battery: { level: 0.5, charging: false } }); // ~1.7 km in 15 min
  ok("speed from two shares when the GPS has none (walking)", (await state(B)).partnerSignals.motion.kind, "walking");

  // Staying put: "here since" the first share at this spot.
  for (let i = 0; i < 2; i++) {
    age(conn, ids.A, 15 * MIN);
    await share(A, { lat: 12.97 + 0.015, lng: 77.59, speed: 0, battery: { level: 0.4, charging: false } });
  }
  const still = (await state(B)).partnerSignals.motion;
  ok("still, and here since the first share at this spot", [still.kind, typeof still.hereSince], ["still", "string"]);

  // Low battery: one alert when it drops to 15% or below, not again while it stays low.
  age(conn, ids.A, 15 * MIN);
  await share(A, { lat: 12.97, lng: 77.59, speed: 0, battery: { level: 0.12, charging: false } });
  ok("partner told once when the battery runs low", (await lastAlert(B))?.type, "battery_low");
  age(conn, ids.A, 15 * MIN);
  await share(A, { lat: 12.97, lng: 77.59, speed: 0, battery: { level: 0.1, charging: false } });
  const lows = (await state(B)).notifications.filter((x) => x.type === "battery_low").length;
  ok("not again while it stays low", lows, 1);
  age(conn, ids.A, 15 * MIN);
  ok("a share with a garbled battery still goes through", (await share(A, { lat: 12.97, lng: 77.59, battery: { level: 7 } })).status, 200);

  // The phone's motion chip wins over speed when its owner allowed it.
  age(conn, ids.A, 15 * MIN);
  await share(A, { lat: 12.97, lng: 77.59, speed: 3, activity: "cycling" });
  ok("the motion chip's answer wins over speed", (await state(B)).partnerSignals.motion.kind, "cycling");
  age(conn, ids.A, 15 * MIN);
  await share(A, { lat: 12.97, lng: 77.59, speed: 3, activity: "teleporting" });
  ok("an unknown activity falls back to speed", (await state(B)).partnerSignals.motion.kind, "moving");

  // Turning a signal off clears it from what's stored, at once.
  await call("/api/sharing", { token: A, body: { battery: false } });
  ok("battery off: partner stops seeing it", (await state(B)).partnerSignals.battery, null);
  ok("and it's gone from the stored shares", file.prepare("SELECT count(*) FROM locations WHERE user_id = ? AND battery_pct IS NOT NULL").pluck().get(ids.A), 0);
  ok("movement stays on", (await state(B)).partnerSignals.motion !== null, true);

  // Sharing with the app closed is set by the phone and shown to the partner.
  ok("the phone says it shares in the background", (await call("/api/sharing", { token: A, body: { background: true } })).body.sharing.background, true);
  ok("the partner can see that", (await state(B)).connection.sharing.partner.background, true);
  file.prepare("UPDATE locations SET recorded_at = recorded_at - ? WHERE connection_id = ?").run(60 * MIN, conn);
  file.prepare("UPDATE connections SET sharing_since = sharing_since - ? WHERE id = ?").run(60 * MIN, conn);
  const quiet = (await state(B)).notifications.find((x) => x.type === "quiet" && x.message.includes("Sig"));
  ok("a quiet alert about a background sharer doesn't blame a closed app", quiet?.message.includes("phone may be off"), true);

  // Pausing hides everything about the partner.
  await call("/api/connection/pause", { token: B, body: { paused: true } });
  ok("nothing about the partner while paused", (await state(B)).partnerSignals, null);
  await call("/api/connection/pause", { token: B, body: { paused: false } });
}

// ---------------------------------------------------------------------------
// Push: alerts reach a phone with Kunect closed, only phones still signed in
// ---------------------------------------------------------------------------
{
  const { A, B } = await pair("Pu", "Sh");
  const tokB = `ExponentPushToken[pushB${tag}]`;
  ok("a made-up token is refused", await status("/api/push", { token: B, body: { token: "hello", platform: "ios" } }), 400);
  ok("platform is checked", await status("/api/push", { token: B, body: { token: tokB, platform: "web" } }), 400);
  ok("register a phone for pushes", await status("/api/push", { token: B, body: { token: tokB, platform: "ios" } }), 200);
  pushed.length = 0;
  await call("/api/connection/pause", { token: A, body: { paused: true } });
  await settle();
  const p = pushed.find((m) => m.to === tokB);
  ok("an alert is pushed to the partner's phone", [p?.channelId, p?.body.includes("paused")], ["alerts", true]);
  ok("nothing pushed to a phone that didn't register", pushed.filter((m) => m.to !== tokB).length, 0);
  await call("/api/connection/pause", { token: A, body: { paused: false } });

  // Signing out on that phone stops its pushes.
  await call("/api/auth/logout", { token: B, body: {} });
  pushed.length = 0;
  await call("/api/connection/pause", { token: A, body: { paused: true } });
  await settle();
  ok("signed out: no more pushes to that phone", pushed.length, 0);

  // A phone the push service says is gone is forgotten.
  const { A: C, B: D } = await pair("Go", "Ne");
  await call("/api/push", { token: D, body: { token: `ExponentPushToken[Gone${tag}]`, platform: "android" } });
  await call("/api/connection/pause", { token: C, body: { paused: true } });
  await settle();
  ok("a token the push service says is gone is deleted", file.prepare("SELECT count(*) FROM push_tokens WHERE token LIKE 'ExponentPushToken[Gone%'").pluck().get(), 0);
}

console.log(`${passed} passed, ${failed} failed`);
pushServer.close();
file.close();
process.exit(failed ? 1 : 0);
