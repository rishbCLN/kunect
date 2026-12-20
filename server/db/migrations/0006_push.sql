-- 0006: alerts that reach a phone when Kunect is closed (push notifications through Expo).
--
-- push_tokens  one row per phone that allowed notifications: its Expo push token, tied to the
--              session it was registered under, so signing out (or the session ending) stops
--              pushes to that phone at once.
-- push_outbox  pushes waiting to be sent. Alerts are written in the same transaction as the
--              change they describe; the server sends them right after, and retries a failed
--              send twice. Sent rows older than a day are deleted.
CREATE TABLE push_tokens (
  token        TEXT    PRIMARY KEY CHECK (length(token) BETWEEN 10 AND 200),
  user_id      TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  session_hash TEXT    NOT NULL REFERENCES sessions (token_hash) ON DELETE CASCADE,
  platform     TEXT    NOT NULL CHECK (platform IN ('ios', 'android')),
  updated_at   INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE INDEX push_tokens_by_user ON push_tokens (user_id);
CREATE INDEX push_tokens_by_session ON push_tokens (session_hash);

CREATE TABLE push_outbox (
  id         INTEGER PRIMARY KEY,
  user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind       TEXT    NOT NULL,
  title      TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  body       TEXT    NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  urgent     INTEGER NOT NULL DEFAULT 0 CHECK (urgent IN (0, 1)),
  created_at INTEGER NOT NULL,
  sent_at    INTEGER,
  attempts   INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE INDEX push_outbox_waiting ON push_outbox (created_at) WHERE sent_at IS NULL;
