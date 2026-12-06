-- The oral exam (Dr. Cook, 5 Dec 2026; worker/grading/oral.js).
-- oral_takes: each transcript the server made of a spoken answer (or an answer
--   typed by a student CTS has excused from speaking), with what the page saw:
--   how often the student left the page while the question was open (away),
--   and how long before the recording began (wait_s). part: the main answer or
--   the follow-up question.
-- oral_followups: the follow-up question the AI asked after each answer, the
--   student's answer and its grade.
-- oral_exemptions: students CTS lets type instead of speak (e.g. deaf or
--   speech-impaired), granted by staff on /staff/grading/oral.
-- The recording itself is never stored. Purely additive; Delete My Record
-- removes every row (worker/api.js deleteStudent).
-- Rollback: DROP TABLE oral_takes; DROP TABLE oral_followups; DROP TABLE oral_exemptions; DROP TABLE oral_watch;
--   (attempts.draw_json is left in place; nothing else reads it)
CREATE TABLE IF NOT EXISTS oral_takes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id  TEXT NOT NULL,
  student_id  TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  qid         TEXT NOT NULL,
  part        TEXT NOT NULL DEFAULT 'main' CHECK (part IN ('main', 'followup')),
  mode        TEXT NOT NULL CHECK (mode IN ('spoken', 'typed')),
  transcript  TEXT NOT NULL,
  away        INTEGER NOT NULL DEFAULT 0,
  wait_s      INTEGER,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS oral_takes_attempt ON oral_takes (attempt_id, qid);
CREATE INDEX IF NOT EXISTS oral_takes_student ON oral_takes (student_id);
CREATE TABLE IF NOT EXISTS oral_followups (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id  TEXT NOT NULL,
  student_id  TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  qid         TEXT NOT NULL,
  question    TEXT NOT NULL,
  answer      TEXT,
  mode        TEXT,
  verdict     TEXT CHECK (verdict IS NULL OR verdict IN ('met', 'not_met')),
  feedback    TEXT,
  graded_by   TEXT,
  round       INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  answered_at TEXT,
  UNIQUE (attempt_id, qid, round)
);
CREATE INDEX IF NOT EXISTS oral_followups_student ON oral_followups (student_id);
CREATE TABLE IF NOT EXISTS oral_exemptions (
  student_id  TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  granted_by  TEXT NOT NULL,
  note        TEXT,
  granted_at  TEXT NOT NULL
);
-- oral_watch: students given the closer degree oral (more questions, two
--   follow-ups each, a person's review before the diploma), set by the rules in
--   worker/grading/oral.js (source 'auto') or by staff; cleared = 1 means staff
--   cleared the student and the rules no longer apply. approved_at: staff read
--   the transcripts and released the degree.
CREATE TABLE IF NOT EXISTS oral_watch (
  student_id  TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL,
  source      TEXT NOT NULL CHECK (source IN ('auto', 'staff')),
  set_by      TEXT,
  set_at      TEXT NOT NULL,
  cleared     INTEGER NOT NULL DEFAULT 0,
  approved_at TEXT,
  approved_by TEXT
);
-- The degree oral (scope od:<degree>) draws its questions from the courses the
-- student completed, so the draw is kept with the attempt.
ALTER TABLE attempts ADD COLUMN draw_json TEXT;
