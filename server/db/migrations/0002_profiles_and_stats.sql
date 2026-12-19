-- 0002: a little personality on each profile, and simple counts for the profile screen.
--
-- users.emoji  one emoji shown on your avatar (optional)
-- users.vibe   the color theme of your avatar and profile (optional; the app picks one
--              from your name until you choose)
-- users.mood   a short status line your partner sees, like "heading home" (optional)
-- connection_members.share_count  how many times this person shared a location in this
--              connection. Kept as a counter because old points are deleted (only the 20
--              newest are kept), so they can't be counted later.

ALTER TABLE users ADD COLUMN emoji TEXT CHECK (emoji IS NULL OR length(emoji) BETWEEN 1 AND 16);
ALTER TABLE users ADD COLUMN vibe  TEXT CHECK (vibe IS NULL OR vibe IN ('sunset', 'lagoon', 'grape', 'lime', 'candy', 'ember'));
ALTER TABLE users ADD COLUMN mood  TEXT CHECK (mood IS NULL OR length(mood) BETWEEN 1 AND 40);

ALTER TABLE connection_members ADD COLUMN share_count INTEGER NOT NULL DEFAULT 0 CHECK (share_count >= 0);

-- Every accepted location adds one to its sender's count. Runs after locations_need_consent,
-- so a refused location never counts.
CREATE TRIGGER locations_count_shares AFTER INSERT ON locations
BEGIN
  UPDATE connection_members SET share_count = share_count + 1
  WHERE connection_id = NEW.connection_id AND user_id = NEW.user_id;
END;
