-- 0007: places the two of you save (Home, Work...), with an alert when one of you arrives or
-- leaves, for whoever turned on place alerts about themselves.
--
-- places          up to 10 per connection; either of you can add or remove one, and the other
--                 is told. They belong to the connection and go when it ends.
-- place_presence  a row while a person is inside a place, from their shares. Only kept for
--                 people who share place alerts; switching it off clears theirs.
INSERT INTO notification_types (type) VALUES ('place_arrived'), ('place_left'), ('place_added'), ('place_removed');

ALTER TABLE connection_members ADD COLUMN share_places INTEGER NOT NULL DEFAULT 0 CHECK (share_places IN (0, 1));

CREATE TABLE places (
  id            TEXT    PRIMARY KEY,
  connection_id TEXT    NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
  created_by    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name          TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 30),
  emoji         TEXT    CHECK (emoji IS NULL OR length(emoji) BETWEEN 1 AND 16),
  lat           REAL    NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng           REAL    NOT NULL CHECK (lng BETWEEN -180 AND 180),
  radius_m      INTEGER NOT NULL CHECK (radius_m BETWEEN 50 AND 1000),
  created_at    INTEGER NOT NULL
) STRICT;

CREATE INDEX places_by_connection ON places (connection_id);

CREATE TABLE place_presence (
  place_id TEXT    NOT NULL REFERENCES places (id) ON DELETE CASCADE,
  user_id  TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  since    INTEGER NOT NULL,
  PRIMARY KEY (place_id, user_id)
) STRICT, WITHOUT ROWID;

-- Places only for an active connection, by one of its two people, and at most 10.
CREATE TRIGGER places_need_connection BEFORE INSERT ON places
WHEN NOT EXISTS (
  SELECT 1 FROM connections c JOIN connection_members m ON m.connection_id = c.id
  WHERE c.id = NEW.connection_id AND c.status = 'active' AND m.user_id = NEW.created_by
)
BEGIN
  SELECT RAISE(ABORT, 'places belong to an active connection and one of its people');
END;

CREATE TRIGGER places_at_most_ten BEFORE INSERT ON places
WHEN (SELECT count(*) FROM places WHERE connection_id = NEW.connection_id) >= 10
BEGIN
  SELECT RAISE(ABORT, 'at most 10 places');
END;

-- Presence is only recorded for someone who shares place alerts.
CREATE TRIGGER presence_needs_consent BEFORE INSERT ON place_presence
WHEN NOT EXISTS (
  SELECT 1 FROM places p JOIN connection_members m ON m.connection_id = p.connection_id
  WHERE p.id = NEW.place_id AND m.user_id = NEW.user_id AND m.share_places = 1
)
BEGIN
  SELECT RAISE(ABORT, 'this person does not share place alerts');
END;

CREATE TRIGGER members_places_off AFTER UPDATE OF share_places ON connection_members
WHEN NEW.share_places = 0 AND OLD.share_places = 1
BEGIN
  DELETE FROM place_presence
  WHERE user_id = NEW.user_id AND place_id IN (SELECT id FROM places WHERE connection_id = NEW.connection_id);
END;

-- Ending a connection deletes its places, like everything else the two of you shared.
CREATE TRIGGER connections_end_places AFTER UPDATE OF status ON connections
WHEN NEW.status = 'ended' AND OLD.status <> 'ended'
BEGIN
  DELETE FROM places WHERE connection_id = NEW.id;
END;
