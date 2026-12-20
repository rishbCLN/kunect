// The rules Get there safe judges a trip by. Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { distance } from "../src/lib/geo";
import { longStop, movingAway, normalizePlate, RULES, type Point } from "../src/lib/tripRules";

const HOME = { lat: 12.9716, lng: 77.5946, radius_m: 200 };
const MIN = 60_000;
const T = 1_800_000_000_000;
/** A point `km` north of home, `ago` ms before T. */
const at = (km: number, ago: number, east = 0): Point => ({ lat: HOME.lat + km / 111.2, lng: HOME.lng + east / 108.5, at: T - ago });

test("moving away: 1.2 km further over 5 minutes", () => {
  const pts = [at(3.2, 0), at(2.8, 2 * MIN), at(2.4, 4 * MIN), at(2.0, 5 * MIN)];
  const r = movingAway(pts, HOME, T);
  assert.ok(r && r.grewM > 1000 && r.grewM < 1300);
});

test("moving away: a detour that grows 600 m doesn't count", () => {
  assert.equal(movingAway([at(2.6, 0), at(2.0, 5 * MIN)], HOME, T), null);
});

test("moving away: getting closer never counts", () => {
  assert.equal(movingAway([at(1.0, 0), at(3.0, 5 * MIN)], HOME, T), null);
});

test("moving away: needs a share at least 5 minutes old", () => {
  assert.equal(movingAway([at(4, 0), at(2, 4 * MIN)], HOME, T), null);
});

test("moving away: an old point after a long gap isn't a baseline", () => {
  assert.equal(movingAway([at(5, 0), at(2, 12 * MIN)], HOME, T), null);
});

test("moving away: a stale newest share isn't judged", () => {
  assert.equal(movingAway([at(5, 3 * MIN), at(2, 9 * MIN)], HOME, T), null);
});

const still = (minutes: number, km = 3) => Array.from({ length: minutes + 1 }, (_, i) => at(km, i * MIN, (i % 2) * 0.02));

test("long stop: 7 minutes still, 3 km away", () => {
  assert.deepEqual(longStop(still(7), HOME, T), { minutes: 7 });
});

test("long stop: 6 minutes isn't long enough", () => {
  assert.equal(longStop(still(6), HOME, T), null);
});

test("long stop: waiting near the destination doesn't count", () => {
  assert.equal(longStop(still(10, 0.25), HOME, T), null);
});

test("long stop: moving between shares breaks the stop", () => {
  const pts = [...still(4), at(3.5, 5 * MIN), at(3.6, 6 * MIN), at(3.7, 7 * MIN), at(3.8, 8 * MIN)];
  assert.equal(longStop(pts, HOME, T), null);
});

test("long stop: two shares with a gap between them aren't a stop", () => {
  assert.equal(longStop([at(3, 0), at(3, 8 * MIN)], HOME, T), null);
});

test("long stop: GPS drift under 100 m still counts as still", () => {
  const pts = still(8).map((p, i) => ({ ...p, lat: p.lat + ((i % 3) - 1) * 0.0004 }));
  assert.ok(distance(pts[0], pts[1]) < 100);
  assert.ok(longStop(pts, HOME, T));
});

test("plates: common ways of typing them", () => {
  assert.equal(normalizePlate("br01ab1234"), "BR 01 AB 1234");
  assert.equal(normalizePlate("BR-1-AB-1234"), "BR 01 AB 1234");
  assert.equal(normalizePlate("ka 05 mn 42"), "KA 05 MN 0042");
  assert.equal(normalizePlate("DL 3C AB 1234"), "DL 3C AB 1234");
  assert.equal(normalizePlate("MH12 1234"), "MH 12 1234");
  assert.equal(normalizePlate("22 BH 1234 AA"), "22 BH 1234 AA");
});

test("plates: things that can't be plates", () => {
  for (const bad of ["", "hello", "ZZ01AB1234", "BR01ABCD1234", "1234", "BR01AB12345"]) assert.equal(normalizePlate(bad), null, bad);
});

test("rules match the vetting doc", () => {
  assert.equal(RULES.watchMs, 30_000);
  assert.equal(RULES.quietMs, 5 * MIN);
  assert.equal(RULES.answerMs, 2 * MIN);
  assert.equal(RULES.stopMs, 7 * MIN);
  assert.equal(RULES.awayGrowM, 1000);
});
