#!/usr/bin/env bash
# Student-records tests: a real Worker, a real D1, a real browser.
#
# Nothing here is mocked. The API tests drive the same Pages Function the site
# will deploy, and the browser tests drive cts-sync.js in Chromium against it,
# because the question being asked -- does a student's progress survive moving
# to another device -- cannot be answered by a stub.
#
#   npm run build && test/run-tests.sh
#
# The two fixture pages are copied into dist/ for the run rather than shipped
# in public/, so a test harness can never reach the live site.
set -euo pipefail
cd "$(dirname "$0")/.."

PORT=${PORT:-8798}
STATE=.wrangler-local
CONFIG=test/wrangler.local.jsonc

node tools/private-units.mjs --check
node tools/private-singles.mjs
node test/reading-key-revisions.mjs
node --test test/reading-bank-key-plan.test.mjs test/reading-bank-transition.test.mjs test/reading-history.test.mjs test/reading-revision-languages.test.mjs
node --test test/cleanup-swahili-beta-probe.test.mjs
node --test test/legacy-reminder.test.mjs
# The one-time fairer-grading notice to master's students: selection, versions, 7 languages, once only.
node --test test/fair-grading-notice.test.mjs
node test/swahili-pentecostal-release.test.mjs --built
node test/tamil-pinned-release.test.mjs --built
node test/creole-pinned-release.test.mjs --built
node test/portuguese-pinned-release.test.mjs --built
node test/tamil-bible-pinned-release.test.mjs --built
node test/lalabs-languages-release.test.mjs
node --test test/private-language-coverage.test.mjs
node test/reading-bank-release.test.mjs --built
node test/discipline-restoration.mjs
node --test test/portuguese-services.test.mjs
node --test test/creole-services.test.mjs
node --test test/paper-email-language.test.mjs
# Ministry-paper pages in Swahili, Portuguese, Tamil and Creole: text, form strings and built pages.
node test/paper-languages.test.mjs --built
# Who must pass the paper and from when: the page's words against the catalog date and the server's rule.
node test/paper-required.test.mjs --built
node test/portuguese-pdf.test.mjs
node test/portuguese-certificate-panel.test.mjs
node test/certificate-hold-message.test.mjs
node test/portuguese-email-confirm.test.mjs
node --test test/release-governance.test.mjs
# The correspondence console (correspondence/, issue #163): its own Worker
# and database; these run on Node's SQLite with no server.
node --test correspondence/test/*.test.mjs
# Faculty-review World Library catalog; counts, URLs, filters, accessibility.
node --test test/world-library-v1.test.mjs
node --test test/ethics-unit-links.test.mjs
# No "[CHECK ...]", TBD or other note to the writer on any published page.
node test/no-writer-notes.test.mjs --built
node --test test/static-exam-languages.test.mjs
# Course certificates in Portuguese, Swahili, Tamil and Creole: no English unit names, citation or verse.
node --test test/certificate-languages.test.mjs
# The name on a certificate is read from the student record and never replaces it.
node --test test/certificate-name.test.mjs
node --test test/single-private-models.test.mjs
# The four single-page courses: questions here, grading data in assessment-keys/singles.
node --test test/private-singles.test.mjs
node --test test/track-sync-ack.test.mjs
# Legacy Associate goals must reach the server on an ordinary sync poll.
node --test test/track-adopt-poll.test.mjs
node --test test/degree-count-dedupe.test.mjs
# Higher-level re-assessment of units already passed at a lower level (#351).
node --test test/level-gate.test.mjs
node test/eight-optional.test.mjs
node test/grading-mode.test.mjs
# Synthetic end-to-end submit choreography: receipts, chunked grading and safe retry.
node --test test/cts-written-submission.test.mjs
node --test test/assessment-keys.test.mjs
# Portuguese inventory counts and redaction of private audit diagnostics.
node --test test/portuguese-coverage.test.mjs test/portuguese-private-coverage.test.mjs test/course-language-fields.test.mjs
# What every course has in all seven languages: a new gap fails, a listed one needs a reason.
node --test test/language-coverage.test.mjs
# English paragraphs in a row, then the Spanish ones: paired in order; unit names on the landing pages.
node --test test/spanish-runs.test.mjs
# The final synthesis exams: public prompts only, private keys joined, no key on a page (2 Nov 2026).
node --test test/finals-keys.test.mjs
node test/countries.test.mjs
node test/reference-fixture.test.mjs
node test/catalog-landing.test.mjs
node --test test/ot-survey-offline-books.test.mjs
node --test test/donation.test.mjs
node test/review-assets.test.mjs
node --test test/exam-review-refresh-missing.test.mjs
node test/single-completion.test.mjs
node test/single-record-track.test.mjs
# the welcome note on registering (worker/outreach.js sendWelcome; Wayne, 12 Nov 2026)
node test/welcome-email.test.mjs
# the two getting-started letters, the Swahili and Tamil notes, the comparison query (23 Dec 2026)
node --test test/start-letter.test.mjs
# Emails are limited, registrations are not; the student code travels in a header.
node --test test/email-limits.test.mjs
# The grading rules with no server: the fill-in text rules against the browser
# engine's own functions, copied questions, the pass rules per track, which
# text is held for a person, what the model's reply must satisfy.
node test/grading-unit.test.mjs
node test/regrade.test.mjs
node --test test/regrade-db.test.mjs
node --test test/pledge-exam-opening.test.mjs
node --test test/grading-feedback.test.mjs
# The master's "too soon to submit" notice names the time submit opens (#620).
node --test test/too-soon-notice.test.mjs
node test/finished-test-records.test.mjs
node --test test/paste-check-note.test.mjs
# Where new students stop: after registering, after the last multiple choice, and on coming back.
node --test test/retention-small-fixes.test.mjs
# First pages a student meets: placeholders, raw markup, language notices, required tests, Bible texts.
node --test test/student-page-polish.test.mjs
node test/single-page-readings.test.mjs
node test/elective-french-room-parity.test.mjs
node --test test/elective-reading-manifest-integrity.test.mjs
node tools/verify-staged-readings.mjs
node tools/verify-rubrics.mjs
node test/eval-grader.test.mjs

# A fresh database every run. The suite used to keep whatever the last run
# left behind, which is fine until something in the schema counts -- the
# moment failed lookups were being throttled, run two inherited run one's
# failures and the API tests failed in a way that had nothing to do with the
# change being tested.
rm -rf "$STATE"
mkdir -p "$STATE"
[ -d dist ] || { echo "run 'npm run build' first"; exit 2; }
# AI grading (docs/ai-grading.md). dist/ is the live build: it must carry no
# answer key. The browser tests written for the engine as it was -- the page
# holds the keys and grades -- run against a shadow-mode build (dist-shadow/,
# served by test/shadow-server.mjs beside the Worker), where that engine still
# is. SKIP_SHADOW_BUILD=1 reuses an existing dist-shadow/.
node tools/verify-no-keys.mjs dist
# The course only JTS students take: hidden, English only, counted once; Systematic Theology II unchanged.
node --test test/jts-only-course.test.mjs
# Until the JTS agreement is signed, the live site sends no JTS wording (worker/jts-gate.js).
node test/jts-public-text.test.mjs
# Private reading banks (docs/reading-rooms.md): a throwaway bank in temporary
# folders, then the built test pages of any private bank installed.
node test/private-readings.test.mjs dist
if [ -z "${SKIP_SHADOW_BUILD:-}" ] || [ ! -d dist-shadow ]; then
  # the shadow build rewrites .astro/language-base, which the prose and render
  # checks read as the live build's: put it back
  rm -rf "$STATE/language-base-live"; cp -R .astro/language-base "$STATE/language-base-live"
  npm run build:shadow >/dev/null
  rm -rf .astro/language-base; mv "$STATE/language-base-live" .astro/language-base
fi
node tools/verify-no-keys.mjs --expect-keys dist-shadow
SHADOW_PORT=$((PORT + 1))
# Copied in for the run and removed again on the way out: a fixture page left
# behind in dist/ would be uploaded with the next deploy. The reference index
# is the hand-written front page as it stood before the catalog was generated,
# taken straight from git so the check works in a fresh clone.
cp test/fixtures/synctest.html test/fixtures/syncdown.html dist/
# The gating check compares against the hand-written front page as it stood
# before the catalog was generated. It lives in git rather than in the tree, so
# a tarball export or a shallow clone without that commit has no reference --
# in which case that one check is skipped, loudly, instead of aborting the run.
# verify-gating.mjs loads it over HTTP, so it has to be in dist/;
# verify-catalog.mjs reads the temporary copy in $STATE. Both, or neither.
# The tracked root _reference-index.html is never written or removed.
# Written to a temporary file first. `git show ... > file` creates the file
# BEFORE git runs, so a checkout that cannot reach that commit used to leave a
# zero-byte reference behind -- and if a run was interrupted before its trap
# fired, the next one found that empty file, used it, and both gates reported
# themselves already broken. Size is checked, not just existence.
HAVE_REFERENCE=
if git show c257ea2:public/index.html > "$STATE/ref.html" 2>/dev/null \
   && [ -s "$STATE/ref.html" ]; then
  cp "$STATE/ref.html" dist/_reference-index.html
  HAVE_REFERENCE=1
fi
[ -n "$HAVE_REFERENCE" ] || rm -f dist/_reference-index.html
trap 'rm -f dist/synctest.html dist/syncdown.html dist/_reference-index.html' EXIT

# The local database is keyed by the database_id in $CONFIG, which is also the
# config `wrangler dev` runs from -- that is the only way the schema applied
# here and the schema the Worker sees are the same one.
# Every migration, in order -- not just the first one. Naming 0001 explicitly
# meant that the day a second migration was added, the suite ran against a
# schema the deployed database would not have, and the tests for whatever that
# migration added would fail in a way that looked like the feature was broken.
for m in migrations/*.sql; do
  npx wrangler d1 execute chapala-students --local --persist-to "$STATE" \
    --config "$CONFIG" --file "$m" >/dev/null
done

npx wrangler d1 execute chapala-students --local --persist-to "$STATE" \
  --config "$CONFIG" --file test/fixtures/legacy-no-email.sql >/dev/null

# Install counting triggers before serving requests: schema changes can reload
# workerd on Linux. Leave them in this disposable database for the whole run.
npx wrangler d1 execute chapala-students --local --persist-to "$STATE" \
  --config "$CONFIG" --file test/fixtures/sync-write-counts.sql >/dev/null

# The answer keys the pages no longer carry (docs/ai-grading.md, section 4):
# every graded question into grading_keys, as a deploy puts them.
node tools/sync-grading-keys.mjs --env local --state "$STATE"

# Nothing else may be on this port. A dev server left behind by an earlier run
# answers /api/health perfectly well while pointing at a database directory
# this run has just deleted -- so the suite comes up green on the parts that do
# not touch it and fails the rest for reasons that have nothing to do with the
# code. Two full runs were spent on exactly that. Fail here instead, and say
# what to do about it.
if curl -sf -m 3 "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
  echo "Something is already serving port $PORT -- almost certainly a dev server"
  echo "left behind by an earlier run. This suite would test that instead of its"
  echo "own build. Stop it first:"
  echo
  echo "  ps -eo pid,cmd | grep -E 'workerd|wrangler' | grep -v grep"
  echo
  exit 2
fi

# `wrangler dev`, not `pages dev`. The site is deployed as a Worker with
# static assets rather than as a Pages project, because Pages answers
# /CTSActsUnit3.html with a 308 to /CTSActsUnit3 and cannot be told not to --
# and all 801 pages here end in .html. tools/verify-worker-routing.mjs is the
# check that keeps it that way; worker/index.js says why at length.
npx wrangler dev --config "$CONFIG" --port "$PORT" --persist-to "$STATE" --test-scheduled \
  > "$STATE/dev.log" 2>&1 &
DEV=$!
node test/shadow-server.mjs "$SHADOW_PORT" "$PORT" dist-shadow > "$STATE/shadow.log" 2>&1 &
SHADOW_PID=$!
trap 'kill $DEV $SHADOW_PID 2>/dev/null || true; rm -f dist/synctest.html dist/syncdown.html dist/_reference-index.html' EXIT

for i in $(seq 1 60); do
  sleep 1
  curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null && break
  [ "$i" = 60 ] && { echo "the dev server never came up:"; tail -20 "$STATE/dev.log"; exit 1; }
done

# How every URL is answered. This is what the decision not to use Cloudflare
# Pages rests on: .html served rather than redirected, and "/" resolved to
# index.html by the Worker, since html_handling "none" stops doing it.
SHADOW="http://127.0.0.1:$SHADOW_PORT"
for i in $(seq 1 20); do curl -sf "$SHADOW/api/health" >/dev/null && break; sleep 0.5; done
node tools/verify-worker-routing.mjs "http://127.0.0.1:$PORT"

# And that the config the suite just tested still matches the one that gets
# deployed, on every field that changes how a request is answered.
node tools/verify-worker-config.mjs
node test/beta-probe.test.mjs
# outgoing email: Cloudflare first, Resend as the fallback (worker/email.js)
node tools/verify-email.mjs
node test/email-language.test.mjs
node tools/gen-worker-catalog.mjs --check
# The French on the certificate pages of the French courses (French review,
# 13 Oct 2026): written beside the Spanish, never edited by hand.
node tools/add-certificate-french.mjs --check
node tools/verify-legacy-table.mjs

# A staging host must not be indexable, and must not change the real site.
node tools/verify-staging.mjs "http://127.0.0.1:$PORT"

node tools/verify-sitemap.mjs dist
node tools/verify-seo.mjs dist
node tools/verify-seo-links.mjs dist
node tools/verify-seo-html.mjs dist
node tools/verify-seo-meta.mjs dist

# The Master's textbooks (Oct 2026): each belongs to a course that links to
# it, its test stands on a page apart from the book, every answer the bank
# accepts is one the grader marks right, and no staff-only answer file is
# published.
node tools/verify-textbooks.mjs dist
# 1 Peter: ten whole chapters in seven languages, linked from the book page; the five tested passages stand in them.
node tools/whole-chapter-books.mjs
node test/wayne-feedback.test.mjs --static
# French reading material (tools/french-readings.mjs): stored with
# provenance, every French and English key graded right on the French page,
# draft French pages marked, the English and Spanish pages unchanged.
node test/french-readings.test.mjs

# A course with two required tests -- its textbook and its five readings
# (9 Oct 2026, piloted on Pentecostalism) -- and the protection of master's
# completions the record held before a reading test was activated: the rule
# itself, case by case, without a server.
node test/required-tests.test.mjs
# Every course: ministry paper, textbook test and readings test, each with its bank and date (#631 item 3).
node --test test/masters-set-all-courses.test.mjs
node --test test/elective-masters-set.test.mjs
# A replaced textbook (Christian Education: Trumbull -> Jones): a pass on
# either test counts, in the Worker and in the browser.
node test/either-textbook.test.mjs
node test/unit-legacy.test.mjs
# The master's ministry paper as a course requirement (#318): none in force as
# shipped; once a pilot paper is dated, a master's course needs it, except a
# master's completion from before the date. Never the final (Dr. Cook, 12 Nov 2026).
node test/masters-assessments.test.mjs
# The course oral exam (Dr. Cook, 12 Dec 2026): practice for every track, required
# of master's completions from 1 Jan 2027, a pass made at any time counting.
node test/oral-required.test.mjs
# The World Religions Spanish readers (Oct 2026): each page is what its
# translation gives, and every Spanish answer of the revised bank is in its
# reading's reader -- for every reading, once the revised bank is in force.
node tools/wr-readers.mjs

# The reading rooms (Dr. Cook's Add-ons, Oct 2026): every room carries the
# public-domain shelf its data says and an honours attestation, written by
# tools/reading-rooms.mjs -- a room edited by hand drifts from the data.
node tools/reading-rooms.mjs --check
# The optional Greek/Hebrew labs must not change the five reading or honors requirements.
node test/la-language-labs.test.mjs
node test/exam-integrity.test.mjs

# The question bank: 451 units, 34,778 comparisons of stems, options and answer
# keys, in a form that does not care what file format the content lives in.
# The migration plan calls this "the gate for every step" -- and until now the
# suite did not run it, so "every step" meant "every step someone remembered".
node tools/content-baseline.mjs --check

# Source check, no browser needed: every control resolver in cts-engine.js
# takes exactly one id. Alias lists grow back one convenient addition at a
# time, and each addition looks reasonable on its own.
node tools/verify-one-name.mjs

# The other half of the same idea, for the stylesheet: one class per concept,
# checked in the built markup and in cts.css. An alias in either is a rule
# waiting to disagree with the pages it styles.
node tools/verify-one-class.mjs dist

# The lesson prose. content-baseline.mjs checks the questions -- 34,778
# comparisons -- and says nothing about the teaching itself, which is most of
# what the seminary actually wrote. This compares every recorded text block
# against the built page, so a change to the layout or the shell transform
# cannot drop a paragraph without naming it.
node tools/prose-baseline.mjs check .astro/language-base
node tools/verify-language-pages.mjs dist

# The converted courses. Their lessons are data now, so two things need saying
# that the prose baseline cannot say on its own: that the data still renders
# the page it replaced, element for element, and that automatic translation
# will not overwrite work a person did.
node tools/verify-question-counts.mjs dist
node tools/verify-lesson-source.mjs
node test/lesson-translation.mjs
node test/french-schema.mjs
node test/french-cms.mjs

# The editing interface. Sveltia writes back only the fields its config
# declares, so a field in the content and not in the config is deleted the next
# time a teacher saves that entry. This is the check that a generated config and
# the content it edits have not drifted apart.
node tools/verify-cms-config.mjs

# Can a teacher reach every word? Text left in a page template renders
# perfectly and cannot be edited, so nothing else would notice it.
node tools/verify-editable.mjs

# The partials -- markup that is the same on every page and now lives in one
# place. A template naming a partial that does not exist stops the build; this
# also catches the other two ways it rots quietly: a partial nothing names, and
# a course using the honours box with no reading room recorded for it.
node tools/verify-partials.mjs

API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/api.test.mjs
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/track-history.test.mjs
# A routine save from an old device cannot change the track; only a chosen change can (#298).
API_BASE="http://127.0.0.1:$PORT" node test/track-explicit-change.test.mjs
API_BASE="http://127.0.0.1:$PORT" node test/honors-on-record.test.mjs
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/legacy-sync-window.test.mjs
API_BASE="http://127.0.0.1:$PORT" SYNC_WRITE_STATE="$STATE" node test/sync-writes.test.mjs
API_BASE="http://127.0.0.1:$PORT" EMAIL_TEST_STATE="$STATE" node test/email-options.test.mjs
node test/email-failure-reason.test.mjs
API_BASE="http://127.0.0.1:$PORT" node test/student-language.test.mjs
API_BASE="http://127.0.0.1:$PORT" node test/registration-entry.test.mjs
API_BASE="http://127.0.0.1:$PORT" node test/beta-activation.test.mjs

# The same rule through the Worker: both tests on their own, the four student-
# record cases (a completion from before activation is written straight into
# this run's database), Certificate and Associate unchanged.
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/required-tests.api.mjs

# AI grading and server-written credit (docs/ai-grading.md): attempts, multiple
# choice, written answers graded by the fake model, track rules, lockouts, the
# pending queue run by the one-minute cron, appeals, the hourly cap, course
# completion, /api/sync in live mode, and the shadow trial. The old-rules suites
# above and below ask for the old /api/sync with x-test-grading-mode: shadow.
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/grading-api.test.mjs

# The answer-disclosure policy (Wayne, 18 Oct 2026): while an attempt is open,
# and after one that failed, right or wrong only -- no right option,
# explanation, answer wanted, model answer, teaching passage or AI feedback on
# a wrong answer, in any reply; a lost MC reply retried returns the stored
# choice; a pass opens the review (worker/grading/attempts.js disclosureOf).
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/answer-disclosure.test.mjs

# The faculty's grading pages (/staff/grading, worker/staff-grading.js):
# appeals that pass a unit, pending answers, blind calibration and its
# agreement figures, fill-in rulings and tools/apply-accepts.mjs, possible
# copying, usage, the Monday digest line, and what deleting a student removes.
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/staff-grading.test.mjs
# A completion's level is earned (attempts.js earnedLevel). After staff-grading,
# whose calibration sample is drawn from every AI-graded answer in the database.
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/earned-level.test.mjs
# The JTS Transfer Associate (2 Dec 2026): its own track and level, never over another.
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/jts-track.api.mjs
# ... and held off the live site: the server refuses it where JTS_TRACK is not "open".
API_BASE="http://127.0.0.1:$PORT" node test/jts-production-hold.api.mjs

# The student tracker: the staff roster behind Cloudflare Access, and the notes
# to students who have gone quiet (worker/staff.js, worker/outreach.js).
API_BASE="http://127.0.0.1:$PORT" node test/staff.test.mjs
# A failed note is retried; a sent note is not repeated (worker/outreach.js).
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/outreach-retry.test.mjs
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/welcome-email.api.mjs
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/confirm-invite.test.mjs
# Coordinator-led paper study: groups, enrollment without email, paper sheets (worker/coord.js).
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/coord.test.mjs
# Paper versions A-K graded by the coordinator: Certificate credit only, never evidence for
# a master's degree or JTS (worker/offline-papers.js; Dr. Cook, 26 Dec 2026).
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/offline-papers.test.mjs
# The final synthesis exam (fn:) and the ministry paper (/api/assignment), Dr. Cook, 2 Nov 2026:
# graded by the server alone, credited once, and required of no one. After the grading and
# calibration suites, so its AI-graded essays are not in their samples.
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/assessments.api.mjs
API_BASE="http://127.0.0.1:$PORT" STATE="$STATE" CONFIG="$CONFIG" node test/oral-exam.api.mjs

# Returning students from the old site (Dr. Cook's review, 29 Sept 2026):
# three browsers as the old site left them, each opening the new site -- the
# whole record arrives at the right level, once, with one notice.
API_BASE="http://127.0.0.1:$PORT" node test/migration.test.mjs

# The view the student tracker reads (migrations/0003_tracker.sql) must be
# there and must answer -- a migration that broke it would fail no API test.
npx wrangler d1 execute chapala-students --local --persist-to "$STATE" --config "$CONFIG" \
  --command "SELECT student_id, courses_done, foundation_done, assoc_done, masters_done, mdiv_core_done FROM degree_progress LIMIT 1" >/dev/null \
  && echo "PASS — the degree_progress view answers." \
  || { echo "FAIL — the degree_progress view is missing or broken"; exit 1; }

# The daily run itself -- the scheduled event Cloudflare fires -- completes
# without an error (the notes it would send are tested above, through the
# staff endpoint that runs the same code).
curl -sf "http://127.0.0.1:$PORT/__scheduled?cron=0+15+*+*+*" >/dev/null && sleep 2 \
  && ! grep -q "outreach error\|digest error" "$STATE/dev.log" \
  && grep -q '^outreach {' "$STATE/dev.log" \
  && echo "PASS — the daily run for the notes to students completes." \
  || { echo "FAIL — the daily scheduled run failed:"; grep -E "outreach|digest" "$STATE/dev.log" | tail -5; exit 1; }

# ...and the one-minute run of the grading queue completes without an error.
curl -sf "http://127.0.0.1:$PORT/__scheduled?cron=*+*+*+*+*" >/dev/null && sleep 2 \
  && ! grep -q "grading queue error" "$STATE/dev.log" \
  && grep -q '^grading queue {' "$STATE/dev.log" \
  && echo "PASS — the one-minute grading queue run completes." \
  || { echo "FAIL — the grading queue run failed:"; grep -E "grading queue" "$STATE/dev.log" | tail -5; exit 1; }

# Some environments (the sandboxed Linux VM the desktop app runs commands in,
# for one) have node and wrangler but not the shared libraries Chromium needs.
# A skip is reported loudly and names what went unverified: a quiet skip is how
# a suite ends up proving nothing.
if node -e "const p=require('playwright');const o=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{};p.chromium.launch(o).then(b=>b.close()).catch(()=>process.exit(1))" 2>/dev/null; then
  # The live-mode browser (docs/ai-grading.md) against a stubbed grading API:
  # MC, fill-ins, written answers, pending, lockout, retake, offline, appeal,
  # the textbook draw, a visitor who has not registered. dist/ is the live build.
  node test/grading-ui.test.mjs "http://127.0.0.1:$PORT"
  node test/wayne-live-feedback.test.mjs "http://127.0.0.1:$PORT"
  node test/first-unit.test.mjs "http://127.0.0.1:$PORT"
  # A tablet with its keyboard open can still type into every answer field (#398).
  node test/tablet-keyboard.test.mjs "http://127.0.0.1:$PORT"
  # ...and the same pages against the real Worker, with no stub: a student takes
  # a unit, a textbook test and the last unit of a course; a master's student
  # fails, is locked, retakes and has a pending answer finished by the cron; an
  # appeal; a second device; what went over the wire (docs/ai-grading.md, section 12).
  STATE="$STATE" CONFIG="$CONFIG" node test/grading-e2e.test.mjs "http://127.0.0.1:$PORT"
  # ...and the courses that grade on engines of their own (Genesis's unit pages, Ethics,
  # Counseling, Narrative and WiseSpeak Preaching) the same way: the server is the grader
  # of record, the pages carry no key, the credit is the server's (docs/ai-grading.md, section 15).
  STATE="$STATE" CONFIG="$CONFIG" node test/single-live.test.mjs "http://127.0.0.1:$PORT"
  # ...and the same policy in the live pages: "Incorrect." and nothing more while
  # open, the choice the server stored after a lost reply, the review after a pass.
  STATE="$STATE" CONFIG="$CONFIG" node test/answer-disclosure-ui.test.mjs "http://127.0.0.1:$PORT"
  # ...and the shadow build still posts each submitted unit to /api/shadow, with
  # the keys in its pages and the old engine unchanged.
  node test/shadow-mode.test.mjs "$SHADOW"
  node test/engine-languages.mjs
  node test/missing-sa-grading.test.mjs
  node test/french-drafts.test.mjs
  node test/editorial-perspectives.test.mjs
  # Every delivered French packet imported, stamped against the current English;
  # a pasted French question fails wherever the English one does.
  node test/french-import.test.mjs
node test/published-models.test.mjs
  # Short answers in John, Matthew, Acts and Romans (French Batch 2 review):
  # a copied question never passes, correct answers do, known wrong ones fail.
  node test/sa-keywords.test.mjs
  node tools/verify-french-interface.mjs "$SHADOW"
  node tools/verify-french-landing.mjs "http://127.0.0.1:$PORT"
  SYNC_BASE="http://127.0.0.1:$PORT" node test/sync.test.mjs
  SYNC_BASE="http://127.0.0.1:$PORT" node test/textbook-sync.test.mjs
  if [ -n "$HAVE_REFERENCE" ]; then
    node tools/verify-gating.mjs "http://127.0.0.1:$PORT" _reference-index.html
  else
    echo "  SKIPPED: tools/verify-gating.mjs — commit c257ea2 is not in this"
    echo "           checkout, so there is no reference front page to compare"
    echo "           the course locking against."
  fi
  node tools/verify-mobile.mjs "http://127.0.0.1:$PORT" dist 390
  node tools/verify-language.mjs "http://127.0.0.1:$PORT" dist
  node tools/audit-controls-built.mjs "$SHADOW"
  node tools/verify-devmode.mjs "http://127.0.0.1:$PORT"
  node tools/verify-certificates.mjs "http://127.0.0.1:$PORT"
  # Registering a certificate from the page: email confirmed once, a
  # verification code every time, nothing asked of a student with no record.
  node tools/verify-certify.mjs "http://127.0.0.1:$PORT"
  # A course completes when its last unit is passed, never when its
  # certificate page is opened; the seminary hears about it once.
  node tools/verify-completion.mjs "$SHADOW"
  node tools/verify-cms-loads.mjs "http://127.0.0.1:$PORT"
  # 948 assertions that the built site implements the agreed assessment policy
  # -- pass mark, lockouts, track rules. Also never run by this suite before.
  node tools/engine-test-built.mjs "$SHADOW"
  # A failed attempt always says how to retake: Submit when it cannot pass,
  # the time left when the page opens during the wait (Wayne, 5 Oct 2026).
  node tools/verify-retake.mjs "$SHADOW"
  # (These three drive the one-page courses' own engines and read their keys: they run on the
  # shadow build, where those engines are as they were; the live build is test/single-live.test.mjs.)
  # The same fill-in rules on the four courses the engine does not run:
  # Counseling, Narrative and WiseSpeak Preaching, and Ethics.
  node tools/verify-fill-single.mjs "$SHADOW"
  node tools/verify-french-wisespeak.mjs "$SHADOW"
  # Narrative Preaching, Counseling and Ethics French drafts: packets match the
  # pages, French models meet their keywords, /fr/ pages grade and read in French.
  node tools/french-static-courses.mjs --check
  node tools/verify-french-static-packets.mjs
  node tools/verify-french-static.mjs "$SHADOW"
  node tools/verify-single-completion.mjs "$SHADOW"
  # The textbook tests (Oct 2026): twenty drawn from forty, eighteen to pass,
  # locked after a failure, a fresh draw after the wait -- as a student
  # would use the page.
  node tools/verify-textbook-test.mjs "$SHADOW"
  node test/assigned-reading-corrections.test.mjs "$SHADOW"
  node tools/verify-textbook-mc.mjs "$SHADOW"
  node test/wayne-feedback.test.mjs "$SHADOW"
  # ...and a French test page: French questions, French and English answers.
  node test/french-readings.test.mjs "$SHADOW"
  # ...and the Master's five-reading test beside a textbook's: four from each
  # reading, 90%, retakes, the certificate waiting for whichever is left.
  node tools/verify-required-tests.mjs "$SHADOW"
  # A required-reading test drawn by reading (World Religions, revised Oct
  # 2026): four from each of the five readings, and an attempt begun on other
  # questions set aside, the pass and any lock kept. Until the revised bank is
  # in force the site has no page for it, so it is tested on a copy of the
  # page with the site's scripts, from the bank the importer would write.
  NEXT_READINGS=$(mktemp -d)
  node tools/import-readings.mjs --next-out "$NEXT_READINGS"
  node tools/verify-grouped-reading-test.mjs "$SHADOW" "$NEXT_READINGS/wrreadings.json"
  rm -rf "$NEXT_READINGS"
  # The reading rooms in a browser: the shelf shows, the attestation records
  # under the code the certificate reads, in each family of room.
  node tools/verify-reading-rooms.mjs "$SHADOW"
  # ...and on the unit design (Oct 2026): English shows no Spanish, Spanish
  # no English, and the source option shows both in every room and on the honors page.
  node tools/verify-room-language.mjs "http://127.0.0.1:$PORT"

  # Every certificate page unlocks for a finished course, records the
  # completion, and shows nothing to a student who passed nothing. Ruth and
  # Esther sent finished students back to Unit 1 until this existed.
  node tools/verify-certificate-unlock.mjs "http://127.0.0.1:$PORT"
  node tools/verify-certificate-sync.mjs "http://127.0.0.1:$PORT"
  # The certificate as a sharp PDF, in English or Spanish, built in the browser.
  node tools/verify-cert-pdf.mjs "http://127.0.0.1:$PORT"
  # Credential boundaries: each course counts toward a degree only at the level
  # it was completed on (Dr. Cook's review, 29 Sept), in the browser and the Worker.
  node tools/verify-degrees.mjs "$SHADOW"
  API_BASE="http://127.0.0.1:$PORT" node test/thm-study-plans.api.mjs
  # Courses accepted from another school: staff approval, program totals, no CTS certificate.
  API_BASE="http://127.0.0.1:$PORT" node test/transfers.api.mjs
  # The lesson and its exam are never on screen together, on any unit page, so
  # the browser's Find cannot search the lesson for an answer (29 Sept).
  node tools/verify-exam-view.mjs "$SHADOW"
  # Dr. Cook's real-device beta pass (30 Sept): Spanish carries through,
  # fill-ins ignore accents, model answers wait for a real answer, a passed
  # unit says so, and the catalog link reaches the course list.
  node tools/verify-beta-pass.mjs "$SHADOW"
  if [ -n "$HAVE_REFERENCE" ]; then
    node tools/verify-catalog.mjs "$STATE/ref.html" .astro/language-base/index.html
  else
    echo "  SKIPPED: tools/verify-catalog.mjs — no reference front page in this"
    echo "           checkout to compare the generated catalog against."
  fi
  SYNC_BASE="http://127.0.0.1:$PORT" node test/code-ui.test.mjs
  # Registering twice: the same name and email are paused and offered their
  # code by email; "not me" registers separately (Wayne, 5 Oct 2026).
  API_BASE="http://127.0.0.1:$PORT" DEV_LOG="$STATE/dev.log" node test/dup-register.test.mjs
  # Every generated language page, on desktop and phone, including source text.
  node tools/verify-language-browser.mjs "$SHADOW"
  node test/french-exam-fallback.test.mjs "$SHADOW"
  # French links stay French, and the pages French emails open are French.
  node test/french-routing.test.mjs "http://127.0.0.1:$PORT"
  # Swahili, the fourth language: routes, toggle, the translation-pending
  # note, a Swahili lesson and exam, and Swahili grading on the server.
  API_BASE="http://127.0.0.1:$PORT" node test/swahili.test.mjs
  # "Listen to this lesson": what is read aloud, in which language, and that
  # it stops when the exam opens (the device's voice replaced by a recorder).
  node test/listen.test.mjs "http://127.0.0.1:$PORT"
  node test/assessment-source-control.browser.mjs

  # The page that shows a student what is held about them and deletes it.
  # Driven in a browser against the real Worker, because a privacy page whose
  # delete button does not work is worse than no page at all.
  node tools/verify-privacy.mjs "http://127.0.0.1:$PORT"
else
  echo
  echo "  #######################################################################"
  echo "  # SKIPPED: the browser checks - Chromium will not start here.         #"
  echo "  #                                                                     #"
  echo "  # NOT VERIFIED by this run: that the Spanish control works on every   #"
  echo "  # page, that a student can see their code and restore from it, that   #"
  echo "  # no page scrolls sideways on a phone, that the catalog still locks   #"
  echo "  # the courses it used to, that course-tester mode still opens every   #"
  echo "  # course and still leaves a registered student's progress alone,      #"
  echo "  # that the certificate pages will sync a completion when the database  #"
  echo "  # is live,                                                             #"
  echo "  # that every page has a working submit control, that cts-sync.js      #"
  echo "  # carries a student's progress to another browser, that restoring     #"
  echo "  # never removes what a device already had, and that the script stays  #"
  echo "  # dormant with no API deployed, and that the editing interface at     #"
  echo "  # /admin still loads and reads its config. Run this suite where        #"
  echo "  # Chromium works                                                       #"
  echo "  # before trusting any of those.                                       #"
  echo "  #                                                                     #"
  echo "  # Usually: npx playwright install --with-deps chromium                #"
  echo "  #######################################################################"
  echo
fi

# Students who registered twice, merged: the SQL on a database built from
# every migration, then both codes against this Worker. Late, because the
# merge runs over this run's whole database.
API_BASE="http://127.0.0.1:$PORT" MERGE_STATE="$STATE" MERGE_CONFIG="$CONFIG" node test/merge.test.mjs

# LAST, and it has to be. The throttle counts failed lookups per address, and
# every test here reaches the Worker from 127.0.0.1 -- one address, one budget.
# Run these earlier and everything after them starts getting 429s and failing
# for reasons that have nothing to do with what it is testing. test/throttle.test.mjs
# says the same thing at greater length.
API_BASE="http://127.0.0.1:$PORT" node test/throttle.test.mjs
