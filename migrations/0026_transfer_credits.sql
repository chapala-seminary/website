-- Courses done at another school that CTS accepts (Dr. Cook, 31 Dec 2026).
-- One row per approval; a withdrawal is dated here, never deleted. The course
-- itself is a course_completions row with source 'transfer': it counts toward
-- the student's program, and is never reported as a course finished at CTS.
CREATE TABLE IF NOT EXISTS transfer_credits (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id   TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  code         TEXT NOT NULL,
  level        TEXT NOT NULL,               -- cert | assoc | thm | mdiv
  school       TEXT NOT NULL,
  coursework   TEXT NOT NULL,
  approved_at  TEXT NOT NULL,
  approved_by  TEXT NOT NULL,
  withdrawn_at TEXT,
  withdrawn_by TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS transfer_credits_active ON transfer_credits(student_id, code) WHERE withdrawn_at IS NULL;

-- Progress toward a program counts transfers. (student_activity.courses_done
-- stays as it was: courses finished at CTS.)
DROP VIEW IF EXISTS degree_progress;
CREATE VIEW degree_progress AS
SELECT
  s.id                                                        AS student_id,
  s.name,
  s.track,
  s.country,
  COUNT(c.code)                                               AS courses_done,
  COALESCE(SUM(c.code IN ('CTSOTS','CTSNT','CTSST','CTSEVANGELISM','CTSPM','CTSCH','WISESPEAK')), 0)
                                                              AS foundation_done,
  COALESCE(SUM(c.code IS NOT NULL AND COALESCE(c.track,
      CASE WHEN s.track IN ('thm','mdiv') THEN s.track WHEN s.goal = 'assoc' THEN 'assoc' ELSE 'cert' END)
    IN ('assoc','thm','mdiv')), 0)                           AS assoc_done,
  COALESCE(SUM(c.code IS NOT NULL AND COALESCE(c.track, s.track) IN ('thm','mdiv')), 0) AS masters_done,
  COALESCE(SUM(c.code IN ('CTSOTS','CTSNT','CTSST','CTSEVANGELISM','CTSPM','CTSCH','WISESPEAK',
                 'CTSHERMENEUTICS','CTSLA','CTSGENESIS','CTSPSALMS','CTSMATT','CTSROMANS','CTSACTS',
                 'CTSAPOL','COUNSELING','CTSAL','CTSWORSHIP','CTSCE','CTSMISSIONS')
      AND COALESCE(c.track, s.track) IN ('thm','mdiv')), 0)   AS mdiv_core_done,
  MAX(c.completed_at)                                         AS last_completion_at
FROM students s
LEFT JOIN course_completions c ON c.student_id = s.id AND c.source IN ('server','legacy','transfer')
WHERE s.merged_into IS NULL
GROUP BY s.id;
