-- 0011: nudges. One tap sends your partner a small feeling (thinking of you, a hug, a kiss, a
-- wave) that arrives as a haptic pattern and a burst on their screen. They don't fill up the
-- alerts list; only the newest 200 per connection are kept, and they go when it ends.
CREATE TABLE nudges (
  id            INTEGER PRIMARY KEY,
  connection_id TEXT    NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
  from_id       TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind          TEXT    NOT NULL CHECK (kind IN ('thinking', 'hug', 'kiss', 'wave')),
  created_at    INTEGER NOT NULL
) STRICT;

CREATE INDEX nudges_by_connection ON nudges (connection_id, created_at DESC);

CREATE TRIGGER nudges_need_connection BEFORE INSERT ON nudges
WHEN NOT EXISTS (
  SELECT 1 FROM connections c JOIN connection_members m ON m.connection_id = c.id
  WHERE c.id = NEW.connection_id AND c.status = 'active' AND m.user_id = NEW.from_id
)
BEGIN
  SELECT RAISE(ABORT, 'nudges go to the person you are connected with');
END;

CREATE TRIGGER nudges_keep_recent AFTER INSERT ON nudges
BEGIN
  DELETE FROM nudges WHERE connection_id = NEW.connection_id AND id NOT IN (
    SELECT id FROM nudges WHERE connection_id = NEW.connection_id ORDER BY id DESC LIMIT 200
  );
END;

CREATE TRIGGER connections_end_nudges AFTER UPDATE OF status ON connections
WHEN NEW.status = 'ended' AND OLD.status <> 'ended'
BEGIN
  DELETE FROM nudges WHERE connection_id = NEW.id;
END;
