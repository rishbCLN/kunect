-- 0012: time together. When your shares put you both at the same spot, Kunect counts it as time
-- together and celebrates the moment you meet (Zenly's and Bump's "bump"). Worked out from the
-- shares you already send; nothing new is collected.
--
-- together_sessions  one row per stretch together, extended while you stay together. Deleted with
--                    the connection.
INSERT INTO notification_types (type) VALUES ('together');

CREATE TABLE together_sessions (
  id            INTEGER PRIMARY KEY,
  connection_id TEXT    NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
  started_at    INTEGER NOT NULL,
  last_seen_at  INTEGER NOT NULL,
  CHECK (last_seen_at >= started_at)
) STRICT;

CREATE INDEX together_by_connection ON together_sessions (connection_id, last_seen_at DESC);

CREATE TRIGGER connections_end_together AFTER UPDATE OF status ON connections
WHEN NEW.status = 'ended' AND OLD.status <> 'ended'
BEGIN
  DELETE FROM together_sessions WHERE connection_id = NEW.id;
END;
