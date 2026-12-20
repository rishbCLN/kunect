-- 0008: ring my phone. Your partner can make your phone play a chime to help you find it, only
-- if you allowed it (connection_members.allow_ring), at most a few times in a few minutes.
--
-- rings  one row per ring: who rang whom, when, and when it was stopped (found it, or the ringer
--        cancelled). A ring stops by itself after a minute. Deleted with the connection.
INSERT INTO notification_types (type) VALUES ('ring'), ('ring_found');

ALTER TABLE connection_members ADD COLUMN allow_ring INTEGER NOT NULL DEFAULT 0 CHECK (allow_ring IN (0, 1));

CREATE TABLE rings (
  id            TEXT    PRIMARY KEY,
  connection_id TEXT    NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
  from_id       TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  to_id         TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at    INTEGER NOT NULL,
  stopped_at    INTEGER,
  CHECK (from_id <> to_id)
) STRICT;

CREATE INDEX rings_by_connection ON rings (connection_id, created_at DESC);

-- Only the partner who allowed it can be rung, and only in an active connection.
CREATE TRIGGER rings_need_consent BEFORE INSERT ON rings
WHEN NOT EXISTS (
  SELECT 1 FROM connections c
  JOIN connection_members f ON f.connection_id = c.id AND f.user_id = NEW.from_id
  JOIN connection_members t ON t.connection_id = c.id AND t.user_id = NEW.to_id
  WHERE c.id = NEW.connection_id AND c.status = 'active' AND t.allow_ring = 1
)
BEGIN
  SELECT RAISE(ABORT, 'this person has not allowed their phone to be rung');
END;

CREATE TRIGGER connections_end_rings AFTER UPDATE OF status ON connections
WHEN NEW.status = 'ended' AND OLD.status <> 'ended'
BEGIN
  DELETE FROM rings WHERE connection_id = NEW.id;
END;
