-- A course may count toward both the Certificate (or Associate) and the JTS
-- Transfer Associate (Dr. Cook, 27 Dec 2026). The student keeps the completion
-- already on the record; jts_at is when every unit of the course, and each of
-- its required tests, had also been passed online at the master's standard on
-- the JTS track. NULL: not done for JTS. Written only beside a 'cert' or
-- 'assoc' completion, never beside a master's one (worker/grading/attempts.js).
ALTER TABLE course_completions ADD COLUMN jts_at TEXT;
