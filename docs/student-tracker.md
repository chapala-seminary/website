# The student tracker, and notes to students who go quiet

_28 Sept 2026. Wayne's request of 27 Sept: track each student's courses,
program, location, progress and last activity, and when a student goes about
three weeks without progress, send a short, personal note of encouragement
that also asks whether something on the site got in their way._

The seminary does not need a separate database for this. The site already
keeps one (`docs/student-records.md`): every registered student, every unit
passed, every course completed, every certificate, every notice the seminary
was sent. What this adds is a way to **read** it and the notes themselves.

Nothing below reaches a real student until the live site is the new one
(`docs/cutover.md`). Before then, the only records are beta testers'.

## What Wayne gets

**The roster**, at `/staff/students`, for signed-in staff only: one row per
student with name, email, whether that email is confirmed, country, language, program, progress toward the
program (for example `9/12`), foundation courses (`5/7`), courses completed,
completion notices received, units passed, the last unit and when, days since
progress, status (`active`, `quiet`, `not started`, `new`), the last note sent,
whether notes are on, when they registered and how they found the seminary.
Tabs show only the quiet students, or only those who have not started. A
**stop / resume** button on each row turns notes off or on for that student.
A fold-out above the table counts how students found the seminary (AI
assistant, web search, pastor or friend, church or study group, social media,
other, not answered), overall and for the United States against everywhere
else; `/staff/heard.json` is the same for a program.

- `/staff/students.csv` is the same table for a spreadsheet, or for the CTS
  Student Tracker to read instead of the inbox.
- `/staff/students.json` is the same again, for a program.
- `/staff/notes` shows who the next daily run would write to, and the notes
  themselves in English and Spanish, exactly as a student would get them.

No student code appears on any of these. The code is the key to a student's
whole record.

The roster states how many students have confirmed their email. That count is
the number who opened the link or entered the six-digit code. An address
without that step is unconfirmed. Country is shown as an ISO code, so USA,
EEUU, and Estados Unidos count as one country. To store those codes on the
rows already in the database, apply `migrations/0016_country_codes.sql` on
beta and then on production. It is safe to run again, and it leaves an
unrecognized value unchanged.

Wrangler reads that file from the checkout you are standing in. Until the
registration pull request is merged, a checkout of `beta` or `main` does not
have it. Fetch it first, then run beta:

```
git fetch origin cursor/registration-email-country-0f18
git show origin/cursor/registration-email-country-0f18:migrations/0016_country_codes.sql > /tmp/0016_country_codes.sql
npx wrangler d1 execute chapala-students-beta --remote --env beta --file /tmp/0016_country_codes.sql
```

Production is a separate step, after beta looks right:

```
npx wrangler d1 execute chapala-students --remote --file /tmp/0016_country_codes.sql
```

**Notes to students**, sent by the site once a day at 15:00 UTC (9:00 in
Mexico City), signed by Wayne, from `certificates@chapalaseminary.org`. A
student's reply goes to `info@chapalaseminary.org`.

| note | who gets it | how often |
|---|---|---|
| "How is your study going?" | no unit passed and no course completed for 21 days, program not finished | once per quiet spell: not again until they have made progress and gone quiet again |
| "Getting started" | registered at least 7 days ago, no unit passed | once |

Each note is written in the language the student reads the site in, or in both
(English first) when that is not known. The "quiet" note names the course and
unit they stopped at and links to the next unit. Both ask the student to reply
if something on the site got in their way.

Nobody is written to who has no email, who asked not to be, whose program is
finished, or who is the placeholder account that tester mode creates. At most
40 notes go out in a day, which keeps the whole site under the email service's
free limit of 100 a day.

Every note ends with a link to stop them. The link opens a page with a button,
and only the button stops the notes, because mail scanners open links on their
own. The privacy page (`CTSPrivacy.html`) tells students about the notes.

**A weekly summary**, emailed to `info@chapalaseminary.org` on Mondays, lists:

- the notes sent that week;
- students still quiet six weeks after a note, who may be worth a personal word;
- new students;
- courses completed;
- any notice that failed to send.

## What "last progress" means

It is the last unit passed or course completed. Opening the site without
passing anything does not count: the question is whether a student is moving
forward.

At the cutover, each returning student's history from the old site arrives on
their first visit to the new one, dated that day. So for returning students
the three-week clock starts at the cutover, not at the work they did before.

Each returning student's history arrives as **one** completion notice listing
all of it ("CTS completions: 22 courses — …"), not one email per course.

## Setting up the sign-in (once, by Robert)

**Done 29 Sept 2026.** The team domain is
`chapalatheological.cloudflareaccess.com`. One Access application covers
`chapalaseminary.org/staff` and `beta.chapalaseminary.org/staff`, and lets in
the addresses named in its "Email" policy. `ACCESS_TEAM` and `ACCESS_AUD` are
in `wrangler.jsonc` for both environments. To let someone else in, add their
address to that policy; nothing in the code changes. The steps below are kept
for reference.

The staff pages stay closed ("not set up on this site yet") until Cloudflare
Access is configured. Access is Cloudflare's login gate. It is free for up to
50 people. The people it lets in sign in with a one-time code emailed to them,
with no password to keep. The steps below use the dashboard's labels as of
September 2026, which may have moved.

1. Cloudflare dashboard, **Chapala account** → **Zero Trust**. The first time,
   it asks for a **team name** (for example `chapala`) and a plan; choose the
   free plan. The team name is `ACCESS_TEAM`.
2. **Access → Applications → Add an application → Self-hosted.**
   - Application domain: `chapalaseminary.org`, path `staff`. Add a second
     domain, `beta.chapalaseminary.org`, path `staff`.
   - Policy: **Allow**, include **Emails**: Robert's and Wayne's addresses.
   - Login method: **One-time PIN**.
3. Open the application's **Overview** and copy the **Application Audience
   (AUD) Tag**. That is `ACCESS_AUD`.
4. In `wrangler.jsonc`, add both values to `vars` for production and for beta:
   `"ACCESS_TEAM": "chapala", "ACCESS_AUD": "<the tag>"`.
5. `npm run deploy:beta`, then open `https://beta.chapalaseminary.org/staff/students`.
   Cloudflare asks for an email, sends a code, and shows the roster.

The Worker checks Access's signed token on every staff request: signature,
audience, team and expiry. It does not assume Access is in front of it, because
the Worker also answers at its `workers.dev` address, where the Access rule
does not apply. There, as everywhere, no valid token means no page.

## Switches

In `wrangler.jsonc` `vars`:

| var | production | beta |
|---|---|---|
| `OUTREACH_MODE` | `send` | `off`: nobody is written to; `/staff/notes` still shows who would be |
| `WELCOME_MODE` | `send`: one welcome note right after a student registers with an email address (`worker/outreach.js` `sendWelcome`; Wayne, 12 Nov 2026) | `off` |
| `OUTREACH_FROM` | `Wayne Cook at Chapala Theological Seminary <certificates@chapalaseminary.org>` | the same |
| `OUTREACH_REPLY_TO` | not set: falls back to `EMAIL_REPLY_TO` (`info@`) | the same |
| `SITE_ORIGIN` | `https://chapalaseminary.org` | `https://beta.chapalaseminary.org` |

To stop all notes at once, set `OUTREACH_MODE` and `WELCOME_MODE` to `off` and deploy. The
roster and the weekly summary keep working.

Two staff endpoints run the same code by hand. Both need the Access sign-in,
so a plain `curl` is refused:

- `POST /staff/notes/run`: today's notes, now.
- `POST /staff/digest`: the weekly summary as JSON; with `?send=1` it is also
  emailed.

## Comparing the two getting-started letters

From the release of 23 Dec 2026, half of the students who have not started get
the new letter ("One page to start with") and half the earlier one. The last
character of the student id decides (`letterGroup()` in `worker/outreach.js`),
so nothing extra is stored. Swahili and Tamil students all get the new letter
and are left out, as are records that another record was merged into: their
note may have been sent under the other id.

The query below only reads, and returns counts only. Put the UTC time the
letter went live on production in place of `2026-12-24T00:00:00Z`; notes sent
before it were all the earlier letter. The days run from the note, not from
registering, and a student counts only once 7 (or 30) full days have passed.

<!-- letter-comparison: test/start-letter.test.mjs runs this query -->
```sql
WITH noted AS (
  SELECT s.id, julianday(MIN(o.sent_at)) AS sent,
         CASE WHEN instr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', substr(s.id, -1)) % 2 = 1
              THEN 'new' ELSE 'earlier' END AS letter
  FROM outreach o JOIN students s ON s.id = o.student_id
  WHERE o.kind = 'not_started' AND o.status = 'sent' AND s.merged_into IS NULL
    AND COALESCE(s.lang, 'en') NOT IN ('sw', 'ta')
    AND NOT EXISTS (SELECT 1 FROM students m WHERE m.merged_into = s.id)
  GROUP BY s.id
  HAVING MIN(o.sent_at) >= '2026-12-24T00:00:00Z'
), timed AS (
  SELECT letter, julianday('now') - sent AS age,
         (SELECT MIN(julianday(u.completed_at)) - n.sent FROM unit_progress u
           WHERE u.student_id = n.id AND julianday(u.completed_at) >= n.sent) AS days
  FROM noted n
)
SELECT letter, COUNT(*) AS letters_sent,
       SUM(age >= 7) AS sent_7_days_ago, SUM(age >= 7 AND COALESCE(days <= 7, 0)) AS passed_within_7,
       SUM(age >= 30) AS sent_30_days_ago, SUM(age >= 30 AND COALESCE(days <= 30, 0)) AS passed_within_30
FROM timed GROUP BY letter ORDER BY letter;
```

Divide `passed_within_7` by `sent_7_days_ago`, and the same for 30. With a few
dozen students in each group, only a large difference means anything.

## Where it lives

| file | what |
|---|---|
| `migrations/0008_progress_counts.sql` | `degree_progress` counts only real completions (an empty record showed 1/25) |
| `migrations/0009_textbooks.sql` | `textbook_results`: the Master's textbook tests a student has passed; a master's completion of a textbook course waits for it (`docs/textbooks.md`) |
| `migrations/0007_levels.sql` | `degree_progress.assoc_done`: courses that count toward the Associate (Associate level or higher) |
| `migrations/0006_retention.sql` | `students.lang`, `students.contact_opt_out_at`, the `outreach` and `contact_tokens` tables, the `student_activity` view |
| `worker/staff.js` | the staff pages and the Access check |
| `worker/outreach.js` | who is written to, the notes, the weekly summary, the stop page, the daily run |
| `worker/notify.js` | completion notices, including the single notice for a returning student's history |
| `test/staff.test.mjs` | 78 assertions (listed under "What is tested") |

## Before the cutover

- Apply the migration to each database:
  `npx wrangler d1 migrations apply chapala-students-beta --env beta --remote`,
  and the same for `chapala-students`.
- Set up Access (above). Done 29 Sept.
- **Wayne reads the notes** at `/staff/notes` on beta. The wording is
  Claude's draft, signed with his name; he should change anything that does
  not sound like him. The text is in `worker/outreach.js`, `note()`.

## What is tested

`test/start-letter.test.mjs` checks the two getting-started letters, the
Swahili and Tamil notes, and the comparison query above.

`test/staff.test.mjs`, in the suite, runs against a real Worker and database
with the suite's own signing key standing in for Access's. That key's private
half is `test/fixtures/access-test-key.json`. It is accepted only by a Worker
whose `ACCESS_JWKS` holds the public half, and `tools/verify-worker-config.mjs`
refuses a deployed config that sets it. It checks:

- every staff page refuses no token, a forged token, another application's
  token, another team's token, an expired token and an altered token;
- the roster, CSV and JSON show a student's program, progress and notices, and
  never a student code;
- a CSV cell a spreadsheet would run as a formula is defused;
- who is written to, and when: nobody after 3 days; a note at three weeks, in
  the student's language, naming the course and linking to the next unit; a
  getting-started note in both languages; no note without an email, after the
  program is finished, or twice in one quiet spell; a new note after new
  progress and a new quiet spell;
- the stop link only acts from its button; stopped students are not written
  to; staff can stop and resume notes, but not from another site;
- deleting a record removes the notes and the stop link;
- the weekly summary and the notes page.

`test/run-tests.sh` also fires the scheduled event and checks that the daily
run completes.
