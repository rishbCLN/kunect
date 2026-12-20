// End-to-end checks for the features on top of sharing: shared signals, places, ringing, SOS,
// trips, nudges, time together and the daily question.
//   npm run check:features                      (against http://localhost:3000)
//   npm run check:features -- http://host:port  (against another server)
// Start the server first on a throwaway database, with KUNECT_DATA_DIR set, and set the same
// KUNECT_DATA_DIR for these checks: they move clocks in the database (a share's time, a trip's
// due time) so nothing has to wait for real minutes to pass. Start the server with
// KUNECT_WATCH_MS=1000 too, so its own trip watch runs every second instead of every 30.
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
const newIp = () => `10.${rnd()}.${rnd()}.${rnd()}`;
async function call(p, { token, body, method, ip = IP, headers = {} } = {}) {
  const res = await fetch(BASE + p, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      ...headers,
      "X-Forwarded-For": ip,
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
  // A new address each time: sign-ups are limited per address.
  const res = await call("/api/auth/signup", { ip: newIp(), body: { name, email: `${name.toLowerCase()}-${tag}-${n++}@example.com`, password: PW } });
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
  const off = { battery: false, motion: false, background: false, places: false, ring: false };
  ok("signals start off for both", sA.connection.sharing, { mine: off, partner: off });
  ok("a garbled switch is refused", await status("/api/sharing", { token: A, body: { battery: "yes" } }), 400);
  ok("an empty change is refused", await status("/api/sharing", { token: A, body: {} }), 400);
  ok("switches need a connection", await status("/api/sharing", { token: await signup("Solo"), body: { battery: true } }), 409);

  await share(A, { lat: 12.97, lng: 77.59, speed: 12, battery: { level: 0.64, charging: true } });
  ok("while off, battery and speed aren't kept", (await state(B)).partnerSignals, { battery: null, motion: null });
  ok("nor stored", file.prepare("SELECT battery_pct, speed_mps FROM locations WHERE user_id = ?").get(ids.A), { battery_pct: null, speed_mps: null });

  const on = await call("/api/sharing", { token: A, body: { battery: true, motion: true } });
  ok("turn battery and movement on", [on.status, on.body.sharing], [200, { battery: true, motion: true, background: false, places: false, ring: false }]);
  ok("the partner sees what you share", (await state(B)).connection.sharing.partner, { battery: true, motion: true, background: false, places: false, ring: false });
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
// Places: arrive and leave alerts, only about someone who shares them
// ---------------------------------------------------------------------------
{
  const { A, B, conn, ids } = await pair("Pla", "Ces");
  const HOME = { lat: 12.9716, lng: 77.5946 };
  const away = { lat: 12.99, lng: 77.62 }; // about 3.5 km off
  ok("a place needs a name", await status("/api/places", { token: A, body: { ...HOME, name: " ", radius: 200 } }), 400);
  ok("only the offered sizes", await status("/api/places", { token: A, body: { ...HOME, name: "Home", radius: 7 } }), 400);
  ok("one emoji, not words", await status("/api/places", { token: A, body: { ...HOME, name: "Home", emoji: "house", radius: 200 } }), 400);
  ok("needs a connection", await status("/api/places", { token: await signup("Lone"), body: { ...HOME, name: "Home", radius: 200 } }), 409);
  const added = await call("/api/places", { token: A, body: { ...HOME, name: "Home", emoji: "🏠", radius: 200 } });
  ok("save a place", added.status, 200);
  ok("the partner is told", (await lastAlert(B))?.type, "place_added");
  ok("both see it", [(await state(A)).places.length, (await state(B)).places[0]?.name], [1, "Home"]);
  ok("no two places with one name", await status("/api/places", { token: B, body: { ...HOME, name: "home", radius: 100 } }), 409);

  // A shares nothing about places yet: moving in and out says nothing.
  await share(A, away);
  age(conn, ids.A, 15 * MIN);
  await share(A, HOME);
  ok("no alert about someone who doesn't share place alerts", (await state(B)).notifications.some((x) => x.type === "place_arrived"), false);
  ok("nor is their presence kept", file.prepare("SELECT count(*) FROM place_presence WHERE user_id = ?").pluck().get(ids.A), 0);

  // Turning it on while already home doesn't announce an arrival.
  await call("/api/sharing", { token: A, body: { places: true } });
  ok("already there when switched on: no arrival", (await state(B)).notifications.some((x) => x.type === "place_arrived"), false);
  ok("but the partner sees they're there", typeof (await state(B)).places[0].hereSince.partner, "string");

  age(conn, ids.A, 15 * MIN);
  await share(A, away);
  ok("leaving is announced", (await lastAlert(B))?.message, "Pla left 🏠 Home.");
  age(conn, ids.A, 15 * MIN);
  await share(A, { lat: HOME.lat + 0.0025, lng: HOME.lng }); // ~280 m: outside a 200 m place
  ok("near but outside isn't an arrival", (await lastAlert(B))?.type, "place_left");
  age(conn, ids.A, 15 * MIN);
  await share(A, { lat: HOME.lat + 0.0005, lng: HOME.lng });
  ok("arriving is announced", (await lastAlert(B))?.message, "Pla arrived at 🏠 Home.");
  age(conn, ids.A, 15 * MIN);
  await share(A, { lat: HOME.lat + 0.0022, lng: HOME.lng }); // ~245 m: past the edge but inside the margin
  ok("a share just past the edge doesn't flip to left", (await lastAlert(B))?.type, "place_arrived");
  age(conn, ids.A, 15 * MIN);
  await share(A, { ...away, accuracy: 3000 });
  ok("a very blurry fix doesn't count as leaving", (await lastAlert(B))?.type, "place_arrived");

  // While paused, nobody's place shows.
  await call("/api/connection/pause", { token: A, body: { paused: true } });
  ok("paused: the partner's place is hidden", (await state(B)).places[0].hereSince.partner, null);
  await call("/api/connection/pause", { token: A, body: { paused: false } });

  // Switching it off forgets where they are.
  await call("/api/sharing", { token: A, body: { places: false } });
  ok("place alerts off: presence forgotten", (await state(B)).places[0].hereSince.partner, null);

  ok("either of you can remove a place", await status("/api/places", { token: B, method: "DELETE", body: { id: added.body.id } }), 200);
  ok("and the other is told", (await lastAlert(A))?.type, "place_removed");
  ok("an unknown place", await status("/api/places", { token: B, method: "DELETE", body: { id: "nope" } }), 404);
  for (let i = 0; i < 10; i++) await call("/api/places", { token: A, body: { lat: 10 + i, lng: 70, name: `P${i}`, radius: 100 } });
  ok("at most 10 places", await status("/api/places", { token: A, body: { lat: 1, lng: 1, name: "Eleven", radius: 100 } }), 409);
  await call("/api/connection/disconnect", { token: A, body: {} });
  ok("ending the connection deletes its places", file.prepare("SELECT count(*) FROM places WHERE connection_id = ?").pluck().get(conn), 0);
}

// ---------------------------------------------------------------------------
// Ring my phone: only if allowed, stoppable from both ends, limited
// ---------------------------------------------------------------------------
{
  const { A, B, conn } = await pair("Ri", "Ng");
  const r0 = await call("/api/ring", { token: A, body: {} });
  ok("can't ring a phone that didn't allow it", [r0.status, r0.body.error?.includes("hasn't allowed")], [403, true]);
  await call("/api/sharing", { token: B, body: { ring: true } });
  await call("/api/push", { token: B, body: { token: `ExponentPushToken[ring${tag}]`, platform: "android" } });
  pushed.length = 0;
  const r1 = await call("/api/ring", { token: A, body: {} });
  ok("ring once allowed", [r1.status, typeof r1.body.until], [200, "string"]);
  await settle();
  const rp = pushed.find((m) => m.data?.kind === "ring");
  ok("the ring is pushed loud, on its own channel, with its sound", [rp?.channelId, rp?.priority, rp?.sound, rp?.interruptionLevel], ["ring", "high", "ring.wav", "time-sensitive"]);
  const sB = await state(B);
  ok("the ringing phone knows", [typeof sB.ring.incoming?.until, (await lastAlert(B))?.type], ["string", "ring"]);
  ok("the ringer sees it ringing", (await state(A)).ring.outgoing?.stoppedAt, null);
  ok("no second ring while it rings", await status("/api/ring", { token: A, body: {} }), 409);
  ok("found it", await status("/api/ring", { token: B, method: "DELETE" }), 200);
  ok("the ringer is told", [(await lastAlert(A))?.type, typeof (await state(A)).ring.outgoing?.stoppedAt], ["ring_found", "string"]);
  ok("stopped: no longer ringing", (await state(B)).ring.incoming, null);
  ok("nothing to stop", await status("/api/ring", { token: B, method: "DELETE" }), 409);
  await call("/api/ring", { token: A, body: {} });
  ok("the ringer can cancel", await status("/api/ring", { token: A, method: "DELETE" }), 200);
  await call("/api/ring", { token: A, body: {} });
  // A ring stops by itself after a minute.
  file.prepare("UPDATE rings SET created_at = created_at - 61000 WHERE connection_id = ?").run(conn);
  ok("a ring stops by itself after a minute", (await state(B)).ring.incoming, null);
  ok("3 rings in 10 minutes, then a wait", await status("/api/ring", { token: A, body: {} }), 429);
  await call("/api/connection/pause", { token: B, body: { paused: true } });
  ok("allowed-off is respected even later", (await call("/api/sharing", { token: B, body: { ring: false } })).body.sharing.ring, false);
  await call("/api/connection/disconnect", { token: A, body: {} });
  ok("ending deletes the rings", file.prepare("SELECT count(*) FROM rings WHERE connection_id = ?").pluck().get(conn), 0);
}

// ---------------------------------------------------------------------------
// SOS: goes through even while paused, keeps its spot fresh, ends with "I'm safe"
// ---------------------------------------------------------------------------
{
  const { A, B, conn } = await pair("So", "Os");
  await call("/api/connection/pause", { token: B, body: { paused: true } });
  await call("/api/push", { token: B, body: { token: `ExponentPushToken[sos${tag}]`, platform: "ios" } });
  pushed.length = 0;
  const s1 = await call("/api/sos", { token: A, body: { lat: 12.95, lng: 77.6, accuracy: 15, battery: { level: 0.31 } } });
  ok("SOS goes through even while paused", [s1.status, s1.body.refreshed], [200, false]);
  await settle();
  const sp = pushed.find((m) => m.data?.kind === "sos");
  ok("pushed as urgent and time sensitive", [sp?.channelId, sp?.priority, sp?.interruptionLevel, sp?.title.startsWith("🆘")], ["urgent", "high", "time-sensitive", true]);
  const seen = (await state(B)).sos.partner;
  ok("the partner sees where and the battery, though paused", [seen?.location?.lat, seen?.battery], [12.95, 31]);
  ok("while normal sharing stays hidden", (await state(B)).partnerLatest, null);
  const s2 = await call("/api/sos", { token: A, body: { lat: 12.96, lng: 77.61 } });
  ok("sending again refreshes the spot, no second alert", [s2.body.refreshed, (await state(B)).notifications.filter((x) => x.type === "sos").length], [true, 1]);
  ok("the refreshed spot shows", (await state(B)).sos.partner.location.lat, 12.96);
  ok("only the sender can end it", await status("/api/sos", { token: B, method: "DELETE" }), 409);
  ok("I'm safe", await status("/api/sos", { token: A, method: "DELETE" }), 200);
  ok("the partner is told", [(await lastAlert(B))?.type, (await state(B)).sos.partner], ["sos_safe", null]);
  ok("an SOS without a location still goes", (await call("/api/sos", { token: A, body: {} })).status, 200);
  ok("and says so", (await state(B)).notifications.find((x) => x.type === "sos")?.message.includes("couldn't get a location"), true);
  file.prepare("UPDATE sos_alerts SET created_at = created_at - ? WHERE connection_id = ?").run(25 * 60 * MIN, conn);
  ok("an SOS ends by itself after a day", (await state(B)).sos.partner, null);
  await call("/api/connection/disconnect", { token: B, body: {} });
  ok("ending deletes SOS alerts", file.prepare("SELECT count(*) FROM sos_alerts WHERE connection_id = ?").pluck().get(conn), 0);
  ok("no SOS without a connection", await status("/api/sos", { token: A, body: {} }), 409);
}

// ---------------------------------------------------------------------------
// Get there safe: on the way, arrived, late, more time, and every minute only during the trip
// ---------------------------------------------------------------------------
{
  const { A, B, conn, ids } = await pair("Tr", "Ip");
  const HOME = { lat: 12.9716, lng: 77.5946 };
  const home = (await call("/api/places", { token: B, body: { ...HOME, name: "Home", emoji: "🏠", radius: 200 } })).body.id;
  ok("a trip needs a time", await status("/api/trip", { token: A, body: { action: "start", placeId: home } }), 400);
  ok("and a destination", await status("/api/trip", { token: A, body: { action: "start", minutes: 30 } }), 400);
  ok("to the partner needs their spot first", await status("/api/trip", { token: A, body: { action: "start", to: "partner", minutes: 30 } }), 409);
  const t1 = await call("/api/trip", { token: A, body: { action: "start", placeId: home, minutes: 30 } });
  ok("start a trip home", [t1.status, typeof t1.body.dueAt], [200, "string"]);
  ok("the partner is told", (await lastAlert(B))?.type, "trip_started");
  ok("both see the trip", [(await state(A)).trips.mine?.to, (await state(B)).trips.partner?.to], ["Home", "Home"]);
  ok("one trip at a time", await status("/api/trip", { token: A, body: { action: "start", placeId: home, minutes: 10 } }), 409);

  await share(A, { lat: 12.99, lng: 77.62 });
  age(conn, ids.A, 70_000);
  ok("during the trip, shares go every minute", (await share(A, { lat: 12.985, lng: 77.61 })).status, 200);
  ok("the next share is due a minute later", new Date((await state(A)).nextShareAt) - new Date((await state(A)).myLatest.createdAt), 60_000);
  ok("the partner's shares keep their interval", (await share(B, { lat: 1, lng: 1 })).status === 200 && (await share(B, { lat: 1, lng: 1 })).status, 429);

  // Late: she's asked first ("Everything okay?"); her partner hears only if she doesn't answer.
  file.prepare("UPDATE trips SET due_at = ?, created_at = ? WHERE connection_id = ?").run(Date.now() - 5 * MIN, Date.now() - 40 * MIN, conn);
  ok("late: she's asked first", [(await state(A)).trips.mine.check?.reason, (await lastAlert(A))?.type], ["late", "trip_check"]);
  ok("her partner isn't told yet", (await state(B)).notifications.some((x) => x.type === "trip_alert" || x.type === "trip_late"), false);
  ok("her partner never sees the question", (await state(B)).trips.partner.check, null);
  file.prepare("UPDATE trips SET check_asked_at = check_asked_at - ? WHERE connection_id = ?").run(2 * MIN + 5_000, conn);
  const late = (await state(B)).notifications.find((x) => x.type === "trip_alert");
  ok("no answer in 2 minutes: her partner is alerted, with the distance", late?.message.includes("km from Home"), true);
  ok("only once", (await state(B)).notifications.filter((x) => x.type === "trip_alert").length, 1);
  ok("she's told her partner was told", (await lastAlert(A))?.type, "trip_told");
  ok("both see the alert on the trip", [(await state(A)).trips.mine.alert?.reason, (await state(B)).trips.partner.alert?.reason], ["late", "late"]);
  ok("add time", await status("/api/trip", { token: A, body: { action: "extend", minutes: 15 } }), 200);
  ok("odd amounts refused", await status("/api/trip", { token: A, body: { action: "extend", minutes: 7 } }), 400);
  ok("no longer late", (await state(A)).trips.mine.late, false);
  ok("and her partner hears she's still on the way", (await lastAlert(B))?.type, "trip_fine");
  age(conn, ids.A, 70_000);
  await share(A, { lat: HOME.lat + 0.0005, lng: HOME.lng });
  ok("arriving ends the trip and tells the partner", [(await lastAlert(B))?.type, (await state(A)).trips.mine], ["trip_arrived", null]);
  age(conn, ids.A, 70_000);
  ok("back to the agreed interval after", (await share(A, HOME)).status, 429);

  // Pausing ends a trip.
  age(conn, ids.A, 20 * MIN);
  await share(A, { lat: 12.99, lng: 77.62 });
  await call("/api/trip", { token: B, body: { action: "start", to: "partner", minutes: 20 } });
  ok("a trip to your partner's spot", (await state(B)).trips.mine?.emoji, "💗");
  await call("/api/connection/pause", { token: A, body: { paused: true } });
  ok("pausing ends the trip, and says so", [(await state(B)).trips.mine, (await lastAlert(A))?.type], [null, "trip_ended"]);
  ok("no trip while paused", await status("/api/trip", { token: B, body: { action: "start", placeId: home, minutes: 20 } }), 409);
  await call("/api/connection/pause", { token: A, body: { paused: false } });
  await call("/api/trip", { token: B, body: { action: "start", placeId: home, minutes: 20 } });
  ok("end a trip early", await status("/api/trip", { token: B, method: "DELETE" }), 200);
  ok("nothing to end", await status("/api/trip", { token: B, method: "DELETE" }), 409);
}

// ---------------------------------------------------------------------------
// Get there safe 2: how she travels, a pin, Help, and the server's own watch
// ---------------------------------------------------------------------------
{
  const { A, B, conn, ids } = await pair("Ri", "Ya");
  ok("a plate that can't be a plate is refused", await status("/api/trip", { token: A, body: { action: "start", pin: { lat: 12.9, lng: 77.6 }, minutes: 20, mode: "cab", plate: "hello" } }), 400);
  ok("an unknown way of travelling is refused", await status("/api/trip", { token: A, body: { action: "start", pin: { lat: 12.9, lng: 77.6 }, minutes: 20, mode: "jet" } }), 400);
  const t = await call("/api/trip", { token: A, body: { action: "start", pin: { lat: 12.9, lng: 77.6, name: "Hostel gate" }, minutes: 20, mode: "auto", plate: "ka05mn42" } });
  ok("a trip to a dropped pin, in an auto", t.status, 200);
  const mine = (await state(A)).trips.mine;
  ok("the trip keeps the tidied plate", [mine.to, mine.mode, mine.plate], ["Hostel gate", "auto", "KA 05 MN 0042"]);
  ok("her partner is told how she travels", (await lastAlert(B))?.message.includes("in an auto, KA 05 MN 0042"), true);
  await share(A, { lat: 12.93, lng: 77.6, battery: { level: 0.55, charging: false } });
  ok("a trip carries her battery even with battery sharing off", (await state(B)).trips.partner.battery, 55);
  ok("and how far she has to go", typeof (await state(B)).trips.partner.distance, "number");
  ok("nothing to answer yet", await status("/api/trip", { token: A, body: { action: "answer", answer: "fine" } }), 409);
  ok("a garbled answer is refused", await status("/api/trip", { token: A, body: { action: "answer", answer: "maybe" } }), 400);
  ok("Help works any time", await status("/api/trip", { token: A, body: { action: "answer", answer: "help" } }), 200);
  ok("her partner gets an urgent alert", (await lastAlert(B))?.type, "trip_alert");

  // Her phone dies: nobody calls the server, and the watch still tells her partner.
  const before = file.prepare("SELECT count(*) FROM notifications WHERE user_id = ? AND type = 'trip_quiet'").pluck().get(ids.B);
  age(conn, ids.A, 5 * MIN + 10_000);
  file.prepare("UPDATE trips SET created_at = created_at - ? WHERE connection_id = ?").run(10 * MIN, conn);
  await new Promise((r) => setTimeout(r, 2500)); // the server under test watches every second
  const after = file.prepare("SELECT count(*) FROM notifications WHERE user_id = ? AND type = 'trip_quiet'").pluck().get(ids.B);
  ok("a dead phone: her partner is told by the server's own watch", [before, after], [0, 1]);
}

// ---------------------------------------------------------------------------
// Nudges: a tap of affection, pushed quietly, not in the alerts list
// ---------------------------------------------------------------------------
{
  const { A, B, conn } = await pair("Nu", "Dge");
  await call("/api/push", { token: B, body: { token: `ExponentPushToken[nudge${tag}]`, platform: "android" } });
  ok("an unknown nudge is refused", await status("/api/nudge", { token: A, body: { kind: "slap" } }), 400);
  pushed.length = 0;
  ok("send a hug", await status("/api/nudge", { token: A, body: { kind: "hug" } }), 200);
  await settle();
  const np = pushed.find((m) => m.data?.kind === "nudge");
  ok("pushed on the nudges channel", [np?.channelId, np?.body], ["nudges", "Nu sent you a hug"]);
  const sB = await state(B);
  ok("the partner sees the newest nudge", sB.nudges.lastFromPartner?.kind, "hug");
  ok("it isn't added to the alerts list", sB.notifications.some((x) => x.message.includes("hug")), false);
  await call("/api/nudge", { token: B, body: { kind: "kiss" } });
  ok("counts for the last day", (await state(A)).nudges.day, { mine: 1, partner: 1 });
  await call("/api/connection/pause", { token: A, body: { paused: true } });
  ok("nudges work while paused", await status("/api/nudge", { token: B, body: { kind: "wave" } }), 200);
  for (let i = 0; i < 28; i++) await call("/api/nudge", { token: B, body: { kind: "thinking" } });
  ok("30 an hour, then a wait", await status("/api/nudge", { token: B, body: { kind: "thinking" } }), 429);
  await call("/api/connection/disconnect", { token: A, body: {} });
  ok("ending deletes them", file.prepare("SELECT count(*) FROM nudges WHERE connection_id = ?").pluck().get(conn), 0);
}

// ---------------------------------------------------------------------------
// Time together: counted from shares at the same spot, celebrated once per meeting
// ---------------------------------------------------------------------------
{
  const { A, B, conn, ids } = await pair("To", "Gether");
  await share(A, { lat: 12.97, lng: 77.59 });
  await share(B, { lat: 12.99, lng: 77.62 });
  ok("apart: not together", (await state(A)).together.since, null);
  age(conn, ids.B, 15 * MIN);
  await share(B, { lat: 12.9702, lng: 77.5901 }); // ~25 m from A
  const tA = await state(A);
  ok("same spot: together", typeof tA.together.since, "string");
  ok("both celebrate the meeting", [(await lastAlert(A))?.type, (await lastAlert(B))?.type], ["together", "together"]);
  age(conn, ids.A, 30 * MIN);
  age(conn, ids.B, 14 * MIN);
  file.prepare("UPDATE together_sessions SET started_at = started_at - ?, last_seen_at = last_seen_at - ? WHERE connection_id = ?").run(30 * MIN, 10 * MIN, conn);
  await share(A, { lat: 12.9701, lng: 77.59 });
  ok("staying together extends it, no second alert", (await state(B)).notifications.filter((x) => x.type === "together").length, 1);
  ok("time together this week adds up", (await state(B)).together.weekMinutes >= 30, true);
  await call("/api/connection/pause", { token: A, body: { paused: true } });
  ok("paused: not shown as together", (await state(B)).together.since, null);
  await call("/api/connection/disconnect", { token: A, body: {} });
  ok("ending deletes it", file.prepare("SELECT count(*) FROM together_sessions WHERE connection_id = ?").pluck().get(conn), 0);
}

// ---------------------------------------------------------------------------
// Daily question: same question for both, the partner's answer revealed after yours
// ---------------------------------------------------------------------------
{
  const { A, B, conn } = await pair("Que", "Stion");
  await call("/api/state", { token: A, headers: { "X-Kunect-Time-Zone": "Asia/Kolkata" } });
  await call("/api/state", { token: A, headers: { "X-Kunect-Time-Zone": "Not/AZone" } });
  ok("the phone's time zone is kept, nonsense ignored", file.prepare("SELECT time_zone FROM users WHERE id = (SELECT requester_id FROM connections WHERE id = ?)").pluck().get(conn), "Asia/Kolkata");
  const qA = (await state(A)).question;
  const qB = (await state(B)).question;
  ok("both get the same question today", [qA.text === qB.text, qA.day === qB.day, qA.text.length > 10], [true, true, true]);
  ok("an empty answer is refused", await status("/api/question", { token: B, body: { answer: "   " } }), 400);
  ok("answer", await status("/api/question", { token: B, body: { answer: "The pancakes on Sunday" } }), 200);
  ok("once a day", await status("/api/question", { token: B, body: { answer: "again" } }), 409);
  const afterB = (await state(A)).question;
  ok("the partner knows you answered, but can't read it yet", [afterB.partnerAnswered, afterB.partner], [true, null]);
  ok("and is nudged to answer", (await lastAlert(A))?.message.includes("Answer yours to see theirs"), true);
  await call("/api/question", { token: A, body: { answer: "Our walk by the lake" } });
  ok("answering reveals theirs", (await state(A)).question.partner, "The pancakes on Sunday");
  ok("and they see yours", (await state(B)).question.partner, "Our walk by the lake");
  ok("a streak of one day", (await state(A)).question.streak, 1);
  const today = qA.day;
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const [ia, ib] = [(await state(A)).me.id, (await state(B)).me.id];
  for (const id of [ia, ib]) file.prepare("INSERT INTO question_answers VALUES (?, ?, ?, 'x', ?)").run(conn, yesterday, id, Date.now());
  ok("days in a row both answered make a streak", (await state(B)).question.streak, 2);
  await call("/api/connection/disconnect", { token: A, body: {} });
  ok("ending deletes the answers", file.prepare("SELECT count(*) FROM question_answers WHERE connection_id = ?").pluck().get(conn), 0);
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
