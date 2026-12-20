# Kunect

**A two-way, consent-first location sharing app for couples, built as a phone app for Expo Go.**

Kunect connects exactly two people. Nothing is shared until both say yes. While the connection is on, each partner sees the other's location at an interval they chose together (every 5, 10, 15, 30 or 60 minutes), never continuously. If either partner pauses or disconnects, **both** are told, and the connection only starts again when both agree again.

---

## What's in this folder

```
kunect/
├── app/        The phone app (Expo SDK 58, React Native, TypeScript). This is the product.
├── server/     The API server and database (Next.js route handlers + SQLite). No web pages.
├── DESIGN.md   Design system, screens, motion and the animated intro
└── README.md   This file
```

### Why there is still a server

Kunect always involves **two phones**. Your partner's phone has to send its location somewhere your phone can read it, and a request, a pause or a disconnect has to reach both of you. That "somewhere" is the server in `server/`. It holds the accounts, the connection between two people, the shared locations and the alerts, and it enforces the consent rules. There are no web screens or landing page in it any more; it only answers the app.

The database design is written up in **[server/DATABASE.md](server/DATABASE.md)**.

---

## Run it: server on your computer, app on your phone

### What you need

- **Node.js 20.9 or newer** on your computer (`node -v` to check).
- The **Expo Go** app on your phone, updated to the latest version from the App Store or Play Store. This project uses **Expo SDK 58**, and Expo Go must support SDK 58.
- Your **phone and computer on the same Wi-Fi network**.

### 1. Start the server (terminal 1)

```bash
cd kunect/server
npm install
npm run seed      # optional: adds two demo accounts
npm run dev
```

It listens on port **3000** on all network interfaces (`0.0.0.0`), so your phone can reach it. The database file is created at `server/data/kunect.db` the first time it runs, and the migrations are applied automatically.

Check it from your computer: open http://localhost:3000 and you should see `{"service":"kunect-api","ok":true,...}`.

### 2. Start the app (terminal 2)

```bash
cd kunect/app
npm install
npx expo start
```

A QR code appears. On **Android**, open Expo Go and scan it. On **iPhone**, scan it with the Camera app and tap the banner to open in Expo Go.

### 3. Point the app at the server

A phone can never reach `localhost`: on the phone, "localhost" is the phone itself. The app needs your **computer's address on the Wi-Fi network**, for example `http://192.168.1.20:3000`.

You usually don't have to do anything: the app takes the address Expo Go was opened from (your computer) and adds port 3000. The address in use is shown at the bottom of the sign-in screen under **Server**. If it's wrong:

1. Find your computer's local IP address:
   - **Windows:** run `ipconfig` and look for "IPv4 Address" under your Wi-Fi adapter.
   - **macOS:** run `ipconfig getifaddr en0`.
   - **Linux:** run `hostname -I`.
2. On the sign-in screen, open **Server**, type `http://THAT-IP:3000`, and tap **Save and test**.

You can also set it before starting Expo, so it's always used:

```bash
# macOS / Linux
EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 npx expo start
# Windows PowerShell
$env:EXPO_PUBLIC_API_URL="http://192.168.1.20:3000"; npx expo start
```

Your **profile** inside the app (tap your avatar, top right) shows which address is in use. To change it, sign out and change it on the sign-in screen.

### If the phone can't connect

- **Firewall.** Your computer's firewall may block port 3000 (and Expo's port 8081). On Windows, allow Node.js on **private** networks when asked, or add an inbound rule for those ports.
- **Same network.** Guest Wi-Fi and some office or college networks keep devices from seeing each other. A phone hotspot with the computer joined to it works well.
- **Test from the phone's browser.** Open `http://YOUR-IP:3000` in the phone's browser. If you don't see the `kunect-api` reply, the problem is the network, not the app.
- **`npx expo start --tunnel`** helps Expo Go load the app across networks, but it does **not** tunnel the API. The phone must still be able to reach the server at the address above.

### Try it with two people

1. Run `npm run seed` in `server/` to get two demo accounts:
   - `asha@example.com` / `close by choice` (invite code `ASHA22`)
   - `rohan@example.com` / `close by choice` (invite code `ROHAN2`)
   Both come with an emoji, a color and a status line, so the screens look lived in.
2. Open the app on **two phones** (both with Expo Go, both pointed at the same server). Sign in as a different person on each, or create two new accounts.
3. On one phone, enter the other person's invite code and send the request. On the other phone, accept it.
4. Allow location when asked. Each phone shares its location when the agreed interval is due, and both see the other on the map.
5. Try **Pause sharing**, **suggest a new interval**, and **Disconnect**, and watch the alerts reach both phones.

With only one phone, sign out and sign in as the other person to answer the request.

To start again from an empty database: `npm run reset` in `server/`.

---

## How it works

### Consent principles

1. **Both must say yes.** A request does nothing until the other person accepts.
2. **Symmetric.** You can only see your partner while they can see you.
3. **Always visible.** The app always shows whether sharing is on, when your last location went and when the next one is due. There is no hidden tracking mode.
4. **Easy to stop.** Pause or disconnect is one tap for either person, and both are told.
5. **Minimal data.** Only the 20 newest points per person are kept, and they're deleted when the connection ends.

These rules are checked in the server code **and** enforced by the database itself (constraints and triggers), so a bug in one place can't break them. See `server/DATABASE.md`.

### Connection lifecycle

```
            request (code)            accept
   (none) ─────────────────▶ PENDING ─────────▶ ACTIVE ◀──────┐
                               │                 │   pause     │ resume (only
                     decline / │                 ▼             │  the pauser)
                      cancel   │              PAUSED ──────────┘
                               ▼                 │
                             ENDED ◀─────────────┘ disconnect (either partner)
                     (both notified, locations deleted;
                      starting again needs a new request + accept)
```

### Architecture

```
 Phone (Expo Go)                                     Computer: server/ (Next.js, port 3000)
 ┌──────────────────────────────────┐  HTTPS/HTTP   ┌──────────────────────────────┐
 │ useKunect: GET /api/state every  │  JSON +       │ /api/auth/*, /api/state,     │
 │   10 s while the app is open     │  Bearer token │ /api/connection/*,           │
 │ useLocationSharing: every 15 s,  │ ────────────▶ │ /api/location, /api/account  │
 │   is a share due? → expo-location│               └──────────────┬───────────────┘
 │   → POST /api/location           │                              │
 │ Token in expo-secure-store       │               ┌──────────────▼───────────────┐
 └──────────────────────────────────┘               │ src/lib/kunect.ts: the rules │
                                                    └──────────────┬───────────────┘
                                                    ┌──────────────▼───────────────┐
                                                    │ SQLite (better-sqlite3)      │
                                                    │ data/kunect.db, migrations,  │
                                                    │ constraints and triggers     │
                                                    └──────────────────────────────┘
```

### Project structure

```
app/
├── App.tsx                  Fonts, theme, intro, signed-in / signed-out switch
├── app.json                 Name, icons, location permission text
└── src/
    ├── screens/
    │   ├── Intro.tsx        The animated intro (plays once, skippable, replay from your profile)
    │   ├── AuthScreen.tsx   Sign in / create account, server address
    │   ├── SecuritySheet.tsx  Change password, sign out everywhere, blocked people,
    │   │                      delete account (asks for the password)
    │   ├── ProfileScreen.tsx  Your profile: swirl avatar, counts, milestones, moments,
    │   │                      vibe / emoji / status, invite code, account
    │   ├── AlertsSheet.tsx
    │   └── home/            TopBar, PersonPanel ("Your person" row), NowCard (live / paused
    │                        with Pause and Disconnect), MapCard (react-native-maps), ForYou
    │                        (swipe cards), IntervalSheet, ConnectStage, RequestStage
    ├── components/ui/       Design system: Text, GradientText, Button, IconButton, Field,
    │                        Sheet, Toast, Avatar (with swirl ring), Pieces (Panel, Chip,
    │                        Sticker, PairPill, StatusPill, Banner), Texture (grain, auras),
    │                        CodeInput, CodeTiles, ProgressRing, Logo
    ├── hooks/               useKunect, useLocationSharing, useAppActive, useNow
    └── lib/                 api (server address, token, requests), theme (tokens, vibes),
                             motion (easing, springs), moments, storage, format, types

server/
├── db/migrations/           Numbered SQL migrations (0001 schema, 0002 profiles and counts,
│                            0003 rate limits and blocks)
├── db/database.mjs          Opens SQLite, sets pragmas, applies migrations
├── src/app/api/             The API routes
├── src/lib/                 kunect.ts (rules), auth.ts (sessions), limits.ts (rate limits),
│                            passwords.ts (rules, hashing), db.ts, errors.ts, types.ts
├── scripts/                 seed, reset, migrate, check-db, check-api
└── DATABASE.md              The database design
```

### API

All endpoints take and return JSON. Everything except sign up and sign in needs the header `Authorization: Bearer <token>`, where the token is the one sign up or sign in returned.

| Method | Path | Body | What it does |
| --- | --- | --- | --- |
| GET | `/` | – | Health check (`{ service: "kunect-api", ok: true }`) |
| POST | `/api/auth/signup` | `{ name, email, password }` | Create an account; returns `{ ok, token }` |
| POST | `/api/auth/login` | `{ email, password }` | Sign in; returns `{ ok, token }` |
| POST | `/api/auth/logout` | – | End this session |
| POST | `/api/auth/logout-all` | – | Sign out on every phone |
| POST | `/api/account/password` | `{ current, password }` | Change your password; signs out every other phone |
| DELETE | `/api/account` | `{ password }` | Delete the account and all its data |
| GET | `/api/state` | – | Everything the app shows |
| POST | `/api/connection/request` | `{ code }` | Send a request to the owner of an invite code |
| POST | `/api/connection/respond` | `{ accept: boolean, block?: boolean }` | Accept or decline a request; `block` with a decline stops that person asking again |
| POST | `/api/connection/cancel` | – | Cancel your own pending request |
| POST | `/api/connection/pause` | `{ paused: boolean }` | Pause or resume sharing for both |
| POST | `/api/connection/interval` | `{ action: "propose", minutes }` / `{ action: "accept" }` / `{ action: "decline" }` | Suggest, accept, decline or withdraw an interval change |
| POST | `/api/connection/disconnect` | – | End the connection (both told) |
| POST | `/api/location` | `{ lat, lng, accuracy }` | Share your location (refused if too early, paused or not connected) |
| POST | `/api/notifications/read` | – | Mark all alerts read |
| POST | `/api/profile` | `{ name?, emoji?, vibe?, mood? }` | Change your name, emoji, color vibe or status line (send `null` to clear one) |
| POST | `/api/profile/code` | – | Get a new invite code; the old one stops working |
| DELETE | `/api/blocks` | `{ id }` or `{ all: true }` | Unblock one person or everyone |

### Sign-in and pairing protections

Following the OWASP Authentication Cheat Sheet and NIST SP 800-63B:

| What | Rule |
| --- | --- |
| Wrong passwords | 10 per email in 15 minutes (counted even for emails with no account, so the limit reveals nothing), and 50 per network address. Then a wait, never a permanent lock. A right password clears the count. |
| New accounts | 10 an hour per network address, 300 an hour overall |
| Invite codes | Every request counts as a lookup: 10 an hour per person, 30 per address. Codes are 6 of 32 characters, so guessing one would take tens of thousands of years. You can get a new code any time (5 a day); the old one stops working. |
| After a no | The same person can ask you again after 24 hours, or 7 days if you've said no twice in a month. **Decline and block** stops them for good; they're only told it was declined, and they see the same "can't be used right now" message as for a busy code. Unblock from your profile. |
| Unanswered requests | End by themselves after 7 days; both people are told. |
| Passwords | At least 8 characters, up to 256 (passphrases welcome), no symbol rules. The most common breached passwords and passwords made of your email or name are refused. Long passwords are never cut short (they're SHA-256'd before bcrypt; older accounts upgrade at sign-in). |
| Sign-in messages | One message for a wrong email or a wrong password, with the same timing either way |
| Sessions | Token in the phone's secure storage, only its hash on the server. Ends after 30 days without use, or a year after sign-in. Change password (asks for the current one) signs out every other phone; **Sign out everywhere** ends them all. Deleting the account asks for the password. |

Rate-limited replies are HTTP 429 with a `Retry-After` header and a `retryAfter` field (seconds).

Per-address limits need the real address, which a server that phones reach directly can't know for sure (anyone can send an `X-Forwarded-For` header). Run the server behind a reverse proxy that adds it (nginx with `$proxy_add_x_forwarded_for`, Caddy, a cloud load balancer) and set `KUNECT_TRUST_PROXY=1`. Without it, the per-account limits and the overall sign-up limit still apply.

---

## Commands

**server/**

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server on port 3000, reachable from the network |
| `npm run build` then `npm start` | Production build and run |
| `npm run seed` | Add the two demo accounts (safe to run twice) |
| `npm run reset` | Delete the database |
| `npm run db:migrate` | Apply and list migrations |
| `npm run db:check` | 30 checks that the database itself enforces the consent rules |
| `npm run check:api` | 145 end-to-end API checks. Start the server first with `KUNECT_TRUST_PROXY=1` (so the per-address limits can be checked) on a throwaway database; set `KUNECT_DATA_DIR` for the checks too so the 7-day expiry can be checked. Pass another URL as an argument if needed. |
| `npm run typecheck` | TypeScript check |

Optional settings: copy `server/.env.example` to `server/.env.local` to set `KUNECT_DATA_DIR` (where the database lives), `PORT`, or `KUNECT_TRUST_PROXY=1` (only behind a reverse proxy, see above).

**app/**

| Command | Purpose |
| --- | --- |
| `npx expo start` | Start Expo and show the QR code for Expo Go |
| `npx expo start --clear` | Same, after clearing Metro's cache (use if something looks stale) |
| `npm run typecheck` | TypeScript check |

---

## Limitations and next steps

- **Sharing happens while the app is open.** Expo Go doesn't allow background location. Kunect shares when an interval is due and the app is on screen, and checks again whenever you come back to it. Background sharing needs a development build (`expo-dev-client`) with `expo-location`'s background task and a visible "sharing on" notification.
- **Alerts arrive while the app is open.** The app checks for updates every 10 seconds. Push notifications (`expo-notifications`) would need a development build and a push service.
- **Plain HTTP on your own network.** Fine for development. For a real deployment, put the server behind HTTPS on a host both phones can reach.
- **The map** uses Apple Maps on iPhone and Google Maps on Android, as Expo Go provides them, both in a dark style.
- **No photos yet.** Avatars are an emoji or initials on your chosen color. Photo avatars would need image upload and storage on the server.
- **No email yet**, so no email verification and no "forgot password" link. Both need an email service (Resend, Postmark, SES). Until then, sign-up says when an email already has an account (OWASP's fully silent version sends an activation email instead), and a forgotten password means a new account. Sign-up is rate-limited to make that hard to abuse.
