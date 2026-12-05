-- The oral exam (Dr. Cook, 5 Dec 2026; worker/grading/oral.js): each
-- transcript the server made of a student's spoken answer, and each answer
-- the student typed instead. The recording itself is never stored. Purely
-- additive; Delete My Record removes the rows (worker/api.js deleteStudent).
-- Rollback: DROP TABLE oral_takes;
CREATE TABLE IF NOT EXISTS oral_takes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id  TEXT NOT NULL,
  student_id  TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  qid         TEXT NOT NULL,
  mode        TEXT NOT NULL CHECK (mode IN ('spoken', 'typed')),
  transcript  TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS oral_takes_attempt ON oral_takes (attempt_id, qid);
CREATE INDEX IF NOT EXISTS oral_takes_student ON oral_takes (student_id);
