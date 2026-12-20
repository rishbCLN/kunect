-- 0004: more of what a phone can share, each switched on by the person it's about.
--
-- notification_types  alert kinds become a lookup table instead of a CHECK list, so each later
--                     feature adds its kinds with one INSERT and no table rebuild.
-- connection_members  share_battery, share_motion: what this person chose to share on top of
--                     their location. Off until they turn it on, and only about themselves.
-- locations           battery_pct, charging, speed_mps, activity: sent with a share, kept only if
--                     that person shares battery (or movement). activity is what the phone's
--                     motion chip says (walking, driving...), when the person allowed it. Turning a signal off clears it from
--                     the points already stored, so the partner stops seeing it at once.

CREATE TABLE notification_types (
  type TEXT PRIMARY KEY
) STRICT, WITHOUT ROWID;

INSERT INTO notification_types (type) VALUES
  ('request_received'), ('request_accepted'), ('request_declined'), ('request_cancelled'),
  ('disconnected'), ('paused'), ('resumed'),
  ('interval_proposed'), ('interval_accepted'), ('interval_declined'), ('quiet'),
  ('battery_low');

CREATE TABLE notifications_v2 (
  id         TEXT    PRIMARY KEY,
  user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type       TEXT    NOT NULL REFERENCES notification_types (type),
  message    TEXT    NOT NULL CHECK (length(message) BETWEEN 1 AND 500),
  created_at INTEGER NOT NULL,
  read_at    INTEGER
) STRICT;

INSERT INTO notifications_v2 (id, user_id, type, message, created_at, read_at)
  SELECT id, user_id, type, message, created_at, read_at FROM notifications ORDER BY rowid;
DROP TABLE notifications;
ALTER TABLE notifications_v2 RENAME TO notifications;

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

ALTER TABLE connection_members ADD COLUMN share_battery INTEGER NOT NULL DEFAULT 0 CHECK (share_battery IN (0, 1));
ALTER TABLE connection_members ADD COLUMN share_motion  INTEGER NOT NULL DEFAULT 0 CHECK (share_motion IN (0, 1));

ALTER TABLE locations ADD COLUMN battery_pct INTEGER CHECK (battery_pct BETWEEN 0 AND 100);
ALTER TABLE locations ADD COLUMN charging    INTEGER CHECK (charging IN (0, 1));
ALTER TABLE locations ADD COLUMN speed_mps   REAL    CHECK (speed_mps >= 0 AND speed_mps < 150);
ALTER TABLE locations ADD COLUMN activity    TEXT    CHECK (activity IN ('still', 'walking', 'running', 'cycling', 'driving'));

-- A point can carry a battery reading or a speed only if its sender shares that signal.
CREATE TRIGGER locations_respect_signals BEFORE INSERT ON locations
WHEN (NEW.battery_pct IS NOT NULL OR NEW.charging IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM connection_members
                     WHERE connection_id = NEW.connection_id AND user_id = NEW.user_id AND share_battery = 1)
  OR (NEW.speed_mps IS NOT NULL OR NEW.activity IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM connection_members
                     WHERE connection_id = NEW.connection_id AND user_id = NEW.user_id AND share_motion = 1)
BEGIN
  SELECT RAISE(ABORT, 'this person does not share that signal');
END;

-- Switching a signal off removes it from what's already stored, not only from new points.
CREATE TRIGGER members_battery_off AFTER UPDATE OF share_battery ON connection_members
WHEN NEW.share_battery = 0 AND OLD.share_battery = 1
BEGIN
  UPDATE locations SET battery_pct = NULL, charging = NULL
  WHERE connection_id = NEW.connection_id AND user_id = NEW.user_id;
END;

CREATE TRIGGER members_motion_off AFTER UPDATE OF share_motion ON connection_members
WHEN NEW.share_motion = 0 AND OLD.share_motion = 1
BEGIN
  UPDATE locations SET speed_mps = NULL, activity = NULL
  WHERE connection_id = NEW.connection_id AND user_id = NEW.user_id;
END;
