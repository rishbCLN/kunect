-- 0014: Get there safe 2. A trip now knows how she travels (walking, a cab, an auto) and, for a
-- cab or auto, the number plate she typed. The server watches every open trip on its own every
-- 30 seconds (src/lib/watch.ts), so an alert still goes out when her phone dies or is killed.
--
-- On a late arrival, a move away from the destination or a long stop, she is asked first
-- ("Everything okay?"). If she doesn't answer in 2 minutes, or taps Help, her partner is alerted.
-- If her phone goes quiet for 5 minutes during a trip or an SOS, her partner is alerted.
--
-- trips       mode, plate             how she travels, and the plate for a cab or auto
--             start_m                 how far from the destination she was at the first share,
--                                     so both phones can show how much of the way is done
--             battery_pct             her battery at the last share of this trip (a trip always
--                                     sends it: she's told so when she starts one)
--             check_reason, check_asked_at
--                                     the question waiting on her, and when it was asked
--             alert_reason, alerted_at
--                                     the last alert her partner got about this trip
--             away_quiet_until, stop_quiet_until
--                                     after "I'm fine", don't ask about the same thing for a while
--             quiet_notified          her phone went quiet and her partner was told
--             battery_notified        her partner was told her battery fell to 10%
--             (trip_told is the note she gets when her partner was alerted, so she knows.)
-- sos_alerts  quiet_notified          the SOS phone went quiet and her partner was told
INSERT INTO notification_types (type) VALUES
  ('trip_check'), ('trip_alert'), ('trip_fine'), ('trip_quiet'), ('trip_back'), ('trip_battery'), ('trip_told'), ('sos_quiet');

ALTER TABLE trips ADD COLUMN mode TEXT CHECK (mode IS NULL OR mode IN ('walk', 'cab', 'auto'));
ALTER TABLE trips ADD COLUMN plate TEXT CHECK (plate IS NULL OR length(plate) BETWEEN 6 AND 16);
ALTER TABLE trips ADD COLUMN start_m INTEGER CHECK (start_m IS NULL OR start_m >= 0);
ALTER TABLE trips ADD COLUMN battery_pct INTEGER CHECK (battery_pct IS NULL OR battery_pct BETWEEN 0 AND 100);
ALTER TABLE trips ADD COLUMN check_reason TEXT CHECK (check_reason IS NULL OR check_reason IN ('late', 'away', 'stopped'));
ALTER TABLE trips ADD COLUMN check_asked_at INTEGER;
ALTER TABLE trips ADD COLUMN alert_reason TEXT CHECK (alert_reason IS NULL OR alert_reason IN ('late', 'away', 'stopped', 'help'));
ALTER TABLE trips ADD COLUMN alerted_at INTEGER;
ALTER TABLE trips ADD COLUMN away_quiet_until INTEGER;
ALTER TABLE trips ADD COLUMN stop_quiet_until INTEGER;
ALTER TABLE trips ADD COLUMN quiet_notified INTEGER NOT NULL DEFAULT 0 CHECK (quiet_notified IN (0, 1));
ALTER TABLE trips ADD COLUMN battery_notified INTEGER NOT NULL DEFAULT 0 CHECK (battery_notified IN (0, 1));

ALTER TABLE sos_alerts ADD COLUMN quiet_notified INTEGER NOT NULL DEFAULT 0 CHECK (quiet_notified IN (0, 1));

-- The 30-second watch reads open trips and SOS alerts across everyone.
CREATE INDEX trips_open ON trips (ended_at) WHERE ended_at IS NULL;
CREATE INDEX sos_open ON sos_alerts (resolved_at) WHERE resolved_at IS NULL;
