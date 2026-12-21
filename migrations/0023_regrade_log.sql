-- Staff re-grades that only raise a grade (Dr. Cook, 21 Dec 2026; worker/grading/regrade.js).
-- One row per decision: an answer raised to met, an answer the AI graded again and kept,
-- or a failed attempt checked again (passed, or still not passing). The answer itself
-- keeps the AI's first verdict in points_json, as an appeal overturn does.
-- No student text here: ids, verdicts, a reason code, who and when.
-- Rollback: leave the table (only the re-grade page reads it).
CREATE TABLE IF NOT EXISTS regrade_log (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  reason       TEXT NOT NULL,              -- e.g. grader-bug-16dec, rubric-fairness-21dec, pass-rule-8of10
  grade_id     INTEGER,                    -- answer_grades.id; NULL for an attempt check
  attempt_id   TEXT NOT NULL,
  action       TEXT NOT NULL,              -- upgraded | kept | passed | checked
  from_verdict TEXT,
  to_verdict   TEXT,
  how          TEXT,                       -- rule | ai | list | recheck
  decided_by   TEXT NOT NULL,              -- the staff member's email (Cloudflare Access)
  decided_at   TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS regrade_log_answer ON regrade_log(reason, grade_id) WHERE grade_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS regrade_log_attempt ON regrade_log(attempt_id);
