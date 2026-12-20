-- 0009: SOS. One hold sends your partner an alert with where you are, even while sharing is
-- paused: it's your own choice, at that moment, to share. While it's on, your phone keeps the
-- spot up to date (only while the app is open), until you say you're safe or a day passes.
--
-- sos_alerts  one row per SOS. Deleted with the connection, like everything else you shared.
INSERT INTO notification_types (type) VALUES ('sos'), ('sos_safe');

CREATE TABLE sos_alerts (
  id            TEXT    PRIMARY KEY,
  connection_id TEXT    NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
  user_id       TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  lat           REAL    CHECK (lat BETWEEN -90 AND 90),
  lng           REAL    CHECK (lng BETWEEN -180 AND 180),
  accuracy_m    INTEGER CHECK (accuracy_m >= 0),
  battery_pct   INTEGER CHECK (battery_pct BETWEEN 0 AND 100),
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  resolved_at   INTEGER,
  CHECK ((lat IS NULL) = (lng IS NULL))
) STRICT;

CREATE INDEX sos_by_connection ON sos_alerts (connection_id, created_at DESC);

CREATE TRIGGER sos_needs_connection BEFORE INSERT ON sos_alerts
WHEN NOT EXISTS (
  SELECT 1 FROM connections c JOIN connection_members m ON m.connection_id = c.id
  WHERE c.id = NEW.connection_id AND c.status = 'active' AND m.user_id = NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'an SOS goes to the person you are connected with');
END;

CREATE TRIGGER connections_end_sos AFTER UPDATE OF status ON connections
WHEN NEW.status = 'ended' AND OLD.status <> 'ended'
BEGIN
  DELETE FROM sos_alerts WHERE connection_id = NEW.id;
END;
