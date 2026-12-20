-- 0005: sharing while the app is closed.
--
-- connection_members.share_background  1 while this person's phone also shares when Kunect is
-- closed (a development or store build, with the phone's "Always" location permission and the
-- persistent "Kunect is sharing" notification on Android). The phone sets it; the partner sees
-- it in "What you share", so nobody shares in the background without the other knowing.
ALTER TABLE connection_members ADD COLUMN share_background INTEGER NOT NULL DEFAULT 0 CHECK (share_background IN (0, 1));
