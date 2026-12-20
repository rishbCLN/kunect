// End-to-end check of every API route and consent rule, as two phones would use them.
//   npm run check:api                      (against http://localhost:3000)
//   npm run check:api -- http://host:port  (against another server)
// Start the server first. Use a throwaway database: it creates accounts.
// Start it with KUNECT_TRUST_PROXY=1 so the per-address limits can be checked: each run then
// poses as a fresh address, so running the checks again doesn't trip the limits.
// With KUNECT_DATA_DIR pointing at the server's data folder, the checks that need to move a
// clock (requests expiring after 7 days) run too.
import path from "node:path";
const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/+$/, "");
let passed = 0;
let failed = 0;

function ok(name, got, want) {
  const good = JSON.stringify(got) === JSON.stringify(want);
  if (good) passed++;
  else failed++;
  if (!good) console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

const rnd = () => 1 + Math.floor(Math.random() * 250);
/** A made-up address for this run (and others for the limit checks). */
const newIp = () => `10.${rnd()}.${rnd()}.${rnd()}`;
const IP = newIp();

/** Calls the API like the phone app does. Returns { status, body, headers }. */
async function call(path, { token, body, method, ip = IP } = {}) {
  const res = await fetch(BASE + path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      "X-Forwarded-For": ip,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})), headers: res.headers };
}
const status = async (...a) => (await call(...a)).status;
const state = async (token) => (await call("/api/state", { token })).body;

const tag = Date.now().toString(36);
const email = (n) => `${n}-${tag}@example.com`;
const PW = "warm otter 42";

// Accounts
ok("server answers", (await call("/")).body.service, "kunect-api");
const signupA = await call("/api/auth/signup", { body: { name: "Ann", email: email("ann"), password: PW } });
ok("sign up", signupA.status, 200);
const A = signupA.body.token;
ok("sign up gives a token", typeof A === "string" && A.length > 30, true);
ok("duplicate email", await status("/api/auth/signup", { body: { name: "Ann", email: email("ANN"), password: PW } }), 409);
ok("short password", await status("/api/auth/signup", { body: { name: "C", email: email("c"), password: "short" } }), 400);
ok("over-long password", await status("/api/auth/signup", { body: { name: "C", email: email("c"), password: "é".repeat(257) } }), 400);
ok("common password refused", await status("/api/auth/signup", { body: { name: "C", email: email("c"), password: "Password123" } }), 400);
ok("password made of your email refused", await status("/api/auth/signup", { body: { name: "C", email: email("cee"), password: `${email("cee").split("@")[0]}!` } }), 400);
ok("repeated character refused", await status("/api/auth/signup", { body: { name: "C", email: email("c"), password: "zzzzzzzzzz" } }), 400);
// Long passphrases work and aren't cut short: bcrypt alone would ignore everything after 72 bytes.
const phrase = "ünïcode ".repeat(12);
ok("long passphrase accepted", await status("/api/auth/signup", { body: { name: "Lou", email: email("lou"), password: phrase + "A" } }), 200);
ok("long passphrase: the end still matters", await status("/api/auth/login", { body: { email: email("lou"), password: phrase + "B" } }), 401);
ok("long passphrase signs in", await status("/api/auth/login", { body: { email: email("lou"), password: phrase + "A" } }), 200);
ok("garbled body", await status("/api/auth/signup", { body: "{not json" }), 400);
const B = (await call("/api/auth/signup", { body: { name: "Ben", email: email("ben"), password: PW } })).body.token;
ok("no token", await status("/api/state"), 401);
ok("bad token", await status("/api/state", { token: "nope" }), 401);
ok("wrong password", await status("/api/auth/login", { body: { email: email("ann"), password: "nope12345" } }), 401);
ok("unknown email", await status("/api/auth/login", { body: { email: email("nobody"), password: PW } }), 401);
const A2 = (await call("/api/auth/login", { body: { email: email("ann"), password: PW } })).body.token;
ok("sign in on a second phone", typeof A2, "string");

// Pairing
ok("location before connecting", await status("/api/location", { token: A, body: { lat: 1, lng: 2, accuracy: 5 } }), 409);
const codeA = (await state(A)).me.inviteCode;
const codeB = (await state(B)).me.inviteCode;
ok("own code", await status("/api/connection/request", { token: A, body: { code: codeA } }), 400);
ok("unknown code", await status("/api/connection/request", { token: A, body: { code: "ZZZZZZ" } }), 404);
ok("request", await status("/api/connection/request", { token: A, body: { code: codeB.toLowerCase() } }), 200);
ok("second request", await status("/api/connection/request", { token: A, body: { code: codeB } }), 409);
ok("partner told", (await state(B)).notifications[0]?.type, "request_received");
ok("requester can't accept", await status("/api/connection/respond", { token: A, body: { accept: true } }), 403);
ok("garbled answer is refused", await status("/api/connection/respond", { token: B, body: { accept: "yes" } }), 400);
ok("still pending", (await state(B)).connection.status, "pending");
ok("accept", await status("/api/connection/respond", { token: B, body: { accept: true } }), 200);
ok("active for both", [(await state(A)).connection.status, (await state(B)).connection.status], ["active", "active"]);

// Sharing
ok("share", await status("/api/location", { token: A, body: { lat: 12.97, lng: 77.59, accuracy: 20 } }), 200);
const early = await call("/api/location", { token: A, body: { lat: 12.97, lng: 77.59, accuracy: 20 } });
ok("too early again", early.status, 429);
ok("too early says when", typeof early.body.nextShareAt, "string");
ok("partner shares", await status("/api/location", { token: B, body: { lat: 12.93, lng: 77.62, accuracy: -3 } }), 200);
ok("null location refused", await status("/api/location", { token: B, body: { lat: null, lng: 77 } }), 400);
ok("out-of-range refused", await status("/api/location", { token: B, body: { lat: 91, lng: 77 } }), 400);
const sA = await state(A);
ok("sees partner", sA.partnerLatest?.lat, 12.93);
ok("negative accuracy saved as empty", sA.partnerLatest?.accuracy, null);
ok("next share time", typeof sA.nextShareAt, "string");
ok("share counts", [sA.connection.shares.mine, sA.connection.shares.partner], [1, 1]);
ok("refused shares don't count", (await state(B)).connection.shares.mine, 1);

// Profile
ok("profile starts empty", [sA.me.emoji, sA.me.vibe, sA.me.mood], [null, null, null]);
ok("joined date", typeof sA.me.joinedAt, "string");
ok("set emoji, vibe, mood", await status("/api/profile", { token: A, body: { emoji: "🦊", vibe: "lagoon", mood: "  heading   home  " } }), 200);
const pB = (await state(B)).connection.partner;
ok("partner sees profile", [pB.emoji, pB.vibe, pB.mood], ["🦊", "lagoon", "heading home"]);
ok("partner doesn't see email", "email" in pB, false);
ok("flag emoji counts as one", await status("/api/profile", { token: A, body: { emoji: "🇮🇳" } }), 200);
ok("family emoji counts as one", await status("/api/profile", { token: A, body: { emoji: "👩‍❤️‍👨" } }), 200);
ok("two emoji refused", await status("/api/profile", { token: A, body: { emoji: "🦊🐼" } }), 400);
ok("text as emoji refused", await status("/api/profile", { token: A, body: { emoji: "hi" } }), 400);
ok("unknown vibe refused", await status("/api/profile", { token: A, body: { vibe: "plaid" } }), 400);
ok("long mood refused", await status("/api/profile", { token: A, body: { mood: "x".repeat(41) } }), 400);
ok("empty change refused", await status("/api/profile", { token: A, body: {} }), 400);
ok("blank name refused", await status("/api/profile", { token: A, body: { name: "  " } }), 400);
ok("clear mood, rename", await status("/api/profile", { token: A, body: { mood: null, name: "Annie" } }), 200);
const meA = (await state(A)).me;
ok("mood cleared, others kept", [meA.mood, meA.vibe, meA.name], [null, "lagoon", "Annie"]);
ok("profile needs sign-in", await status("/api/profile", { body: { mood: "x" } }), 401);

// Pause
ok("garbled pause refused", await status("/api/connection/pause", { token: A, body: {} }), 400);
ok("pause", await status("/api/connection/pause", { token: A, body: { paused: true } }), 200);
ok("partner can't resume", await status("/api/connection/pause", { token: B, body: { paused: false } }), 403);
ok("partner hidden while paused", (await state(B)).partnerLatest, null);
ok("no sharing while paused", await status("/api/location", { token: B, body: { lat: 1, lng: 1 } }), 409);
ok("resume", await status("/api/connection/pause", { token: A, body: { paused: false } }), 200);

// Interval
ok("odd interval refused", await status("/api/connection/interval", { token: A, body: { action: "propose", minutes: 7 } }), 400);
ok("suggest 30", await status("/api/connection/interval", { token: A, body: { action: "propose", minutes: 30 } }), 200);
ok("can't accept own", await status("/api/connection/interval", { token: A, body: { action: "accept" } }), 403);
ok("partner accepts", await status("/api/connection/interval", { token: B, body: { action: "accept" } }), 200);
ok("now 30", (await state(A)).connection.intervalMinutes, 30);
ok("suggest 10", await status("/api/connection/interval", { token: A, body: { action: "propose", minutes: 10 } }), 200);
ok("same suggestion back is agreement", await status("/api/connection/interval", { token: B, body: { action: "propose", minutes: 10 } }), 200);
ok("now 10", (await state(B)).connection.intervalMinutes, 10);
ok("suggest 60", await status("/api/connection/interval", { token: A, body: { action: "propose", minutes: 60 } }), 200);
ok("withdraw", await status("/api/connection/interval", { token: A, body: { action: "decline" } }), 200);
ok("withdrawal told", (await state(B)).notifications[0]?.type, "interval_declined");

// Alerts
const seenB = await state(B);
ok("unread before", seenB.unreadCount > 0, true);
await new Promise((r) => setTimeout(r, 5));
ok("pause after B's list loaded", await status("/api/connection/pause", { token: A, body: { paused: true } }), 200);
ok("mark read up to what was shown", await status("/api/notifications/read", { token: B, body: { upTo: seenB.notifications[0].createdAt } }), 200);
ok("a newer alert stays unread", (await state(B)).unreadCount, 1);
ok("resume", await status("/api/connection/pause", { token: A, body: { paused: false } }), 200);
ok("mark read", await status("/api/notifications/read", { token: B, body: {} }), 200);
ok("unread after", (await state(B)).unreadCount, 0);

// Disconnect
ok("disconnect", await status("/api/connection/disconnect", { token: B, body: {} }), 200);
const after = await state(A);
ok("both free", [after.connection, (await state(B)).connection], [null, null]);
ok("both told", after.notifications.some((n) => n.type === "disconnected"), true);
ok("locations gone", after.myLatest, null);
ok("can reconnect", await status("/api/connection/request", { token: B, body: { code: codeA } }), 200);
ok("cancel", await status("/api/connection/cancel", { token: B, body: {} }), 200);

// Sessions and deletion
ok("sign out", await status("/api/auth/logout", { token: A2, body: {} }), 200);
ok("signed-out token refused", await status("/api/state", { token: A2 }), 401);
ok("other phone still signed in", await status("/api/state", { token: A }), 200);
ok("set a status before a request", await status("/api/profile", { token: B, body: { mood: "on the bus" } }), 200);
ok("connect again", await status("/api/connection/request", { token: A, body: { code: codeB } }), 200);
ok("requester can't read the status before a yes", (await state(A)).connection.partner.mood, null);
ok("delete account needs the password", await status("/api/account", { token: B, method: "DELETE", body: { password: "not it 123" } }), 403);
ok("delete account", await status("/api/account", { token: B, method: "DELETE", body: { password: PW } }), 200);
ok("deleted account's token refused", await status("/api/state", { token: B }), 401);
ok("partner told about deletion", (await state(A)).notifications[0]?.message.includes("deleted their Kunect account"), true);
ok("partner free again", (await state(A)).connection, null);

// ---------------------------------------------------------------------------
// Protections: rate limits, cooldowns, blocks, new codes, expiry, sessions
// ---------------------------------------------------------------------------
const signup = async (n, ip = IP) => (await call("/api/auth/signup", { ip, body: { name: n, email: email(n.toLowerCase()), password: PW } })).body.token;

// Wrong passwords are counted per account, even from many addresses.
const L = await signup("Lena");
for (let i = 0; i < 10; i++) await call("/api/auth/login", { ip: newIp(), body: { email: email("lena"), password: `wrong guess ${i}` } });
const locked = await call("/api/auth/login", { ip: newIp(), body: { email: email("lena"), password: PW } });
ok("11th try on one account waits, even with the right password", locked.status, 429);
ok("the wait is in Retry-After", Number(locked.headers.get("retry-after")) > 0, true);
ok("the wait is in the reply", typeof locked.body.retryAfter, "number");
ok("the account's phone stays signed in", await status("/api/state", { token: L }), 200);
const unknownLocked = [];
for (let i = 0; i < 11; i++) unknownLocked.push((await call("/api/auth/login", { ip: newIp(), body: { email: email("ghost"), password: `x guess ${i}` } })).status);
ok("an email with no account is limited the same way (reveals nothing)", unknownLocked.slice(-2), [401, 429]);

// One address spraying many accounts.
const sprayIp = newIp();
let sprayed = 0;
for (let i = 0; i < 50; i++) sprayed += (await call("/api/auth/login", { ip: sprayIp, body: { email: email(`spray${i}`), password: "guess 1234" } })).status === 401 ? 1 : 0;
ok("50 wrong sign-ins from one address are answered", sprayed, 50);
ok("the 51st from that address waits", await status("/api/auth/login", { ip: sprayIp, body: { email: email("ann"), password: PW } }), 429);
ok("other addresses still sign in", await status("/api/auth/login", { body: { email: email("ann"), password: PW } }), 200);

// Sign-ups per address.
const farm = newIp();
let made = 0;
for (let i = 0; i < 10; i++) made += (await signup(`Farm${i}`, farm)) ? 1 : 0;
ok("10 accounts from one address", made, 10);
ok("the 11th waits", await status("/api/auth/signup", { ip: farm, body: { name: "F", email: email("farm-x"), password: PW } }), 429);

// Invite codes: every lookup counts, so codes can't be worked through.
const G = await signup("Gus");
const guesses = [];
for (let i = 0; i < 10; i++) guesses.push((await call("/api/connection/request", { token: G, ip: newIp(), body: { code: `ZZZZ${"23456789ABCDEFGH"[i]}${"JKLMNPQRST"[i]}` } })).status);
ok("10 code lookups an hour", guesses.every((s) => s === 404), true);
ok("the 11th waits, from any address", await status("/api/connection/request", { token: G, ip: newIp(), body: { code: "ZZZZZZ" } }), 429);

// A no comes with a cooldown; decline and block stops them for good, without telling them.
const P = await signup("Priya");
const Q = await signup("Quinn");
const R = await signup("Ravi");
const codeQ = (await state(Q)).me.inviteCode;
ok("request", await status("/api/connection/request", { token: P, body: { code: codeQ } }), 200);
const pending = (await state(P)).connection;
ok("a request shows when it expires", Date.parse(pending.expiresAt) - Date.now() > 6.9 * 24 * 3600e3, true);
ok("block needs a real yes or no", await status("/api/connection/respond", { token: Q, body: { accept: false, block: "yes" } }), 400);
ok("can't accept and block", await status("/api/connection/respond", { token: Q, body: { accept: true, block: true } }), 400);
ok("decline", await status("/api/connection/respond", { token: Q, body: { accept: false } }), 200);
const again = await call("/api/connection/request", { token: P, body: { code: codeQ } });
ok("asking again right after a no waits", again.status, 429);
ok("the wait is a day", again.body.retryAfter > 23 * 3600 && again.body.retryAfter <= 24 * 3600, true);
ok("someone else can still ask", await status("/api/connection/request", { token: R, body: { code: codeQ } }), 200);
ok("decline and block", await status("/api/connection/respond", { token: Q, body: { accept: false, block: true } }), 200);
ok("they're told only that it was declined", (await state(R)).notifications[0]?.type, "request_declined");
const busyText = "That code can't be used right now. Ask your partner to check their Kunect.";
const blockedTry = await call("/api/connection/request", { token: R, body: { code: codeQ } });
ok("a blocked person sees the same words as for a busy code", [blockedTry.status, blockedTry.body.error], [409, busyText]);
ok("the blocked list shows them, without a status line", (await state(Q)).blocked.map((p) => [p.name, p.mood]), [["Ravi", null]]);
const codeR = (await state(R)).me.inviteCode;
ok("you can't request someone you blocked", (await call("/api/connection/request", { token: Q, body: { code: codeR } })).body.error?.includes("Unblock"), true);
ok("unblock needs someone", await status("/api/blocks", { token: Q, method: "DELETE", body: {} }), 400);
ok("unblock", await status("/api/blocks", { token: Q, method: "DELETE", body: { id: (await state(Q)).blocked[0].id } }), 200);
ok("unblocked list is empty", (await state(Q)).blocked, []);
ok("after unblocking, the cooldown from the no still applies", await status("/api/connection/request", { token: R, body: { code: codeQ } }), 429);

// A new invite code retires the old one.
const oldCode = (await state(Q)).me.inviteCode;
const fresh = await call("/api/profile/code", { token: Q, body: {} });
ok("new code", [fresh.status, /^[A-Z2-9]{6}$/.test(fresh.body.inviteCode), fresh.body.inviteCode !== oldCode], [200, true, true]);
const S = await signup("Sol");
ok("the old code stops working", await status("/api/connection/request", { token: S, body: { code: oldCode } }), 404);
ok("the new one works", await status("/api/connection/request", { token: S, body: { code: fresh.body.inviteCode } }), 200);
for (let i = 0; i < 4; i++) await call("/api/profile/code", { token: Q, body: {} });
ok("5 new codes a day", await status("/api/profile/code", { token: Q, body: {} }), 429);

// Requests nobody answers expire after 7 days (needs the server's data folder to move the clock).
if (process.env.KUNECT_DATA_DIR) {
  const { default: Database } = await import("better-sqlite3");
  const file = new Database(path.join(path.resolve(process.env.KUNECT_DATA_DIR), "kunect.db"));
  const sId = (await state(S)).connection.id;
  file.prepare("UPDATE connections SET created_at = created_at - ? WHERE id = ?").run(7 * 24 * 3600e3 + 1000, sId);
  file.close();
  const sAfter = await state(S);
  ok("an unanswered request expires after 7 days", sAfter.connection, null);
  ok("the requester is told it expired", sAfter.notifications[0]?.message.includes("expired"), true);
  ok("so is the person who got it", (await state(Q)).notifications[0]?.message.includes("expired"), true);
  ok("they can ask again", await status("/api/connection/request", { token: S, body: { code: (await state(Q)).me.inviteCode } }), 200);
} else {
  console.log("(skipped the expiry checks: set KUNECT_DATA_DIR to the server's data folder to run them)");
}

// Changing the password signs out every other phone; signing out everywhere signs out all.
const T1 = await signup("Tara");
const T2 = (await call("/api/auth/login", { body: { email: email("tara"), password: PW } })).body.token;
ok("change password needs the current one", await status("/api/account/password", { token: T1, body: { current: "not it 123", password: "brand new pass 7" } }), 403);
ok("new password follows the rules", await status("/api/account/password", { token: T1, body: { current: PW, password: "qwerty123" } }), 400);
ok("new password must be new", await status("/api/account/password", { token: T1, body: { current: PW, password: PW } }), 400);
const changed = await call("/api/account/password", { token: T1, body: { current: PW, password: "brand new pass 7" } });
ok("change password", [changed.status, changed.body.signedOut], [200, 1]);
ok("this phone stays signed in", await status("/api/state", { token: T1 }), 200);
ok("the other phone is signed out", await status("/api/state", { token: T2 }), 401);
ok("old password no longer works", await status("/api/auth/login", { body: { email: email("tara"), password: PW } }), 401);
const T3 = (await call("/api/auth/login", { body: { email: email("tara"), password: "brand new pass 7" } })).body.token;
ok("new password works", typeof T3, "string");
for (let i = 0; i < 5; i++) await call("/api/account/password", { token: T1, body: { current: `wrong ${i} pass`, password: "another pass 88" } });
ok("wrong current passwords are limited too", await status("/api/account/password", { token: T1, body: { current: "brand new pass 7", password: "another pass 88" } }), 429);
ok("sign out everywhere", (await call("/api/auth/logout-all", { token: T3, body: {} })).body.signedOut, 2);
ok("every phone is signed out", [await status("/api/state", { token: T1 }), await status("/api/state", { token: T3 })], [401, 401]);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
