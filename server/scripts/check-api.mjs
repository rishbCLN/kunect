// End-to-end check of every API route and consent rule, as two phones would use them.
//   npm run check:api                      (against http://localhost:3000)
//   npm run check:api -- http://host:port  (against another server)
// Start the server first. Use a throwaway database: it creates accounts.
const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/+$/, "");
let passed = 0;
let failed = 0;

function ok(name, got, want) {
  const good = JSON.stringify(got) === JSON.stringify(want);
  if (good) passed++;
  else failed++;
  if (!good) console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

/** Calls the API like the phone app does. Returns { status, body }. */
async function call(path, { token, body, method } = {}) {
  const res = await fetch(BASE + path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const status = async (...a) => (await call(...a)).status;
const state = async (token) => (await call("/api/state", { token })).body;

const tag = Date.now().toString(36);
const email = (n) => `${n}-${tag}@example.com`;

// Accounts
ok("server answers", (await call("/")).body.service, "kunect-api");
const signupA = await call("/api/auth/signup", { body: { name: "Ann", email: email("ann"), password: "password1" } });
ok("sign up", signupA.status, 200);
const A = signupA.body.token;
ok("sign up gives a token", typeof A === "string" && A.length > 30, true);
ok("duplicate email", await status("/api/auth/signup", { body: { name: "Ann", email: email("ANN"), password: "password1" } }), 409);
ok("short password", await status("/api/auth/signup", { body: { name: "C", email: email("c"), password: "short" } }), 400);
ok("over-long password", await status("/api/auth/signup", { body: { name: "C", email: email("c"), password: "é".repeat(40) } }), 400);
ok("garbled body", await status("/api/auth/signup", { body: "{not json" }), 400);
const B = (await call("/api/auth/signup", { body: { name: "Ben", email: email("ben"), password: "password1" } })).body.token;
ok("no token", await status("/api/state"), 401);
ok("bad token", await status("/api/state", { token: "nope" }), 401);
ok("wrong password", await status("/api/auth/login", { body: { email: email("ann"), password: "nope12345" } }), 401);
ok("unknown email", await status("/api/auth/login", { body: { email: email("nobody"), password: "password1" } }), 401);
const A2 = (await call("/api/auth/login", { body: { email: email("ann"), password: "password1" } })).body.token;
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
ok("delete account", await status("/api/account", { token: B, method: "DELETE" }), 200);
ok("deleted account's token refused", await status("/api/state", { token: B }), 401);
ok("partner told about deletion", (await state(A)).notifications[0]?.message.includes("deleted their Kunect account"), true);
ok("partner free again", (await state(A)).connection, null);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
