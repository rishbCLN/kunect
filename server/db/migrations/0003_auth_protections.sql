-- 0003: the protections normal apps have around sign-in and pairing.
--
-- rate_limits  counters for "how many tries in this window" (sign-in, sign-up, invite codes).
--              One row per key, e.g. 'login:email:ann@example.com'. A fixed window: when
--              window_start + the rule's window has passed, the count starts again.
-- blocks       people you never want a request from. A blocked person can't send you a
--              request and isn't told why (they see the same message as "busy").
--
-- Pending requests now expire after 7 days. They end as 'cancelled' with no ended_by:
-- the database already allows that (ended_by may be empty), so no table rebuild is needed.

CREATE TABLE rate_limits (
  key          TEXT    PRIMARY KEY,
  count        INTEGER NOT NULL CHECK (count >= 0),
  window_start INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE INDEX rate_limits_by_window ON rate_limits (window_start);

CREATE TABLE blocks (
  blocker_id TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  blocked_id TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX blocks_by_blocked ON blocks (blocked_id);

-- A blocked person can never start a request to the person who blocked them, whatever the code path.
CREATE TRIGGER connections_respect_blocks BEFORE INSERT ON connections
WHEN EXISTS (
  SELECT 1 FROM blocks
  WHERE (blocker_id = NEW.addressee_id AND blocked_id = NEW.requester_id)
     OR (blocker_id = NEW.requester_id AND blocked_id = NEW.addressee_id)
)
BEGIN
  SELECT RAISE(ABORT, 'one of these people has blocked the other');
END;

-- "Was this person declined by that person recently?" and "requests older than 7 days".
CREATE INDEX connections_by_pair    ON connections (requester_id, addressee_id, ended_at);
CREATE INDEX connections_pending_by_age ON connections (created_at) WHERE status = 'pending';
