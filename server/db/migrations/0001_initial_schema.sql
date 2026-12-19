-- Kunect database, version 1.
--
-- SQLite (STRICT tables). Times are Unix milliseconds (INTEGER), ids are UUIDs (TEXT)
-- except locations, which use a compact integer key because they are the busiest table.
-- The consent rules live here too, as constraints and triggers, so no code path can
-- break them: see DATABASE.md for the reasoning behind every rule.

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------

CREATE TABLE users (
  id            TEXT    PRIMARY KEY,
  name          TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE CHECK (length(email) BETWEEN 3 AND 120 AND email LIKE '%_@_%'),
  password_hash TEXT    NOT NULL,
  invite_code   TEXT    NOT NULL UNIQUE CHECK (length(invite_code) = 6 AND invite_code = upper(invite_code)),
  created_at    INTEGER NOT NULL
) STRICT;

-- One row per signed-in phone. Only a SHA-256 hash of the token is stored, so a copy
-- of the database can't be used to sign in. Deleting a row signs that phone out.
CREATE TABLE sessions (
  token_hash   TEXT    PRIMARY KEY,
  user_id      TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL CHECK (expires_at > created_at)
) STRICT, WITHOUT ROWID;

CREATE INDEX sessions_by_user   ON sessions (user_id);
CREATE INDEX sessions_by_expiry ON sessions (expires_at);

-- ---------------------------------------------------------------------------
-- Connections: exactly two people, both must agree
-- ---------------------------------------------------------------------------

CREATE TABLE connections (
  id               TEXT    PRIMARY KEY,
  requester_id     TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  addressee_id     TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status           TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'ended')),
  interval_minutes INTEGER NOT NULL DEFAULT 15 CHECK (interval_minutes IN (5, 10, 15, 30, 60)),
  created_at       INTEGER NOT NULL,
  activated_at     INTEGER,
  -- When sharing last (re)started; used to notice a partner whose app has gone quiet.
  sharing_since    INTEGER,
  -- A pause stops sharing for BOTH partners. Only the person who paused can resume.
  paused_by        TEXT    REFERENCES users (id),
  paused_at        INTEGER,
  ended_at         INTEGER,
  ended_by         TEXT    REFERENCES users (id),
  end_reason       TEXT    CHECK (end_reason IN ('disconnected', 'declined', 'cancelled', 'account_deleted')),

  CHECK (requester_id <> addressee_id),
  CHECK (status <> 'pending' OR (activated_at IS NULL AND ended_at IS NULL)),
  CHECK (status <> 'active'  OR (activated_at IS NOT NULL AND sharing_since IS NOT NULL AND ended_at IS NULL)),
  CHECK (status <> 'ended'   OR (ended_at IS NOT NULL AND end_reason IS NOT NULL)),
  CHECK ((paused_by IS NULL) = (paused_at IS NULL)),
  CHECK (paused_by IS NULL OR (status = 'active' AND paused_by IN (requester_id, addressee_id))),
  CHECK (ended_by IS NULL OR ended_by IN (requester_id, addressee_id))
) STRICT;

CREATE INDEX connections_by_requester ON connections (requester_id);
CREATE INDEX connections_by_addressee ON connections (addressee_id);

-- Both people of every connection, one row each. This table exists so the database itself
-- can guarantee that a person is in at most ONE pending or active connection at a time.
CREATE TABLE connection_members (
  connection_id    TEXT    NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
  user_id          TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  is_open          INTEGER NOT NULL DEFAULT 1 CHECK (is_open IN (0, 1)),
  -- Whether the "no update for a while" alert about this person was already sent.
  quiet_alert_sent INTEGER NOT NULL DEFAULT 0 CHECK (quiet_alert_sent IN (0, 1)),
  PRIMARY KEY (connection_id, user_id)
) STRICT, WITHOUT ROWID;

CREATE UNIQUE INDEX one_open_connection_per_person ON connection_members (user_id) WHERE is_open = 1;

-- A new connection adds both people; if either is already in an open connection,
-- the unique index above rejects the whole insert.
CREATE TRIGGER connections_add_members AFTER INSERT ON connections
BEGIN
  INSERT INTO connection_members (connection_id, user_id, is_open)
  VALUES (NEW.id, NEW.requester_id, NEW.status <> 'ended'),
         (NEW.id, NEW.addressee_id, NEW.status <> 'ended');
END;

-- Only forward moves: pending -> active, pending -> ended, active -> ended.
CREATE TRIGGER connections_status_moves_forward BEFORE UPDATE OF status ON connections
WHEN NOT (
  OLD.status = NEW.status
  OR (OLD.status = 'pending' AND NEW.status IN ('active', 'ended'))
  OR (OLD.status = 'active'  AND NEW.status = 'ended')
)
BEGIN
  SELECT RAISE(ABORT, 'connection status can only move forward');
END;

-- Who is in a connection never changes.
CREATE TRIGGER connections_people_fixed BEFORE UPDATE OF requester_id, addressee_id ON connections
BEGIN
  SELECT RAISE(ABORT, 'the people in a connection cannot change');
END;

-- When a connection ends: both are free again, and everything they shared is deleted.
CREATE TRIGGER connections_on_end AFTER UPDATE OF status ON connections
WHEN NEW.status = 'ended' AND OLD.status <> 'ended'
BEGIN
  UPDATE connection_members SET is_open = 0 WHERE connection_id = NEW.id;
  DELETE FROM locations WHERE connection_id = NEW.id;
  DELETE FROM interval_proposals WHERE connection_id = NEW.id;
END;

-- ---------------------------------------------------------------------------
-- Interval changes: a suggestion until the other partner agrees
-- ---------------------------------------------------------------------------

-- At most one open suggestion per connection (the primary key).
CREATE TABLE interval_proposals (
  connection_id TEXT    PRIMARY KEY REFERENCES connections (id) ON DELETE CASCADE,
  proposed_by   TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  minutes       INTEGER NOT NULL CHECK (minutes IN (5, 10, 15, 30, 60)),
  created_at    INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TRIGGER interval_proposals_valid BEFORE INSERT ON interval_proposals
WHEN NOT EXISTS (
  SELECT 1 FROM connections c
  JOIN connection_members m ON m.connection_id = c.id AND m.user_id = NEW.proposed_by
  WHERE c.id = NEW.connection_id AND c.status = 'active' AND c.interval_minutes <> NEW.minutes
)
BEGIN
  SELECT RAISE(ABORT, 'a suggestion needs an active connection, a member, and a new interval');
END;

-- ---------------------------------------------------------------------------
-- Locations: only while both agree, only the latest few
-- ---------------------------------------------------------------------------

CREATE TABLE locations (
  id            INTEGER PRIMARY KEY,
  connection_id TEXT    NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
  user_id       TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  lat           REAL    NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng           REAL    NOT NULL CHECK (lng BETWEEN -180 AND 180),
  accuracy_m    INTEGER CHECK (accuracy_m >= 0),
  recorded_at   INTEGER NOT NULL
) STRICT;

-- "Latest point of this person in this connection" is the hottest query in the app.
CREATE INDEX locations_latest ON locations (connection_id, user_id, recorded_at DESC);

-- A location can only be stored for a member of an active, unpaused connection.
CREATE TRIGGER locations_need_consent BEFORE INSERT ON locations
WHEN NOT EXISTS (
  SELECT 1 FROM connections c
  JOIN connection_members m ON m.connection_id = c.id AND m.user_id = NEW.user_id
  WHERE c.id = NEW.connection_id AND c.status = 'active' AND c.paused_by IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'locations are only stored while both partners are sharing');
END;

-- Keep only the 20 newest points per person per connection: no long location history.
CREATE TRIGGER locations_keep_recent AFTER INSERT ON locations
BEGIN
  DELETE FROM locations
  WHERE connection_id = NEW.connection_id AND user_id = NEW.user_id
    AND id NOT IN (
      SELECT id FROM locations
      WHERE connection_id = NEW.connection_id AND user_id = NEW.user_id
      ORDER BY recorded_at DESC, id DESC
      LIMIT 20
    );
END;

-- ---------------------------------------------------------------------------
-- Alerts
-- ---------------------------------------------------------------------------

CREATE TABLE notifications (
  id         TEXT    PRIMARY KEY,
  user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type       TEXT    NOT NULL CHECK (type IN (
               'request_received', 'request_accepted', 'request_declined', 'request_cancelled',
               'disconnected', 'paused', 'resumed',
               'interval_proposed', 'interval_accepted', 'interval_declined', 'quiet')),
  message    TEXT    NOT NULL CHECK (length(message) BETWEEN 1 AND 500),
  created_at INTEGER NOT NULL,
  read_at    INTEGER
) STRICT;

CREATE INDEX notifications_recent ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread ON notifications (user_id) WHERE read_at IS NULL;

-- Keep the 50 newest alerts per person.
CREATE TRIGGER notifications_keep_recent AFTER INSERT ON notifications
BEGIN
  DELETE FROM notifications
  WHERE user_id = NEW.user_id
    AND rowid NOT IN (
      SELECT rowid FROM notifications
      WHERE user_id = NEW.user_id
      ORDER BY created_at DESC, rowid DESC
      LIMIT 50
    );
END;
