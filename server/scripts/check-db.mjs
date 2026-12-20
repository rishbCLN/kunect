// Checks that the database itself enforces Kunect's consent rules, even if the app had a bug.
//   npm run db:check
// Runs against a throwaway database in a temporary folder, never your real data.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/database.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kunect-check-"));
const db = openDatabase(path.join(dir, "check.db"));
let passed = 0;
let failed = 0;

function check(name, fn, { rejects }) {
  let error = null;
  try {
    db.transaction(fn)();
  } catch (err) {
    error = err;
  }
  const ok = rejects ? error !== null : error === null;
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && error ? `  (${error.message})` : ""}`);
}

const t = Date.now();
const user = (id, name, code) =>
  db.prepare("INSERT INTO users (id, name, email, password_hash, invite_code, created_at) VALUES (?, ?, ?, 'x', ?, ?)").run(id, name, `${id}@example.com`, code, t);
user("a", "Asha", "AAAAAA");
user("b", "Rohan", "BBBBBB");
user("c", "Chris", "CCCCCC");

const connect = (id, from, to) =>
  db.prepare("INSERT INTO connections (id, requester_id, addressee_id, created_at) VALUES (?, ?, ?, ?)").run(id, from, to, t);
const activate = (id) => db.prepare("UPDATE connections SET status = 'active', activated_at = ?, sharing_since = ? WHERE id = ?").run(t, t, id);
const share = (conn, who, at = Date.now()) =>
  db.prepare("INSERT INTO locations (connection_id, user_id, lat, lng, accuracy_m, recorded_at) VALUES (?, ?, 12.9, 77.6, 10, ?)").run(conn, who, at);

check("emails are unique, ignoring case", () => db.prepare("INSERT INTO users VALUES ('d', 'D', 'A@EXAMPLE.COM', 'x', 'DDDDDD', 1)").run(), { rejects: true });
check("invite codes are unique", () => user("e", "E", "AAAAAA"), { rejects: true });
check("nobody connects to themselves", () => connect("self", "a", "a"), { rejects: true });

check("a request between two free people is fine", () => connect("ab", "a", "b"), { rejects: false });
check("a person can't be in a second open connection", () => connect("cb", "c", "b"), { rejects: true });
check("no locations while a request is pending", () => share("ab", "a"), { rejects: true });

check("accepting makes it active", () => activate("ab"), { rejects: false });
check("both can share while active", () => { share("ab", "a"); share("ab", "b"); }, { rejects: false });
check("someone outside the connection can't share into it", () => share("ab", "c"), { rejects: true });
check("only 5, 10, 15, 30 or 60 minute intervals", () => db.prepare("UPDATE connections SET interval_minutes = 7 WHERE id = 'ab'").run(), { rejects: true });

check("only a partner can pause", () => db.prepare("UPDATE connections SET paused_by = 'c', paused_at = ? WHERE id = 'ab'").run(t), { rejects: true });
check("a partner can pause", () => db.prepare("UPDATE connections SET paused_by = 'a', paused_at = ? WHERE id = 'ab'").run(t), { rejects: false });
check("no locations while paused", () => share("ab", "b"), { rejects: true });
db.prepare("UPDATE connections SET paused_by = NULL, paused_at = NULL WHERE id = 'ab'").run();

check("one interval suggestion at a time", () => {
  db.prepare("INSERT INTO interval_proposals VALUES ('ab', 'a', 30, ?)").run(t);
  db.prepare("INSERT INTO interval_proposals VALUES ('ab', 'b', 60, ?)").run(t);
}, { rejects: true });
check("a suggestion must change the interval", () => db.prepare("INSERT INTO interval_proposals VALUES ('ab', 'a', 15, ?)").run(t), { rejects: true });

db.transaction(() => { for (let i = 0; i < 30; i++) share("ab", "a", t + i); })();
const kept = db.prepare("SELECT count(*) FROM locations WHERE connection_id = 'ab' AND user_id = 'a'").pluck().get();
check(`only the newest 20 points are kept (found ${kept})`, () => { if (kept !== 20) throw new Error(String(kept)); }, { rejects: false });
const counted = db.prepare("SELECT share_count FROM connection_members WHERE connection_id = 'ab' AND user_id = 'a'").pluck().get();
check(`every accepted share is counted, even after old points are deleted (counted ${counted})`, () => { if (counted < 30) throw new Error(String(counted)); }, { rejects: false });
check("a share can't carry a battery reading unless its sender shares their battery", () =>
  db.prepare("INSERT INTO locations (connection_id, user_id, lat, lng, recorded_at, battery_pct) VALUES ('ab', 'b', 1, 1, ?, 50)").run(t + 100), { rejects: true });
check("nor a speed unless they share movement", () =>
  db.prepare("INSERT INTO locations (connection_id, user_id, lat, lng, recorded_at, speed_mps) VALUES ('ab', 'b', 1, 1, ?, 3)").run(t + 100), { rejects: true });
db.prepare("UPDATE connection_members SET share_battery = 1 WHERE connection_id = 'ab' AND user_id = 'b'").run();
check("once they share it, it's kept", () =>
  db.prepare("INSERT INTO locations (connection_id, user_id, lat, lng, recorded_at, battery_pct, charging) VALUES ('ab', 'b', 1, 1, ?, 50, 1)").run(t + 100), { rejects: false });
db.prepare("UPDATE connection_members SET share_battery = 0 WHERE connection_id = 'ab' AND user_id = 'b'").run();
const batteryLeft = db.prepare("SELECT count(*) FROM locations WHERE user_id = 'b' AND battery_pct IS NOT NULL").pluck().get();
check(`switching battery off clears it from stored shares (left ${batteryLeft})`, () => { if (batteryLeft !== 0) throw new Error(String(batteryLeft)); }, { rejects: false });
check("alerts must be of a known kind", () => db.prepare("INSERT INTO notifications (id, user_id, type, message, created_at) VALUES ('nx', 'a', 'made_up', 'm', ?)").run(t), { rejects: true });
check("a profile vibe must be one of the set", () => db.prepare("UPDATE users SET vibe = 'plaid' WHERE id = 'b'").run(), { rejects: true });
check("a status line is at most 40 characters", () => db.prepare("UPDATE users SET mood = ? WHERE id = 'b'").run("x".repeat(41)), { rejects: true });

check("someone outside the connection can't add a place to it", () =>
  db.prepare("INSERT INTO places (id, connection_id, created_by, name, lat, lng, radius_m, created_at) VALUES ('px', 'ab', 'c', 'X', 1, 1, 100, ?)").run(t), { rejects: true });
db.prepare("INSERT INTO places (id, connection_id, created_by, name, lat, lng, radius_m, created_at) VALUES ('home', 'ab', 'a', 'Home', 1, 1, 100, ?)").run(t);
check("no presence at a place for someone who doesn't share place alerts", () =>
  db.prepare("INSERT INTO place_presence VALUES ('home', 'b', ?)").run(t), { rejects: true });
db.prepare("INSERT INTO interval_proposals VALUES ('ab', 'a', 30, ?)").run(t);
check("ending a connection", () => db.prepare("UPDATE connections SET status = 'ended', ended_at = ?, ended_by = 'a', end_reason = 'disconnected' WHERE id = 'ab'").run(t), { rejects: false });
const left = db.prepare("SELECT (SELECT count(*) FROM locations WHERE connection_id = 'ab') + (SELECT count(*) FROM interval_proposals WHERE connection_id = 'ab') + (SELECT count(*) FROM places WHERE connection_id = 'ab')").pluck().get();
check(`ending deletes every shared location, suggestion and place (left ${left})`, () => { if (left !== 0) throw new Error(String(left)); }, { rejects: false });
check("an ended connection can't come back", () => activate("ab"), { rejects: true });
check("after it ends, both are free to connect again", () => connect("bc", "b", "c"), { rejects: false });

db.prepare("INSERT INTO blocks VALUES ('b', 'c', ?)").run(t);
db.prepare("UPDATE connections SET status = 'ended', ended_at = ?, ended_by = 'c', end_reason = 'cancelled' WHERE id = 'bc'").run(t);
check("a blocked person can't send a request", () => connect("cb2", "c", "b"), { rejects: true });
check("nor can the person who blocked them, until they unblock", () => connect("bc2", "b", "c"), { rejects: true });
check("nobody blocks themselves", () => db.prepare("INSERT INTO blocks VALUES ('c', 'c', ?)").run(t), { rejects: true });
check("an expired request ends with no one named as ending it", () => {
  connect("ca", "c", "a");
  db.prepare("UPDATE connections SET status = 'ended', ended_at = ?, end_reason = 'cancelled' WHERE id = 'ca'").run(t);
}, { rejects: false });
db.prepare("INSERT INTO rate_limits VALUES ('login:email:x', 3, ?)").run(t);
check("rate limit counts can't go below zero", () => db.prepare("UPDATE rate_limits SET count = -1 WHERE key = 'login:email:x'").run(), { rejects: true });

for (let i = 0; i < 60; i++) db.prepare("INSERT INTO notifications (id, user_id, type, message, created_at) VALUES (?, 'a', 'paused', 'm', ?)").run(`n${i}`, t + i);
const alerts = db.prepare("SELECT count(*) FROM notifications WHERE user_id = 'a'").pluck().get();
check(`only the newest 50 alerts are kept (found ${alerts})`, () => { if (alerts !== 50) throw new Error(String(alerts)); }, { rejects: false });

db.prepare("INSERT INTO sessions VALUES ('h', 'a', ?, ?, ?)").run(t, t, t + 1000);
db.prepare("INSERT INTO blocks VALUES ('a', 'b', ?)").run(t);
check("deleting an account removes everything that is theirs", () => {
  db.prepare("DELETE FROM users WHERE id = 'a'").run();
  const rest = db
    .prepare(
      `SELECT (SELECT count(*) FROM sessions WHERE user_id = 'a') + (SELECT count(*) FROM notifications WHERE user_id = 'a')
            + (SELECT count(*) FROM connection_members WHERE user_id = 'a') + (SELECT count(*) FROM connections WHERE 'a' IN (requester_id, addressee_id))
            + (SELECT count(*) FROM blocks WHERE 'a' IN (blocker_id, blocked_id))`,
    )
    .pluck()
    .get();
  if (rest !== 0) throw new Error(`${rest} rows left`);
}, { rejects: false });

// Get there safe 2 (0014): a trip's travel mode, plate and check are limited to known values.
{
  const conn = "trip-conn";
  db.prepare("INSERT INTO users (id, name, email, password_hash, invite_code, created_at) VALUES ('t1', 'T', 't1@example.com', 'x', 'TTTTT1', ?), ('t2', 'U', 't2@example.com', 'x', 'TTTTT2', ?)").run(t, t);
  connect(conn, "t1", "t2");
  activate(conn);
  const trip = (id, extra = "", vals = []) =>
    db.prepare(`INSERT INTO trips (id, connection_id, user_id, dest_name, lat, lng, radius_m, created_at, due_at${extra ? `, ${extra}` : ""}) VALUES (?, ?, 't1', 'Home', 12.9, 77.6, 150, ?, ?${vals.map(() => ", ?").join("")})`).run(id, conn, t, t + 60_000, ...vals);
  check("a trip can be by cab, with a plate", () => trip("tr1", "mode, plate", ["cab", "BR 01 AB 1234"]), { rejects: false });
  db.prepare("UPDATE trips SET ended_at = ?, end_reason = 'cancelled' WHERE id = 'tr1'").run(t);
  check("a trip can't be by jet", () => trip("tr2", "mode", ["jet"]), { rejects: true });
  check("a check is late, away or stopped, nothing else", () => trip("tr3", "check_reason", ["bored"]), { rejects: true });
  check("an alert can be for help", () => trip("tr4", "alert_reason", ["help"]), { rejects: false });
  check("battery is a percentage", () => db.prepare("UPDATE trips SET battery_pct = 140 WHERE id = 'tr4'").run(), { rejects: true });
}

db.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
