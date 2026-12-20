# Kunect database design

Kunect stores everything in one **SQLite** database, `data/kunect.db`, created on first start.
The schema is in [`db/migrations`](db/migrations), applied automatically and in order.

## 1. What the app needs to store

Every feature, and the data it depends on:

| Feature | Reads | Writes |
| --- | --- | --- |
| Sign up, sign in | user by email | user, session |
| Stay signed in on the phone | session by token | session `last_seen_at` |
| Sign out (this device) | | delete one session |
| Invite code | user by code | |
| Send / cancel / accept / decline a request | the open connection of each person | connection status |
| Pause / resume (for both) | the open connection | `paused_by`, `paused_at`, `sharing_since` |
| Suggest / accept / decline / withdraw an interval | the open suggestion | interval suggestion, `interval_minutes` |
| Share a location at the agreed interval | latest point of this person | location |
| See your partner (only while both share) | latest point of each person | |
| "No update for a while" alert, once per gap | latest point, `sharing_since`, alert flag | alert flag, two alerts |
| Alerts list and unread badge | newest 30 alerts, unread count | `read_at` |
| Profile: emoji, color vibe, status line | user | `emoji`, `vibe`, `mood` |
| Profile counts (days together, check-ins) | connection, `share_count` | `share_count` (by trigger) |
| Delete account | everything of theirs | delete it all, tell the partner |
| Rate limits (sign-in, sign-up, codes) | count for a key | count, window start (0003) |
| Block / unblock | blocks of a person | `blocks` row (0003) |
| Request expiry (7 days) | pending connections by age | connection status (0003) |
| Sign out everywhere, change password | | delete a person's sessions |

Two queries run on every poll (every 10 seconds per signed-in screen): "this person's open
connection" and "latest point of a person in a connection". Both are served by an index.

## 2. Why SQLite

It is a single file with no server to install, which suits a class project and a laptop demo,
yet it is a real relational database: transactions, foreign keys, CHECK constraints, partial
indexes and triggers. The app uses it through `better-sqlite3`. Moving to PostgreSQL later
means porting `db/migrations` and `src/lib/db.ts`; the tables and rules carry over as they are.

Settings applied on every connection: WAL journal (reads don't block the writer), foreign keys
on, a 5 second busy timeout, and STRICT tables (a column only accepts its declared type).

## 3. Tables

```
users 1───* sessions
  │
  ├──* connection_members *───1 connections 1───0..1 interval_proposals
  │                                  │
  ├──* locations *───────────────────┘
  └──* notifications
```

### users
| Column | Type | Rules |
| --- | --- | --- |
| id | TEXT | primary key, UUID |
| name | TEXT | 1 to 40 characters |
| email | TEXT | unique, **case-insensitive** (`COLLATE NOCASE`) |
| password_hash | TEXT | bcrypt, never the password |
| invite_code | TEXT | unique, 6 upper-case characters |
| created_at | INTEGER | Unix ms |
| emoji | TEXT | optional; one emoji shown on the avatar (added in 0002) |
| vibe | TEXT | optional; one of `sunset`, `lagoon`, `grape`, `lime`, `candy`, `ember`: the person's color theme (0002) |
| mood | TEXT | optional; a status line of up to 40 characters that the partner sees (0002) |

### sessions
One row per signed-in phone.
| Column | Type | Rules |
| --- | --- | --- |
| token_hash | TEXT | primary key: SHA-256 of the token. The token itself is never stored |
| user_id | TEXT | → users, deleted with the user |
| created_at, last_seen_at, expires_at | INTEGER | expires 30 days after last use (moved forward when `last_seen_at` is refreshed, at most once an hour), and never later than a year after sign-in |

Indexes: by user, by expiry (expired rows are cleared at each sign-in).
Passwords are stored as `v2$` + bcrypt of the password's SHA-256 (base64), so no part of a long
password is ignored; older plain bcrypt hashes still work and are replaced at the next sign-in.
The phone keeps the token in its secure storage and sends it as `Authorization: Bearer <token>`. Signing out or deleting the account ends the session immediately.

### connections
The relationship between exactly two people.
| Column | Type | Rules |
| --- | --- | --- |
| id | TEXT | primary key |
| requester_id, addressee_id | TEXT | → users; must differ; never change after creation |
| status | TEXT | `pending` → `active` → `ended`, or `pending` → `ended`; never backwards |
| interval_minutes | INTEGER | one of 5, 10, 15, 30, 60 (default 15) |
| created_at, activated_at, sharing_since | INTEGER | `active` needs activated_at and sharing_since |
| paused_by, paused_at | TEXT, INTEGER | set together; only while active; only one of the two people |
| ended_at, ended_by, end_reason | | `ended` needs ended_at and a reason: disconnected, declined, cancelled, account_deleted. A request that expires after 7 days ends as `cancelled` with no `ended_by` |

Ended connections are kept (without any locations) so the history of who ended what is clear.

### connection_members
Both people of each connection, one row each: `(connection_id, user_id)` primary key,
`is_open` (1 while pending or active), `quiet_alert_sent`, and `share_count` (0002): how many
locations this person shared in this connection. It is a counter, kept up by the trigger
`locations_count_shares`, because old points are deleted and couldn't be counted later.

This table exists for one rule: **a person can be in at most one open connection**. A partial
unique index, `UNIQUE (user_id) WHERE is_open = 1`, makes that impossible to break, even with
two requests arriving at the same moment. Triggers add both rows when a connection is created
and close them when it ends.

### interval_proposals
At most one open suggestion per connection (primary key `connection_id`), with `proposed_by`,
`minutes` and `created_at`. A trigger accepts a suggestion only from a member of an active
connection, and only for an interval different from the current one.

### locations
| Column | Type | Rules |
| --- | --- | --- |
| id | INTEGER | primary key (compact, this is the busiest table) |
| connection_id | TEXT | → connections |
| user_id | TEXT | → users |
| lat, lng | REAL | within ±90 and ±180 |
| accuracy_m | INTEGER | ≥ 0 or empty |
| recorded_at | INTEGER | Unix ms |

Index `(connection_id, user_id, recorded_at DESC)` answers "latest point" with one lookup.

### rate_limits (0003)
One row per key, such as `login:email:ann@example.com` or `pair:user:<id>`: `count` and
`window_start`. A fixed window: once the rule's window (in `src/lib/limits.ts`) has passed, the
count starts again. Rows older than two days are deleted as new ones are written.

### blocks (0003)
`(blocker_id, blocked_id)` primary key, `created_at`. A trigger refuses any new connection
between two people when either has blocked the other. Deleted with either user.

### notifications
`id`, `user_id`, `type` (one of the 11 alert kinds), `message`, `created_at`, `read_at`
(empty while unread). Indexes: newest per person, and a partial index on unread alerts for the badge.

## 4. Consent rules, enforced by the database

The app checks every rule in `src/lib/kunect.ts` and gives a clear message. The database
enforces the same rules again, so a bug can't quietly break one:

| Rule | How the database enforces it |
| --- | --- |
| Two different people per connection | `CHECK (requester_id <> addressee_id)`, people can't be changed |
| One open connection per person | partial unique index on `connection_members` |
| Status only moves forward | `BEFORE UPDATE` trigger |
| Pause is for both, by one of them, only while active | CHECK constraints |
| Locations only while both are sharing | `BEFORE INSERT` trigger on `locations`: active, not paused, and a member |
| Ending deletes everything shared | `AFTER UPDATE` trigger deletes locations and the open suggestion |
| No long location history | trigger keeps only the 20 newest points per person per connection |
| Alerts don't pile up | trigger keeps the 50 newest per person |
| Only agreed intervals | `CHECK (interval_minutes IN (5, 10, 15, 30, 60))` |
| Deleting an account deletes their data | `ON DELETE CASCADE` from users to sessions, alerts, locations, connections, blocks |
| No request between people where one blocked the other | `BEFORE INSERT` trigger on `connections` |

`npm run db:check` proves each of these against a throwaway database.

## 5. Retention

| Data | Kept for |
| --- | --- |
| Locations | the 20 newest per person, and only while the connection is active |
| Alerts | the 50 newest per person |
| Sessions | 30 days after last use (a year at most), or until sign-out, a password change (other phones) or sign out everywhere |
| Rate-limit counts | until their window ends; deleted after two days |
| Pending requests | 7 days, then they end by themselves |
| Account | until the person deletes it, which removes everything above |

## 6. Migrations

- Files are `db/migrations/NNNN_description.sql`, applied in order, each in its own transaction,
  and recorded in `schema_migrations`.
- A shipped migration never changes. To change the schema, add the next file.
- The app migrates on start. `npm run db:migrate` does it by hand and lists what has been applied.
- `npm run reset` deletes the database; the next start creates a fresh one.

| Migration | What it adds |
| --- | --- |
| `0001_initial_schema.sql` | all tables, indexes and consent triggers |
| `0002_profiles_and_stats.sql` | `users.emoji`, `users.vibe`, `users.mood`, `connection_members.share_count` and its trigger |
| `0003_auth_protections.sql` | `rate_limits`, `blocks` and its trigger, indexes for decline cooldowns and request expiry |

| `0004_shared_signals.sql` | alert kinds become the `notification_types` table; battery and movement switches on `connection_members`; `battery_pct`, `charging`, `speed_mps`, `activity` on `locations`, refused unless shared and cleared when switched off |
| `0005_background_sharing.sql` | `connection_members.share_background` |
| `0006_push.sql` | `push_tokens` (tied to a session, so signing out stops pushes) and `push_outbox` |
| `0007_places.sql` | `places` (10 per connection), `place_presence` (only for people who share place alerts), `share_places` |
| `0008_ring.sql` | `rings`, `allow_ring` (a ring needs it) |
| `0009_sos.sql` | `sos_alerts` |
| `0010_trips.sql` | `trips` (one open per person, needs sharing on) |
| `0011_nudges.sql` | `nudges` (newest 200 per connection) |
| `0012_together.sql` | `together_sessions` |
| `0013_daily_question.sql` | `question_answers`, `users.time_zone` |
| `0014_get_there_safe.sql` | Get there safe 2 on `trips`: how she travels and the plate, battery, start distance, the check waiting on her, the last alert, quiet and battery flags; `sos_alerts.quiet_notified` |

Everything added in 0007 to 0013 is deleted by a trigger when the connection ends, the same way
locations are. New alert kinds are rows in `notification_types`.

A database made with 0001 is upgraded in place the next time the server starts; nothing is lost.
