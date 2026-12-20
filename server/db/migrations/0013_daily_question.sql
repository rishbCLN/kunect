-- 0013: the daily question. Both of you get the same question each day; your partner's answer
-- shows once you've answered too (Paired's reveal). Answers are kept while you're connected and
-- go when the connection ends.
--
-- users.time_zone     the phone's time zone, so "today" starts at midnight where you are. The
--                     connection uses the time zone of whoever sent the request.
-- question_answers    one answer per person per day.
INSERT INTO notification_types (type) VALUES ('question_answered');

ALTER TABLE users ADD COLUMN time_zone TEXT CHECK (time_zone IS NULL OR length(time_zone) BETWEEN 1 AND 64);

CREATE TABLE question_answers (
  connection_id TEXT    NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
  day           TEXT    NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  user_id       TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  answer        TEXT    NOT NULL CHECK (length(answer) BETWEEN 1 AND 500),
  created_at    INTEGER NOT NULL,
  PRIMARY KEY (connection_id, day, user_id)
) STRICT, WITHOUT ROWID;

CREATE TRIGGER answers_need_connection BEFORE INSERT ON question_answers
WHEN NOT EXISTS (
  SELECT 1 FROM connections c JOIN connection_members m ON m.connection_id = c.id
  WHERE c.id = NEW.connection_id AND c.status = 'active' AND m.user_id = NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'answers belong to an active connection and one of its people');
END;

CREATE TRIGGER connections_end_answers AFTER UPDATE OF status ON connections
WHEN NEW.status = 'ended' AND OLD.status <> 'ended'
BEGIN
  DELETE FROM question_answers WHERE connection_id = NEW.id;
END;
