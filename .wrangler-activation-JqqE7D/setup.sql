-- Student records for Chapala Theological Seminary.
--
-- localStorage stays the primary store: instant, offline-capable, and unchanged
-- for students who never sign in anywhere else. This database mirrors it, so a
-- cleared browser or a new phone is no longer the end of someone's degree.
--
-- Identity is a student code, not an email and not a password. The seminary has
-- no email infrastructure, its students are international and often on poor
-- connections, and a password is one more thing to lose for a programme most
-- people study once a week. The trade-off is real and is documented in the API:
-- the code is a bearer credential, so anyone holding it holds the record.

CREATE TABLE IF NOT EXISTS students (
  id           TEXT PRIMARY KEY,         -- the student code, normalised
  name         TEXT NOT NULL,
  email        TEXT,                     -- optional, for recovery later
  country      TEXT,
  track        TEXT NOT NULL,            -- cert | associate | thm | mdiv
  goal         TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

-- One row per unit a student has passed. Progress is merged, never overwritten:
-- a unit passed on any device stays passed, and the earliest completion wins.
CREATE TABLE IF NOT EXISTS unit_progress (
  student_id   TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course       TEXT NOT NULL,            -- storage slug, e.g. "1peter"
  unit         INTEGER NOT NULL,
  completed_at TEXT NOT NULL,
  PRIMARY KEY (student_id, course, unit)
);

-- The course-completion codes the certificate pages already write into
-- localStorage as cts_done_codes. Prerequisite gating reads these.
CREATE TABLE IF NOT EXISTS course_completions (
  student_id   TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  code         TEXT NOT NULL,            -- e.g. CTSOTS, WISESPEAK
  completed_at TEXT NOT NULL,
  PRIMARY KEY (student_id, code)
);

-- An issued certificate, and the public code that verifies it.
--
-- Honest limits: grading is still client-side, so this records that a
-- certificate was issued for a name and a course, not that the work was
-- independently proven. Issuing requires the student's code AND matching
-- progress rows, so a fabricated certificate needs fabricated progress first.
-- Server-side grading is the real fix and is not this table's job.
CREATE TABLE IF NOT EXISTS certificates (
  verify_code  TEXT PRIMARY KEY,
  student_id   TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  student_name TEXT NOT NULL,            -- snapshot: the name as printed
  level        TEXT NOT NULL,            -- course | certificate | associate | thm | mdiv
  course       TEXT,                     -- null for degree-level awards
  title        TEXT NOT NULL,
  issued_at    TEXT NOT NULL,
  revoked_at   TEXT
);

CREATE INDEX IF NOT EXISTS idx_progress_student    ON unit_progress (student_id);
CREATE INDEX IF NOT EXISTS idx_completions_student ON course_completions (student_id);
CREATE INDEX IF NOT EXISTS idx_certs_student       ON certificates (student_id);

-- Failed lookups, counted per address, so guessing a student code costs
-- something.
--
-- Only FAILURES are recorded. Limiting every request would slow the students
-- this exists to protect -- a class finishing a unit together shares a school
-- or a church's address -- while doing nothing extra to someone guessing,
-- whose requests are nearly all failures by definition. Counting the failures
-- alone puts the cost exactly where the abuse is.
--
-- The address is stored hashed, not in the clear. This table would otherwise
-- be a log of who used the site and when, which is not something the seminary
-- has any reason to keep, and it is the one table an attacker would most like
-- to read.
CREATE TABLE IF NOT EXISTS lookup_failures (
  bucket     TEXT NOT NULL,   -- hash of (address + what was being attempted)
  at         INTEGER NOT NULL -- unix seconds
);

CREATE INDEX IF NOT EXISTS idx_failures_bucket ON lookup_failures (bucket, at);

-- What the seminary's student tracker needs that the first schema did not
-- hold. Wayne keeps a private tracker of every student -- courses, track,
-- degree progress, country -- and until now filled it from completion
-- notices emailed by the certificate pages, which arrive for some students
-- and not others. Once the site records completions here he will read this
-- database directly, so it has to carry what the tracker shows.
--
-- Two columns and a view. Nothing here changes how the site behaves for a
-- student; it records more of what they already told the registration form.

-- How the student heard about the seminary. The registration form has asked
-- since the beginning (search / ai / referral / church / social / other) and
-- kept the answer in the browser; it was never sent up.
ALTER TABLE students ADD COLUMN heard TEXT;

-- The track a course was completed on. The certificate pages have always
-- kept a separate list of courses finished on the master's tracks
-- (cts_mdiv_done_codes, cts_thm_done_codes) because a degree counts only the
-- courses earned at its own level; the sync now carries that list, and this
-- is where it lands. NULL means the completion arrived before this column
-- existed, or from a browser that had no track list for it -- treat it as
-- the student's track at the time, which is the best anyone can do.
ALTER TABLE course_completions ADD COLUMN track TEXT;   -- cert | thm | mdiv

-- Degree progress per student, computed the way the certificate pages
-- compute it, so the tracker never has to. The seven foundation codes and
-- the twenty-course M.Div. core are the same lists as worker/awards.js; if
-- one changes the other must.
CREATE VIEW IF NOT EXISTS degree_progress AS
SELECT
  s.id                                                        AS student_id,
  s.name,
  s.track,
  s.country,
  COUNT(c.code)                                               AS courses_done,
  COALESCE(SUM(c.code IN ('CTSOTS','CTSNT','CTSST','CTSEVANGELISM','CTSPM','CTSCH','WISESPEAK')), 0)
                                                              AS foundation_done,
  COALESCE(SUM(COALESCE(c.track, s.track) IN ('thm','mdiv')), 0) AS masters_done,
  COALESCE(SUM(c.code IN ('CTSOTS','CTSNT','CTSST','CTSEVANGELISM','CTSPM','CTSCH','WISESPEAK',
                 'CTSHERMENEUTICS','CTSLA','CTSGENESIS','CTSPSALMS','CTSMATT','CTSROMANS','CTSACTS',
                 'CTSAPOL','COUNSELING','CTSAL','CTSWORSHIP','CTSCE','CTSMISSIONS')
      AND COALESCE(c.track, s.track) IN ('thm','mdiv')), 0)   AS mdiv_core_done,
  MAX(c.completed_at)                                         AS last_completion_at
FROM students s
LEFT JOIN course_completions c ON c.student_id = s.id
GROUP BY s.id;

-- A verified email, required to claim a certificate (Robert's decision,
-- 24 Sept 2026: students start with only a student code; the email is asked
-- for, and confirmed, when a certificate is claimed).
--
-- students.email stays what it was: whatever the student typed, synced
-- last-writer-wins. email_verified_at is set only by /api/email/confirm and is
-- cleared whenever the stored address changes, so a verified flag can never
-- belong to an address nobody confirmed.
ALTER TABLE students ADD COLUMN email_verified_at TEXT;

-- One open challenge per student. The code itself is never stored, only its
-- SHA-256 (salted with the student id), and it expires after 15 minutes.
CREATE TABLE IF NOT EXISTS email_challenges (
  student_id  TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  email       TEXT NOT NULL,
  code_hash   TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,   -- wrong guesses against this code
  sent_at     TEXT NOT NULL,                -- last send, for the resend wait
  sends_today INTEGER NOT NULL DEFAULT 1,
  sends_day   TEXT NOT NULL                 -- YYYY-MM-DD the count belongs to
);

-- Notices to the seminary, recorded (Wayne's audit, 25 Sept 2026, item 5).
--
-- Until now the only automatic word the seminary had of a completion was a row
-- the browser posted to a Google Apps Script, and an email only if the student
-- pressed Send in their own mail app -- which is how one student finished
-- twenty-odd master's courses without a single notice arriving. The Worker
-- now sends the notice itself, from the same request that records the
-- completion, and keeps a row per notice here. The row, not the inbox, is the
-- record: the student tracker can read this table directly, and a failed send
-- is visible and retried rather than silently lost.
--
-- One row per (student, kind, code): a course reported again from a second
-- device is not a second notice.
CREATE TABLE IF NOT EXISTS notifications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id  TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,                 -- 'course' (a course completed) | 'certificate' (an award issued)
  code        TEXT NOT NULL,                 -- the completion code, or the certificate's verification code
  status      TEXT NOT NULL,                 -- 'sent' | 'failed'
  attempts    INTEGER NOT NULL DEFAULT 1,
  error       TEXT,                          -- the last failure, for the tracker and for whoever looks
  created_at  TEXT NOT NULL,
  sent_at     TEXT,
  UNIQUE (student_id, kind, code)
);
CREATE INDEX IF NOT EXISTS notifications_status ON notifications (status, created_at);

-- Keeping students going (Wayne, 27 Sept 2026): notice a student who has
-- stopped making progress and write to them -- a short, personal note asking
-- whether something on the site got in their way -- and give the seminary one
-- place to see every student's courses, program, country and last activity.
--
-- Nothing here changes what a student sees on the site. It records the
-- language they read in, when the seminary last wrote to them, and whether
-- they asked not to be written to.

-- The language the student reads the site in: 'en' | 'es'. The language
-- switch has always kept it in the browser (cts_lang); the sync now carries
-- it, so a note reaches a student in the language they study in.
ALTER TABLE students ADD COLUMN lang TEXT;

-- Set when the student follows "don't write to me about my progress" in a
-- note. Never cleared by the site; a student who wants notes again writes
-- to the seminary.
ALTER TABLE students ADD COLUMN contact_opt_out_at TEXT;

-- One row per note the seminary sends a student about their progress.
-- kind: 'quiet' (no progress for three weeks) | 'not_started' (registered a
-- week ago, no unit passed yet). The row, like a notice's, is the record: the
-- weekly summary to the seminary and the roster page read it, and it is what
-- stops the same student being written to again too soon.
CREATE TABLE IF NOT EXISTS outreach (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id  TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  status      TEXT NOT NULL,                 -- 'sent' | 'failed'
  error       TEXT,
  sent_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_outreach_student ON outreach (student_id, sent_at);

-- The token in a note's "don't write to me" link. Random, one per student,
-- made when the first note is sent. Not the student code: that is a bearer
-- credential for the whole record, and does not belong in an email.
CREATE TABLE IF NOT EXISTS contact_tokens (
  token       TEXT PRIMARY KEY,
  student_id  TEXT NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE
);

-- Every student, one row, everything the roster shows. last_progress_at is
-- the latest of: a unit passed, a course completed, registering. A student
-- who comes back to the site and passes nothing does not count as active --
-- the question is whether they are moving forward, not whether they visited.
--
-- One caution, also on the roster page: a student's history from before the
-- new site arrives with the date of their first visit to it, so for returning
-- students the clock starts at the cutover.
CREATE VIEW IF NOT EXISTS student_activity AS
SELECT
  s.id                                  AS student_id,
  s.name, s.email, s.email_verified_at, s.country, s.lang, s.track, s.goal, s.heard,
  s.created_at,
  s.contact_opt_out_at,
  (SELECT COUNT(*) FROM unit_progress u WHERE u.student_id = s.id)          AS units_passed,
  (SELECT COUNT(*) FROM course_completions c WHERE c.student_id = s.id)     AS courses_done,
  (SELECT MAX(u.completed_at) FROM unit_progress u WHERE u.student_id = s.id) AS last_unit_at,
  (SELECT u.course || ' ' || u.unit FROM unit_progress u WHERE u.student_id = s.id
     ORDER BY u.completed_at DESC, u.unit DESC LIMIT 1)                     AS last_unit,
  MAX(s.created_at,
      COALESCE((SELECT MAX(u.completed_at) FROM unit_progress u WHERE u.student_id = s.id), ''),
      COALESCE((SELECT MAX(c.completed_at) FROM course_completions c WHERE c.student_id = s.id), ''))
                                        AS last_progress_at,
  (SELECT MAX(o.sent_at) FROM outreach o WHERE o.student_id = s.id AND o.status = 'sent')
                                        AS last_contacted_at,
  (SELECT COUNT(*) FROM notifications n WHERE n.student_id = s.id AND n.kind = 'course' AND n.status = 'sent')
                                        AS notices_sent
FROM students s;

-- Completion levels (Dr. Cook's review, 29 Sept 2026): a course counts toward
-- a degree only at the level it was completed on. course_completions.track now
-- also takes 'assoc' -- a course finished on the Associate path, multiple
-- choice and fill-ins -- beside 'cert', 'thm' and 'mdiv' (worker/awards.js).
--
-- degree_progress gains assoc_done: the courses that count toward the
-- Associate of Divinity (Associate-level or master's-level). A view cannot be
-- altered, so it is dropped and made again; nothing is stored in it.
-- A completion with no level (before 0003) counts at the student's own level,
-- as before, with the Associate goal counted as 'assoc'.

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
  COALESCE(SUM(COALESCE(c.track,
      CASE WHEN s.track IN ('thm','mdiv') THEN s.track WHEN s.goal = 'assoc' THEN 'assoc' ELSE 'cert' END)
    IN ('assoc','thm','mdiv')), 0)                           AS assoc_done,
  COALESCE(SUM(COALESCE(c.track, s.track) IN ('thm','mdiv')), 0) AS masters_done,
  COALESCE(SUM(c.code IN ('CTSOTS','CTSNT','CTSST','CTSEVANGELISM','CTSPM','CTSCH','WISESPEAK',
                 'CTSHERMENEUTICS','CTSLA','CTSGENESIS','CTSPSALMS','CTSMATT','CTSROMANS','CTSACTS',
                 'CTSAPOL','COUNSELING','CTSAL','CTSWORSHIP','CTSCE','CTSMISSIONS')
      AND COALESCE(c.track, s.track) IN ('thm','mdiv')), 0)   AS mdiv_core_done,
  MAX(c.completed_at)                                         AS last_completion_at
FROM students s
LEFT JOIN course_completions c ON c.student_id = s.id
GROUP BY s.id;

-- A student with no completions counted one course toward their program
-- (Dr. Cook's audit, 30 Sept 2026: an Associate test row showed 1/25 with no
-- courses and no units). degree_progress joins students to their completions
-- with a LEFT JOIN, so a student with none still has one row, its code and
-- level empty; the level then fell back to the student's own, and that empty
-- row was counted -- toward the Associate since 0007, toward the Th.M. and
-- M.Div. since 0003. Only the staff roster read these numbers; eligibility
-- and certificates count completions directly (worker/awards.js).
--
-- The view is made again with each count requiring a real completion.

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
LEFT JOIN course_completions c ON c.student_id = s.id
GROUP BY s.id;

-- Textbook tests (Dr. Cook, 4 Oct 2026): a pass on a Master's textbook test
-- is part of the student record, so it survives a new device and reaches the
-- tracker, and on the M.Div. and Th.M. tracks the course is not complete
-- without it (worker/awards.js). Certificate and Associate students may take
-- the tests; for them nothing depends on the result.
--
-- One row per textbook a student has passed. The slug is the textbook's
-- (src/content/textbooks: cults, counseling, ...); passed_at is the earliest
-- time any device reported it, as unit_progress keeps it.
CREATE TABLE IF NOT EXISTS textbook_results (
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  textbook   TEXT NOT NULL,
  passed_at  TEXT NOT NULL,
  PRIMARY KEY (student_id, textbook)
);

-- One course, one completion (Dr. Cook, 5 Oct 2026). Paul Cox's record
-- showed 29 completions for 15 courses. The Worker stored whatever code a
-- browser reported, and returning students' browsers reported old forms
-- beside today's codes. On 5 Oct production held 103 completion rows under
-- 43 codes; 51 rows were the whole certificate file name (CTSOTSCERTIFICATE,
-- CTSOTSTHMCERTIFICATE, ETHICS_CERTIFICATE) beside CTSOTS and ETHICS. The
-- roster and degree_progress count rows, so each course counted twice.
-- worker/awards.js canonicalCode() now stores only today's code; this
-- brings the rows already held into line.
--
-- Every old form -- a certificate file name, with its M.Div./Th.M. part, a
-- course slug, the four courses whose old file names differ (Counseling,
-- Narrative Preaching, WiseSpeak, Ethics) -- is merged into today's code.
-- The higher level is kept (a ...MDIVCERTIFICATE name is an M.Div.
-- completion), and the earlier date. Then a code that is not a course is
-- removed. Generated from worker/catalog.json (45 completion codes).

CREATE TABLE IF NOT EXISTS _code_map (old TEXT PRIMARY KEY, new TEXT NOT NULL, level TEXT);
INSERT OR REPLACE INTO _code_map (old, new, level) VALUES
  ('COUNSELINGCERTIFICATE', 'COUNSELING', NULL),
  ('COUNSELINGMDIVCERTIFICATE', 'COUNSELING', 'mdiv'),
  ('COUNSELINGTHMCERTIFICATE', 'COUNSELING', 'thm'),
  ('COUNSELINGMTHCERTIFICATE', 'COUNSELING', 'thm'),
  ('CTS1PETERCERTIFICATE', 'CTS1PETER', NULL),
  ('CTS1PETERMDIVCERTIFICATE', 'CTS1PETER', 'mdiv'),
  ('CTS1PETERTHMCERTIFICATE', 'CTS1PETER', 'thm'),
  ('CTS1PETERMTHCERTIFICATE', 'CTS1PETER', 'thm'),
  ('CTSACTSCERTIFICATE', 'CTSACTS', NULL),
  ('CTSACTSMDIVCERTIFICATE', 'CTSACTS', 'mdiv'),
  ('CTSACTSTHMCERTIFICATE', 'CTSACTS', 'thm'),
  ('CTSACTSMTHCERTIFICATE', 'CTSACTS', 'thm'),
  ('CTSALCERTIFICATE', 'CTSAL', NULL),
  ('CTSALMDIVCERTIFICATE', 'CTSAL', 'mdiv'),
  ('CTSALTHMCERTIFICATE', 'CTSAL', 'thm'),
  ('CTSALMTHCERTIFICATE', 'CTSAL', 'thm'),
  ('CTSAPOLCERTIFICATE', 'CTSAPOL', NULL),
  ('CTSAPOLMDIVCERTIFICATE', 'CTSAPOL', 'mdiv'),
  ('CTSAPOLTHMCERTIFICATE', 'CTSAPOL', 'thm'),
  ('CTSAPOLMTHCERTIFICATE', 'CTSAPOL', 'thm'),
  ('CTSBIBLECERTIFICATE', 'CTSBIBLE', NULL),
  ('CTSBIBLEMDIVCERTIFICATE', 'CTSBIBLE', 'mdiv'),
  ('CTSBIBLETHMCERTIFICATE', 'CTSBIBLE', 'thm'),
  ('CTSBIBLEMTHCERTIFICATE', 'CTSBIBLE', 'thm'),
  ('CTSBIBLECHARACTERSCERTIFICATE', 'CTSBIBLECHARACTERS', NULL),
  ('CTSBIBLECHARACTERSMDIVCERTIFICATE', 'CTSBIBLECHARACTERS', 'mdiv'),
  ('CTSBIBLECHARACTERSTHMCERTIFICATE', 'CTSBIBLECHARACTERS', 'thm'),
  ('CTSBIBLECHARACTERSMTHCERTIFICATE', 'CTSBIBLECHARACTERS', 'thm'),
  ('CTSBIBLECHARACTERS2CERTIFICATE', 'CTSBIBLECHARACTERS2', NULL),
  ('CTSBIBLECHARACTERS2MDIVCERTIFICATE', 'CTSBIBLECHARACTERS2', 'mdiv'),
  ('CTSBIBLECHARACTERS2THMCERTIFICATE', 'CTSBIBLECHARACTERS2', 'thm'),
  ('CTSBIBLECHARACTERS2MTHCERTIFICATE', 'CTSBIBLECHARACTERS2', 'thm'),
  ('CTSCECERTIFICATE', 'CTSCE', NULL),
  ('CTSCEMDIVCERTIFICATE', 'CTSCE', 'mdiv'),
  ('CTSCETHMCERTIFICATE', 'CTSCE', 'thm'),
  ('CTSCEMTHCERTIFICATE', 'CTSCE', 'thm'),
  ('CTSCGCERTIFICATE', 'CTSCG', NULL),
  ('CTSCGMDIVCERTIFICATE', 'CTSCG', 'mdiv'),
  ('CTSCGTHMCERTIFICATE', 'CTSCG', 'thm'),
  ('CTSCGMTHCERTIFICATE', 'CTSCG', 'thm'),
  ('CTSCHCERTIFICATE', 'CTSCH', NULL),
  ('CTSCHMDIVCERTIFICATE', 'CTSCH', 'mdiv'),
  ('CTSCHTHMCERTIFICATE', 'CTSCH', 'thm'),
  ('CTSCHMTHCERTIFICATE', 'CTSCH', 'thm'),
  ('CTSCSCERTIFICATE', 'CTSCS', NULL),
  ('CTSCSMDIVCERTIFICATE', 'CTSCS', 'mdiv'),
  ('CTSCSTHMCERTIFICATE', 'CTSCS', 'thm'),
  ('CTSCSMTHCERTIFICATE', 'CTSCS', 'thm'),
  ('CTSCULTSCERTIFICATE', 'CTSCULTS', NULL),
  ('CTSCULTSMDIVCERTIFICATE', 'CTSCULTS', 'mdiv'),
  ('CTSCULTSTHMCERTIFICATE', 'CTSCULTS', 'thm'),
  ('CTSCULTSMTHCERTIFICATE', 'CTSCULTS', 'thm'),
  ('CTSDEACONFAMILYMINISTRYCERTIFICATE', 'CTSDEACONFAMILYMINISTRY', NULL),
  ('CTSDEACONFAMILYMINISTRYMDIVCERTIFICATE', 'CTSDEACONFAMILYMINISTRY', 'mdiv'),
  ('CTSDEACONFAMILYMINISTRYTHMCERTIFICATE', 'CTSDEACONFAMILYMINISTRY', 'thm'),
  ('CTSDEACONFAMILYMINISTRYMTHCERTIFICATE', 'CTSDEACONFAMILYMINISTRY', 'thm'),
  ('CTSDPCERTIFICATE', 'CTSDP', NULL),
  ('CTSDPMDIVCERTIFICATE', 'CTSDP', 'mdiv'),
  ('CTSDPTHMCERTIFICATE', 'CTSDP', 'thm'),
  ('CTSDPMTHCERTIFICATE', 'CTSDP', 'thm'),
  ('CTSEVANGELISMCERTIFICATE', 'CTSEVANGELISM', NULL),
  ('CTSEVANGELISMMDIVCERTIFICATE', 'CTSEVANGELISM', 'mdiv'),
  ('CTSEVANGELISMTHMCERTIFICATE', 'CTSEVANGELISM', 'thm'),
  ('CTSEVANGELISMMTHCERTIFICATE', 'CTSEVANGELISM', 'thm'),
  ('CTSEVANPREACHCERTIFICATE', 'CTSEVANPREACH', NULL),
  ('CTSEVANPREACHMDIVCERTIFICATE', 'CTSEVANPREACH', 'mdiv'),
  ('CTSEVANPREACHTHMCERTIFICATE', 'CTSEVANPREACH', 'thm'),
  ('CTSEVANPREACHMTHCERTIFICATE', 'CTSEVANPREACH', 'thm'),
  ('CTSGALATIANSCERTIFICATE', 'CTSGALATIANS', NULL),
  ('CTSGALATIANSMDIVCERTIFICATE', 'CTSGALATIANS', 'mdiv'),
  ('CTSGALATIANSTHMCERTIFICATE', 'CTSGALATIANS', 'thm'),
  ('CTSGALATIANSMTHCERTIFICATE', 'CTSGALATIANS', 'thm'),
  ('CTSGENESISCERTIFICATE', 'CTSGENESIS', NULL),
  ('CTSGENESISMDIVCERTIFICATE', 'CTSGENESIS', 'mdiv'),
  ('CTSGENESISTHMCERTIFICATE', 'CTSGENESIS', 'thm'),
  ('CTSGENESISMTHCERTIFICATE', 'CTSGENESIS', 'thm'),
  ('CTSHERMENEUTICSCERTIFICATE', 'CTSHERMENEUTICS', NULL),
  ('CTSHERMENEUTICSMDIVCERTIFICATE', 'CTSHERMENEUTICS', 'mdiv'),
  ('CTSHERMENEUTICSTHMCERTIFICATE', 'CTSHERMENEUTICS', 'thm'),
  ('CTSHERMENEUTICSMTHCERTIFICATE', 'CTSHERMENEUTICS', 'thm'),
  ('CTSHSCERTIFICATE', 'CTSHS', NULL),
  ('CTSHSMDIVCERTIFICATE', 'CTSHS', 'mdiv'),
  ('CTSHSTHMCERTIFICATE', 'CTSHS', 'thm'),
  ('CTSHSMTHCERTIFICATE', 'CTSHS', 'thm'),
  ('CTSJOHNCERTIFICATE', 'CTSJOHN', NULL),
  ('CTSJOHNMDIVCERTIFICATE', 'CTSJOHN', 'mdiv'),
  ('CTSJOHNTHMCERTIFICATE', 'CTSJOHN', 'thm'),
  ('CTSJOHNMTHCERTIFICATE', 'CTSJOHN', 'thm'),
  ('CTSJOSHCERTIFICATE', 'CTSJOSH', NULL),
  ('CTSJOSHMDIVCERTIFICATE', 'CTSJOSH', 'mdiv'),
  ('CTSJOSHTHMCERTIFICATE', 'CTSJOSH', 'thm'),
  ('CTSJOSHMTHCERTIFICATE', 'CTSJOSH', 'thm'),
  ('CTSLACERTIFICATE', 'CTSLA', NULL),
  ('CTSLAMDIVCERTIFICATE', 'CTSLA', 'mdiv'),
  ('CTSLATHMCERTIFICATE', 'CTSLA', 'thm'),
  ('CTSLAMTHCERTIFICATE', 'CTSLA', 'thm'),
  ('CTSLOCCERTIFICATE', 'CTSLOC', NULL),
  ('CTSLOCMDIVCERTIFICATE', 'CTSLOC', 'mdiv'),
  ('CTSLOCTHMCERTIFICATE', 'CTSLOC', 'thm'),
  ('CTSLOCMTHCERTIFICATE', 'CTSLOC', 'thm'),
  ('CTSMATTCERTIFICATE', 'CTSMATT', NULL),
  ('CTSMATTMDIVCERTIFICATE', 'CTSMATT', 'mdiv'),
  ('CTSMATTTHMCERTIFICATE', 'CTSMATT', 'thm'),
  ('CTSMATTMTHCERTIFICATE', 'CTSMATT', 'thm'),
  ('CTSMISSIONSCERTIFICATE', 'CTSMISSIONS', NULL),
  ('CTSMISSIONSMDIVCERTIFICATE', 'CTSMISSIONS', 'mdiv'),
  ('CTSMISSIONSTHMCERTIFICATE', 'CTSMISSIONS', 'thm'),
  ('CTSMISSIONSMTHCERTIFICATE', 'CTSMISSIONS', 'thm'),
  ('CTSNTCERTIFICATE', 'CTSNT', NULL),
  ('CTSNTMDIVCERTIFICATE', 'CTSNT', 'mdiv'),
  ('CTSNTTHMCERTIFICATE', 'CTSNT', 'thm'),
  ('CTSNTMTHCERTIFICATE', 'CTSNT', 'thm'),
  ('CTSOTSCERTIFICATE', 'CTSOTS', NULL),
  ('CTSOTSMDIVCERTIFICATE', 'CTSOTS', 'mdiv'),
  ('CTSOTSTHMCERTIFICATE', 'CTSOTS', 'thm'),
  ('CTSOTSMTHCERTIFICATE', 'CTSOTS', 'thm'),
  ('CTSPARABLESCERTIFICATE', 'CTSPARABLES', NULL),
  ('CTSPARABLESMDIVCERTIFICATE', 'CTSPARABLES', 'mdiv'),
  ('CTSPARABLESTHMCERTIFICATE', 'CTSPARABLES', 'thm'),
  ('CTSPARABLESMTHCERTIFICATE', 'CTSPARABLES', 'thm'),
  ('CTSPENTCERTIFICATE', 'CTSPENT', NULL),
  ('CTSPENTMDIVCERTIFICATE', 'CTSPENT', 'mdiv'),
  ('CTSPENTTHMCERTIFICATE', 'CTSPENT', 'thm'),
  ('CTSPENTMTHCERTIFICATE', 'CTSPENT', 'thm'),
  ('CTSPENTECOSTALCERTIFICATE', 'CTSPENTECOSTAL', NULL),
  ('CTSPENTECOSTALMDIVCERTIFICATE', 'CTSPENTECOSTAL', 'mdiv'),
  ('CTSPENTECOSTALTHMCERTIFICATE', 'CTSPENTECOSTAL', 'thm'),
  ('CTSPENTECOSTALMTHCERTIFICATE', 'CTSPENTECOSTAL', 'thm'),
  ('CTSPMCERTIFICATE', 'CTSPM', NULL),
  ('CTSPMMDIVCERTIFICATE', 'CTSPM', 'mdiv'),
  ('CTSPMTHMCERTIFICATE', 'CTSPM', 'thm'),
  ('CTSPMMTHCERTIFICATE', 'CTSPM', 'thm'),
  ('CTSPSALMSCERTIFICATE', 'CTSPSALMS', NULL),
  ('CTSPSALMSMDIVCERTIFICATE', 'CTSPSALMS', 'mdiv'),
  ('CTSPSALMSTHMCERTIFICATE', 'CTSPSALMS', 'thm'),
  ('CTSPSALMSMTHCERTIFICATE', 'CTSPSALMS', 'thm'),
  ('CTSPTCERTIFICATE', 'CTSPT', NULL),
  ('CTSPTMDIVCERTIFICATE', 'CTSPT', 'mdiv'),
  ('CTSPTTHMCERTIFICATE', 'CTSPT', 'thm'),
  ('CTSPTMTHCERTIFICATE', 'CTSPT', 'thm'),
  ('CTSRADICALCERTIFICATE', 'CTSRADICAL', NULL),
  ('CTSRADICALMDIVCERTIFICATE', 'CTSRADICAL', 'mdiv'),
  ('CTSRADICALTHMCERTIFICATE', 'CTSRADICAL', 'thm'),
  ('CTSRADICALMTHCERTIFICATE', 'CTSRADICAL', 'thm'),
  ('CTSRECERTIFICATE', 'CTSRE', NULL),
  ('CTSREMDIVCERTIFICATE', 'CTSRE', 'mdiv'),
  ('CTSRETHMCERTIFICATE', 'CTSRE', 'thm'),
  ('CTSREMTHCERTIFICATE', 'CTSRE', 'thm'),
  ('CTSREVCERTIFICATE', 'CTSREV', NULL),
  ('CTSREVMDIVCERTIFICATE', 'CTSREV', 'mdiv'),
  ('CTSREVTHMCERTIFICATE', 'CTSREV', 'thm'),
  ('CTSREVMTHCERTIFICATE', 'CTSREV', 'thm'),
  ('CTSROMANSCERTIFICATE', 'CTSROMANS', NULL),
  ('CTSROMANSMDIVCERTIFICATE', 'CTSROMANS', 'mdiv'),
  ('CTSROMANSTHMCERTIFICATE', 'CTSROMANS', 'thm'),
  ('CTSROMANSMTHCERTIFICATE', 'CTSROMANS', 'thm'),
  ('CTSSTCERTIFICATE', 'CTSST', NULL),
  ('CTSSTMDIVCERTIFICATE', 'CTSST', 'mdiv'),
  ('CTSSTTHMCERTIFICATE', 'CTSST', 'thm'),
  ('CTSSTMTHCERTIFICATE', 'CTSST', 'thm'),
  ('CTSWORSHIPCERTIFICATE', 'CTSWORSHIP', NULL),
  ('CTSWORSHIPMDIVCERTIFICATE', 'CTSWORSHIP', 'mdiv'),
  ('CTSWORSHIPTHMCERTIFICATE', 'CTSWORSHIP', 'thm'),
  ('CTSWORSHIPMTHCERTIFICATE', 'CTSWORSHIP', 'thm'),
  ('CTSWRCERTIFICATE', 'CTSWR', NULL),
  ('CTSWRMDIVCERTIFICATE', 'CTSWR', 'mdiv'),
  ('CTSWRTHMCERTIFICATE', 'CTSWR', 'thm'),
  ('CTSWRMTHCERTIFICATE', 'CTSWR', 'thm'),
  ('ETHICSCERTIFICATE', 'ETHICS', NULL),
  ('ETHICSMDIVCERTIFICATE', 'ETHICS', 'mdiv'),
  ('ETHICSTHMCERTIFICATE', 'ETHICS', 'thm'),
  ('ETHICSMTHCERTIFICATE', 'ETHICS', 'thm'),
  ('STORYTELCERTIFICATE', 'STORYTEL', NULL),
  ('STORYTELMDIVCERTIFICATE', 'STORYTEL', 'mdiv'),
  ('STORYTELTHMCERTIFICATE', 'STORYTEL', 'thm'),
  ('STORYTELMTHCERTIFICATE', 'STORYTEL', 'thm'),
  ('WISESPEAKCERTIFICATE', 'WISESPEAK', NULL),
  ('WISESPEAKMDIVCERTIFICATE', 'WISESPEAK', 'mdiv'),
  ('WISESPEAKTHMCERTIFICATE', 'WISESPEAK', 'thm'),
  ('WISESPEAKMTHCERTIFICATE', 'WISESPEAK', 'thm'),
  ('CTSCOUNSELING', 'COUNSELING', NULL),
  ('CTSCOUNSELINGCERTIFICATE', 'COUNSELING', NULL),
  ('CTSCOUNSELINGMDIVCERTIFICATE', 'COUNSELING', 'mdiv'),
  ('CTSCOUNSELINGTHMCERTIFICATE', 'COUNSELING', 'thm'),
  ('CTSCOUNSELINGMTHCERTIFICATE', 'COUNSELING', 'thm'),
  ('CTSNARRATIVEPREACHING', 'STORYTEL', NULL),
  ('CTSNARRATIVEPREACHINGCERTIFICATE', 'STORYTEL', NULL),
  ('CTSNARRATIVEPREACHINGMDIVCERTIFICATE', 'STORYTEL', 'mdiv'),
  ('CTSNARRATIVEPREACHINGTHMCERTIFICATE', 'STORYTEL', 'thm'),
  ('CTSNARRATIVEPREACHINGMTHCERTIFICATE', 'STORYTEL', 'thm'),
  ('CTSPREACHING', 'WISESPEAK', NULL),
  ('CTSPREACHINGCERTIFICATE', 'WISESPEAK', NULL),
  ('CTSPREACHINGMDIVCERTIFICATE', 'WISESPEAK', 'mdiv'),
  ('CTSPREACHINGTHMCERTIFICATE', 'WISESPEAK', 'thm'),
  ('CTSPREACHINGMTHCERTIFICATE', 'WISESPEAK', 'thm'),
  ('ETHICS_', 'ETHICS', NULL),
  ('ETHICS_CERTIFICATE', 'ETHICS', NULL),
  ('ETHICS_MDIVCERTIFICATE', 'ETHICS', 'mdiv'),
  ('ETHICS_THMCERTIFICATE', 'ETHICS', 'thm'),
  ('ETHICS_MTHCERTIFICATE', 'ETHICS', 'thm'),
  ('OTS', 'CTSOTS', NULL),
  ('OTSCERTIFICATE', 'CTSOTS', NULL),
  ('OTSMDIVCERTIFICATE', 'CTSOTS', 'mdiv'),
  ('OTSTHMCERTIFICATE', 'CTSOTS', 'thm'),
  ('OTSMTHCERTIFICATE', 'CTSOTS', 'thm'),
  ('1PETER', 'CTS1PETER', NULL),
  ('1PETERCERTIFICATE', 'CTS1PETER', NULL),
  ('1PETERMDIVCERTIFICATE', 'CTS1PETER', 'mdiv'),
  ('1PETERTHMCERTIFICATE', 'CTS1PETER', 'thm'),
  ('1PETERMTHCERTIFICATE', 'CTS1PETER', 'thm'),
  ('AL', 'CTSAL', NULL),
  ('ALCERTIFICATE', 'CTSAL', NULL),
  ('ALMDIVCERTIFICATE', 'CTSAL', 'mdiv'),
  ('ALTHMCERTIFICATE', 'CTSAL', 'thm'),
  ('ALMTHCERTIFICATE', 'CTSAL', 'thm'),
  ('ACTS', 'CTSACTS', NULL),
  ('ACTSCERTIFICATE', 'CTSACTS', NULL),
  ('ACTSMDIVCERTIFICATE', 'CTSACTS', 'mdiv'),
  ('ACTSTHMCERTIFICATE', 'CTSACTS', 'thm'),
  ('ACTSMTHCERTIFICATE', 'CTSACTS', 'thm'),
  ('APOL', 'CTSAPOL', NULL),
  ('APOLCERTIFICATE', 'CTSAPOL', NULL),
  ('APOLMDIVCERTIFICATE', 'CTSAPOL', 'mdiv'),
  ('APOLTHMCERTIFICATE', 'CTSAPOL', 'thm'),
  ('APOLMTHCERTIFICATE', 'CTSAPOL', 'thm'),
  ('BIBLE', 'CTSBIBLE', NULL),
  ('BIBLECERTIFICATE', 'CTSBIBLE', NULL),
  ('BIBLEMDIVCERTIFICATE', 'CTSBIBLE', 'mdiv'),
  ('BIBLETHMCERTIFICATE', 'CTSBIBLE', 'thm'),
  ('BIBLEMTHCERTIFICATE', 'CTSBIBLE', 'thm'),
  ('BIBLECHARACTERS', 'CTSBIBLECHARACTERS', NULL),
  ('BIBLECHARACTERSCERTIFICATE', 'CTSBIBLECHARACTERS', NULL),
  ('BIBLECHARACTERSMDIVCERTIFICATE', 'CTSBIBLECHARACTERS', 'mdiv'),
  ('BIBLECHARACTERSTHMCERTIFICATE', 'CTSBIBLECHARACTERS', 'thm'),
  ('BIBLECHARACTERSMTHCERTIFICATE', 'CTSBIBLECHARACTERS', 'thm'),
  ('BIBLECHARACTERS2', 'CTSBIBLECHARACTERS2', NULL),
  ('BIBLECHARACTERS2CERTIFICATE', 'CTSBIBLECHARACTERS2', NULL),
  ('BIBLECHARACTERS2MDIVCERTIFICATE', 'CTSBIBLECHARACTERS2', 'mdiv'),
  ('BIBLECHARACTERS2THMCERTIFICATE', 'CTSBIBLECHARACTERS2', 'thm'),
  ('BIBLECHARACTERS2MTHCERTIFICATE', 'CTSBIBLECHARACTERS2', 'thm'),
  ('CE', 'CTSCE', NULL),
  ('CECERTIFICATE', 'CTSCE', NULL),
  ('CEMDIVCERTIFICATE', 'CTSCE', 'mdiv'),
  ('CETHMCERTIFICATE', 'CTSCE', 'thm'),
  ('CEMTHCERTIFICATE', 'CTSCE', 'thm'),
  ('CG', 'CTSCG', NULL),
  ('CGCERTIFICATE', 'CTSCG', NULL),
  ('CGMDIVCERTIFICATE', 'CTSCG', 'mdiv'),
  ('CGTHMCERTIFICATE', 'CTSCG', 'thm'),
  ('CGMTHCERTIFICATE', 'CTSCG', 'thm'),
  ('CH', 'CTSCH', NULL),
  ('CHCERTIFICATE', 'CTSCH', NULL),
  ('CHMDIVCERTIFICATE', 'CTSCH', 'mdiv'),
  ('CHTHMCERTIFICATE', 'CTSCH', 'thm'),
  ('CHMTHCERTIFICATE', 'CTSCH', 'thm'),
  ('CS', 'CTSCS', NULL),
  ('CSCERTIFICATE', 'CTSCS', NULL),
  ('CSMDIVCERTIFICATE', 'CTSCS', 'mdiv'),
  ('CSTHMCERTIFICATE', 'CTSCS', 'thm'),
  ('CSMTHCERTIFICATE', 'CTSCS', 'thm'),
  ('CULTS', 'CTSCULTS', NULL),
  ('CULTSCERTIFICATE', 'CTSCULTS', NULL),
  ('CULTSMDIVCERTIFICATE', 'CTSCULTS', 'mdiv'),
  ('CULTSTHMCERTIFICATE', 'CTSCULTS', 'thm'),
  ('CULTSMTHCERTIFICATE', 'CTSCULTS', 'thm'),
  ('DP', 'CTSDP', NULL),
  ('DPCERTIFICATE', 'CTSDP', NULL),
  ('DPMDIVCERTIFICATE', 'CTSDP', 'mdiv'),
  ('DPTHMCERTIFICATE', 'CTSDP', 'thm'),
  ('DPMTHCERTIFICATE', 'CTSDP', 'thm'),
  ('DEACONFAMILYMINISTRY', 'CTSDEACONFAMILYMINISTRY', NULL),
  ('DEACONFAMILYMINISTRYCERTIFICATE', 'CTSDEACONFAMILYMINISTRY', NULL),
  ('DEACONFAMILYMINISTRYMDIVCERTIFICATE', 'CTSDEACONFAMILYMINISTRY', 'mdiv'),
  ('DEACONFAMILYMINISTRYTHMCERTIFICATE', 'CTSDEACONFAMILYMINISTRY', 'thm'),
  ('DEACONFAMILYMINISTRYMTHCERTIFICATE', 'CTSDEACONFAMILYMINISTRY', 'thm'),
  ('EVANPREACH', 'CTSEVANPREACH', NULL),
  ('EVANPREACHCERTIFICATE', 'CTSEVANPREACH', NULL),
  ('EVANPREACHMDIVCERTIFICATE', 'CTSEVANPREACH', 'mdiv'),
  ('EVANPREACHTHMCERTIFICATE', 'CTSEVANPREACH', 'thm'),
  ('EVANPREACHMTHCERTIFICATE', 'CTSEVANPREACH', 'thm'),
  ('EVANGELISM', 'CTSEVANGELISM', NULL),
  ('EVANGELISMCERTIFICATE', 'CTSEVANGELISM', NULL),
  ('EVANGELISMMDIVCERTIFICATE', 'CTSEVANGELISM', 'mdiv'),
  ('EVANGELISMTHMCERTIFICATE', 'CTSEVANGELISM', 'thm'),
  ('EVANGELISMMTHCERTIFICATE', 'CTSEVANGELISM', 'thm'),
  ('GALATIANS', 'CTSGALATIANS', NULL),
  ('GALATIANSCERTIFICATE', 'CTSGALATIANS', NULL),
  ('GALATIANSMDIVCERTIFICATE', 'CTSGALATIANS', 'mdiv'),
  ('GALATIANSTHMCERTIFICATE', 'CTSGALATIANS', 'thm'),
  ('GALATIANSMTHCERTIFICATE', 'CTSGALATIANS', 'thm'),
  ('GENESIS', 'CTSGENESIS', NULL),
  ('GENESISCERTIFICATE', 'CTSGENESIS', NULL),
  ('GENESISMDIVCERTIFICATE', 'CTSGENESIS', 'mdiv'),
  ('GENESISTHMCERTIFICATE', 'CTSGENESIS', 'thm'),
  ('GENESISMTHCERTIFICATE', 'CTSGENESIS', 'thm'),
  ('HS', 'CTSHS', NULL),
  ('HSCERTIFICATE', 'CTSHS', NULL),
  ('HSMDIVCERTIFICATE', 'CTSHS', 'mdiv'),
  ('HSTHMCERTIFICATE', 'CTSHS', 'thm'),
  ('HSMTHCERTIFICATE', 'CTSHS', 'thm'),
  ('HERMENEUTICS', 'CTSHERMENEUTICS', NULL),
  ('HERMENEUTICSCERTIFICATE', 'CTSHERMENEUTICS', NULL),
  ('HERMENEUTICSMDIVCERTIFICATE', 'CTSHERMENEUTICS', 'mdiv'),
  ('HERMENEUTICSTHMCERTIFICATE', 'CTSHERMENEUTICS', 'thm'),
  ('HERMENEUTICSMTHCERTIFICATE', 'CTSHERMENEUTICS', 'thm'),
  ('JOHN', 'CTSJOHN', NULL),
  ('JOHNCERTIFICATE', 'CTSJOHN', NULL),
  ('JOHNMDIVCERTIFICATE', 'CTSJOHN', 'mdiv'),
  ('JOHNTHMCERTIFICATE', 'CTSJOHN', 'thm'),
  ('JOHNMTHCERTIFICATE', 'CTSJOHN', 'thm'),
  ('JOSH', 'CTSJOSH', NULL),
  ('JOSHCERTIFICATE', 'CTSJOSH', NULL),
  ('JOSHMDIVCERTIFICATE', 'CTSJOSH', 'mdiv'),
  ('JOSHTHMCERTIFICATE', 'CTSJOSH', 'thm'),
  ('JOSHMTHCERTIFICATE', 'CTSJOSH', 'thm'),
  ('LA', 'CTSLA', NULL),
  ('LACERTIFICATE', 'CTSLA', NULL),
  ('LAMDIVCERTIFICATE', 'CTSLA', 'mdiv'),
  ('LATHMCERTIFICATE', 'CTSLA', 'thm'),
  ('LAMTHCERTIFICATE', 'CTSLA', 'thm'),
  ('LOC', 'CTSLOC', NULL),
  ('LOCCERTIFICATE', 'CTSLOC', NULL),
  ('LOCMDIVCERTIFICATE', 'CTSLOC', 'mdiv'),
  ('LOCTHMCERTIFICATE', 'CTSLOC', 'thm'),
  ('LOCMTHCERTIFICATE', 'CTSLOC', 'thm'),
  ('MATT', 'CTSMATT', NULL),
  ('MATTCERTIFICATE', 'CTSMATT', NULL),
  ('MATTMDIVCERTIFICATE', 'CTSMATT', 'mdiv'),
  ('MATTTHMCERTIFICATE', 'CTSMATT', 'thm'),
  ('MATTMTHCERTIFICATE', 'CTSMATT', 'thm'),
  ('MISSIONS', 'CTSMISSIONS', NULL),
  ('MISSIONSCERTIFICATE', 'CTSMISSIONS', NULL),
  ('MISSIONSMDIVCERTIFICATE', 'CTSMISSIONS', 'mdiv'),
  ('MISSIONSTHMCERTIFICATE', 'CTSMISSIONS', 'thm'),
  ('MISSIONSMTHCERTIFICATE', 'CTSMISSIONS', 'thm'),
  ('NT', 'CTSNT', NULL),
  ('NTCERTIFICATE', 'CTSNT', NULL),
  ('NTMDIVCERTIFICATE', 'CTSNT', 'mdiv'),
  ('NTTHMCERTIFICATE', 'CTSNT', 'thm'),
  ('NTMTHCERTIFICATE', 'CTSNT', 'thm'),
  ('PM', 'CTSPM', NULL),
  ('PMCERTIFICATE', 'CTSPM', NULL),
  ('PMMDIVCERTIFICATE', 'CTSPM', 'mdiv'),
  ('PMTHMCERTIFICATE', 'CTSPM', 'thm'),
  ('PMMTHCERTIFICATE', 'CTSPM', 'thm'),
  ('PT', 'CTSPT', NULL),
  ('PTCERTIFICATE', 'CTSPT', NULL),
  ('PTMDIVCERTIFICATE', 'CTSPT', 'mdiv'),
  ('PTTHMCERTIFICATE', 'CTSPT', 'thm'),
  ('PTMTHCERTIFICATE', 'CTSPT', 'thm'),
  ('PARABLES', 'CTSPARABLES', NULL),
  ('PARABLESCERTIFICATE', 'CTSPARABLES', NULL),
  ('PARABLESMDIVCERTIFICATE', 'CTSPARABLES', 'mdiv'),
  ('PARABLESTHMCERTIFICATE', 'CTSPARABLES', 'thm'),
  ('PARABLESMTHCERTIFICATE', 'CTSPARABLES', 'thm'),
  ('PENT', 'CTSPENT', NULL),
  ('PENTCERTIFICATE', 'CTSPENT', NULL),
  ('PENTMDIVCERTIFICATE', 'CTSPENT', 'mdiv'),
  ('PENTTHMCERTIFICATE', 'CTSPENT', 'thm'),
  ('PENTMTHCERTIFICATE', 'CTSPENT', 'thm'),
  ('PENTECOSTAL', 'CTSPENTECOSTAL', NULL),
  ('PENTECOSTALCERTIFICATE', 'CTSPENTECOSTAL', NULL),
  ('PENTECOSTALMDIVCERTIFICATE', 'CTSPENTECOSTAL', 'mdiv'),
  ('PENTECOSTALTHMCERTIFICATE', 'CTSPENTECOSTAL', 'thm'),
  ('PENTECOSTALMTHCERTIFICATE', 'CTSPENTECOSTAL', 'thm'),
  ('PSALMS', 'CTSPSALMS', NULL),
  ('PSALMSCERTIFICATE', 'CTSPSALMS', NULL),
  ('PSALMSMDIVCERTIFICATE', 'CTSPSALMS', 'mdiv'),
  ('PSALMSTHMCERTIFICATE', 'CTSPSALMS', 'thm'),
  ('PSALMSMTHCERTIFICATE', 'CTSPSALMS', 'thm'),
  ('RE', 'CTSRE', NULL),
  ('RECERTIFICATE', 'CTSRE', NULL),
  ('REMDIVCERTIFICATE', 'CTSRE', 'mdiv'),
  ('RETHMCERTIFICATE', 'CTSRE', 'thm'),
  ('REMTHCERTIFICATE', 'CTSRE', 'thm'),
  ('RADICAL', 'CTSRADICAL', NULL),
  ('RADICALCERTIFICATE', 'CTSRADICAL', NULL),
  ('RADICALMDIVCERTIFICATE', 'CTSRADICAL', 'mdiv'),
  ('RADICALTHMCERTIFICATE', 'CTSRADICAL', 'thm'),
  ('RADICALMTHCERTIFICATE', 'CTSRADICAL', 'thm'),
  ('REV', 'CTSREV', NULL),
  ('REVCERTIFICATE', 'CTSREV', NULL),
  ('REVMDIVCERTIFICATE', 'CTSREV', 'mdiv'),
  ('REVTHMCERTIFICATE', 'CTSREV', 'thm'),
  ('REVMTHCERTIFICATE', 'CTSREV', 'thm'),
  ('ROMANS', 'CTSROMANS', NULL),
  ('ROMANSCERTIFICATE', 'CTSROMANS', NULL),
  ('ROMANSMDIVCERTIFICATE', 'CTSROMANS', 'mdiv'),
  ('ROMANSTHMCERTIFICATE', 'CTSROMANS', 'thm'),
  ('ROMANSMTHCERTIFICATE', 'CTSROMANS', 'thm'),
  ('ST', 'CTSST', NULL),
  ('STCERTIFICATE', 'CTSST', NULL),
  ('STMDIVCERTIFICATE', 'CTSST', 'mdiv'),
  ('STTHMCERTIFICATE', 'CTSST', 'thm'),
  ('STMTHCERTIFICATE', 'CTSST', 'thm'),
  ('WR', 'CTSWR', NULL),
  ('WRCERTIFICATE', 'CTSWR', NULL),
  ('WRMDIVCERTIFICATE', 'CTSWR', 'mdiv'),
  ('WRTHMCERTIFICATE', 'CTSWR', 'thm'),
  ('WRMTHCERTIFICATE', 'CTSWR', 'thm'),
  ('WORSHIP', 'CTSWORSHIP', NULL),
  ('WORSHIPCERTIFICATE', 'CTSWORSHIP', NULL),
  ('WORSHIPMDIVCERTIFICATE', 'CTSWORSHIP', 'mdiv'),
  ('WORSHIPTHMCERTIFICATE', 'CTSWORSHIP', 'thm'),
  ('WORSHIPMTHCERTIFICATE', 'CTSWORSHIP', 'thm');

INSERT INTO course_completions (student_id, code, completed_at, track)
  SELECT c.student_id, m.new, c.completed_at,
         CASE WHEN CASE m.level WHEN 'mdiv' THEN 2 WHEN 'thm' THEN 2 WHEN 'assoc' THEN 1 WHEN 'cert' THEN 0 ELSE -1 END > CASE c.track WHEN 'mdiv' THEN 2 WHEN 'thm' THEN 2 WHEN 'assoc' THEN 1 WHEN 'cert' THEN 0 ELSE -1 END THEN m.level ELSE c.track END
  FROM course_completions c JOIN _code_map m ON m.old = c.code
  WHERE true
  ON CONFLICT(student_id, code) DO UPDATE SET
    completed_at = MIN(course_completions.completed_at, excluded.completed_at),
    track = CASE WHEN CASE excluded.track WHEN 'mdiv' THEN 2 WHEN 'thm' THEN 2 WHEN 'assoc' THEN 1 WHEN 'cert' THEN 0 ELSE -1 END > CASE course_completions.track WHEN 'mdiv' THEN 2 WHEN 'thm' THEN 2 WHEN 'assoc' THEN 1 WHEN 'cert' THEN 0 ELSE -1 END
                 THEN excluded.track ELSE course_completions.track END;

DELETE FROM course_completions WHERE code IN (SELECT old FROM _code_map);
DROP TABLE _code_map;

DELETE FROM course_completions WHERE code NOT IN (
  'COUNSELING', 'CTS1PETER', 'CTSACTS', 'CTSAL', 'CTSAPOL', 'CTSBIBLE', 'CTSBIBLECHARACTERS', 'CTSBIBLECHARACTERS2', 'CTSCE', 'CTSCG', 'CTSCH', 'CTSCS', 'CTSCULTS', 'CTSDEACONFAMILYMINISTRY', 'CTSDP', 'CTSEVANGELISM', 'CTSEVANPREACH', 'CTSGALATIANS', 'CTSGENESIS', 'CTSHERMENEUTICS', 'CTSHS', 'CTSJOHN', 'CTSJOSH', 'CTSLA', 'CTSLOC', 'CTSMATT', 'CTSMISSIONS', 'CTSNT', 'CTSOTS', 'CTSPARABLES', 'CTSPENT', 'CTSPENTECOSTAL', 'CTSPM', 'CTSPSALMS', 'CTSPT', 'CTSRADICAL', 'CTSRE', 'CTSREV', 'CTSROMANS', 'CTSST', 'CTSWORSHIP', 'CTSWR', 'ETHICS', 'STORYTEL', 'WISESPEAK');

-- A student who registered twice -- usually a new browser, before they knew
-- to type their code -- had two records: counted twice on the roster and in
-- the weekly summary, their progress split between them (Wayne, 5 Oct 2026).
--
-- Merging cannot simply delete the second record. Its code is the only
-- credential the student has, saved in the browser that made it, and the API
-- answers an unknown code with "no record": that browser would stop saving
-- the student's progress, silently. So a merged record stays, its progress
-- moved to the record it joined, and merged_into names that record. Every
-- lookup by code follows it (worker/api.js, resolveCode), so both codes reach
-- the one record. The merge itself is tools/merge-duplicate-students.sql.
--
-- The roster's two views are made again without merged records.

ALTER TABLE students ADD COLUMN merged_into TEXT;   -- the id this record was merged into; NULL for a live record
ALTER TABLE students ADD COLUMN merged_at TEXT;
CREATE INDEX IF NOT EXISTS idx_students_merged ON students (merged_into);

DROP VIEW IF EXISTS student_activity;
CREATE VIEW student_activity AS
SELECT
  s.id                                  AS student_id,
  s.name, s.email, s.email_verified_at, s.country, s.lang, s.track, s.goal, s.heard,
  s.created_at,
  s.contact_opt_out_at,
  (SELECT COUNT(*) FROM unit_progress u WHERE u.student_id = s.id)          AS units_passed,
  (SELECT COUNT(*) FROM course_completions c WHERE c.student_id = s.id)     AS courses_done,
  (SELECT MAX(u.completed_at) FROM unit_progress u WHERE u.student_id = s.id) AS last_unit_at,
  (SELECT u.course || ' ' || u.unit FROM unit_progress u WHERE u.student_id = s.id
     ORDER BY u.completed_at DESC, u.unit DESC LIMIT 1)                     AS last_unit,
  MAX(s.created_at,
      COALESCE((SELECT MAX(u.completed_at) FROM unit_progress u WHERE u.student_id = s.id), ''),
      COALESCE((SELECT MAX(c.completed_at) FROM course_completions c WHERE c.student_id = s.id), ''))
                                        AS last_progress_at,
  (SELECT MAX(o.sent_at) FROM outreach o WHERE o.student_id = s.id AND o.status = 'sent')
                                        AS last_contacted_at,
  (SELECT COUNT(*) FROM notifications n WHERE n.student_id = s.id AND n.kind = 'course' AND n.status = 'sent')
                                        AS notices_sent
FROM students s
WHERE s.merged_into IS NULL;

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
LEFT JOIN course_completions c ON c.student_id = s.id
WHERE s.merged_into IS NULL
GROUP BY s.id;

-- "Email me my code" (worker/api.js, emailMyCode): the throttle's memory.
-- One row per request, under two hashed buckets -- the email address asked
-- about, and the address the request came from -- so neither is stored in
-- the clear. Rows older than a day are pruned on each request.

CREATE TABLE IF NOT EXISTS code_email_requests (
  bucket TEXT NOT NULL,      -- hash of what is being counted
  at     INTEGER NOT NULL    -- unix seconds
);

CREATE INDEX IF NOT EXISTS idx_code_email_bucket ON code_email_requests (bucket, at);

-- Both methods confirm the same challenge; only a hash of the link is kept.
ALTER TABLE email_challenges ADD COLUMN link_hash TEXT;
CREATE UNIQUE INDEX email_challenge_link ON email_challenges(link_hash)
  WHERE link_hash IS NOT NULL;

-- Policy metadata only. No student records are rewritten or deleted.
-- Beta inserts its cutoff on the first post-deployment health request.
CREATE TABLE IF NOT EXISTS test_activations (
  name TEXT PRIMARY KEY,
  activated_at TEXT NOT NULL
);

-- Faculty approvals are separate from earned completions. Append revisions,
-- including a null plan to withdraw approval; never manufacture course passes.
CREATE TABLE IF NOT EXISTS thm_study_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  substitutions TEXT,
  approved_at TEXT NOT NULL,
  approved_by TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS thm_study_plans_student ON thm_study_plans(student_id, id DESC);

-- AI grading and server-written credit (docs/ai-grading.md, section 6).
--
-- The server becomes the grader of record for written work. These tables hold
-- the answer keys the pages no longer carry, every attempt, every graded
-- answer, the fill-in decisions that can be reused, the faculty's rulings,
-- appeals, the calibration marks, the pending queue and the model usage.
--
-- Nothing here is student data until a student answers: grading_keys,
-- grade_cache, grade_overrides and ai_usage hold none.

CREATE TABLE IF NOT EXISTS grading_keys (
  qid            TEXT PRIMARY KEY,
  kind           TEXT NOT NULL,                -- mc | fill | sa | meta
  source         TEXT NOT NULL,                -- unit | textbook | reading | single
  data_json      TEXT NOT NULL,                -- {prompt:{en,es,fr}, answer, accept, options?, why?, model, keywords, rubric}
  rubric_version INTEGER,
  content_hash   TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attempts (
  id            TEXT PRIMARY KEY,
  student_id    TEXT NOT NULL,
  scope         TEXT NOT NULL,                 -- 'u:CTSJohn/1', 'tb:john', ...
  track         TEXT NOT NULL,
  lang          TEXT NOT NULL,
  shadow        INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'open',  -- open | pending | passed | failed
  mc_right      INTEGER, mc_total INTEGER,
  fill_right    INTEGER, fill_total INTEGER,
  sa_met        INTEGER, sa_total INTEGER,
  locked_until  TEXT,
  lock_kind     TEXT,                          -- full | sa
  started_at    TEXT NOT NULL,
  submitted_at  TEXT,
  graded_at     TEXT,
  client_result TEXT                            -- shadow only: what the browser's own grader decided (JSON)
);
CREATE INDEX IF NOT EXISTS attempts_student ON attempts(student_id, scope);

CREATE TABLE IF NOT EXISTS answer_grades (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id     TEXT NOT NULL,
  student_id     TEXT NOT NULL,
  qid            TEXT NOT NULL,
  kind           TEXT NOT NULL,
  lang           TEXT NOT NULL,
  answer_text    TEXT NOT NULL,
  verdict        TEXT NOT NULL,                -- right|wrong (mc, fill) · met|partly|not_met (sa) · pending
  feedback       TEXT,
  points_json    TEXT,
  graded_by      TEXT NOT NULL,                -- exact|cache|override|rule|ai|human
  model          TEXT,
  prompt_version TEXT,
  rubric_version INTEGER,
  grader_email   TEXT,
  created_at     TEXT NOT NULL,
  graded_at      TEXT
);
CREATE INDEX IF NOT EXISTS answer_grades_attempt ON answer_grades(attempt_id);
CREATE INDEX IF NOT EXISTS answer_grades_student_qid ON answer_grades(student_id, qid);
-- One grade per question per attempt: the first answer stands, and two requests
-- at once cannot count a question twice.
CREATE UNIQUE INDEX IF NOT EXISTS answer_grades_attempt_qid ON answer_grades(attempt_id, qid);

CREATE TABLE IF NOT EXISTS grade_cache (
  qid            TEXT NOT NULL,
  lang           TEXT NOT NULL,
  norm_answer    TEXT NOT NULL,
  verdict        TEXT NOT NULL,
  feedback       TEXT,
  model          TEXT,
  prompt_version TEXT,
  seen_count     INTEGER NOT NULL DEFAULT 1,
  first_seen     TEXT NOT NULL,
  last_seen      TEXT NOT NULL,
  PRIMARY KEY (qid, lang, norm_answer)
);

CREATE TABLE IF NOT EXISTS grade_overrides (
  qid         TEXT NOT NULL,
  lang        TEXT NOT NULL,
  norm_answer TEXT NOT NULL,
  verdict     TEXT NOT NULL,
  decided_by  TEXT NOT NULL,
  decided_at  TEXT NOT NULL,
  note        TEXT,
  PRIMARY KEY (qid, lang, norm_answer)
);

CREATE TABLE IF NOT EXISTS appeals (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  grade_id    INTEGER NOT NULL,
  student_id  TEXT NOT NULL,
  note        TEXT,
  status      TEXT NOT NULL DEFAULT 'open',    -- open | upheld | overturned
  claimed_by  TEXT,
  decided_by  TEXT,
  decided_at  TEXT,
  ruling_note TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS calibration (
  grade_id      INTEGER NOT NULL,
  marked_by     TEXT NOT NULL,
  human_verdict TEXT NOT NULL,
  marked_at     TEXT NOT NULL,
  week          TEXT NOT NULL,
  PRIMARY KEY (grade_id, marked_by)
);

CREATE TABLE IF NOT EXISTS grade_queue (
  grade_id    INTEGER PRIMARY KEY,
  attempts    INTEGER NOT NULL DEFAULT 0,
  next_try_at TEXT NOT NULL,
  last_error  TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_usage (
  day           TEXT NOT NULL,
  model         TEXT NOT NULL,
  calls         INTEGER NOT NULL DEFAULT 0,
  input_tokens  INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  errors        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, model)
);

-- Where each row of credit came from. Rows that exist today are 'legacy': the
-- browser decided them and they stay valid. From the switch date the server
-- writes 'server'. 'client' is reserved for a row a browser would write; the
-- live Worker never writes one.
ALTER TABLE course_completions ADD COLUMN source TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE unit_progress ADD COLUMN source TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE textbook_results ADD COLUMN source TEXT NOT NULL DEFAULT 'legacy';

-- The views that count degrees count only server and legacy completions
-- (definitions copied from 0010_merged_students.sql, with the source filter).
DROP VIEW IF EXISTS student_activity;
CREATE VIEW student_activity AS
SELECT
  s.id                                  AS student_id,
  s.name, s.email, s.email_verified_at, s.country, s.lang, s.track, s.goal, s.heard,
  s.created_at,
  s.contact_opt_out_at,
  (SELECT COUNT(*) FROM unit_progress u WHERE u.student_id = s.id)          AS units_passed,
  (SELECT COUNT(*) FROM course_completions c WHERE c.student_id = s.id AND c.source IN ('server','legacy')) AS courses_done,
  (SELECT MAX(u.completed_at) FROM unit_progress u WHERE u.student_id = s.id) AS last_unit_at,
  (SELECT u.course || ' ' || u.unit FROM unit_progress u WHERE u.student_id = s.id
     ORDER BY u.completed_at DESC, u.unit DESC LIMIT 1)                     AS last_unit,
  MAX(s.created_at,
      COALESCE((SELECT MAX(u.completed_at) FROM unit_progress u WHERE u.student_id = s.id), ''),
      COALESCE((SELECT MAX(c.completed_at) FROM course_completions c WHERE c.student_id = s.id), ''))
                                        AS last_progress_at,
  (SELECT MAX(o.sent_at) FROM outreach o WHERE o.student_id = s.id AND o.status = 'sent')
                                        AS last_contacted_at,
  (SELECT COUNT(*) FROM notifications n WHERE n.student_id = s.id AND n.kind = 'course' AND n.status = 'sent')
                                        AS notices_sent
FROM students s
WHERE s.merged_into IS NULL;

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
LEFT JOIN course_completions c ON c.student_id = s.id AND c.source IN ('server','legacy')
WHERE s.merged_into IS NULL
GROUP BY s.id;

-- Map typed country names onto the ISO code the registration menu stores.
-- Safe to run more than once: a row already holding the code is left alone.
-- An unrecognized value is not changed.
-- This file names countries only. It contains no student.

UPDATE students SET country = 'AF' WHERE country IS NOT NULL AND country <> 'AF' AND (lower(trim(country)) IN ('af', 'afghanistan', 'afganistán') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('af', 'afghanistan', 'afganistan'));
UPDATE students SET country = 'AL' WHERE country IS NOT NULL AND country <> 'AL' AND (lower(trim(country)) IN ('al', 'albania', 'albanie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('al', 'albania', 'albanie'));
UPDATE students SET country = 'DZ' WHERE country IS NOT NULL AND country <> 'DZ' AND (lower(trim(country)) IN ('dz', 'algeria', 'argelia', 'algérie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('dz', 'algeria', 'argelia', 'algerie'));
UPDATE students SET country = 'AD' WHERE country IS NOT NULL AND country <> 'AD' AND (lower(trim(country)) IN ('ad', 'andorra', 'andorre') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ad', 'andorra', 'andorre'));
UPDATE students SET country = 'AO' WHERE country IS NOT NULL AND country <> 'AO' AND (lower(trim(country)) IN ('ao', 'angola') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ao', 'angola'));
UPDATE students SET country = 'AG' WHERE country IS NOT NULL AND country <> 'AG' AND (lower(trim(country)) IN ('ag', 'antigua & barbuda', 'antigua y barbuda', 'antigua-et-barbuda') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ag', 'antiguabarbuda', 'antiguaybarbuda', 'antiguaetbarbuda'));
UPDATE students SET country = 'AR' WHERE country IS NOT NULL AND country <> 'AR' AND (lower(trim(country)) IN ('ar', 'argentina', 'argentine') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ar', 'argentina', 'argentine'));
UPDATE students SET country = 'AM' WHERE country IS NOT NULL AND country <> 'AM' AND (lower(trim(country)) IN ('am', 'armenia', 'arménie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('am', 'armenia', 'armenie'));
UPDATE students SET country = 'AU' WHERE country IS NOT NULL AND country <> 'AU' AND (lower(trim(country)) IN ('au', 'australia', 'australie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('au', 'australia', 'australie'));
UPDATE students SET country = 'AT' WHERE country IS NOT NULL AND country <> 'AT' AND (lower(trim(country)) IN ('at', 'austria', 'autriche') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('at', 'austria', 'autriche'));
UPDATE students SET country = 'AZ' WHERE country IS NOT NULL AND country <> 'AZ' AND (lower(trim(country)) IN ('az', 'azerbaijan', 'azerbaiyán', 'azerbaïdjan') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('az', 'azerbaijan', 'azerbaiyan', 'azerbaidjan'));
UPDATE students SET country = 'BS' WHERE country IS NOT NULL AND country <> 'BS' AND (lower(trim(country)) IN ('bs', 'bahamas') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bs', 'bahamas'));
UPDATE students SET country = 'BH' WHERE country IS NOT NULL AND country <> 'BH' AND (lower(trim(country)) IN ('bh', 'bahrain', 'baréin', 'bahreïn') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bh', 'bahrain', 'barein', 'bahrein'));
UPDATE students SET country = 'BD' WHERE country IS NOT NULL AND country <> 'BD' AND (lower(trim(country)) IN ('bd', 'bangladesh', 'bangladés') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bd', 'bangladesh', 'banglades'));
UPDATE students SET country = 'BB' WHERE country IS NOT NULL AND country <> 'BB' AND (lower(trim(country)) IN ('bb', 'barbados', 'barbade') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bb', 'barbados', 'barbade'));
UPDATE students SET country = 'BY' WHERE country IS NOT NULL AND country <> 'BY' AND (lower(trim(country)) IN ('by', 'belarus', 'bielorrusia', 'biélorussie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('by', 'belarus', 'bielorrusia', 'bielorussie'));
UPDATE students SET country = 'BE' WHERE country IS NOT NULL AND country <> 'BE' AND (lower(trim(country)) IN ('be', 'belgium', 'bélgica', 'belgique') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('be', 'belgium', 'belgica', 'belgique'));
UPDATE students SET country = 'BZ' WHERE country IS NOT NULL AND country <> 'BZ' AND (lower(trim(country)) IN ('bz', 'belize', 'belice') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bz', 'belize', 'belice'));
UPDATE students SET country = 'BJ' WHERE country IS NOT NULL AND country <> 'BJ' AND (lower(trim(country)) IN ('bj', 'benin', 'benín', 'bénin') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bj', 'benin'));
UPDATE students SET country = 'BT' WHERE country IS NOT NULL AND country <> 'BT' AND (lower(trim(country)) IN ('bt', 'bhutan', 'bután', 'bhoutan') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bt', 'bhutan', 'butan', 'bhoutan'));
UPDATE students SET country = 'BO' WHERE country IS NOT NULL AND country <> 'BO' AND (lower(trim(country)) IN ('bo', 'bolivia', 'bolivie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bo', 'bolivia', 'bolivie'));
UPDATE students SET country = 'BA' WHERE country IS NOT NULL AND country <> 'BA' AND (lower(trim(country)) IN ('ba', 'bosnia & herzegovina', 'bosnia y herzegovina', 'bosnie-herzégovine') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ba', 'bosniaherzegovina', 'bosniayherzegovina', 'bosnieherzegovine'));
UPDATE students SET country = 'BW' WHERE country IS NOT NULL AND country <> 'BW' AND (lower(trim(country)) IN ('bw', 'botswana', 'botsuana') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bw', 'botswana', 'botsuana'));
UPDATE students SET country = 'BR' WHERE country IS NOT NULL AND country <> 'BR' AND (lower(trim(country)) IN ('br', 'brazil', 'brasil', 'brésil') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('br', 'brazil', 'brasil', 'bresil'));
UPDATE students SET country = 'BN' WHERE country IS NOT NULL AND country <> 'BN' AND (lower(trim(country)) IN ('bn', 'brunei', 'brunéi') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bn', 'brunei'));
UPDATE students SET country = 'BG' WHERE country IS NOT NULL AND country <> 'BG' AND (lower(trim(country)) IN ('bg', 'bulgaria', 'bulgarie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bg', 'bulgaria', 'bulgarie'));
UPDATE students SET country = 'BF' WHERE country IS NOT NULL AND country <> 'BF' AND (lower(trim(country)) IN ('bf', 'burkina faso') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bf', 'burkinafaso'));
UPDATE students SET country = 'BI' WHERE country IS NOT NULL AND country <> 'BI' AND (lower(trim(country)) IN ('bi', 'burundi') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('bi', 'burundi'));
UPDATE students SET country = 'CV' WHERE country IS NOT NULL AND country <> 'CV' AND (lower(trim(country)) IN ('cv', 'cape verde', 'cabo verde', 'cap-vert') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('cv', 'capeverde', 'caboverde', 'capvert'));
UPDATE students SET country = 'KH' WHERE country IS NOT NULL AND country <> 'KH' AND (lower(trim(country)) IN ('kh', 'cambodia', 'camboya', 'cambodge') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('kh', 'cambodia', 'camboya', 'cambodge'));
UPDATE students SET country = 'CM' WHERE country IS NOT NULL AND country <> 'CM' AND (lower(trim(country)) IN ('cm', 'cameroon', 'camerún', 'cameroun') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('cm', 'cameroon', 'camerun', 'cameroun'));
UPDATE students SET country = 'CA' WHERE country IS NOT NULL AND country <> 'CA' AND (lower(trim(country)) IN ('ca', 'canada', 'canadá') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ca', 'canada'));
UPDATE students SET country = 'CF' WHERE country IS NOT NULL AND country <> 'CF' AND (lower(trim(country)) IN ('cf', 'central african republic', 'república centroafricana', 'république centrafricaine') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('cf', 'centralafricanrepublic', 'republicacentroafricana', 'republiquecentrafricaine'));
UPDATE students SET country = 'TD' WHERE country IS NOT NULL AND country <> 'TD' AND (lower(trim(country)) IN ('td', 'chad', 'tchad') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('td', 'chad', 'tchad'));
UPDATE students SET country = 'CL' WHERE country IS NOT NULL AND country <> 'CL' AND (lower(trim(country)) IN ('cl', 'chile', 'chili') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('cl', 'chile', 'chili'));
UPDATE students SET country = 'CN' WHERE country IS NOT NULL AND country <> 'CN' AND (lower(trim(country)) IN ('cn', 'china', 'chine') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('cn', 'china', 'chine'));
UPDATE students SET country = 'CO' WHERE country IS NOT NULL AND country <> 'CO' AND (lower(trim(country)) IN ('co', 'colombia', 'colombie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('co', 'colombia', 'colombie'));
UPDATE students SET country = 'KM' WHERE country IS NOT NULL AND country <> 'KM' AND (lower(trim(country)) IN ('km', 'comoros', 'comoras', 'comores') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('km', 'comoros', 'comoras', 'comores'));
UPDATE students SET country = 'CG' WHERE country IS NOT NULL AND country <> 'CG' AND (lower(trim(country)) IN ('cg', 'congo - brazzaville', 'congo', 'congo-brazzaville', 'congo brazzaville', 'republic of the congo', 'république du congo') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('cg', 'congobrazzaville', 'congo', 'republicofthecongo', 'republiqueducongo'));
UPDATE students SET country = 'CD' WHERE country IS NOT NULL AND country <> 'CD' AND (lower(trim(country)) IN ('cd', 'congo - kinshasa', 'república democrática del congo', 'congo-kinshasa', 'drc', 'rdc', 'dr congo', 'congo kinshasa', 'democratic republic of the congo', 'république démocratique du congo', 'republica democratica del congo') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('cd', 'congokinshasa', 'republicademocraticadelcongo', 'drc', 'rdc', 'drcongo', 'democraticrepublicofthecongo', 'republiquedemocratiqueducongo'));
UPDATE students SET country = 'CR' WHERE country IS NOT NULL AND country <> 'CR' AND (lower(trim(country)) IN ('cr', 'costa rica') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('cr', 'costarica'));
UPDATE students SET country = 'CI' WHERE country IS NOT NULL AND country <> 'CI' AND (lower(trim(country)) IN ('ci', 'côte d’ivoire') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ci', 'cotedivoire'));
UPDATE students SET country = 'HR' WHERE country IS NOT NULL AND country <> 'HR' AND (lower(trim(country)) IN ('hr', 'croatia', 'croacia', 'croatie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('hr', 'croatia', 'croacia', 'croatie'));
UPDATE students SET country = 'CU' WHERE country IS NOT NULL AND country <> 'CU' AND (lower(trim(country)) IN ('cu', 'cuba') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('cu', 'cuba'));
UPDATE students SET country = 'CY' WHERE country IS NOT NULL AND country <> 'CY' AND (lower(trim(country)) IN ('cy', 'cyprus', 'chipre', 'chypre') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('cy', 'cyprus', 'chipre', 'chypre'));
UPDATE students SET country = 'CZ' WHERE country IS NOT NULL AND country <> 'CZ' AND (lower(trim(country)) IN ('cz', 'czechia', 'chequia', 'tchéquie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('cz', 'czechia', 'chequia', 'tchequie'));
UPDATE students SET country = 'DK' WHERE country IS NOT NULL AND country <> 'DK' AND (lower(trim(country)) IN ('dk', 'denmark', 'dinamarca', 'danemark') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('dk', 'denmark', 'dinamarca', 'danemark'));
UPDATE students SET country = 'DJ' WHERE country IS NOT NULL AND country <> 'DJ' AND (lower(trim(country)) IN ('dj', 'djibouti', 'yibuti') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('dj', 'djibouti', 'yibuti'));
UPDATE students SET country = 'DM' WHERE country IS NOT NULL AND country <> 'DM' AND (lower(trim(country)) IN ('dm', 'dominica', 'dominique') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('dm', 'dominica', 'dominique'));
UPDATE students SET country = 'DO' WHERE country IS NOT NULL AND country <> 'DO' AND (lower(trim(country)) IN ('do', 'dominican republic', 'república dominicana', 'république dominicaine') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('do', 'dominicanrepublic', 'republicadominicana', 'republiquedominicaine'));
UPDATE students SET country = 'EC' WHERE country IS NOT NULL AND country <> 'EC' AND (lower(trim(country)) IN ('ec', 'ecuador', 'équateur') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ec', 'ecuador', 'equateur'));
UPDATE students SET country = 'EG' WHERE country IS NOT NULL AND country <> 'EG' AND (lower(trim(country)) IN ('eg', 'egypt', 'egipto', 'égypte') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('eg', 'egypt', 'egipto', 'egypte'));
UPDATE students SET country = 'SV' WHERE country IS NOT NULL AND country <> 'SV' AND (lower(trim(country)) IN ('sv', 'el salvador', 'salvador') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sv', 'elsalvador', 'salvador'));
UPDATE students SET country = 'GQ' WHERE country IS NOT NULL AND country <> 'GQ' AND (lower(trim(country)) IN ('gq', 'equatorial guinea', 'guinea ecuatorial', 'guinée équatoriale') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('gq', 'equatorialguinea', 'guineaecuatorial', 'guineeequatoriale'));
UPDATE students SET country = 'ER' WHERE country IS NOT NULL AND country <> 'ER' AND (lower(trim(country)) IN ('er', 'eritrea', 'érythrée') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('er', 'eritrea', 'erythree'));
UPDATE students SET country = 'EE' WHERE country IS NOT NULL AND country <> 'EE' AND (lower(trim(country)) IN ('ee', 'estonia', 'estonie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ee', 'estonia', 'estonie'));
UPDATE students SET country = 'SZ' WHERE country IS NOT NULL AND country <> 'SZ' AND (lower(trim(country)) IN ('sz', 'eswatini', 'esuatini') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sz', 'eswatini', 'esuatini'));
UPDATE students SET country = 'ET' WHERE country IS NOT NULL AND country <> 'ET' AND (lower(trim(country)) IN ('et', 'ethiopia', 'etiopía', 'éthiopie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('et', 'ethiopia', 'etiopia', 'ethiopie'));
UPDATE students SET country = 'FJ' WHERE country IS NOT NULL AND country <> 'FJ' AND (lower(trim(country)) IN ('fj', 'fiji', 'fiyi', 'fidji') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('fj', 'fiji', 'fiyi', 'fidji'));
UPDATE students SET country = 'FI' WHERE country IS NOT NULL AND country <> 'FI' AND (lower(trim(country)) IN ('fi', 'finland', 'finlandia', 'finlande') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('fi', 'finland', 'finlandia', 'finlande'));
UPDATE students SET country = 'FR' WHERE country IS NOT NULL AND country <> 'FR' AND (lower(trim(country)) IN ('fr', 'france', 'francia') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('fr', 'france', 'francia'));
UPDATE students SET country = 'GA' WHERE country IS NOT NULL AND country <> 'GA' AND (lower(trim(country)) IN ('ga', 'gabon', 'gabón') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ga', 'gabon'));
UPDATE students SET country = 'GM' WHERE country IS NOT NULL AND country <> 'GM' AND (lower(trim(country)) IN ('gm', 'gambia', 'gambie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('gm', 'gambia', 'gambie'));
UPDATE students SET country = 'GE' WHERE country IS NOT NULL AND country <> 'GE' AND (lower(trim(country)) IN ('ge', 'georgia', 'géorgie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ge', 'georgia', 'georgie'));
UPDATE students SET country = 'DE' WHERE country IS NOT NULL AND country <> 'DE' AND (lower(trim(country)) IN ('de', 'germany', 'alemania', 'allemagne') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('de', 'germany', 'alemania', 'allemagne'));
UPDATE students SET country = 'GH' WHERE country IS NOT NULL AND country <> 'GH' AND (lower(trim(country)) IN ('gh', 'ghana') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('gh', 'ghana'));
UPDATE students SET country = 'GR' WHERE country IS NOT NULL AND country <> 'GR' AND (lower(trim(country)) IN ('gr', 'greece', 'grecia', 'grèce') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('gr', 'greece', 'grecia', 'grece'));
UPDATE students SET country = 'GD' WHERE country IS NOT NULL AND country <> 'GD' AND (lower(trim(country)) IN ('gd', 'grenada', 'granada', 'grenade') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('gd', 'grenada', 'granada', 'grenade'));
UPDATE students SET country = 'GT' WHERE country IS NOT NULL AND country <> 'GT' AND (lower(trim(country)) IN ('gt', 'guatemala') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('gt', 'guatemala'));
UPDATE students SET country = 'GN' WHERE country IS NOT NULL AND country <> 'GN' AND (lower(trim(country)) IN ('gn', 'guinea', 'guinée') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('gn', 'guinea', 'guinee'));
UPDATE students SET country = 'GW' WHERE country IS NOT NULL AND country <> 'GW' AND (lower(trim(country)) IN ('gw', 'guinea-bissau', 'guinea-bisáu', 'guinée-bissau') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('gw', 'guineabissau', 'guineabisau', 'guineebissau'));
UPDATE students SET country = 'GY' WHERE country IS NOT NULL AND country <> 'GY' AND (lower(trim(country)) IN ('gy', 'guyana') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('gy', 'guyana'));
UPDATE students SET country = 'HT' WHERE country IS NOT NULL AND country <> 'HT' AND (lower(trim(country)) IN ('ht', 'haiti', 'haití', 'haïti') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ht', 'haiti'));
UPDATE students SET country = 'HN' WHERE country IS NOT NULL AND country <> 'HN' AND (lower(trim(country)) IN ('hn', 'honduras') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('hn', 'honduras'));
UPDATE students SET country = 'HK' WHERE country IS NOT NULL AND country <> 'HK' AND (lower(trim(country)) IN ('hk', 'hong kong sar china', 'rae de hong kong (china)', 'r.a.s. chinoise de hong kong') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('hk', 'hongkongsarchina', 'raedehongkongchina', 'raschinoisedehongkong'));
UPDATE students SET country = 'HU' WHERE country IS NOT NULL AND country <> 'HU' AND (lower(trim(country)) IN ('hu', 'hungary', 'hungría', 'hongrie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('hu', 'hungary', 'hungria', 'hongrie'));
UPDATE students SET country = 'IS' WHERE country IS NOT NULL AND country <> 'IS' AND (lower(trim(country)) IN ('is', 'iceland', 'islandia', 'islande') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('is', 'iceland', 'islandia', 'islande'));
UPDATE students SET country = 'IN' WHERE country IS NOT NULL AND country <> 'IN' AND (lower(trim(country)) IN ('in', 'india', 'inde') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('in', 'india', 'inde'));
UPDATE students SET country = 'ID' WHERE country IS NOT NULL AND country <> 'ID' AND (lower(trim(country)) IN ('id', 'indonesia', 'indonésie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('id', 'indonesia', 'indonesie'));
UPDATE students SET country = 'IR' WHERE country IS NOT NULL AND country <> 'IR' AND (lower(trim(country)) IN ('ir', 'iran', 'irán') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ir', 'iran'));
UPDATE students SET country = 'IQ' WHERE country IS NOT NULL AND country <> 'IQ' AND (lower(trim(country)) IN ('iq', 'iraq', 'irak') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('iq', 'iraq', 'irak'));
UPDATE students SET country = 'IE' WHERE country IS NOT NULL AND country <> 'IE' AND (lower(trim(country)) IN ('ie', 'ireland', 'irlanda', 'irlande') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ie', 'ireland', 'irlanda', 'irlande'));
UPDATE students SET country = 'IL' WHERE country IS NOT NULL AND country <> 'IL' AND (lower(trim(country)) IN ('il', 'israel', 'israël') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('il', 'israel'));
UPDATE students SET country = 'IT' WHERE country IS NOT NULL AND country <> 'IT' AND (lower(trim(country)) IN ('it', 'italy', 'italia', 'italie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('it', 'italy', 'italia', 'italie'));
UPDATE students SET country = 'JM' WHERE country IS NOT NULL AND country <> 'JM' AND (lower(trim(country)) IN ('jm', 'jamaica', 'jamaïque') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('jm', 'jamaica', 'jamaique'));
UPDATE students SET country = 'JP' WHERE country IS NOT NULL AND country <> 'JP' AND (lower(trim(country)) IN ('jp', 'japan', 'japón', 'japon') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('jp', 'japan', 'japon'));
UPDATE students SET country = 'JO' WHERE country IS NOT NULL AND country <> 'JO' AND (lower(trim(country)) IN ('jo', 'jordan', 'jordania', 'jordanie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('jo', 'jordan', 'jordania', 'jordanie'));
UPDATE students SET country = 'KZ' WHERE country IS NOT NULL AND country <> 'KZ' AND (lower(trim(country)) IN ('kz', 'kazakhstan', 'kazajistán') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('kz', 'kazakhstan', 'kazajistan'));
UPDATE students SET country = 'KE' WHERE country IS NOT NULL AND country <> 'KE' AND (lower(trim(country)) IN ('ke', 'kenya', 'kenia') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ke', 'kenya', 'kenia'));
UPDATE students SET country = 'KI' WHERE country IS NOT NULL AND country <> 'KI' AND (lower(trim(country)) IN ('ki', 'kiribati') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ki', 'kiribati'));
UPDATE students SET country = 'KP' WHERE country IS NOT NULL AND country <> 'KP' AND (lower(trim(country)) IN ('kp', 'north korea', 'corea del norte', 'corée du nord') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('kp', 'northkorea', 'coreadelnorte', 'coreedunord'));
UPDATE students SET country = 'KR' WHERE country IS NOT NULL AND country <> 'KR' AND (lower(trim(country)) IN ('kr', 'south korea', 'corea del sur', 'corée du sud', 'korea', 'corea', 'coree du sud') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('kr', 'southkorea', 'coreadelsur', 'coreedusud', 'korea', 'corea'));
UPDATE students SET country = 'KW' WHERE country IS NOT NULL AND country <> 'KW' AND (lower(trim(country)) IN ('kw', 'kuwait', 'koweït') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('kw', 'kuwait', 'koweit'));
UPDATE students SET country = 'KG' WHERE country IS NOT NULL AND country <> 'KG' AND (lower(trim(country)) IN ('kg', 'kyrgyzstan', 'kirguistán', 'kirghizstan') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('kg', 'kyrgyzstan', 'kirguistan', 'kirghizstan'));
UPDATE students SET country = 'LA' WHERE country IS NOT NULL AND country <> 'LA' AND (lower(trim(country)) IN ('la', 'laos') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('la', 'laos'));
UPDATE students SET country = 'LV' WHERE country IS NOT NULL AND country <> 'LV' AND (lower(trim(country)) IN ('lv', 'latvia', 'letonia', 'lettonie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('lv', 'latvia', 'letonia', 'lettonie'));
UPDATE students SET country = 'LB' WHERE country IS NOT NULL AND country <> 'LB' AND (lower(trim(country)) IN ('lb', 'lebanon', 'líbano', 'liban') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('lb', 'lebanon', 'libano', 'liban'));
UPDATE students SET country = 'LS' WHERE country IS NOT NULL AND country <> 'LS' AND (lower(trim(country)) IN ('ls', 'lesotho', 'lesoto') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ls', 'lesotho', 'lesoto'));
UPDATE students SET country = 'LR' WHERE country IS NOT NULL AND country <> 'LR' AND (lower(trim(country)) IN ('lr', 'liberia') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('lr', 'liberia'));
UPDATE students SET country = 'LY' WHERE country IS NOT NULL AND country <> 'LY' AND (lower(trim(country)) IN ('ly', 'libya', 'libia', 'libye') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ly', 'libya', 'libia', 'libye'));
UPDATE students SET country = 'LI' WHERE country IS NOT NULL AND country <> 'LI' AND (lower(trim(country)) IN ('li', 'liechtenstein') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('li', 'liechtenstein'));
UPDATE students SET country = 'LT' WHERE country IS NOT NULL AND country <> 'LT' AND (lower(trim(country)) IN ('lt', 'lithuania', 'lituania', 'lituanie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('lt', 'lithuania', 'lituania', 'lituanie'));
UPDATE students SET country = 'LU' WHERE country IS NOT NULL AND country <> 'LU' AND (lower(trim(country)) IN ('lu', 'luxembourg', 'luxemburgo') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('lu', 'luxembourg', 'luxemburgo'));
UPDATE students SET country = 'MG' WHERE country IS NOT NULL AND country <> 'MG' AND (lower(trim(country)) IN ('mg', 'madagascar') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mg', 'madagascar'));
UPDATE students SET country = 'MW' WHERE country IS NOT NULL AND country <> 'MW' AND (lower(trim(country)) IN ('mw', 'malawi', 'malaui') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mw', 'malawi', 'malaui'));
UPDATE students SET country = 'MY' WHERE country IS NOT NULL AND country <> 'MY' AND (lower(trim(country)) IN ('my', 'malaysia', 'malasia', 'malaisie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('my', 'malaysia', 'malasia', 'malaisie'));
UPDATE students SET country = 'MV' WHERE country IS NOT NULL AND country <> 'MV' AND (lower(trim(country)) IN ('mv', 'maldives', 'maldivas') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mv', 'maldives', 'maldivas'));
UPDATE students SET country = 'ML' WHERE country IS NOT NULL AND country <> 'ML' AND (lower(trim(country)) IN ('ml', 'mali') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ml', 'mali'));
UPDATE students SET country = 'MT' WHERE country IS NOT NULL AND country <> 'MT' AND (lower(trim(country)) IN ('mt', 'malta', 'malte') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mt', 'malta', 'malte'));
UPDATE students SET country = 'MH' WHERE country IS NOT NULL AND country <> 'MH' AND (lower(trim(country)) IN ('mh', 'marshall islands', 'islas marshall', 'îles marshall') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mh', 'marshallislands', 'islasmarshall', 'ilesmarshall'));
UPDATE students SET country = 'MR' WHERE country IS NOT NULL AND country <> 'MR' AND (lower(trim(country)) IN ('mr', 'mauritania', 'mauritanie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mr', 'mauritania', 'mauritanie'));
UPDATE students SET country = 'MU' WHERE country IS NOT NULL AND country <> 'MU' AND (lower(trim(country)) IN ('mu', 'mauritius', 'mauricio', 'maurice') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mu', 'mauritius', 'mauricio', 'maurice'));
UPDATE students SET country = 'MX' WHERE country IS NOT NULL AND country <> 'MX' AND (lower(trim(country)) IN ('mx', 'mexico', 'méxico', 'mexique') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mx', 'mexico', 'mexique'));
UPDATE students SET country = 'FM' WHERE country IS NOT NULL AND country <> 'FM' AND (lower(trim(country)) IN ('fm', 'micronesia', 'micronésie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('fm', 'micronesia', 'micronesie'));
UPDATE students SET country = 'MD' WHERE country IS NOT NULL AND country <> 'MD' AND (lower(trim(country)) IN ('md', 'moldova', 'moldavia', 'moldavie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('md', 'moldova', 'moldavia', 'moldavie'));
UPDATE students SET country = 'MC' WHERE country IS NOT NULL AND country <> 'MC' AND (lower(trim(country)) IN ('mc', 'monaco', 'mónaco') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mc', 'monaco'));
UPDATE students SET country = 'MN' WHERE country IS NOT NULL AND country <> 'MN' AND (lower(trim(country)) IN ('mn', 'mongolia', 'mongolie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mn', 'mongolia', 'mongolie'));
UPDATE students SET country = 'ME' WHERE country IS NOT NULL AND country <> 'ME' AND (lower(trim(country)) IN ('me', 'montenegro', 'monténégro') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('me', 'montenegro'));
UPDATE students SET country = 'MA' WHERE country IS NOT NULL AND country <> 'MA' AND (lower(trim(country)) IN ('ma', 'morocco', 'marruecos', 'maroc') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ma', 'morocco', 'marruecos', 'maroc'));
UPDATE students SET country = 'MZ' WHERE country IS NOT NULL AND country <> 'MZ' AND (lower(trim(country)) IN ('mz', 'mozambique') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mz', 'mozambique'));
UPDATE students SET country = 'MM' WHERE country IS NOT NULL AND country <> 'MM' AND (lower(trim(country)) IN ('mm', 'myanmar (burma)', 'myanmar (birmania)', 'myanmar (birmanie)') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mm', 'myanmarburma', 'myanmarbirmania', 'myanmarbirmanie'));
UPDATE students SET country = 'NA' WHERE country IS NOT NULL AND country <> 'NA' AND (lower(trim(country)) IN ('na', 'namibia', 'namibie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('na', 'namibia', 'namibie'));
UPDATE students SET country = 'NR' WHERE country IS NOT NULL AND country <> 'NR' AND (lower(trim(country)) IN ('nr', 'nauru') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('nr', 'nauru'));
UPDATE students SET country = 'NP' WHERE country IS NOT NULL AND country <> 'NP' AND (lower(trim(country)) IN ('np', 'nepal', 'népal') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('np', 'nepal'));
UPDATE students SET country = 'NL' WHERE country IS NOT NULL AND country <> 'NL' AND (lower(trim(country)) IN ('nl', 'netherlands', 'países bajos', 'pays-bas') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('nl', 'netherlands', 'paisesbajos', 'paysbas'));
UPDATE students SET country = 'NZ' WHERE country IS NOT NULL AND country <> 'NZ' AND (lower(trim(country)) IN ('nz', 'new zealand', 'nueva zelanda', 'nouvelle-zélande') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('nz', 'newzealand', 'nuevazelanda', 'nouvellezelande'));
UPDATE students SET country = 'NI' WHERE country IS NOT NULL AND country <> 'NI' AND (lower(trim(country)) IN ('ni', 'nicaragua') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ni', 'nicaragua'));
UPDATE students SET country = 'NE' WHERE country IS NOT NULL AND country <> 'NE' AND (lower(trim(country)) IN ('ne', 'niger', 'níger') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ne', 'niger'));
UPDATE students SET country = 'NG' WHERE country IS NOT NULL AND country <> 'NG' AND (lower(trim(country)) IN ('ng', 'nigeria') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ng', 'nigeria'));
UPDATE students SET country = 'MK' WHERE country IS NOT NULL AND country <> 'MK' AND (lower(trim(country)) IN ('mk', 'north macedonia', 'macedonia del norte', 'macédoine du nord') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('mk', 'northmacedonia', 'macedoniadelnorte', 'macedoinedunord'));
UPDATE students SET country = 'NO' WHERE country IS NOT NULL AND country <> 'NO' AND (lower(trim(country)) IN ('no', 'norway', 'noruega', 'norvège') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('no', 'norway', 'noruega', 'norvege'));
UPDATE students SET country = 'OM' WHERE country IS NOT NULL AND country <> 'OM' AND (lower(trim(country)) IN ('om', 'oman', 'omán') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('om', 'oman'));
UPDATE students SET country = 'PK' WHERE country IS NOT NULL AND country <> 'PK' AND (lower(trim(country)) IN ('pk', 'pakistan', 'pakistán') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('pk', 'pakistan'));
UPDATE students SET country = 'PW' WHERE country IS NOT NULL AND country <> 'PW' AND (lower(trim(country)) IN ('pw', 'palau', 'palaos') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('pw', 'palau', 'palaos'));
UPDATE students SET country = 'PS' WHERE country IS NOT NULL AND country <> 'PS' AND (lower(trim(country)) IN ('ps', 'palestinian territories', 'territorios palestinos', 'territoires palestiniens') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ps', 'palestinianterritories', 'territoriospalestinos', 'territoirespalestiniens'));
UPDATE students SET country = 'PA' WHERE country IS NOT NULL AND country <> 'PA' AND (lower(trim(country)) IN ('pa', 'panama', 'panamá') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('pa', 'panama'));
UPDATE students SET country = 'PG' WHERE country IS NOT NULL AND country <> 'PG' AND (lower(trim(country)) IN ('pg', 'papua new guinea', 'papúa nueva guinea', 'papouasie-nouvelle-guinée') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('pg', 'papuanewguinea', 'papuanuevaguinea', 'papouasienouvelleguinee'));
UPDATE students SET country = 'PY' WHERE country IS NOT NULL AND country <> 'PY' AND (lower(trim(country)) IN ('py', 'paraguay') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('py', 'paraguay'));
UPDATE students SET country = 'PE' WHERE country IS NOT NULL AND country <> 'PE' AND (lower(trim(country)) IN ('pe', 'peru', 'perú', 'pérou') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('pe', 'peru', 'perou'));
UPDATE students SET country = 'PH' WHERE country IS NOT NULL AND country <> 'PH' AND (lower(trim(country)) IN ('ph', 'philippines', 'filipinas') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ph', 'philippines', 'filipinas'));
UPDATE students SET country = 'PL' WHERE country IS NOT NULL AND country <> 'PL' AND (lower(trim(country)) IN ('pl', 'poland', 'polonia', 'pologne') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('pl', 'poland', 'polonia', 'pologne'));
UPDATE students SET country = 'PT' WHERE country IS NOT NULL AND country <> 'PT' AND (lower(trim(country)) IN ('pt', 'portugal') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('pt', 'portugal'));
UPDATE students SET country = 'PR' WHERE country IS NOT NULL AND country <> 'PR' AND (lower(trim(country)) IN ('pr', 'puerto rico', 'porto rico') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('pr', 'puertorico', 'portorico'));
UPDATE students SET country = 'QA' WHERE country IS NOT NULL AND country <> 'QA' AND (lower(trim(country)) IN ('qa', 'qatar', 'catar') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('qa', 'qatar', 'catar'));
UPDATE students SET country = 'RO' WHERE country IS NOT NULL AND country <> 'RO' AND (lower(trim(country)) IN ('ro', 'romania', 'rumanía', 'roumanie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ro', 'romania', 'rumania', 'roumanie'));
UPDATE students SET country = 'RU' WHERE country IS NOT NULL AND country <> 'RU' AND (lower(trim(country)) IN ('ru', 'russia', 'rusia', 'russie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ru', 'russia', 'rusia', 'russie'));
UPDATE students SET country = 'RW' WHERE country IS NOT NULL AND country <> 'RW' AND (lower(trim(country)) IN ('rw', 'rwanda', 'ruanda') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('rw', 'rwanda', 'ruanda'));
UPDATE students SET country = 'KN' WHERE country IS NOT NULL AND country <> 'KN' AND (lower(trim(country)) IN ('kn', 'st. kitts & nevis', 'san cristóbal y nieves', 'saint-christophe-et-niévès') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('kn', 'stkittsnevis', 'sancristobalynieves', 'saintchristopheetnieves'));
UPDATE students SET country = 'LC' WHERE country IS NOT NULL AND country <> 'LC' AND (lower(trim(country)) IN ('lc', 'st. lucia', 'santa lucía', 'sainte-lucie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('lc', 'stlucia', 'santalucia', 'saintelucie'));
UPDATE students SET country = 'VC' WHERE country IS NOT NULL AND country <> 'VC' AND (lower(trim(country)) IN ('vc', 'st. vincent & grenadines', 'san vicente y las granadinas', 'saint-vincent-et-les grenadines') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('vc', 'stvincentgrenadines', 'sanvicenteylasgranadinas', 'saintvincentetlesgrenadines'));
UPDATE students SET country = 'WS' WHERE country IS NOT NULL AND country <> 'WS' AND (lower(trim(country)) IN ('ws', 'samoa') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ws', 'samoa'));
UPDATE students SET country = 'SM' WHERE country IS NOT NULL AND country <> 'SM' AND (lower(trim(country)) IN ('sm', 'san marino', 'saint-marin') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sm', 'sanmarino', 'saintmarin'));
UPDATE students SET country = 'ST' WHERE country IS NOT NULL AND country <> 'ST' AND (lower(trim(country)) IN ('st', 'são tomé & príncipe', 'santo tomé y príncipe', 'sao tomé-et-principe') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('st', 'saotomeprincipe', 'santotomeyprincipe', 'saotomeetprincipe'));
UPDATE students SET country = 'SA' WHERE country IS NOT NULL AND country <> 'SA' AND (lower(trim(country)) IN ('sa', 'saudi arabia', 'arabia saudí', 'arabie saoudite') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sa', 'saudiarabia', 'arabiasaudi', 'arabiesaoudite'));
UPDATE students SET country = 'SN' WHERE country IS NOT NULL AND country <> 'SN' AND (lower(trim(country)) IN ('sn', 'senegal', 'sénégal') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sn', 'senegal'));
UPDATE students SET country = 'RS' WHERE country IS NOT NULL AND country <> 'RS' AND (lower(trim(country)) IN ('rs', 'serbia', 'serbie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('rs', 'serbia', 'serbie'));
UPDATE students SET country = 'SC' WHERE country IS NOT NULL AND country <> 'SC' AND (lower(trim(country)) IN ('sc', 'seychelles') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sc', 'seychelles'));
UPDATE students SET country = 'SL' WHERE country IS NOT NULL AND country <> 'SL' AND (lower(trim(country)) IN ('sl', 'sierra leone', 'sierra leona') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sl', 'sierraleone', 'sierraleona'));
UPDATE students SET country = 'SG' WHERE country IS NOT NULL AND country <> 'SG' AND (lower(trim(country)) IN ('sg', 'singapore', 'singapur', 'singapour') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sg', 'singapore', 'singapur', 'singapour'));
UPDATE students SET country = 'SK' WHERE country IS NOT NULL AND country <> 'SK' AND (lower(trim(country)) IN ('sk', 'slovakia', 'eslovaquia', 'slovaquie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sk', 'slovakia', 'eslovaquia', 'slovaquie'));
UPDATE students SET country = 'SI' WHERE country IS NOT NULL AND country <> 'SI' AND (lower(trim(country)) IN ('si', 'slovenia', 'eslovenia', 'slovénie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('si', 'slovenia', 'eslovenia', 'slovenie'));
UPDATE students SET country = 'SB' WHERE country IS NOT NULL AND country <> 'SB' AND (lower(trim(country)) IN ('sb', 'solomon islands', 'islas salomón', 'îles salomon') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sb', 'solomonislands', 'islassalomon', 'ilessalomon'));
UPDATE students SET country = 'SO' WHERE country IS NOT NULL AND country <> 'SO' AND (lower(trim(country)) IN ('so', 'somalia', 'somalie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('so', 'somalia', 'somalie'));
UPDATE students SET country = 'ZA' WHERE country IS NOT NULL AND country <> 'ZA' AND (lower(trim(country)) IN ('za', 'south africa', 'sudáfrica', 'afrique du sud') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('za', 'southafrica', 'sudafrica', 'afriquedusud'));
UPDATE students SET country = 'SS' WHERE country IS NOT NULL AND country <> 'SS' AND (lower(trim(country)) IN ('ss', 'south sudan', 'sudán del sur', 'soudan du sud') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ss', 'southsudan', 'sudandelsur', 'soudandusud'));
UPDATE students SET country = 'ES' WHERE country IS NOT NULL AND country <> 'ES' AND (lower(trim(country)) IN ('es', 'spain', 'españa', 'espagne') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('es', 'spain', 'espana', 'espagne'));
UPDATE students SET country = 'LK' WHERE country IS NOT NULL AND country <> 'LK' AND (lower(trim(country)) IN ('lk', 'sri lanka') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('lk', 'srilanka'));
UPDATE students SET country = 'SD' WHERE country IS NOT NULL AND country <> 'SD' AND (lower(trim(country)) IN ('sd', 'sudan', 'sudán', 'soudan') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sd', 'sudan', 'soudan'));
UPDATE students SET country = 'SR' WHERE country IS NOT NULL AND country <> 'SR' AND (lower(trim(country)) IN ('sr', 'suriname', 'surinam') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sr', 'suriname', 'surinam'));
UPDATE students SET country = 'SE' WHERE country IS NOT NULL AND country <> 'SE' AND (lower(trim(country)) IN ('se', 'sweden', 'suecia', 'suède') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('se', 'sweden', 'suecia', 'suede'));
UPDATE students SET country = 'CH' WHERE country IS NOT NULL AND country <> 'CH' AND (lower(trim(country)) IN ('ch', 'switzerland', 'suiza', 'suisse') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ch', 'switzerland', 'suiza', 'suisse'));
UPDATE students SET country = 'SY' WHERE country IS NOT NULL AND country <> 'SY' AND (lower(trim(country)) IN ('sy', 'syria', 'siria', 'syrie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('sy', 'syria', 'siria', 'syrie'));
UPDATE students SET country = 'TW' WHERE country IS NOT NULL AND country <> 'TW' AND (lower(trim(country)) IN ('tw', 'taiwan', 'taiwán', 'taïwan') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('tw', 'taiwan'));
UPDATE students SET country = 'TJ' WHERE country IS NOT NULL AND country <> 'TJ' AND (lower(trim(country)) IN ('tj', 'tajikistan', 'tayikistán', 'tadjikistan') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('tj', 'tajikistan', 'tayikistan', 'tadjikistan'));
UPDATE students SET country = 'TZ' WHERE country IS NOT NULL AND country <> 'TZ' AND (lower(trim(country)) IN ('tz', 'tanzania', 'tanzanie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('tz', 'tanzania', 'tanzanie'));
UPDATE students SET country = 'TH' WHERE country IS NOT NULL AND country <> 'TH' AND (lower(trim(country)) IN ('th', 'thailand', 'tailandia', 'thaïlande') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('th', 'thailand', 'tailandia', 'thailande'));
UPDATE students SET country = 'TL' WHERE country IS NOT NULL AND country <> 'TL' AND (lower(trim(country)) IN ('tl', 'timor-leste', 'timor oriental') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('tl', 'timorleste', 'timororiental'));
UPDATE students SET country = 'TG' WHERE country IS NOT NULL AND country <> 'TG' AND (lower(trim(country)) IN ('tg', 'togo') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('tg', 'togo'));
UPDATE students SET country = 'TO' WHERE country IS NOT NULL AND country <> 'TO' AND (lower(trim(country)) IN ('to', 'tonga') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('to', 'tonga'));
UPDATE students SET country = 'TT' WHERE country IS NOT NULL AND country <> 'TT' AND (lower(trim(country)) IN ('tt', 'trinidad & tobago', 'trinidad y tobago', 'trinité-et-tobago') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('tt', 'trinidadtobago', 'trinidadytobago', 'triniteettobago'));
UPDATE students SET country = 'TN' WHERE country IS NOT NULL AND country <> 'TN' AND (lower(trim(country)) IN ('tn', 'tunisia', 'túnez', 'tunisie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('tn', 'tunisia', 'tunez', 'tunisie'));
UPDATE students SET country = 'TR' WHERE country IS NOT NULL AND country <> 'TR' AND (lower(trim(country)) IN ('tr', 'türkiye', 'turquía', 'turquie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('tr', 'turkiye', 'turquia', 'turquie'));
UPDATE students SET country = 'TM' WHERE country IS NOT NULL AND country <> 'TM' AND (lower(trim(country)) IN ('tm', 'turkmenistan', 'turkmenistán', 'turkménistan') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('tm', 'turkmenistan'));
UPDATE students SET country = 'TV' WHERE country IS NOT NULL AND country <> 'TV' AND (lower(trim(country)) IN ('tv', 'tuvalu') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('tv', 'tuvalu'));
UPDATE students SET country = 'UG' WHERE country IS NOT NULL AND country <> 'UG' AND (lower(trim(country)) IN ('ug', 'uganda', 'ouganda') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ug', 'uganda', 'ouganda'));
UPDATE students SET country = 'UA' WHERE country IS NOT NULL AND country <> 'UA' AND (lower(trim(country)) IN ('ua', 'ukraine', 'ucrania') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ua', 'ukraine', 'ucrania'));
UPDATE students SET country = 'AE' WHERE country IS NOT NULL AND country <> 'AE' AND (lower(trim(country)) IN ('ae', 'united arab emirates', 'emiratos árabes unidos', 'émirats arabes unis', 'uae', 'u.a.e.', 'eau') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ae', 'unitedarabemirates', 'emiratosarabesunidos', 'emiratsarabesunis', 'uae', 'eau'));
UPDATE students SET country = 'GB' WHERE country IS NOT NULL AND country <> 'GB' AND (lower(trim(country)) IN ('gb', 'united kingdom', 'reino unido', 'royaume-uni', 'uk', 'u.k.', 'great britain', 'britain', 'england', 'inglaterra', 'gran bretaña', 'gran bretana') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('gb', 'unitedkingdom', 'reinounido', 'royaumeuni', 'uk', 'greatbritain', 'britain', 'england', 'inglaterra', 'granbretana'));
UPDATE students SET country = 'US' WHERE country IS NOT NULL AND country <> 'US' AND (lower(trim(country)) IN ('us', 'united states', 'estados unidos', 'états-unis', 'usa', 'u.s.a.', 'u.s.', 'eeuu', 'ee.uu.', 'ee. uu.', 'united states of america', 'estados unidos de america', 'estados unidos de américa', 'états-unis d’amérique', 'etats-unis d''amerique') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('us', 'unitedstates', 'estadosunidos', 'etatsunis', 'usa', 'eeuu', 'unitedstatesofamerica', 'estadosunidosdeamerica', 'etatsunisdamerique'));
UPDATE students SET country = 'UY' WHERE country IS NOT NULL AND country <> 'UY' AND (lower(trim(country)) IN ('uy', 'uruguay') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('uy', 'uruguay'));
UPDATE students SET country = 'UZ' WHERE country IS NOT NULL AND country <> 'UZ' AND (lower(trim(country)) IN ('uz', 'uzbekistan', 'uzbekistán', 'ouzbékistan') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('uz', 'uzbekistan', 'ouzbekistan'));
UPDATE students SET country = 'VU' WHERE country IS NOT NULL AND country <> 'VU' AND (lower(trim(country)) IN ('vu', 'vanuatu') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('vu', 'vanuatu'));
UPDATE students SET country = 'VA' WHERE country IS NOT NULL AND country <> 'VA' AND (lower(trim(country)) IN ('va', 'vatican city', 'ciudad del vaticano', 'état de la cité du vatican') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('va', 'vaticancity', 'ciudaddelvaticano', 'etatdelaciteduvatican'));
UPDATE students SET country = 'VE' WHERE country IS NOT NULL AND country <> 'VE' AND (lower(trim(country)) IN ('ve', 'venezuela') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ve', 'venezuela'));
UPDATE students SET country = 'VN' WHERE country IS NOT NULL AND country <> 'VN' AND (lower(trim(country)) IN ('vn', 'vietnam', 'viêt nam') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('vn', 'vietnam'));
UPDATE students SET country = 'YE' WHERE country IS NOT NULL AND country <> 'YE' AND (lower(trim(country)) IN ('ye', 'yemen', 'yémen') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ye', 'yemen'));
UPDATE students SET country = 'ZM' WHERE country IS NOT NULL AND country <> 'ZM' AND (lower(trim(country)) IN ('zm', 'zambia', 'zambie') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('zm', 'zambia', 'zambie'));
UPDATE students SET country = 'ZW' WHERE country IS NOT NULL AND country <> 'ZW' AND (lower(trim(country)) IN ('zw', 'zimbabwe', 'zimbabue') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('zw', 'zimbabwe', 'zimbabue'));
UPDATE students SET country = 'OT' WHERE country IS NOT NULL AND country <> 'OT' AND (lower(trim(country)) IN ('ot', 'other', 'otro', 'autre', 'prefer not to say', 'prefiero no decir') OR replace(replace(replace(replace(lower(trim(country)), ' ', ''), '.', ''), '-', ''), '''', '') IN ('ot', 'other', 'otro', 'autre', 'prefernottosay', 'prefieronodecir'));

-- Coordinator-led paper study (docs/offline-coordinator.md; Wayne Cook, 20 Oct 2026).
--
-- A study group is a church or community that studies together, often on
-- paper, with one coordinator who has a sign-in. Each learner in the group
-- is an ordinary student record with their own CTS code; the group only
-- says who may enter their paper answer sheets.
--
-- Safe to run more than once (IF NOT EXISTS). Adds tables only: no existing
-- row or column changes. This file contains no student.

-- One group per coordinator email. `course` is the course slug the group's
-- coordinator may enter sheets for (worker/catalog.json), 'ots' at first.
CREATE TABLE IF NOT EXISTS study_groups (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  name              TEXT NOT NULL,
  country           TEXT,
  coordinator_email TEXT NOT NULL UNIQUE,   -- stored lower-case
  course            TEXT NOT NULL DEFAULT 'ots',
  created_at        TEXT NOT NULL,
  created_by        TEXT NOT NULL,          -- the staff member who made it
  closed_at         TEXT
);

-- A learner belongs to at most one group. `id` is what the coordinator's page
-- uses in its links, so a student code never appears in a URL.
CREATE TABLE IF NOT EXISTS study_group_members (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id    INTEGER NOT NULL REFERENCES study_groups(id),
  student_id  TEXT NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
  enrolled_at TEXT NOT NULL,
  enrolled_by TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS study_group_members_group ON study_group_members(group_id);

-- A paper answer sheet the coordinator typed in. The attempt it became is an
-- ordinary row in `attempts`, graded by the same code as an online one; this
-- row only records that it came from paper, who entered it, and the letters.
CREATE TABLE IF NOT EXISTS paper_sheets (
  attempt_id TEXT PRIMARY KEY,
  group_id   INTEGER NOT NULL,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  scope      TEXT NOT NULL,
  letters    TEXT NOT NULL,
  entered_by TEXT NOT NULL,
  entered_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS paper_sheets_student ON paper_sheets(student_id);

-- The coordinator's statement that the learner did the paper exam as their
-- own work (docs/offline-coordinator.md). Stored with the sheet. Credit is
-- refused until the person entering the sheet confirms it.
--
-- Adds one column. Safe to run once. This file contains no student.

ALTER TABLE paper_sheets ADD COLUMN attestation TEXT;

-- Ministry papers (Dr. Cook, 2 Nov 2026): a master's student pastes a paper
-- (and, for a sermon, its exegetical notes) into the course's paper page
-- (/CTS<Course>Paper.html); the AI scores it against the rubric on the
-- course's master's page (worker/grading/paper.js). 80 of 100 meets the
-- standard; below that the student revises and submits a new version.
-- One row per submitted version. A pass also writes textbook_results under the
-- paper's slug (worker/assignments.js). Delete My Record removes these rows.
--
-- status: pending (waiting for the model; the 15-minute cron retries it,
-- next_try_at) | passed | revise | unavailable (the model could not grade it
-- after the tries allowed; the student may submit again).
--
-- New table only. Safe to run once. This file contains no student.
CREATE TABLE IF NOT EXISTS assignments (
  id             TEXT PRIMARY KEY,
  student_id     TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  slug           TEXT NOT NULL,
  version        INTEGER NOT NULL,
  format         TEXT NOT NULL CHECK (format IN ('study', 'sermon', 'plan')),
  topic          TEXT NOT NULL,
  lang           TEXT NOT NULL,
  body_text      TEXT NOT NULL CHECK (length(body_text) <= 25000),
  notes_text     TEXT CHECK (notes_text IS NULL OR length(notes_text) <= 12000),
  word_count     INTEGER NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending',
  scores_json    TEXT,
  total          INTEGER,
  feedback       TEXT,
  record_json    TEXT,
  model          TEXT,
  prompt_version TEXT,
  tries          INTEGER NOT NULL DEFAULT 0,
  next_try_at    TEXT,
  last_error     TEXT,
  submitted_at   TEXT NOT NULL,
  graded_at      TEXT,
  UNIQUE (student_id, slug, version)
);
CREATE INDEX IF NOT EXISTS assignments_student ON assignments(student_id, slug);
CREATE INDEX IF NOT EXISTS assignments_pending ON assignments(status, next_try_at);

-- Honors reading attestations (Dr. Cook, 9 Nov 2026): kept on the record as
-- well as in the browser, so "with honors" survives a new device or browser.
-- One row per course; the first attestation stands. Purely additive.
-- Rollback: DROP TABLE honors_readings; (the browser copies are untouched).
CREATE TABLE IF NOT EXISTS honors_readings (
  student_id  TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course      TEXT NOT NULL,             -- the cts_honors_v1:<course> key's course code
  data        TEXT NOT NULL,             -- the browser's attestation, as stored (name, date, works)
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (student_id, course)
);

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

-- Whether the student holds a bachelor's degree (Dr. Cook, 5 Dec 2026): asked,
-- not required, at registration, so CTS learns how many master's students
-- have one before deciding anything. 'yes' | 'no' | NULL (not answered).
-- No document is collected. Rollback: leave the column (nothing else reads it).
ALTER TABLE students ADD COLUMN bachelor TEXT;


 INSERT INTO students (id,name,email,track,created_at,updated_at) VALUES
 ('CTS-TEST-0000-0011','Synthetic Older Master','older-master@example.test','mdiv','2001-01-01T00:00:00Z','2001-01-01T00:00:00Z'),
 ('CTS-TEST-0000-0012','Synthetic Older Certificate','older-cert@example.test','mdiv','2001-01-01T00:00:00Z','2001-01-01T00:00:00Z');
 INSERT INTO course_completions(student_id,code,track,completed_at) VALUES
 ('CTS-TEST-0000-0011','CTSOTS','mdiv','2001-01-01T00:00:00Z'),
 ('CTS-TEST-0000-0012','CTSOTS','cert','2001-01-01T00:00:00Z');
 