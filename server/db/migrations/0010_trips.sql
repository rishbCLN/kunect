-- 0010: "Get there safe", Kunect's take on Apple's Check In. You pick where you're going and by
-- when; your partner is told you're on your way, told when you arrive, and told if you're late.
-- While a trip is on, your shares go every minute (your choice, for the trip only), then back to
-- your agreed interval.
--
-- trips  one open trip per person at a time. Pausing ends it; ending the connection deletes it.
INSERT INTO notification_types (type) VALUES ('trip_started'), ('trip_arrived'), ('trip_late'), ('trip_ended');

CREATE TABLE trips (
  id            TEXT    PRIMARY KEY,
  connection_id TEXT    NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
  user_id       TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  dest_name     TEXT    NOT NULL CHECK (length(dest_name) BETWEEN 1 AND 40),
  dest_emoji    TEXT,
  lat           REAL    NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng           REAL    NOT NULL CHECK (lng BETWEEN -180 AND 180),
  radius_m      INTEGER NOT NULL CHECK (radius_m BETWEEN 50 AND 1000),
  created_at    INTEGER NOT NULL,
  due_at        INTEGER NOT NULL,
  late_notified INTEGER NOT NULL DEFAULT 0 CHECK (late_notified IN (0, 1)),
  ended_at      INTEGER,
  end_reason    TEXT    CHECK (end_reason IN ('arrived', 'cancelled', 'expired')),
  CHECK (due_at > created_at),
  CHECK ((ended_at IS NULL) = (end_reason IS NULL))
) STRICT;

CREATE UNIQUE INDEX trips_one_open ON trips (connection_id, user_id) WHERE ended_at IS NULL;

CREATE TRIGGER trips_need_sharing BEFORE INSERT ON trips
WHEN NOT EXISTS (
  SELECT 1 FROM connections c JOIN connection_members m ON m.connection_id = c.id
  WHERE c.id = NEW.connection_id AND c.status = 'active' AND c.paused_by IS NULL AND m.user_id = NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'a trip needs sharing to be on');
END;

CREATE TRIGGER connections_end_trips AFTER UPDATE OF status ON connections
WHEN NEW.status = 'ended' AND OLD.status <> 'ended'
BEGIN
  DELETE FROM trips WHERE connection_id = NEW.id;
END;
