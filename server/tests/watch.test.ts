// The server's own 30-second watch over trips and SOS: alerts that go out with no phone calling.
// Runs against a throwaway database. Run: npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { before, test } from "node:test";

process.env.KUNECT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "kunect-watch-"));
process.env.KUNECT_PUSH = "off";

type Lib = {
  db: typeof import("../src/lib/db");
  trips: typeof import("../src/lib/trips");
  watch: typeof import("../src/lib/watch");
  sos: typeof import("../src/lib/sos");
};
let L: Lib;
before(async () => {
  L = {
    db: await import("../src/lib/db"),
    trips: await import("../src/lib/trips"),
    watch: await import("../src/lib/watch"),
    sos: await import("../src/lib/sos"),
  };
});

const MIN = 60_000;
const HOME = { lat: 12.9716, lng: 77.5946 };
const north = (km: number) => ({ lat: HOME.lat + km / 111.2, lng: HOME.lng });
let n = 0;

/** Riya and Rohan, connected, with Home saved. Riya's trip home started `T0`, due `dueIn` later. */
async function setup({ dueIn = 40 * MIN, mode = "cab", plate = "br01ab1234" } = {}) {
  const d = L.db.db();
  const k = ++n;
  const riya = `riya${k}`;
  const rohan = `rohan${k}`;
  const t = Date.now();
  for (const [id, name] of [[riya, "Riya Sharma"], [rohan, "Rohan"]]) {
    d.prepare("INSERT INTO users (id, name, email, password_hash, invite_code, created_at, time_zone) VALUES (?, ?, ?, 'x', ?, ?, 'Asia/Kolkata')").run(
      id, name, `${id}@example.com`, `C${String(k).padStart(2, "0")}${id.length}${name.length}X`.slice(0, 6).padEnd(6, "Z"), t,
    );
  }
  const conn = `conn${k}`;
  d.prepare("INSERT INTO connections (id, requester_id, addressee_id, created_at) VALUES (?, ?, ?, ?)").run(conn, riya, rohan, t);
  d.prepare("UPDATE connections SET status = 'active', activated_at = ?, sharing_since = ? WHERE id = ?").run(t, t, conn);
  const place = `place${k}`;
  d.prepare("INSERT INTO places (id, connection_id, created_by, name, emoji, lat, lng, radius_m, created_at) VALUES (?, ?, ?, 'Home', '🏠', ?, ?, 200, ?)").run(
    place, conn, rohan, HOME.lat, HOME.lng, t,
  );
  await L.trips.startTrip(riya, { placeId: place, minutes: 30, mode, plate });
  // Move the trip back in time so the test controls every clock.
  const T0 = t - 60 * MIN;
  d.prepare("UPDATE trips SET created_at = ?, due_at = ? WHERE connection_id = ?").run(T0, T0 + dueIn, conn);
  const share = (spot: { lat: number; lng: number }, at: number) =>
    d.prepare("INSERT INTO locations (connection_id, user_id, lat, lng, accuracy_m, recorded_at) VALUES (?, ?, ?, ?, 10, ?)").run(conn, riya, spot.lat, spot.lng, at);
  const alerts = (who: string, type: string) =>
    (d.prepare("SELECT message FROM notifications WHERE user_id = ? AND type = ? ORDER BY rowid").pluck().all(who, type) as string[]);
  const trip = () => d.prepare("SELECT * FROM trips WHERE connection_id = ? ORDER BY created_at DESC LIMIT 1").get(conn) as import("../src/lib/trips").TripRow & { ended_at: number | null };
  const c = () => d.prepare("SELECT * FROM connections WHERE id = ?").get(conn) as import("../src/lib/core").ConnectionRow;
  return { d, riya, rohan, conn, T0, share, alerts, trip, c };
}

test("the partner hears the trip started, with how and when", async () => {
  const s = await setup();
  const [msg] = s.alerts(s.rohan, "trip_started");
  assert.match(msg, /Riya Sharma is heading to 🏠 Home in a cab, BR 01 AB 1234, due by \d{1,2}:\d{2} (am|pm)/);
});

test("a phone that goes quiet for 5 minutes: the partner is told, with no phone calling the server", async () => {
  const s = await setup();
  s.share(north(3), s.T0 + 1 * MIN);
  L.watch.sweep(s.T0 + 5 * MIN + 30_000);
  assert.equal(s.alerts(s.rohan, "trip_quiet").length, 0, "4.5 minutes is not quiet yet");
  L.watch.sweep(s.T0 + 6 * MIN + 1_000);
  const [quiet] = s.alerts(s.rohan, "trip_quiet");
  assert.match(quiet, /No update from Riya Sharma's phone for 5 min/);
  assert.match(quiet, /3\.0 km from Home/);
  assert.match(quiet, /In a cab, BR 01 AB 1234/);
  assert.equal(s.alerts(s.riya, "trip_told").length, 1, "she's told too, in case the app was only closed");
  L.watch.sweep(s.T0 + 7 * MIN);
  L.watch.sweep(s.T0 + 9 * MIN);
  assert.equal(s.alerts(s.rohan, "trip_quiet").length, 1, "once, not every 30 seconds");
  // Her phone comes back.
  s.share(north(2), s.T0 + 10 * MIN);
  L.trips.afterShareForTrip(s.d, s.c(), s.riya, north(2), 41);
  assert.match(s.alerts(s.rohan, "trip_back")[0], /back and sharing again, 2\.0 km from 🏠 Home/);
  assert.equal(s.trip().quiet_notified, 0);
});

test("a trip with no shares at all goes quiet 5 minutes after it started", async () => {
  const s = await setup();
  L.watch.sweep(s.T0 + 5 * MIN);
  assert.match(s.alerts(s.rohan, "trip_quiet")[0], /No share since the trip started/);
});

test("late: she's asked first, and her partner is alerted only if she doesn't answer in 2 minutes", async () => {
  const s = await setup({ dueIn: 20 * MIN });
  for (let m = 0; m <= 22; m++) s.share(north(1.5), s.T0 + m * MIN);
  L.watch.sweep(s.T0 + 20 * MIN + 30_000);
  assert.equal(s.trip().check_reason, "late");
  assert.match(s.alerts(s.riya, "trip_check")[0], /You were due at 🏠 Home at .* Tap I'm fine, or we'll tell Rohan in 2 minutes/);
  assert.equal(s.alerts(s.rohan, "trip_alert").length, 0);
  L.watch.sweep(s.T0 + 22 * MIN);
  assert.equal(s.alerts(s.rohan, "trip_alert").length, 0, "1.5 minutes: still waiting on her");
  L.watch.sweep(s.T0 + 22 * MIN + 31_000);
  const [alert] = s.alerts(s.rohan, "trip_alert");
  assert.match(alert, /hasn't reached 🏠 Home and didn't answer our check/);
  assert.match(alert, /battery|Last share/);
  assert.equal(s.trip().alert_reason, "late");
  assert.equal(s.alerts(s.riya, "trip_told").length, 1);
  L.watch.sweep(s.T0 + 25 * MIN);
  assert.equal(s.alerts(s.rohan, "trip_alert").length, 1, "and only once");
});

test("late, then I'm fine: no alert, and 15 more minutes", async () => {
  const s = await setup({ dueIn: 20 * MIN });
  for (let m = 15; m <= 21; m++) s.share(north(1.5), s.T0 + m * MIN);
  L.watch.sweep(s.T0 + 21 * MIN);
  const due = s.trip().due_at;
  await L.trips.answerTrip(s.riya, "fine");
  assert.equal(s.trip().check_reason, null);
  assert.ok(s.trip().due_at >= due + 15 * MIN);
  L.watch.sweep(s.T0 + 24 * MIN);
  assert.equal(s.alerts(s.rohan, "trip_alert").length, 0);
  assert.equal(s.alerts(s.rohan, "trip_fine").length, 0, "Rohan never knew there was a question");
});

test("adding time answers a late check too", async () => {
  const s = await setup({ dueIn: 20 * MIN });
  for (let m = 15; m <= 21; m++) s.share(north(1.5), s.T0 + m * MIN);
  L.watch.sweep(s.T0 + 21 * MIN);
  await L.trips.extendTrip(s.riya, 30);
  assert.equal(s.trip().check_reason, null);
});

test("moving away 1 km+ over 5 minutes: she's asked", async () => {
  const s = await setup();
  [2.0, 2.2, 2.5, 2.8, 3.0, 3.2].forEach((km, i) => s.share(north(km), s.T0 + 10 * MIN + i * MIN));
  L.watch.sweep(s.T0 + 15 * MIN + 10_000);
  assert.equal(s.trip().check_reason, "away");
  assert.match(s.alerts(s.riya, "trip_check")[0], /heading away from 🏠 Home: 1\.2 km further/);
});

test("moving away, I'm fine: not asked again for 10 minutes", async () => {
  const s = await setup();
  [2.0, 2.2, 2.5, 2.8, 3.0, 3.2].forEach((km, i) => s.share(north(km), s.T0 + 10 * MIN + i * MIN));
  L.watch.sweep(s.T0 + 15 * MIN + 10_000);
  await L.trips.answerTrip(s.riya, "fine");
  s.share(north(3.6), s.T0 + 16 * MIN);
  // The answer uses the real clock; move its quiet period onto the test's clock.
  s.d.prepare("UPDATE trips SET away_quiet_until = ? WHERE connection_id = ?").run(s.T0 + 25 * MIN, s.conn);
  L.watch.sweep(s.T0 + 16 * MIN + 10_000);
  assert.equal(s.trip().check_reason, null);
  assert.equal(s.alerts(s.riya, "trip_check").length, 1);
});

test("a normal ride home never trips a check", async () => {
  const s = await setup();
  for (let m = 0; m <= 18; m++) s.share(north(6 - m * 0.3), s.T0 + m * MIN);
  for (let m = 1; m <= 18; m++) L.watch.sweep(s.T0 + m * MIN + 20_000);
  assert.equal(s.alerts(s.riya, "trip_check").length, 0);
  assert.equal(s.alerts(s.rohan, "trip_alert").length + s.alerts(s.rohan, "trip_quiet").length, 0);
});

test("stopped 7 minutes away from home: asked; no answer: partner alerted", async () => {
  const s = await setup();
  for (let m = 0; m <= 6; m++) s.share(north(3), s.T0 + 10 * MIN + m * MIN);
  L.watch.sweep(s.T0 + 16 * MIN + 30_000);
  assert.equal(s.trip().check_reason, null, "6 minutes still is not a long stop");
  s.share(north(3), s.T0 + 17 * MIN);
  L.watch.sweep(s.T0 + 17 * MIN + 10_000);
  assert.equal(s.trip().check_reason, "stopped");
  assert.match(s.alerts(s.riya, "trip_check")[0], /stopped for 7 minutes, 3\.0 km from 🏠 Home/);
  s.share(north(3), s.T0 + 18 * MIN);
  s.share(north(3), s.T0 + 19 * MIN);
  L.watch.sweep(s.T0 + 19 * MIN + 20_000);
  assert.match(s.alerts(s.rohan, "trip_alert")[0], /stopped for a while, away from 🏠 Home, and didn't answer/);
  // After the alert, the same stop isn't asked about again straight away.
  s.share(north(3), s.T0 + 20 * MIN);
  L.watch.sweep(s.T0 + 20 * MIN + 10_000);
  assert.equal(s.trip().check_reason, null);
});

test("Help: her partner is alerted at once, and I'm fine afterwards tells them", async () => {
  const s = await setup();
  s.share(north(3), Date.now() - 30_000);
  await L.trips.answerTrip(s.riya, "help");
  assert.match(s.alerts(s.rohan, "trip_alert")[0], /tapped Help on their trip to 🏠 Home/);
  await L.trips.answerTrip(s.riya, "fine");
  assert.match(s.alerts(s.rohan, "trip_fine")[0], /says they're fine/);
  await assert.rejects(L.trips.answerTrip(s.riya, "fine"), /Nothing's waiting/);
});

test("battery at 10%: her partner is told once", async () => {
  const s = await setup();
  s.share(north(3), s.T0 + 1 * MIN);
  L.trips.afterShareForTrip(s.d, s.c(), s.riya, north(3), 9);
  L.watch.sweep(s.T0 + 1 * MIN + 20_000);
  L.watch.sweep(s.T0 + 1 * MIN + 50_000);
  assert.equal(s.alerts(s.rohan, "trip_battery").length, 1);
  assert.match(s.alerts(s.rohan, "trip_battery")[0], /battery is at 9%/);
});

test("arriving ends the trip, and the watch leaves it alone after", async () => {
  const s = await setup({ dueIn: 20 * MIN });
  L.trips.afterShareForTrip(s.d, s.c(), s.riya, { lat: HOME.lat + 0.0005, lng: HOME.lng });
  assert.equal(s.alerts(s.rohan, "trip_arrived").length, 1);
  assert.ok(s.trip().ended_at);
  L.watch.sweep(s.T0 + 30 * MIN);
  assert.equal(s.alerts(s.riya, "trip_check").length + s.alerts(s.rohan, "trip_quiet").length, 0);
});

test("only urgent alerts go as urgent pushes, and the check carries its buttons", async () => {
  const s = await setup({ dueIn: 20 * MIN });
  s.share(north(1), s.T0 + 20 * MIN);
  L.watch.sweep(s.T0 + 20 * MIN + 10_000);
  const row = s.d.prepare("SELECT urgent FROM push_outbox WHERE user_id = ? AND kind = 'trip_check'").get(s.riya) as { urgent: number };
  assert.equal(row.urgent, 1);
  const started = s.d.prepare("SELECT urgent FROM push_outbox WHERE user_id = ? AND kind = 'trip_started'").get(s.rohan) as { urgent: number };
  assert.equal(started.urgent, 0);
});

test("an SOS whose phone stops updating for 5 minutes: the partner is told once", async () => {
  const s = await setup();
  await L.trips.endTrip(s.riya);
  await L.sos.sendSos(s.riya, { lat: 12.99, lng: 77.6, battery: { level: 0.2 } });
  s.d.prepare("UPDATE sos_alerts SET created_at = created_at - ?, updated_at = updated_at - ? WHERE connection_id = ?").run(6 * MIN, 6 * MIN, s.conn);
  L.watch.sweep();
  L.watch.sweep();
  const msgs = s.alerts(s.rohan, "sos_quiet");
  assert.equal(msgs.length, 1);
  assert.match(msgs[0], /SOS hasn't updated for 6 min.*Battery was 20%/);
  // A refresh from her phone re-arms it.
  await L.sos.sendSos(s.riya, { lat: 12.99, lng: 77.6 });
  assert.equal((s.d.prepare("SELECT quiet_notified FROM sos_alerts WHERE connection_id = ?").get(s.conn) as { quiet_notified: number }).quiet_notified, 0);
});
