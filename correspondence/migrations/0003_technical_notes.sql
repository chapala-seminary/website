-- Technical-problem notes (issue #163, sprint #631 item 12, 23 Dec 2026).
-- For a case about something broken on the site, what the student's messages
-- say (course, unit, device, error), and a key that groups cases reporting
-- the same problem in the same place, so it is fixed once and every student
-- hears back. Staff notes only: nothing here is sent to anyone.
ALTER TABLE cases ADD COLUMN diagnosis_json TEXT;
ALTER TABLE cases ADD COLUMN tech_signature TEXT;
CREATE INDEX cases_tech_signature ON cases (tech_signature, status);
