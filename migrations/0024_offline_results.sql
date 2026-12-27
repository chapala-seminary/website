-- Paper versions A-K, graded by the coordinator with a paper key (Dr. Cook,
-- 26 Dec 2026; docs/offline-coordinator.md). One row per score entered. The
-- questions are not the website's, so there is no attempt and no answer here:
-- only who, which paper, the score, and who vouches for it.
CREATE TABLE IF NOT EXISTS offline_results (
  id          TEXT PRIMARY KEY,
  group_id    INTEGER NOT NULL,
  student_id  TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course      TEXT NOT NULL,
  unit        INTEGER NOT NULL,
  version     TEXT NOT NULL,               -- A to K
  score       INTEGER NOT NULL,
  total       INTEGER NOT NULL,
  passed      INTEGER NOT NULL,
  sat_on      TEXT NOT NULL,               -- YYYY-MM-DD, the day of the exam
  attestation TEXT NOT NULL,
  entered_by  TEXT NOT NULL,
  entered_at  TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS offline_results_once ON offline_results(student_id, course, unit, version);
CREATE INDEX IF NOT EXISTS offline_results_group ON offline_results(group_id, entered_at);
