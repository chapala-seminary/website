# What the conversion changed about what a reader sees

The move from 451 hand-written HTML files to lesson data was held to one rule:
**nothing a reader sees may change.** It is checked on every build —
`tools/verify-lesson-render.mjs` compares all 451 built pages, element by
element, against 119,528 elements recorded from a build made while every page
still rendered from its original HTML.

This file is the list of deliberate exceptions. Everything here is a change
someone asked for or approved. Nothing else on the site has changed.

---

## 1. Eight translations written by a machine — **these want a human reader**

Eight blocks existed in one language only. A reader in the other language saw
nothing there. The text below was written by Claude (an AI), not by a
translator, and is marked `machine` in the data.

Find them at any time with:

```
node tools/lesson-status.mjs | grep machine
```

| Course | Unit | Block | Added | Length |
|---|---|---|---|---|
| CTSBibleCharacters | 1 | `b039` | Spanish | 850 |
| CTSJosh | 2 | `b016` | Spanish | 512 |
| CTSJosh | 2 | `b029` | Spanish | 400 |
| CTSJosh | 9 | `b027` | Spanish | 189 |
| CTSRadical | 4 | `b014` | Spanish | 172 |
| CTSWR | 10 | `b033` | English | 63 |
| CTSWR | 11 | `b028` | English | 56 |
| CTSST | 7 | `b056` | *(see §2 — merged, not translated)* | — |

**One of these was nearly wrong.** The first pass reported CTSRadical unit 4
`b015` as untranslated and it was translated. It was not untranslated: an
English paragraph *before* it had no Spanish, and the alignment had slipped by
one, so `b015` was sitting beside the Spanish of the paragraph after it. Both
halves were real, careful text — they simply were not each other's. The
alignment now weighs length as well as tag, the slip is gone, and the block
that actually lacks Spanish is `b014` ("Then came a Samaritan…"). The wrong
translation was discarded, not shipped.

**What "marked `machine`" buys you.** Each carries the hash of the source it
was translated from. When someone fluent corrects one, the CMS marks it
`machine-edited` and no automatic pass will ever overwrite it. Until then it
reads as what it is. The texts are also kept verbatim in
`tools/data/translations.json`, so they can be diffed or replaced wholesale.

**The Spanish was written to match each unit's own conventions** — CTSST unit
12 uses straight quotes and `— Referencia`, others use `« »` — rather than a
house style imposed across the site. Scripture quotations follow Reina-Valera
Gómez, which is what the surrounding Spanish uses.

## 2. CTSST unit 7 — one heading instead of two

The page had **"The Heart of Glorification"** after the Romans 8:30 quotation
and **"El Corazón de la Glorificación"** three elements earlier, before the
paragraph that defines glorification. Two headings, in two different places,
and neither language could see the other's.

Both now sit immediately before the quotation, as one bilingual block
(`b056`), so the two languages read in the same order:

> …the final and complete stage of salvation → **The Heart of Glorification**
> → *"Whom He justified, these He also glorified." — Romans 8:30* → The most
> significant element of glorification…

The old Spanish-only block `b053` is gone; its text is the `es` side of `b056`.

## 3. CTSDP unit 7 — an author's note removed

A note to a reviewer was live on the site, in Spanish, in the middle of the
lesson:

> *(Nota del autor para revisión: el **bosquejo** de las cuatro obras se armó
> de textos estándar para su aprobación en la Puerta 2; la enseñanza y las
> ilustraciones ahora reflejan su propio ministerio.)*

Block `b025` and the `<p>` that held it are removed. Nothing replaced it.

---

## Still open, and deliberately not changed

*(Nothing. CTSST unit 12, listed here previously, is fixed — see below.)*

## Resolved since: CTSST unit 12

Ten and a half thousand characters of Spanish were frozen in that unit's page
template, rendering correctly and editable by nobody. Its English sat in a
`lang-en` div plus a `lesson-section` div; its Spanish in one `lang-es` div
outside them both, so the two never aligned and the whole thing was taken
whole. The extractor now flattens a wrapper when doing so lines the two sides
up, and pairs the wrapper rather than the marked div when the English is split
across both. The unit is 42 properly paired blocks — 475/481, 489/491,
847/905 characters — and `tools/verify-editable.mjs` now fails the build if
lesson text is ever left in a template again.

---

## 5. Furniture text taken out of the lesson data — **nothing on the site changed**

Not a content change: **every one of the 800 built pages is byte-for-byte
identical before and after.** It is recorded here because 1,925 blocks of text
left the lesson files, and a number that large deserves an explanation rather
than a diff.

`src/lib/shell.ts` deletes a list of page furniture from every lesson body at
build time — unit navigation, the registration card, language toggles, page
headers and footers — because the layout renders each of those once, correctly,
for all 451 pages. That markup had therefore been sitting in the data and *not*
on the site ever since. Some of it held text, and the extractor had dutifully
turned that text into editable blocks, so the CMS was offering a teacher fields
like "📝 Course Registration", "📚 Catalog", "Next Unit →" and "Clear Saved
Data" — fields they could change with no effect on anything. That is worse than
useless; it is misleading.

`tools/strip-chrome.mjs` removed it, taking its selector list from `shell.ts`
itself rather than a copy, so the two cannot drift.

| | before | after |
|---|---|---|
| template markup | 4.37 MB | 3.33 MB |
| editable blocks | 20,864 | 18,939 |
| text frozen in templates | 73,208 chars | 7,323 chars |

1,925 blocks and 131,852 characters of furniture text were removed, from 40
courses. The largest groups:

| Selector | Blocks |
|---|---|
| `#regCard` | 531 |
| `#regModal` | 422 |
| `#catalogLink` | 189 |
| `#registrationCard` | 143 |
| `#registrationSection` | 80 |
| `nav.unitnav` | 70 |
| `.nav-bar` | 58 |

**Every word of it is kept**, verbatim and in both languages, in
`docs/removed-chrome-text.json`, keyed by course, unit and selector. Nothing
has to be recovered from the history to read it or put it back.

The proof is `tools/verify-unchanged.mjs`, which compares a build made before
the change against the build made after, element by element and in document
order — 800 pages, 196,105 elements, no difference. `diff -rq` on the two
`dist/` directories is also empty.

---

## 6. The honours-readings box now has one definition

Also not a content change, and also byte-identical on every page.

The box — *"📖 Honors Readings · Lecturas con Honores"* — was written out in
434 of the 451 templates, 406 KB of markup. All 434 copies were the same
character for character except the link to that course's reading room, which
`tools/lift-honours-partial.mjs` proved before it changed anything. Rewording
it used to mean editing 434 files.

It now lives once, in `src/lib/partials.ts`, and the templates say
`<!--cts-part:honours-->`. See `docs/templating.md`.

---

## 7. Every unit page gained one footer link — **Your information · Su información**

A change a reader sees, so it is listed here rather than slipped in.

The footer of all 451 unit pages, and of `cts-backup.html`, now carries a third
link beside *All courses* and *Save my progress*:

> Your information &middot; Su información

It goes to `CTSPrivacy.html`, which says what the seminary keeps about a
student, shows them their own record, and deletes it on request. That page had
to exist before the student database is deployed: storing names, emails and
countries on identifiable people across several countries without a visible way
to see or delete them is not something to fix afterwards.

Nothing else on any page changed. `test/fixtures/lesson-render.json` was
re-recorded for this and this alone — the build before the link was added was
compared against the reference first, and matched all 451 pages, so the only
difference the new reference encodes is the link itself.

The page is also in the sitemap, deliberately and at low priority: a student who
wants their record deleted will search for it rather than hunt through a footer.

---

## 8. After Wayne's review of the beta (24 Sept 2026)

Wayne ran the beta past an AI review and sent the findings. Two were
regressions the unified engine had introduced against the original per-course
engines; the rest were pre-existing and are dealt with here as well.

### 8a. Multiple choice scores on click again — engine, no page content changed

Every original engine marked a multiple-choice answer the moment it was
clicked: the chosen option red or green, the correct letter shown, on every
track. The unified engine of 18 Sept graded only on submit, and on the master's
tracks showed nothing at all. `public/assets/js/cts-engine.js` now does what
the originals did. A question, once answered, stays answered for that attempt
(the verdict shows the key, so changing it would be free marks); after a
failed attempt the answers stay on screen for review but the next visit, or
the next click after the lock has expired, starts a fresh attempt.

### 8b. Short answer counts on the master's tracks only — engine, no page content changed

The originals required the short-answer section only on the M.Div. track
(`// Certificate track — only MC matters`); the home page says the same
("multiple-choice review, and short-answer work for the master's tracks"); the
Counseling Situations course says outright that "unit completion is based on
the multiple-choice questions". The unified engine had required it at 90% on
every track. It now counts on M.Div. and Th.M. only. On the Certificate and
Associate tracks the prompts are for reflection and the model answers are
shown on submit, as before.

`tools/engine-test-built.mjs` encodes both rules and fails on the 18 Sept
behaviour.

### 8c. "Saved only on this device" copy — five pages changed

Written before student codes existed, and wrong since: the home-page banner,
the caution card on `cts-backup.html`, and the "no registration found" notice
on four certificate pages (CTSAL, CTSDP, CTSST, ethics) all said progress lived
only in the browser. They now say that progress is kept under the student
code, that the code is the key to the record (not filed under name or email,
so keep it safe and do not share it), and that a backup file still works
offline. The backup page's list of how to protect your work gained one item:
write your code down the day you register.

### 8d. The server refuses awards its record does not support — API, no page content changed

`POST /api/certificate` used to issue a course certificate for any recorded
progress in the course and a degree certificate for nothing at all. It now
requires every unit of the course (from `worker/catalog.json`, generated from
the unit files by `tools/gen-worker-catalog.mjs`, checked in the suite and
before every deploy) and, for the degrees, the course counts and required
courses the certificate pages themselves enforce (`worker/awards.js`), plus a
master's track for the master's degrees. Grading is still in the browser;
this stops a fabricated certificate needing anything less than a fabricated
complete record. `test/api.test.mjs` pins the numbers.

### 8e. Every unit now has ten short-answer questions — 29 units, 189 questions added

Wayne asked that the units short of ten be brought up to ten to match the
rest. Counseling Situations had five per unit (13 units), Pentecostalism and
the Charismatic Movement three per unit (12 units), and Doctrinal Preaching
unit 1, John unit 4, Revelation unit 12, and Systematic Theology unit 10 had
none — which matched the live site. The new questions were written from each
unit's own lesson text, in both languages, in the same shape as the existing
ones (prompt, eight keyword stems a side, model answer), avoiding the ground
the existing questions already cover. `tools/add-short-answer.mjs` merged
them and checks that every model answer passes the engine's own grader, so a
student who writes the model answer is never marked wrong. No multiple-choice
question changed: `tools/content-baseline.json` was re-recorded and differs
only in short-answer counts (4,321 → 4,510). All 451 units now carry ten.

### 8f. Counseling Situations navigation — 13 pages changed

The course numbers its units 0..12. The unified layout counted 1..13, so
every page showed a pill for a Unit 13 that does not exist and none for
Unit 0, unit 12's Next button led to a 404, and unit 1 had no Previous. The
pills are now built from the units a course actually has, unit 12 has no
Next, unit 1's Previous goes to Unit 0, and the engine's "Continue to Unit N"
message reads the next page from `nextHref` rather than adding one. The live
site's Counseling pages had no pills or Next buttons at all, so nothing there
regressed; this corrects the migration.

### 8g. WiseSpeak gains a unit: "Preaching from the Inside Out" — 1 page changed

Wayne added a unit to the Preaching course (WiseSpeak) on 22 Sept, sent as
`CTS_Preaching_New.html`. His placement note puts it after sermon construction
and before delivery, so it is **Unit 7**, between Beautify and Refine and
Preparation and Delivery. The former units 7, 8 and 9 are now 8, 9 and 10; their
text and questions are unchanged apart from the numbers (headings, "Section 8.7"
references, one rubric's "Unit 7").

* **Saved progress moves with the units.** WiseSpeak stores progress by unit
  number in `cts_wisespeak_state`. On first load the page moves saved units
  7–9 to 8–10 (answers, passes and any lockout go with them) and records
  `cts_wisespeak_layout = "2"` so it never moves them twice. The marker is
  written only after the moved state is saved. A student who had finished all
  nine units keeps the course credit already recorded; the page now shows 9 of
  10 until the new unit is passed.
  *Rollback caution:* the old ZIP page reads the new layout wrongly (its Unit 7
  slot would hold the old Unit 7's progress under the new Unit 8's number), so
  do not roll back to the ZIP after students have loaded this page without
  reversing the move.
* **Grading follows the course's existing rules**, as Wayne's handoff asks:
  20 multiple choice for everyone at 90%; the 10 essay questions (his 21–30)
  required on Th.M./M.Div. The 10 fill-in-the-blank items, with Wayne's five or
  six accepted equivalents in each language, are **practice for every track and
  never count toward passing**. WiseSpeak has no "Standard" track, and an
  Associate student is graded here as Certificate.
* **Written for the site, not by Wayne:** the Spanish of the whole unit
  (Wayne's file had Spanish only for the pulpit note and the fill-in answers),
  the multiple-choice explanations, and the essay rubrics and keywords. Every
  rubric passes the course's own essay grader in both languages. Scripture in
  the lesson uses the ASV/RV1909 like the rest of the course; Scripture inside
  the preserved manuscript is translated from the version the manuscript used,
  and the page says so.
* **Left out:** Wayne's notes addressed to Robert (integration note, degree-use
  table, technical handoff) and the instructor answer key; his script that
  recorded the unit as "Unit 10".
* **The pulpit-note photo** was an 8.7 MB PNG inlined as base64 (11.7 MB page).
  It is now `public/assets/img/wisespeak-galatians-4-4-pulpit-note.jpg`,
  1200 px, 288 KB, loaded lazily. The course page grew from 651 KB to 750 KB.
* **For Wayne to confirm:** his Spanish duplicate of the note lists "Barna"
  where the handwritten note reads "Bruno", and it titles the points
  Preparación / Provisión / Privilegio where the handwritten note has
  Reasons / Results. Reproduced as he wrote it.
* **Not changed, but stale before this:** Evangelistic Preaching cites
  "WiseSpeak Unit 8" for evangelistic planning methods and "units 1–7" for the
  keyword method. No unit of the current WiseSpeak has that material, so those
  references were already wrong and need Wayne's word, not a renumber.

### 8h. Every certificate unlocks again — 7 pages and 3 scripts changed

Wayne reported a student finishing Ruth and Esther and being sent back to
Unit 1 for ever. The cause reaches further than that course. Each certificate
page was written against its own course's old engine, and several of those
engines kept progress under a different slug (1 Peter was `1pet`, Galatians
`gal`, Evangelism `ev`, Hermeneutics `herm`, Evangelistic Preaching
`evenpreach`, Bible Characters `CTSBC`/`CTSBC2`, Deacon Family Ministry
`CTSDFM`) or a different key shape (`re_unit3_passed`, `cts_pent_unit3_passed`,
`cts_romans_unit3_passed`, `cts_bible_u3_mcpass`, `cts_cs_state`, the Genesis
completion records). The unified engine of 18 Sept standardised on
`cts_<slug>_progress` and `cts_<slug>_uN_mc_passed` and wrote nothing else, so
on the new site **thirteen courses' certificates could never unlock**, and a
student's progress from before the change was invisible to the engine.

The engine and the sync client now carry a table of those old keys
(`LEGACY`, checked identical by `tools/verify-legacy-table.mjs`): a unit
passed under the old keys counts as passed, a pass writes the old keys too,
and a device restored from a student code gets them. No certificate page had
to learn new keys. `tools/verify-certificate-unlock.mjs` seeds a fully passed
student the way the engine would, opens every certificate page (and the four
degree pages), and requires the diploma to unlock and the completion code to
be recorded — and, with nothing passed, neither.

That check also turned up, and this change fixes:

* **Four certificates showed to everyone.** Church Growth, Deacon Family
  Ministry, Holy Spirit and Life of Christ kept the certificate box on screen
  when locked (with a "not yet" message inside, or a disabled print button),
  and `cts-completion.js` records a completion the moment it sees a visible
  certificate — so opening the page recorded the course as finished. The box
  is now hidden until earned. Holy Spirit and Life of Christ also read only
  the old numeric progress keys and could not unlock at all.
* **Three certificates printed the registration record as the name.** Church
  Growth, Evangelistic Preaching and Ruth and Esther read `cts_student` as a
  bare name; since registration it has been a JSON record, so the diploma
  said `{"name":"…"}`. Two of them also *wrote* a bare name back over the
  record when the student edited it. Fixed on all three.
* **Genesis never recorded its completion** unless the student pressed
  "Notify the seminary" — the shared completion script records on unlock,
  the Genesis copy did not. Genesis is a required M.Div. core course.

Live-site note: the old engines and their certificate pages matched, so
none of the unlock failures existed on the ZIP site; the always-visible
certificates, the JSON-as-name and the Genesis recording gap did.

### 8i. Two unit-1 pages restored from the live site — 2 pages changed

Found in a review of the beta. Both losses date from `c769367`, when the last
courses moved to the unified engine, and both are the same kind of unit: the
first unit of the course ran its own engine variant (`engine-al-v2.js`,
`engine-missions-v2.js`) rather than the one the other nine units shared, and
part of its content did not survive the move. For AL 1 the lesson lived in the
variant's `DATA` object; for Missions 1 the questions were in its data file,
and why the conversion wrote an empty bank for it was not traced further.

* **Administration & Leadership, Unit 1** had lost its lesson: the unit title,
  key Scripture, epigraph, and the whole teaching (5 headings, 15 paragraphs,
  starting with the scene of Moses and Jethro in Exodus 18). The page drew them
  from a `DATA` object at run time, so they were never in the page's HTML and
  the prose baseline, which was recorded from the HTML, never held them. They
  are restored from the live site (`24dbaa8`) in both languages, as 23 blocks
  of lesson data like every other unit. HTML entities were decoded to
  characters, and the key Scripture line is split into its English and Spanish
  halves (the original showed both, with the entities undecoded).
* **World Missions, Unit 1** had lost its 20 multiple-choice questions; only
  the 10 short-answer questions remained. Restored from the live site with
  their answer keys unchanged.

A sweep of all 438 unit pages in `24dbaa8` against the current content found
no other lesson paragraph or multiple-choice bank missing. `tools/content-baseline.json`
(which had recorded Missions 1 with no questions) and
`test/fixtures/lesson-render.json` were updated for these two pages only.

### 8j. After Wayne's consolidated audit (25 Sept 2026) — 9 pages, 2 scripts, 3 tests changed

* **A unit is reported to the seminary only when it is fully passed** (audit
  item 2). The engine banks a passed multiple-choice section in
  `cts_<course>_uN_mc_passed` while short answer is still to do, and
  `cts-sync.js` had read that flag as a passed unit: a master's student who
  passed multiple choice and failed short answer reached the records as having
  passed the unit, and a restore onto another device marked it complete. Sync
  now reads only `cts_<course>_progress`, which the engine writes when every
  part the track requires is passed. `test/sync.test.mjs` fails on the old
  behaviour. No page content changed.
* **Short answer counts on the master's tracks only, again.** On 24 Sept the
  Associate had been made to pass short answer (8b's rule reversed); Wayne's
  audit sets the Associate's extra requirement as ten fill-in-the-blank
  questions per unit instead, still to be built. The engine, the four
  single-page courses (Counseling, WiseSpeak, Narrative Preaching, Ethics ×10)
  and their track notes say master's only; the home page's "How to Proceed"
  step 4 likewise. `tools/engine-test-built.mjs` asserts it.
* **"Treat your student code like a password"** (item 8), where the code is
  first shown: the home-page code card, the unit registration box
  (`src/layouts/Unit.astro`), and the Save & Restore page's code card and
  caution list.
* **Three certificate pages** (Pentecostal, Radical Discipleship, Genesis)
  said only "no registration found on this device — begin at Unit 1"; they now
  also point a student who registered elsewhere to the Save & Restore page,
  as the other certificate pages already did (item 7).
* **Privacy page fallback** (item 7): the message shown when the records
  server cannot be reached said the records were "not switched on yet"; it
  now says they can't be reached right now and the work on the device is
  unaffected.
* `docs/curriculum.md` records the degree rules, the two intentional gate
  exceptions (How We Got the Bible, Deacon Family Ministry — item 14) and
  every file the curriculum is currently written into (item 12);
  `docs/apps-script/completion-notice.md` is the `MailApp.sendEmail` change
  for the Apps Script (item 5a).

### 8k. Certificates can be registered with the seminary (25 Sept) — 71 pages gained one script tag

Every certificate page now loads `assets/js/cts-certify.js` after the sync
client (the Certificate of Ministry and the Ethics certificate, which had no
sync client, gained that too). For a student with a student code it asks the
seminary to register the award: once the student has confirmed an email
address (a six-digit code sent to it), the certificate gets a verification
code that anyone can check at `/verify/<code>`, shown on the page and printed
as one line at the foot of the diploma. Nothing else on the page changed, and
a student without a code, or offline, sees the page as before.
`docs/student-records.md` §4 has the detail.

### 8l. The seminary is told of completions by the Worker (25 Sept) — no page content changed

`worker/notify.js` emails info@chapalaseminary.org from the request that
records a course completion or issues a certificate, and keeps a row per
notice in D1. Wayne's audit item 5. Nothing on any page changed; the Apps
Script post in `cts-record.js` stays for the sheet.

### 8m. Fill-in-the-blank questions (25 Sept) — 12 unit pages gained questions; 452 pages' registration note and 3 pages' track copy changed

Wayne's rule from his consolidated audit: every unit gets ten fill-in-the-blank
questions, required (9 of 10) on the Associate, Th.M. and M.Div. tracks, and
shown for review on the Certificate of Ministry with the answers revealed on
submit. The ten short-answer questions are unchanged and count on Th.M. and
M.Div. only.

* **Engine** (`public/assets/js/cts-engine.js`). A "Fill in the Blank /
  Complete el espacio en blanco" section between multiple choice and short
  answer, on any unit whose file has a `fill` list. An answer is right when,
  after the engine's `normalise()` (lower case, punctuation removed, spaces
  collapsed, accents kept), it is exactly the expected word or phrase or a
  listed alternative, in English or Spanish. A unit is recorded as passed
  (`cts_<course>_progress`) only when every part the track requires passes. A
  failed fill-in section keeps the multiple-choice pass and locks only the
  written part, using the existing `_sa_lock` key; no storage key was added or
  renamed. A unit without fill-ins is graded as before.
* **Content: CTS1Peter only, as a pilot** — 120 questions, 10 in each of its
  12 units, drafted from each unit's lesson text with `tools/add-fill-ins.mjs`.
  Every answer appears in that unit's lesson in its language and is accepted
  by the engine's own grader. **Not yet reviewed by Wayne**; the review sheet
  is `_review/fill-ins/CTS1Peter.md`. No other course has fill-ins, and none
  will be drafted until the pilot is reviewed.
* **Copy.** Home page: the Associate and Th.M. track cards and "How to
  Proceed" step 3 (the Associate card had said "the ten short answers").
  `CTSBeforeYouBegin.html`: three levels of work instead of two, and the
  Associate row. `CTSCounseling.html`: the Associate's work, and that the
  fill-ins come to that course later. The registration note on every unit page
  (`src/layouts/Unit.astro`).
* **Not changed:** the "Answer 1–20 / all 30" line inside each lesson's text
  (lesson content; to be revised with Wayne's review), the two NT master's
  certificates' wording, and the five courses that still run their own
  engines — Genesis, WiseSpeak, Counseling, Narrative Preaching, Ethics ×10 —
  which get fill-ins when they move onto the shared engine (server-side plan
  Phase 5).
* **Checks.** `tools/engine-test-built.mjs` tests the fill-in rules on every
  sampled course (units without fill-ins are given ten made-up ones in the test
  browser). `tools/content-baseline.mjs --check` fingerprints fill-ins, and
  fails a unit with fill-ins that does not have ten, a unit with no multiple
  choice, and any multiple-choice count other than twenty outside Pentecostal
  (7), Counseling Situations (10) and CTSRE unit 1 (18).

### 8n. Certificate pages for the three single-page courses (25 Sept) — 3 pages added, 3 changed

Counseling, WiseSpeak and Narrative Preaching printed their certificate from a
pop-up inside the course page, which no registration or verification could
reach. Each now has a certificate page like every other course —
`CTSCounselingCertificate.html`, `CTSPreachingCertificate.html`,
`CTSNarrativePreachingCertificate.html` — built from the Pentateuch page's
layout, unlocking on the course's completion code, with the same registration
panel and verification stamp. Scripture on each: Galatians 6:2, 2 Timothy 4:2,
Matthew 13:34. The "View Course Certificate" button on each course page is
now a link to its certificate page; nothing else on the course pages changed.
Students also receive their certificate by email once it is registered
(`docs/student-records.md` §6–7).

### 8o. After Wayne tried the fill-ins on beta (26 Sept) — engine and tester bar, no page content changed

* **Each fill-in is marked when it is checked**, as a multiple-choice answer is
  marked when it is clicked: a Check button (or Enter) says right or wrong at
  once and shows the answer, and a checked fill-in cannot be changed in that
  attempt. Submitting checks any left unchecked. On the tracks where fill-ins
  count, a failed section stays on screen for review until its lock ends and
  then starts again empty — its answers have been shown, so they are not kept.
  On the Certificate of Ministry they are still for review only.
* **The course-tester bar names the track being graded** ("Test mode on —
  graded as M.Div. — …"). Wayne reviewed in tester mode, whose placeholder
  student is on the M.Div. track, believing he was a Certificate student, and
  so met master's rules: fill-ins and short answer required, a 15-minute lock,
  and — by tester mode's design — every unit's state cleared on reload, which
  took his multiple-choice answers with it. A real Certificate student is
  graded on multiple choice alone with a 2-minute lock, and keeps their
  answers; `tools/engine-test-built.mjs` holds both.

### 8p. Fill-in-the-blank questions for every unit (26 Sept) — 439 unit pages gained questions; 2 pages' track copy and 451 pages' registration note changed

* **Content.** The other 39 courses on the shared exam engine now have ten
  fill-ins per unit, as 1 Peter did (8m): 451 units, 4,510 questions in all.
  Drafted from each unit's lesson with `tools/add-fill-ins.mjs`, at Robert's
  request before Wayne's review of the 1 Peter pilot came back; the pilot
  review's style changes are to be applied to all of them. Every answer is in
  that unit's lesson text in its language and is accepted by the engine's own
  grader, which `tools/content-baseline.mjs --check` now confirms for every
  stored answer. A number written in words also accepts its digits, and an
  answer that copies a lesson typo also accepts the right spelling.
  Genesis is included: its unit pages run on the shared engine; only its
  certificate page uses `cts-genesis-engine.js`.
* **Grading.** A leading article ("the", "a", "la", "un"...) no longer makes a
  right answer wrong; an article alone is still wrong.
* **Review material** for Wayne, in `_review/fill-ins/`: a sheet per course,
  `unsure.md` (questions where another answer might also be right) and
  `lesson-text-issues.md` — 335 problems the drafters found in the lessons
  themselves (typos, mistranslations, English and Spanish saying different
  things, unfinished sections, a few factual slips). No lesson text was
  changed.
* **Copy.** "Being added course by course" is gone: the home page's How to
  Proceed step and `CTSBeforeYouBegin.html` now name the four single-page
  courses (Counseling, WiseSpeak, Narrative Preaching, Ethics) that will add
  fill-ins later; the registration note on every unit page drops "where a unit
  has them".
* **Not in this change:** the four single-page courses; and ten lesson blocks
  in CTSDP unit 1, CTSHS unit 3 and CTSLOC unit 7 that show literal escape
  codes such as "\u00f3" to students (found while drafting; a separate fix).

### 8q. Wayne still saw the old fill-ins; escape codes in three lessons (26 Sept) — 451 pages' script addresses and 3 pages' text changed

* **Every unit page now asks for its scripts and stylesheet by a fingerprint
  of their contents** (`/assets/js/cts-engine.js?v=0758bb53e1`), made at
  build time in `src/layouts/Unit.astro`. Wayne's screenshot after the
  8o fix showed the code from before it: no Check button, the old test-mode
  bar. Either that deploy did not include 8o or his browser kept the old
  scripts. The fingerprint makes the second impossible after any deploy: new
  contents, new address. The hand-kept `cts-curriculum.js?v=20260915a` in
  every unit's script list is replaced by the fingerprint the same way.
* **Ten lesson blocks showed escape codes to students**, e.g. "serm\u00f3n"
  for "sermón": CTSDP unit 1 (b020–b023, both languages), CTSHS unit 3 (b011)
  and CTSLOC unit 7 (b004). Decoded; nothing else in those blocks changed, and
  each translation keeps its status (its "made from" hash follows the decoded
  source). The build now refuses lesson text containing an escape code
  (`src/content.config.ts`).
* `test/fixtures/prose-baseline.json`: the 10 blocks' entries replaced, nothing
  else. `test/fixtures/lesson-render.json`: re-recorded; the only differences
  are the script and stylesheet addresses and those 10 blocks.

### 8r. Fill-in synonyms; lesson-text corrections (27 Sept) — 451 pages' fill-in answers and 187 lessons' text changed

* **Fill-ins accept fair synonyms.** Dr. Cook answered one with a synonym and
  was marked wrong. Every question was gone through for the other answers a
  student who understood the lesson could fairly write: true synonyms, other
  forms (singular/plural, verb forms, Spanish without the enclitic), other
  standard names and spellings, and the wording of other common Bible
  translations. 4,249 accepted answers were added (227 before). Where too many
  words would fit the gap to list, the sentence was reworded so only the
  intended answer fits: 137 questions, answers unchanged. One wrong accepted
  answer was removed (CTSAL unit 6 q10 took "100" for "eighty-twenty").
  Accents are still graded, so two Spanish answers of "sí" (CTSCS 10 q2,
  CTSPsalms 4 q4) mark "si" wrong; left as they are for now.
* **284 writing errors fixed** in the lesson text: misspellings, missing or
  wrong accents, wrong words ("sobriar", "directez"), letters from other
  alphabets, a thinking-aloud aside ("— wait, no —"), a leftover author's note.
  Lists in `_review/lesson-fixes/<Course>.json`, applied with
  `tools/fix-lesson-text.mjs`, which refuses a fix that does not match exactly
  once in its block. A translation that was current stays current.
* **153 edits settling Dr. Cook's items as the site owner decided them**
  (`_review/lesson-fixes/<Course>-2.json`): where English and Spanish said
  different things, the Spanish now says what the English says; untranslated
  passages translated; factual slips fixed in both languages (e.g. "Jesus,
  Lover of My Soul" is Charles Wesley's; Ruth 4 is at the gate of Bethlehem);
  tú/usted mixing brought into line with each course's own form. Spanish
  written or rewritten this way is marked "Translated automatically" in the
  CMS (`tr.es.status = machine`, `from` = the current English), so it can be
  found and reviewed. A heading printed twice in CTSWR unit 10 was removed.
* **Left for Dr. Cook**: 73 items in `_review/lesson-fixes/FOR-DR-COOK.md` —
  Bible wording choices, doctrine, the unfinished "Pending Dr. Cook's own
  sermon" sections in Matthew, and points only the author can settle.
* `tools/content-baseline.json` re-recorded (fill-in accepted answers and
  prompts). `test/fixtures/prose-baseline.json`: only the 354 changed blocks'
  hashes replaced, chrome entries kept. `test/fixtures/lesson-render.json`:
  re-recorded; the differences are the unit-data script (the accept lists) and
  the lesson text of the 187 corrected lessons.

### 8s. Fill-in-the-blank questions on the four single-page courses (27 Sept) — 13 pages changed, 2 scripts and 4 data files added

* **Counseling, Narrative Preaching, WiseSpeak Preaching and Ethics** now have
  ten fill-in-the-blank questions per unit (390 in all: 11, 8, 10 and 10 units),
  with the same rules as every other course: 9 of 10 for Associate, Th.M. and
  M.Div.; review only on the Certificate track; each answer marked the moment
  it is checked; a failed set shown for review, locked, then started again
  empty. These pages still grade their own tests (moving them onto the unit
  engine is Phase 5), so the fill-ins are drawn and marked by a small shared
  script, `public/assets/js/cts-fill.js`, whose grader is the engine's word for
  word, and each page's own submit decides the pass.
* **The questions** live in `public/assets/js/fill/<course>.js`, written by
  `tools/add-fill-ins-page.mjs` from the drafts in
  `assessment-keys/review/fill-ins/`, which also holds the review sheets; their
  grading data is in `assessment-keys/singles/<course>/`.
  They include accepted synonyms from the start.
* **Saved progress:** no new storage keys. The answers go inside each page's
  existing saved state (`fillAnswers`, `fillChecked`); a state saved before
  this loads unchanged, and a unit already passed stays passed.
* **Locks:** Narrative and WiseSpeak already lock a failed unit (15 minutes);
  Ethics locks the written part with its short-answer lock, banking the
  multiple choice. Counseling had no lock at all; a failed set of fill-ins now
  locks the fill-ins only (15 minutes on the master's tracks, 2 otherwise,
  `lockedUntil` in the unit's state), since otherwise the answers just shown
  could be typed straight back. On Counseling a unit already passed now stays
  passed when it is submitted again.
* **Copy:** Counseling's course description no longer promises the fill-ins
  "in a later update"; the test notes on Narrative, WiseSpeak and Ethics say
  who must answer them. Spanish typos corrected in Ethics units 4, 9 and 10
  ("rebaño", "rehúsa", "Gástate", "Descuídela").
* **Test:** `tools/verify-fill-single.mjs` (in `test/run-tests.sh`) drives all
  four in a browser — Certificate, Associate at 8 and 9 of 10, M.Div., a
  reload, and a pre-change saved state — and fails if `cts-fill.js`'s grader
  differs from the engine's. Mutation-checked: removing the fill-in pass rule
  from Narrative or Ethics, or the review-during-lock rule from the widget,
  each fails it.

### 8t. Dr. Cook's answers applied (27 Sept) — 88 lessons, 11 unit tests, 2 charts changed

* **Dr. Cook answered every item** in `_review/lesson-fixes/FOR-DR-COOK.md`
  (his answers are summarised in that file's history and in the fix lists).
  They are applied as 620 text edits (`_review/lesson-fixes/<Course>-3.json`,
  Genesis `-3a`/`-3b`, `culminacion.json`) with `tools/fix-lesson-text.mjs`,
  and 10 structural changes (`<Course>-3-ops.json`) with a new tool,
  `tools/restructure-lesson.mjs`, which adds, moves or removes whole blocks
  in both languages and refuses any block that is not on a line of its own.
* **Bible wording:** NKJV word for word in English and RVG word for word in
  Spanish for every verse his answers named, and for other quotations of the
  same verse in the same course; where the lesson's point needs a word the RVG
  lacks, the RVG quote is followed by "(es decir, …)". Verses whose exact RVG
  text should be checked against a printed Bible are listed for him.
* **New and rewritten text:** Matthew 3 is built from his sermon "Reasons We
  Mourn" (19 new blocks); the persecuted Beatitude (Matthew 3) and the last
  three petitions of the Lord's Prayer (Matthew 5, 4 new blocks) are written
  by Claude in his voice for his review; Evangelistic Preaching units 6, 7, 8
  and 10 are cut by about a quarter (repetition only; 7 blocks removed);
  Genesis's Spanish is smoothed throughout (268 blocks); Radical Discipleship
  13 has a new illustration, written in his voice, for him to confirm.
* **Unit tests** that quoted changed wording follow it (Radical 13's questions
  on the replaced story; "certezas", "José Smith", "Jehová-jireh", "Tema",
  "posmilenialismo", "Luisiana", "Príncipe", "longanimidad", "six units",
  "culminación"). `tools/content-baseline.json` re-recorded for those.
* **Charts:** Pentateuch 12 and Systematic Theology 9 now follow the language
  switch: each chart is drawn once per language, the author's own Spanish split
  from the English, three lines that had no Spanish translated.
* Spanish written or rewritten by these changes is `machine` in its translation
  state, so it shows as "Translated automatically" in the CMS for review.
* `test/fixtures/prose-baseline.json`: only the changed blocks' hashes
  replaced. `test/fixtures/lesson-render.json`: re-recorded; the 89 pages that
  differ are exactly those whose lesson or test changed.

---

### 8u. Certificates as a PDF, in English or Spanish (28 Sept) — 74 certificate pages gained one script tag

* **Why:** students saving their certificate from a phone got a blurry image
  and wrote to the seminary for a PDF; Spanish-speaking students asked for
  their certificates in Spanish (Dr. Cook, 27 Sept).
* **What:** every certificate page now has a **Download PDF** button under an
  unlocked certificate (next to Print on the Th.M. and M.Div. pages, whose
  diploma is drawn for print only). It builds a one-page, letter-landscape,
  vector PDF in the browser -- sharp at any size -- in the language the student
  is reading the site in (cts-lang.js chooses it from their saved choice or
  their browser), with a link for the other language. Nothing is sent
  anywhere.
* **Wording and design** follow the seminary's Certificate Maker, so a
  downloaded certificate matches one the office emails: the course
  certificate (name, course, track, With Honors when the class's honors
  reading is done, both signatures, the seal, the date) and the degree
  diploma for the Certificate of Ministry, Associate, Th.M. and M.Div. The
  verification code is printed when the certificate has been registered.
  Course names in both languages come from the catalog
  (`src/content/courses`), written to `public/assets/js/cts-cert-names.js` by
  `tools/build-cert-names.mjs`.
* **Files:** `public/assets/js/cts-cert-pdf.js` (the button and the drawing);
  `public/assets/vendor/jspdf.umd.min.js` (jsPDF 4.2.1, MIT, loaded only when
  the button is pressed); `public/assets/img/sig-cook.png`, `sig-rogers.png`
  (the signatures already on the certificate pages).
* **Test:** `tools/verify-cert-pdf.mjs` builds real PDFs for a course and a
  degree, in both languages, and checks their text; it fails if any
  certificate page lacks the script or the names are out of date.
  `tools/verify-certificate-unlock.mjs` now also checks that the button appears
  with every unlocked certificate and never with a locked one.

---

### 8v. The catalog unlocks for students from the old site; tester mode needs a key; the student tracker (28 Sept) — 4 scripts, 12 lesson templates, the privacy page and the Preaching page changed

* **Why:** Wayne's tracker of 27 Sept: Student A finished the foundation but the
  catalog stayed locked until given `?ctstest=on`, and Student B
  was given the same link. Wayne also asked for a way to follow each student's
  progress and write to the ones who go quiet.
* **The lock (what students see).** On the old site a course was recorded as
  finished only when its certificate page was opened, and the notice to the
  seminary was sent at the same moment. Student A's three missing notices (OT
  Survey, NT Survey, Preaching) are three of the seven foundation courses, so
  the catalog stayed locked. The new site records a course when its last unit
  is passed, and the front page catches up any course finished earlier. That
  catch-up missed two cases, now fixed in `public/assets/js/cts-record.js`:
  * courses whose progress is still under the old per-course storage names
    (14 courses, including Evangelism, a foundation course);
  * the single-page courses, Preaching (a foundation course) and Counseling.
  A student who passed all nine Preaching units before unit 7 was added (24
  Sept) keeps the course: it is recorded before the Preaching page renumbers
  their units (`CTS_WiseSpeak_Preaching.html`). The old-storage table is now
  in three scripts; `tools/verify-legacy-table.mjs` holds all three copies
  equal.
* **Tester mode** (`public/cts-curriculum.js`): `?ctstest=on` no longer does
  anything. The switch is `?ctstest=<the tester key>`, and the key is not in
  the repository. The small unlock square on a locked course page asks for the
  key, and the console route needs it too. The key is removed from the address
  bar once used. The placeholder "Course Tester" account is no longer uploaded
  to the seminary's records (`cts-sync.js`). Genesis's certificate page read
  `?ctstest=on` directly; it now reads the same stored switch. Genesis's 12
  lesson templates had a hidden banner reading "CTS TEST MODE — ?ctstest=on";
  it now reads "CTS TEST MODE". See `docs/course-tester-mode.md`.
* **Privacy page:** the list of what the seminary keeps gains "the language
  you read the site in, and any notes the seminary has sent you about your
  progress", and a paragraph on when the seminary may write (both languages).
* **Student tracker** (no page changes; `docs/student-tracker.md`):
  * a staff roster behind Cloudflare Access;
  * a daily note to students who have gone quiet;
  * a weekly summary to the seminary;
  * a returning student's history arriving as one completion notice, not one
    per course;
  * the sync now carries the student's language.
  Confirming an email no longer deletes the record of notices sent about that
  student.
* **Test:**
  * `tools/verify-completion.mjs`: an old-site student with the foundation
    finished and nothing recorded gets all seven courses and an open catalog
    from one visit to the front page.
  * `tools/verify-devmode.mjs`: `?ctstest=on`, a wrong key, the console and
    the unlock square all open nothing without the key.
  * `test/staff.test.mjs`: the roster and the notes, 78 assertions.
  * `test/api.test.mjs`: the single notice.

---

---

### 8w. Dr. Cook's answers of 29 Sept — 5 lessons, 2 units' questions, the Counseling page and the Pentateuch PDF changed

* **Matthew, Unit 5:** the three sections on the last petitions of the Lord's
  Prayer, written by Claude in #6, are replaced with Dr. Cook's own teaching:
  "Give Us This Day Our Daily Bread", "Forgive Us Our Debts, As We Forgive Our
  Debtors" and "Lead Us Not into Temptation". The Spanish is Claude's
  translation, marked "Translated automatically". Scripture in the Spanish
  follows the wording the course already uses (Mateo 6:11–13, 6:14–15, Lucas
  15:19, 22:42).
* **Matthew, Unit 3:** "Edgar, the great musician" → "Elgar", in both
  languages. The persecuted Beatitude section stays as written.
* **Radical Discipleship, Unit 13:** the hospital illustration is replaced with
  Dr. Cook's own account, "Jim's Last Words". Multiple-choice question 12 and
  short-answer question 4 asked about the old illustration and now ask about
  Jim.
* **Joshua 5:13–15 in NKJV wording:**
  * Old Testament Survey Unit 4: the heading, the quotation and the summary
    now read "Commander of the army of the LORD" and "Take your sandal off your
    foot, for the place where you stand is holy". Three of its questions
    changed with them. The fill-in's answer is now "Commander", with
    "Captain" and "Prince" accepted.
  * Joshua Unit 10: the same verses are quoted from the NKJV, and the Spanish
    from the RVG.
  * The Joshua course's own teaching keeps "the Captain", as Dr. Cook asked on
    27 Sept; only its quotations change.
* **Counseling 7.7:** "What does she think?" → "What does he think?". The
  Spanish now reads "su anciano … ¿Qué piensa él?".
* **Unchanged, as Dr. Cook decided:**
  * WiseSpeak keeps Philip's daughters "preached" in English and
    "profetizaban" in Spanish.
  * Every "Solomon" in Narrative Preaching refers to the author whose
    framework the course follows. The one mention of King Solomon is
    already "Salomón".
* **Pentateuch PDF certificate:** Dr. Ted Rogers, who wrote the course, is
  "Course Author" on it, and Dr. Cook is "Founder & Instructor", the roles the
  certificate page itself shows. Every other course is unchanged.
  `tools/verify-cert-pdf.mjs` checks both.
* **Still open:**
  * The Spanish course names from the current bilingual Certificate Maker.
    The copy in hand is the older English-only one.
  * The RVG wording checks listed in `_review/lesson-fixes/FOR-DR-COOK.md`.
* **Files:** `_review/lesson-fixes/CTSMatt-4.json`, `CTSRadical-4.json`,
  `joshua5-nkjv.json` (applied with `tools/fix-lesson-text.mjs`);
  `src/content/units/CTS/4.json`, `src/content/units/CTSRadical/13.json`;
  `public/CTSCounseling.html`; `public/assets/js/cts-cert-pdf.js`. The
  baselines were updated for exactly these pages.

---

### 8x. Course names and authors from the Certificate Maker (29 Sept) — the PDF, 18 catalog names, 34 certificate pages

* **Why:** Dr. Cook asked that the site's certificates use the names in the
  seminary's current, bilingual Certificate Maker, and that the website
  catalog use the same terms (e.g. "Ministerio Pastoral", not "Ministerios
  Pastorales"). Robert confirmed the co-authors on 29 Sept.
* **Source:** the Maker's course list is copied into
  `src/data/certificate-courses.json`: English name, Spanish name and
  author(s) for 44 courses. The authors are:
  * Pentateuch: Dr. Ted Rogers;
  * Christian Education: Andi Cook;
  * Romans and Practical Theology: Dr. Cook and Dr. Rogers;
  * Ruth and Esther: Glenda Rogers;
  * every other course: Dr. Cook.

  Counseling Situations is not in the Maker, so it keeps the catalog's name.
  "Parables of the Bible" is in the Maker but not on the site.
* **PDF certificate** (`cts-cert-pdf.js`, names from `cts-cert-names.js`, now
  written from that file):
  * Names are the Maker's in both languages.
  * Signatures follow the Maker: the course's author on the left as Course
    Author, the Seminary Director on the right.
  * On the Pentateuch, Dr. Rogers signs as "Course Author · Seminary Director"
    and Dr. Cook as "Founder".
  * On Romans and Practical Theology, both sign as Course Author.
  * Andi Cook and Glenda Rogers have no signature on file, so their names are
    printed in a script hand.
  * The Spanish wording is the Maker's: "Se otorga este certificado a",
    "Programa: Certificado de Ministerio", "Por la presente se hace constar
    que", and the Maker's body text.
  * The English track band reads "Certificate of Ministry Track".
  * The director signs as "Seminary Director", the Maker's default, where it
    was "Director of Education".
* **Catalog** (`src/content/courses`): 18 Spanish names now follow the Maker.
  Among them: "Hechos: Curso Intensivo" and the other intensives, "Personajes
  Bíblicos", "Adoración Cristiana", "Ministerio Pastoral", "Pentateuco", "La
  Doctrina del Espíritu Santo" and "Ética Pastoral y Cristiana".
  * Preaching is "Predicación": the Maker's "(WiseSpeak)" is left off the
    course's own name.
  * The English names are unchanged.
  * `tools/verify-catalog.mjs` lists the 18 renames and applies exactly those
    to the hand-written reference, so any other change still fails.
* **Certificate pages:**
  * Where a page names its course in Spanish, it now uses the Maker's name:
    title, heading, locked-page message, and the M.Div. and Th.M. diplomas'
    course checklists. That covers 34 pages across 17 courses.
  * "Profesor de Ministerios Pastorales" is Dr. Cook's title as a professor,
    not a course name, and is left as is.
* **Test:** `tools/verify-cert-pdf.mjs`, 112 assertions, now including who
  signs for a course by Dr. Cook, the Pentateuch in both languages, Romans,
  Ruth and Esther, and Christian Education.

---

### 8y. Spanish Scripture checked against the RVG (29 Sept) — 21 lessons, 3 units' questions, the Counseling page

* **Why:** Dr. Cook: "passages on the review list … should be checked against
  the RVG text rather than rewritten stylistically." The Reina Valera Gómez
  2010 is read at bibliaparalela.com/rvg, one chapter at a time.
* **What:**
  * Every verse on `_review/lesson-fixes/FOR-DR-COOK.md` was compared word
    for word. Nine were already exact; the rest are now the RVG's words and
    punctuation, together with other quotations of the same verse in the
    same course. The list of corrections is in that file.
    Fixes: `_review/lesson-fixes/rvg-check.json`, `rvg-check-2.json`.
  * **Galatians 5:22:** the RVG reads "paciencia". §8t had changed the
    quotations to "longanimidad" in the mistaken belief that it was the RVG.
    Galatians 6 and 8 and Practical Theology 9 now read "paciencia", as do
    the Galatians exam's model answers and one option.
  * **Joshua 5:14–15** in Spanish (Old Testament Survey 4, Joshua 4 and 10):
    "No; sino que he venido ahora como Príncipe del ejército de Jehová" and
    "Quita las sandalias de tus pies". The Joshua 4 exam's model answer
    follows.
  * **Counseling:** its ten Spanish scripture boxes quoted the Reina-Valera
    1960 and now quote the RVG, labelled "(RVG)". The Proverbs 18:13
    fill-in, multiple-choice and short-answer questions follow ("necedad y
    vergüenza"); "fatuidad" is still accepted in the fill-in. Its English
    boxes are still KJV.
* **Not done:** other courses' quotations of these verses. The rule has been
  applied course by course, not across the whole site.
* **Baselines:** updated for exactly the 21 lessons and 3 units changed.

### 8z. Dr. Cook's second review (29 Sept) — levels, wording, returning students

* **Associate counts only Associate work.** A course now counts toward a
  degree only at the level it was completed on. Certificate < Associate <
  Th.M. = M.Div. A course passed on the Certificate track (multiple choice
  only) counts toward the Certificate of Ministry, not the Associate; the
  Associate needs its 25 courses passed with the fill-ins (9 of 10), including
  the seven foundation courses. The browser keeps a new list,
  `cts_assoc_done_codes`; a student whose goal was already the Associate has
  everything they finished put on it once. The Worker stores `assoc` as a
  level and never lowers one (`migrations/0007_levels.sql`, `worker/awards.js`,
  `public/assets/js/cts-degrees.js`). The degree pages count through the same
  rules as the Worker; `tools/verify-degrees.mjs` tests every boundary
  Dr. Cook listed on both.
* **Associate page wording:** "ten fill-in-the-blank questions", not short
  answers; lists missing foundation courses.
* **One sentence about records, everywhere:** progress is saved in the
  browser and kept with the seminary under the student code; a confirmed
  email is needed only for a certificate (front page, every unit page).
* **Removed:** "four courses will get fill-ins in a later update" (front page,
  Before You Begin) — they all have them.
* **Course names in the records** no longer carry the certificate page's
  " |" ("Romans |" → "Romans"). Matching always used the course code, so no
  record changes; only names shown to staff do.
* **One email per history:** the browser no longer posts to the old Apps
  Script Sheet; the Worker's single notice is the only one.
* **Tester mode** turns itself off twelve hours after the key is given.
* **Tests:** `test/migration.test.mjs` (three returning students, one at each
  level), `tools/verify-degrees.mjs` (boundaries, 44 course
  IDs), `tools/verify-devmode.mjs` (the twelve hours; no records sent).
* **Backups:** `docs/disaster-recovery.md`.
* **Lesson and exam shown separately (30 Sept).** Every unit page opens on
  the lesson with a "Take the exam" button; opening the exam hides the lesson
  ("Back to the lesson" returns, answers kept), so the browser's Find cannot
  search the lesson for an answer (`assets/js/cts-exam-view.js`,
  `tools/verify-exam-view.mjs` on all 451 pages). A stopgap: the answer key
  stays in the page source until grading moves to the server, after cutover.

### 8aa. Dr. Cook's real-device beta pass (30 Sept) — Spanish, fill-ins, model answers, progress

1. **Spanish carries through.** 37 unit pages (Bible, Genesis, Galatians,
   Pentecostal) never loaded `cts-lang.js`, so they opened in English
   whatever the student had chosen. The unit layout now loads it on every
   unit, and the build adds it to every other page (`tools/inject-lang.mjs`:
   reading rooms, digests, certificates). It also stopped saving "English"
   whenever "Both" was chosen or a page used another class for Spanish, and
   it now puts back the student's language on pages that keep their own
   (the digests, the course certificates).
2. **Spanish text in Spanish.** The greeting's track name, the registration
   dropdowns and placeholders (`assets/js/cts-fields-lang.js`), the
   registration confirmation, the honours-readings box and the "Change track"
   button now follow the language switch. English that remains is in lesson
   text, illustration captions and a few course-specific labels (listed for
   Dr. Cook).
3. **Fill-ins ignore accents**, case and extra spaces: "geografia" is
   "geografía". A misspelling still fails, and ñ still counts ("ano" is not
   "año"). `cts-engine.js` and `cts-fill.js`.
4. **Model answers only under a real answer**: ten words and fifty characters
   (raised from six words on 2 Oct at Dr. Cook's request),
   per question, on every track (the Certificate track shows them on
   submit, and anyone can switch to it). The same rule on WiseSpeak and
   Narrative Preaching essays and Counseling's older essays.
5. **The build stamp** shows on the beta site and in tester mode only.
6. **A passed unit says so**: "Unit 2 passed — 2 of 13 units of this course
   passed", with the next unit (or the certificate) and the course's
   progress page, at the top of the page and in the result. Passed units
   carry a tick in the unit bar.
7. **The catalog button** went to the front page, whose course list is half
   way down on a phone; it now goes straight to the list (`index.html#catalog`),
   as does "All courses" at the foot of every unit.

Checked by `tools/verify-beta-pass.mjs`.

### 8ab. Dr. Cook's audit (30 Sept, afternoon)

* **Certificate of Ministry progress page** was covered by "This course is
  locked" for a student without the foundation; the course lock skipped
  pages whose names end in "Certificate", and this one does not. It is now
  exempt like the Associate, Th.M. and M.Div. pages; the certificate itself
  still needs the courses. `tools/verify-beta-pass.mjs` checks all four.
* **Tracker counts:** a student with nothing done showed 1/25 (Associate),
  1/12 (Th.M.) or 1/30 (M.Div.) toward the program. The `degree_progress`
  view counted the empty row its join gives a student with no completions.
  `migrations/0008_progress_counts.sql` makes it again; only the staff
  roster read these numbers. `test/staff.test.mjs` checks empty records.
* **Release label:** the build writes `/version.txt` (date and commit,
  `tools/write-version.mjs`); the beta stamp shows that. The hand-typed
  labels ("2026-09-15-testerbar1", and "2026-06-28-a7f3" on Before You
  Begin) are gone.
* **Front page:** "Begin wherever the Lord leads — there is no single starting
  point" now says to begin with any of the seven foundation courses.

* **Decided 1 Oct:** Next goes on only once the unit is passed, as on the old
  site ("Please pass Unit 1 first"); the unit numbers and a typed address
  still open any unit, and tester mode is not held back. How We Got the
  Bible and Deacon Family Ministry are both open without the foundation;
  Before You Begin now names both.

### 8ac. How the examinations work (1 Oct)

Dr. Cook asked that the seminary's view of testing be stated where students
see it: the exams are there to help students learn, not to trick them; the
goal is mastery; a student who falls short reviews the lesson and tries
again, as many times as needed. It is now on the front page (a step under
"How to Proceed"), on Before You Begin ("How the Examinations Work"), and
in a short form above every exam (`assets/js/cts-exam-view.js`). The wording
mentions the short wait between attempts (2 minutes on the Certificate
track, 15 on the master's tracks), which the engine enforces.

### 8ad. Dr. Cook's answers (2 Oct)

* Biblical Languages 5: "YHWH (Yahvé; tradicionalmente «JEHOVÁ»)".
* Life of Christ 1: "El Verbo fue hecho carne" stays. Both now marked reviewed.
* Model answers appear under a short answer of at least ten words and fifty
  characters (was six words), in the unit engine and the three single-page
  courses.

### 8ae. Parables of the Bible, the Master's textbooks and their tests (3 Oct 2026) — 15 unit pages, 1 certificate, 1 reading room and 18 textbook pages added; 77 unit pages, 2 course pages and the front page changed

Dr. Cook's October delivery (`CTS-2026.1-Nine-Book-FINAL`), the first course
to go through `docs/adding-a-course.md`.

* **Parables of the Bible**, the 45th course: 15 units, each with the lesson,
  20 multiple-choice, 10 short-answer and 10 fill-in-the-blank questions, on
  the one engine. Dr. Cook's own engine in the delivered pages was not used
  (a wrong multiple-choice click highlighted the right answer; 100 characters
  of filler revealed the model answer); `tools/import-parables.mjs` took the
  content only. The four illustrations are files (`assets/img/parables/`), not
  200 KB of base64 each. The honours card on each unit became the standard
  honours box; the reading room is `CTSParablesReadings.html` (its five
  readings, as delivered; the attestation also writes the standard
  `cts_honors_v1:Parables` record the certificate reads). The certificate is
  the standard one (seal, signatures, verification code, registration,
  completion recorded when unit 15 is passed) in place of the delivered page,
  which kept its own progress key and reported nothing. The card sits after
  Bible Characters II; the course is locked like every elective. Course count
  44 → 45 on the front page, About, the Catalog page and its structured data,
  and `tools/verify-degrees.mjs`. Spanish titles and text are Dr. Cook's.
* **Nine textbooks**, English and Spanish, converted from the Word masters and
  read on the site (`CTSTextbook<Name>.html`), with the PDFs to download; a
  box on every unit of the nine courses (and on the two single-page course
  pages) and a section on the front page. The English Deaconship book had no
  heading styles and was reflowed — a styled master is wanted.
* **Nine textbook tests** on separate pages (`CTSTextbook<Name>Test.html`):
  fill-in-the-blank only, 20 drawn from 40 each attempt, 18 to pass, marked
  without regard to capitals, accents or punctuation, locked after a failure
  for the student's usual wait. Passes are kept in the browser only; whether
  they count toward a master's completion is still to be decided. The
  test-bank Word and PDF files (answers) are not published.
* **The checks** know about added courses now: `ADDED` in
  `tools/verify-catalog.mjs` and `tools/verify-gating.mjs`, and the gating
  baseline records 45 cards. New: `tools/verify-textbooks.mjs` and
  `tools/verify-textbook-test.mjs`. Baselines re-recorded with the new course
  and the textbook box (`tools/content-baseline.json`,
  `test/fixtures/lesson-render.json`).

* **The front page's catalog link from a certificate** landed about 260px
  past the course list: the browser works out where to scroll while the page
  is still in the fallback font, the web fonts arrive, everything above the
  catalog gets shorter, and the smooth scroll overshoots (the certificate
  pages load no web fonts, so the hop always fetches them). Found by
  `tools/verify-beta-pass.mjs` on this branch and on `main` alike; the front
  page now scrolls to the hash again once the fonts are in. One script line in
  `src/body/index/tail.html`.

Details: `docs/textbooks.md`.

### 8af. Dr. Cook's answers on the textbooks (4 Oct 2026) — 15 lessons, 13 certificate pages, the engine, the sync, the Worker

* **A textbook pass is part of the student record** (`textbook_results`,
  migration 0009; the sync carries it, earliest time wins) **and on the M.Div.
  and Th.M. tracks the course is complete only when the textbook test is
  passed** (Dr. Cook, 4 Oct). The last unit's "passed" panel sends a master's
  student to the test; the certificate page holds the diploma and says why
  (`cts-textbook-gate.js` on the nine courses' thirteen certificate pages);
  passing the test completes the course on the spot and syncs it; the Worker
  holds a master's-level completion and refuses the course certificate until
  the pass is in the record. Certificate and Associate students are not held.
  The books and tests stay open to everyone.
* **Parables exam headings**: "Unit N Exam — 30 Questions" and the old
  "answer 1–20" instruction said what the delivered engine did; the page
  carries 40 items and the one engine applies the rule by track. Every unit's
  heading is now "Unit N Exam" and the note says what each track completes
  (the sentence from the registration card). Dr. Cook's request.

### 8ag. Dr. Cook's Add-ons (4 Oct 2026) — 45 reading rooms, Genesis and World Religions

* **Every reading room keeps its five CTS digests and the honours rule** (any
  three, in full, on your honour). Below them, 41 rooms gain the ten-work
  public-domain shelf from the delivery as further study, with no selection
  and no "included in your course download" (`tools/reading-rooms.mjs`,
  `src/data/reading-shelf.json`). The 25 rooms without an honours attestation
  gain one, recording under the code the certificate PDF reads.
* **Genesis Intensive** units gain the honours box (its room was unlinked);
  its 40-question bank becomes the required-reading test. **World Religions**
  gains a Required Readings page beside its room and its own test. Both tests
  follow the textbook rule (§8af) and accept three to five answers per
  question. Not a change to any lesson's text; the twelve Genesis templates
  gain the partial, and the Genesis and World Religions pages the readings box.

Details: `docs/reading-rooms.md`.

### 8ah. Dr. Cook's external beta audit (4 Oct 2026, evening)

His five findings, and the site-wide checks he asked for, run on the working
copy rather than on the pages he happened to see.

* **The exam rule names every track.** 716 blocks in 385 lessons said
  "Certificate students: Answer 1–20. M.Div. / Th.M. students: Answer all
  30" (or one of eight variants, some with rules the one engine does not
  apply: a 70/30 weighting, a 15-minute lock for every track, "you will be
  redirected to your certificate"). Each is now the sentence Dr. Cook
  approved for Parables (§8af), naming the Certificate, the Associate and the
  master's tracks; courses that split the rule over two blocks keep two
  blocks; headings no longer count "30 Questions" on a page that asks 40.
  The Spanish is rewritten with the English (its `from` hash reset).
  `tools/fix-exam-instructions.mjs`; `--check` fails on any old wording.
  Ethics' ten pages already named the Associate; their headings lose the count.
* **Old track pickers hidden.** New Testament, Biblical Languages, Ruth &
  Esther and Evangelistic Preaching still showed their own engines' track
  pickers: no Associate, not connected to grading, and Ruth & Esther's stored
  the track as "undefined". The engine hides them; the track is chosen at
  registration and named in the greeting. CTSBible's working buttons stay.
* **"Included in your course download"** is gone from 47 pages (reading
  rooms, the honours page, the Stage 1 anthology), English and Spanish:
  the readings are "available here on the site". The "Reading offline"
  headings and "on your device, with no internet connection" go with it.
  `tools/fix-download-wording.mjs --check`. CTSResources.html keeps
  "offline": it describes third-party apps that are.
* **A course with a textbook or required readings** is complete on the
  M.Div. and Th.M. tracks only with its test passed (§8af); the front page's
  How to Proceed, Before You Begin's levels, the Counseling course page and
  the locked text of the 17 certificate pages of those eleven courses now
  say so. The hold note (`cts-textbook-gate.js`) was inside a hidden wrapper
  on Doctrinal Preaching's certificate while the units were unfinished; it
  now moves above the outermost hidden wrapper.
* **Privacy page**: what the seminary keeps now lists test passes and course
  completions; deletion names them; "what is held" counts test passes; it
  says honours readings stay in the browser.
* **Spanish lesson missing on 20 units.** Holy Spirit and Life of Christ
  ship their Spanish as `<div id="teach-es" class="hide">`; the stylesheet's
  `.hide{display:none!important}` won, and a Spanish reader saw no lesson
  at all. One rule in `cts.css`. Found by rendering all 841 pages in each
  language and comparing the visible text section by section; no other page
  differs by more than ordinary translation length. World Religions is at
  parity (Spanish 6–14% longer than English in every unit).
* **"44 courses"**: the Catalog page's intro (both languages) and `llms.txt`.
* **World Religions Required Readings**: direct links to the five works
  (Internet Archive, Project Gutenberg), three for the primary texts.
* **Further Study shelf: direct public-domain links.** 305 of the 336 web
  searches on the 41 shelves now open the work itself (Internet Archive,
  Project Gutenberg, CCEL, Wesley Center), each checked for title, author, a
  pre-1930 edition and an open copy; 31 stay searches where no dependable
  legal copy exists. Seven dead links in the delivery replaced. The honours
  rule (any three of the five digests) is untouched. `docs/reading-rooms.md`.
* **Fill-in accepted answers.** 2,546 alternatives added across the 5,050
  unit fill-ins (synonyms, plural/singular, fuller forms, digits, standard
  spellings), each kept only after a strict question-by-question review;
  7,512 drafted forms were rejected. 894 questions now accept three or more
  in both languages; most of the rest test one specific name, term or
  Scripture word and are listed for Dr. Cook. `_review/fill-ins/variants/`
  (README, per-course proposals, kept and removed lists);
  `tools/fill-variants.mjs`. Baselines re-recorded (content, prose, lesson
  render).

### 8ai. Dr. Cook's answers and the doubled completions (5 Oct 2026)

* **Fill-ins:** a question keeps fewer than three accepted answers when only
  one or two are genuinely correct (Dr. Cook). No change; `fill-variants.mjs
  --check` lists them.
* **World Religions Required Readings:** "catalog course 44" (and "course
  26" for Cults & World Religions) removed, English and Spanish.
* **Deacon Family Ministry certificate** in Spanish: every line, the locked
  notice, the buttons and the name prompt, with a language button and the
  student's saved language. 1 Timothy 3:13 in Spanish is RVR 1960 wording,
  to be checked against the RVG. The page also named an Associate student's
  track "Certificate Track"; it now says Associate of Divinity.
* **One course, one completion.** A returning student's record held a
  course twice (Dr. Cook: 29 completions for 15 courses). The Worker stored
  whatever code a browser sent, and returning students' browsers sent old
  forms beside today's codes. On 5 Oct production held 103 completion rows
  under 43 codes; 51 rows were the whole certificate file name
  (`CTSOTSCERTIFICATE`, `CTSOTSTHMCERTIFICATE`, `ETHICS_CERTIFICATE`) beside
  `CTSOTS`. Four courses' old file names also differ from today's codes
  (`CTSCOUNSELING` for `COUNSELING`), and the degree pages left non-course
  codes ("CTS", "CTSASSOCIATE"). The roster and `degree_progress` count rows;
  the degree check counted codes. `canonicalCode()` (`worker/awards.js`) now
  maps every reported form to today's code, keeping the level a
  `...MDIVCERTIFICATE` / `...THMCERTIFICATE` name records, and drops
  non-courses, at sync and in the degree check.
  `migrations/0010_course_codes.sql` merges the rows already held (higher
  level, earlier date kept; a course held only under its file name is kept
  under today's code) and removes non-course codes. `test/api.test.mjs`
  holds it; the degree tests now use real elective codes.
* **The Google tracker sheet** got the same completion under two names:
  `cts-completion.js` posted the name parsed from the page title ("Romans |")
  while the Worker's notice used today's catalog name. It now posts the
  certificate's name from `cts-cert-names.js` and the course `code`, which
  the sheet can match on.

### 8aj. Pages by language and the source option (7 Oct 2026)

* English keeps the existing addresses; Spanish uses `/es/<same file>`, and
  French uses `/fr/<same file>`. The build makes all three from the same
  content. French currently displays a translation-pending notice and English
  fallback; these routes are excluded from indexing until reviewed content exists.
* English / Español / Français chooses a page. A separate source checkbox
  shows English beside translated lesson text on desktop, below each block on
  phones, and below exam wording. It is absent on English pages. Reading rooms
  and the honors page use the same controls.
* Saved language choices redirect old links; explicit choices override them.
  Saved Both becomes Spanish with source on. Progress, answers and reading-room
  selections keep their existing keys. Canonical and language-alternate links
  connect the versions; the Spanish sitemap follows the English inclusion policy.
* Reading paragraphs now pair within digest headers and body sections.
  Existing Spanish digests that condense multiple English paragraphs keep the
  corresponding runs together. Unclosed shelf-title spans in eight rooms and
  a stray nested quotation in the New Testament room are repaired, so later
  content stays outside the language label or quotation; no new translation
  is written.
* Course JSON and question banks are unchanged. Old Testament Survey is the
  confirmed French pilot; Wayne can draft Unit 1 separately while the safe
  translation import and French interface are completed. See
  `docs/language-pages.md` for the page contract and validation.

### 8ak. French pilot preparation (7 Oct 2026)

* Shared-unit registration/navigation, exam-view buttons and exam-engine
  greetings, feedback, progress counts and retry messages have French drafts.
  Course-specific static wording, catalog, reading rooms and student-code
  dialogs still need translation. Untranslated course pages retain fallback
  notices; no French course content is published by this change.
* The translation tool preserves reviewed and unmarked translations, even
  stale, and translates lesson blocks plus prompts and answer-key fields in
  the same pass. The schema preserves extra language keys and checks translated
  question completeness, option counts and one blank per fill prompt.
* Old Testament Survey Unit 1 is confirmed. A tag-only copy proves its 87
  blocks and 40 questions survive the build; canonical content is restored.
  Wayne's Markdown draft and qualified French review are still pending. No
  paid provider is connected. See `docs/french-pilot.md` for the review steps.

## Required email at signup (12 Oct 2026)

Wayne requires an email for every new signup. The English/Spanish registration
card marks email required and rejects blank, whitespace, the old dash placeholder
and malformed addresses before saving. The Worker applies required-field,
length and basic email-format validation before creating any student account,
including separate registrations. Verification remains separate from enrollment.
Existing account lookup, access and sync remain unchanged, with no database
migration or backfill. Browser-only legacy records need email before creating
a server account; their local progress remains intact. Reminder and certificate
verification rules are unchanged. API and browser tests cover rejection and
signup before verification; a synthetic pre-existing email-less account checks
continued sync and reminder exclusion.

## Two ways to confirm email (12 Oct 2026)

A general confirmation page, linked from registration, Save / Restore and
certificate registration, lets students confirm before certificate time without
blocking study. Each bilingual confirmation email offers both a six-digit code
and an expiring link. Both use the same one-use challenge; expiry, resend limits
and wrong-code limits remain in effect. The link asks for an explicit Confirm
email button press and never signs the recipient in or replaces the student
account on that device. Certificate pages continue to accept codes; reload
after confirming by link to register and receive the certificate. Deployment
needs `0012_email_links.sql` before the Worker. See `docs/student-records.md`.

## French landing page (12 Oct 2026)

The French `/fr/index.html` now translates the complete landing page: introduction,
faculty, program requirements, all 45 course cards, nine textbooks, two reading
lists, FAQ, contact/footer, country and form options, and registration/recovery
messages. Page titles, descriptions, social metadata and FAQ structured data are
French too. The catalog and language FAQ explain that some French courses have
provisional translations for review, with English fallback where no translation
is available. Course content remains subject to its existing publication review.
The French Scripture quotation is attributed to Louis Segond 1910.

French copy lives in `src/data/french-landing.json`, keyed by its exact English
source, with the page-specific build adapter in `src/lib/french-landing.ts`.
Changed source copy without a translation fails the build. Course lesson and
answer-key data are untouched. Registration program values and student progress
keys retain their existing values; dynamic messages use the shared language
renderer. The source checkbox still shows the corresponding English.

`tools/verify-french-landing.mjs` checks complete French coverage, catalog links,
metadata, desktop/phone layout, the source checkbox, signup validation, saved
registration and recovery messages, plus English/Spanish signup confirmations. It runs in `test/run-tests.sh` and blocks
API writes while testing with synthetic data.

## French Batch 2 findings: John, Matthew, Acts, Romans (12 Oct 2026)

The French Batch 2 review (PR #68, `_review/french/BATCH2-FINDINGS.md`) listed
problems in the English site. Each was checked against the lesson, question,
key and model together and against Scripture or historical sources; the
disposition of every finding is in `docs/batch2-findings-disposition.md`.

* **Lessons and questions, English and Spanish together** (28 lesson files,
  units in all four courses): wrong keys (Acts 6, 8, 11; Romans 1),
  keys the lesson did not support (Acts 1, 11), exam items the lesson did not
  teach (a sentence added to the lesson, or the item reworded), model answers
  that contradicted their lesson, a duplicate MC (Acts 4 MC 18 replaced), and
  factual slips in names, numbers, dates and references (e.g. tetelestai is a
  Greek word; Acts does not end "mid-sentence"; Romans 1:18–3:20 is 64 verses).
  MC answer positions are unchanged except where the replaced item says so.
  Spanish translations were revised in the same edit and keep status `human`
  with their source hash refreshed, as in §8ah; they were written by an AI
  agent and want a Spanish reader's check. Romans 2 b026 now quotes the RVG
  exactly ("una mente reprobada").
* **Short-answer keywords** (411 of 460 questions): copied questions no longer
  pass in either language; models and independent correct answers still pass.
  `docs/short-answer-keyword-repairs.md`; held by `test/sa-keywords.test.mjs`.
* **Not changed:** 20 theological or editorial choices (election, eternal
  security, Romans 7, the end times, denominational framing, Phoebe/Junia,
  French edition conventions, diagram language) are listed for Wayne and
  Robert in the disposition file.

Content, prose and lesson-render baselines re-recorded for these edits.

## Missing Genesis short-answer grading (14 Oct 2026)

Missing or empty short-answer keys no longer count as correct. Master's exams
with incomplete criteria show an unavailability notice and refuse submission
without losing answers, awarding progress or starting a retake lock. Genesis's
120 questions still need reviewed grading criteria; this safeguard contains the
automatic-pass path while that work is pending. Earlier progress and the
Certificate/Associate assessment rules are preserved. See
[the safeguard and release limits](genesis-grading-safeguard.md).

## How to check any of this yourself

```
node tools/lesson-status.mjs             # every block's translation state
node tools/verify-lesson-render.mjs      # all 451 pages against the reference
node tools/prose-baseline.mjs check dist # 25,773 recorded text blocks
node tools/verify-editable.mjs           # is every word reachable from the CMS
node tools/verify-partials.mjs           # partials and templates still agree
```

The reference in `test/fixtures/lesson-render.json` was re-recorded after each
change listed above, so it now encodes the site *with* these changes. The
commits are the audit trail: `git log -- src/content/lessons` shows each one,
and every change here was proved to alter only what it claims to — the page
was re-rendered with the change backed out and compared against the previous
reference, element for element.

## 14 October 2026 — Wayne's editorial reconciliation

Reading rooms distinguish historical authors' perspectives from settled CTS
doctrine. Three Wesley shelf descriptions now attribute Arminian views to
Wesley; Acts 6/7 lessons and model answers accommodate supported Reformed and
Arminian readings. Blaikie's Joshua readers and entry pages carry a notice on
historical racial and colonial language. French uses « Grande Commission »
and ordinary « séculier », retaining non-sacred « profane » and supplied
Scripture quotations for review. Old Testament Survey's Fido anecdote,
daily-funeral estimate and Meribah chronology are corrected against sources.
Pentecostal Q24/Q31 and World Religions Q27 now ask only what their assigned
texts support. Revised unfinished attempts restart without retaining old
failure waits; valid prior passes remain saved.
Details, source links and remaining requirements:
[Wayne reconciliation](wayne-reconciliation-2026-10-14.md).

Completion keys, MC answer indexes and grading thresholds are preserved.
Regression expectations are updated only for the deliberately changed
paragraphs, keyword fingerprint and affected rendered elements, with the
previous beta build used as the comparison. This does not implement server
grading or authorize production publication; French remains in review.

### Content fixes found while drafting grading rubrics (15 Oct 2026)

Robert asked for these to go to production ahead of AI grading. They are AI-written corrections, not yet reviewed by faculty. Every change, with before and after, is in `docs/content-fixes-2026-10-15/` (one file per batch) for Dr. Cook's review.

* **Model answers written** where only French existed (CTSCE, CTSCH, CTSLA; 310 questions) or where English and Spanish were placeholders (CTSGenesis; 100 questions). CTSLA's English and Spanish keyword lists were separated; they had been one mixed list.
* **Model answers corrected** where they contradicted their lesson or stated what the lesson does not support, across about 30 courses and the single-page courses (Counseling, Narrative and WiseSpeak Preaching, Ethics).
* **Questions reworded** where the lesson does not cover them or miscounts (for example "four titles" → "five", "three rules" → "four"), including Ruth and Esther unit 6 and Systematic Theology units 4–6.
* **Typos**: "imminent" → "immanent" (Worship 1), "Conable" → "Constable" (Ruth and Esther 5), literal `&mdash;` and other entities (CTSAL, Psalms).
* **CTSLA lessons** (approved by Robert): the unit 11 summary table, the unit 10 and unit 11 summaries, Romans 1:16–17 and the Luther and Erasmus dates in unit 9 (`la-lessons.md`).
* **Not changed (for Dr. Cook)**: contested doctrine; the lesson that misquotes 1 John 1:7 (CTSPT 2); the "four titles" sentence in the CTS unit 9 lesson; "a dozen words" in CTSLA unit 11.
* Spanish and French were changed with each English change, and are marked machine-written (`tr.*.status = machine`, `from` = the new source). Every model answer passes its keywords in every language, and no changed question passes as its own answer. The content, prose and lesson-render baselines were re-recorded for these pages only.

## 15 October 2026 — Home header navigation

At Robert's request, Course Catalog now sits in the sticky home header beside
the language selectors, with a wrapping layout on phones. The student-sync
script no longer inserts the master's requirements paragraph above every page.
Requirement dates still load and completion checks are unchanged; program and
course pages retain their existing requirement explanations.


## Wayne’s reading and examination review — 15 October 2026

All textbook and required-reading exams now give correctness feedback during an
attempt and source-linked teaching explanations for missed questions after
submission. Available readings and tests are easier to find; course boxes
distinguish optional honors from master’s assigned readings, and Torrey’s page
clearly labels the five excerpts. Native language controls and fully translated
pages resist browser retranslation. See [the change and verification record](wayne-feedback-2026-10-15.md).

## 19 October 2026 — exam counts, French reading-room labels, chart languages

Three exam banks were shorter than the rest of the seminary. Pentecostal units
1–12 had 7 multiple-choice questions, Counseling Situations units 0–12 had 10,
and Ruth and Esther unit 1 had 18. Each is now 20, with the fill-in and
short-answer banks left at 10. A certificate still passes at 90 percent, which
is 18 of 20. Ruth and Esther unit 1’s heading now says `(20 · 90%)`. The new
questions are marked machine-written in French and want a reader’s check.

Chart and timeline labels that were drawn twice — English on one line, Spanish
on the next, with the French of the Spanish line copied from the English —
are one label now. The page shows the reader’s language. Spanish that was
already on the page is marked human. Spanish written for a label that had
none, including dates (`c. 2000 BC` → `c. 2000 a. C.`), is marked machine.
Hebrew and Greek letters, Strong’s numbers, and names that are the same in
each language stay as they are.

Reading-room digests were already in French. The honors list a script builds
after the page loads was not: it showed the English title, and two checks
(“enter your name”, “check the box”) had no French. Each shelf title now has
a French title, the list uses it, and those checks speak French. So does the
note that appears once three readings are chosen. The record kept in this
browser is still the English title.

## 26 November 2026 — English errata found by the Portuguese and Tamil translators

Dr. Cook approved fixing the errors in the English that the translators found
(the list and each worker's report are in assessment-keys
`review/english-errata-2026-11-26/`). AI-written corrections, for faculty review.

* **Answer key:** New Testament Survey unit 12, MC 10 → C (Old Testament
  prophetic imagery, as the lesson teaches).
* **Pastoral Ministry unit 12** (b027 and MC 10): Dr. Cook's career in the
  right order — pastor, Canadian Southern Baptist Seminary, Louisiana prison
  chaplaincy (Rayburn, then Deputy Warden at Elayn Hunt), Lakeside
  Presbyterian and Chapala Theological Seminary.
* **About 85 lessons and 350 questions in some 50 courses:** wrong counts,
  verses, dates and names; garbled or duplicated text; questions, models,
  keywords and rubrics that tested what the lesson does not teach; glued or
  truncated keywords that could never match (CTSCG, CTSCS); Christian
  Counseling unit 8 MC 11–20, which repeated MC 1–10, replaced.
* Every changed language was changed with the English and is marked
  machine-written from the new source. `tools/fix-questions.mjs` (new) applies
  question fixes across the public and private halves and re-stamps them.
* Not changed (for Dr. Cook): Wesleyan 3 unit 9 (a unit from another course),
  Reformed 1 file numbering, the static Ethics/Narrative/Counseling pages,
  third-person "Wayne" in older question stems, and the Ice-Box Cookie story
  setup in Apologetics unit 1.
* Content and prose baselines re-recorded.

## 7 December 2026 — Dr. Alex Hennis's revisions of Pentecostal Courses 3, 4 and 5 (CTSElecPC3–5)

Dr. Hennis finished reviewing all five courses on 30 November 2026; Dr. Cook asked on 7 December for his revisions of Courses 3–5 to go onto the site.

- **Lesson text, all thirty units:** his revised text, prepared on 1 December on `content/hennis-pc3`, `-pc4` and `-pc5` (with the fact-check corrections from the integrated review already applied), brought onto current beta. Those branches were 203 commits behind and predate Haitian Creole, so each lesson file was rebuilt block by block: a block whose English did not change keeps beta's current text in every language (including later Tamil and Portuguese fixes); a changed or new block takes the branch's text. 478 blocks changed or new. Each unit gains his "Review and Reflection" questions (ungraded) and "Sources and Verification Notes".
- **Translations:** Spanish, French, Swahili, Portuguese and Tamil of the changed passages from the 1 December branches (marked `machine`). Haitian Creole of the 478 changed blocks: 123 reused word for word from Courses 1–2 and other courses (credit line, biography, headings), 355 written by Claude following `docs/creole-glossary.md`; all marked `machine`. Every Creole block was checked to keep the English HTML tags, source markers ([U…]) and links.
- **Credit:** the same as Courses 1 and 2: every unit reads "Contributing author and primary reviewer: Dr. Alex Hennis, Global University" and "Revised edition"; Unit 1 carries his biography; the catalog description names him.
- **Exams (113 questions):** Dr. Cook decided on 7 December that the exams could be aligned with the revised text without going back to Dr. Hennis. 34 questions in Course 3, 38 in Course 4 and 41 in Course 5: MC stems and options, short-answer prompts, model answers, keywords and rubrics, and fill-in prompts and answers, rewritten so no question rewards wording the lessons no longer use. Answer positions unchanged. One answer changed: Course 3 unit 9 fill 5 (Max Weber is no longer in the lesson) now asks for "accountability". Course 4 unit 2's "anxious bench" became Finney's own "anxious seat" (English-only typo fix; "bench" still accepted). All six translations written by Claude and applied with `tools/fix-questions.mjs` (marked `machine`). Keys: assessment-keys PR #130.
- **Citation checks, settled by Claude on 7 December:** the Assemblies of God has, as far as we can find, no position papers titled "Mental Health and Mental Illness" or "Worship and Praise" (neither appears in its published list of papers). Course 3 units 6–7 and Course 4 unit 6 now cite the AG News article "Mental Health Matters", labelled as a news article, not a position paper; Course 4 unit 2 cites the real paper "Worship in the Bible"; Course 4 unit 3's duplicate entry [U3.2] was removed (no lesson text cited it). Ziefle's dissertation (Course 5 unit 10) is a Princeton Theological Seminary Ph.D., 2010; Northwest University only hosts a copy, and the note now says so. The repeated Gordon Fee sentence in Course 5 unit 6 was removed in all languages.
- Prose baseline re-recorded for the 30 units.

## 26 December 2026 — Language Appreciation, Units 1, 2 and 4 (CTSLA)

Approved by Dr. Cook on 26 December 2026.

- **Lesson text, seven blocks (u1 b038; u2 b047, b048, b080, b090; u4 b022, b024), all seven languages:** *zakar*/*zakhar* no longer explained by carrying a weapon; *bara* has God as its subject when it means "create" (Joshua 17:15 noted); *Abba* no longer called a toddler's word; *chesed* is "covenant love"; *kotevet* replaced by *ketav*. Translations by Claude, marked `machine`.
- **Exams:** unchanged. Some questions and model answers still use the old wording.
- `test/fixtures/prose-baseline.json`: only those blocks' 14 hashes (English and Spanish) replaced.

## 1 December 2026 — Dr. Alex Hennis's revision of Pentecostal and Charismatic Theology (CTSElecPC2)

Approved by Dr. Hennis on 29 November 2026 ("Go ahead with the previous two", covering Courses 1 and 2).

- **Lesson text, all ten units:** his revised text from Part 4 of the integrated review draft of 28 November (with its six fact-check corrections already applied) replaces the old paragraphs: 78 changed paragraphs, 96 new ones (counting the two new headings in each unit), 3 removed. Each unit gains his "Review and Reflection" questions (ungraded) and "Sources and Verification Notes". Those two headings reuse Course 1's translations.
- **Translations:** Spanish, French, Swahili, Portuguese and Tamil of the changed and new passages were drafted by DeepSeek (aiba-tasks `ht-jobs`, jobs `pc2-es` … `pc2-ta`, about $3.30 in all) and checked by Claude for lost source markers, links and formatting (four repaired). All are marked `machine`.
- **Credit:** the same as Course 1: every unit reads "Contributing author and primary reviewer: Dr. Alex Hennis, Global University" and "Revised edition". Unit 1 carries his biography.
- **Exams:** the 25 exam edits from Part 3 of the review draft (MC stems and options, a fill-in prompt, prompts, model answers, keywords and rubrics), applied with `tools/fix-questions.mjs`; answer positions unchanged. Translations by DeepSeek (jobs `pc2x-*`), except Portuguese, written by Claude. Keys are in assessment-keys `074e739`.

## 30 November 2026 — Dr. Alex Hennis's revision of History and Development of Pentecostalism (CTSElecPC1)

Approved by Dr. Hennis on 28 November 2026 ("I'm all good with your decision on Course 1").

- **Lesson text, all ten units:** his revised paragraphs replace the old ones (203 lines), with the 14 fact-check corrections from the integrated review draft of 27 November applied in every language. Each unit gains his "Review and Reflection" questions (ungraded) and "Sources and Verification Notes". 98 new blocks in all.
- **Translations:** Spanish, French, Swahili, Portuguese and Tamil of the changed passages were drafted by DeepSeek (aiba-tasks `ht-jobs`, jobs `pc1-es` … `pc1-ta`); the corrections were then applied in each language by Claude. All are marked `machine`.
- **Credit:** every unit now reads "Contributing author and primary reviewer: Dr. Alex Hennis, Global University", and the "Interim edition" note becomes "Revised edition". Unit 1 carries his own 196-word biography.
- **Exams:** the 44 exam edits from Part 3 of the review draft (10 MC stems, 6 MC option sets, 6 fill-in prompts, 16 model answers, 6 keyword sets), applied with `tools/fix-questions.mjs`; answer positions unchanged. Translations by DeepSeek (jobs `pc1x-*`). Keys are in assessment-keys `d072720`.

## 27 December 2026 — Old Testament Survey, units 1–3: seven Scripture corrections

Approved by Dr. Cook on 27 December 2026. Found in ChatGPT's review of the Indonesian draft and checked against the text. All seven languages.

- **Unit 1:** Babel: "so that the building stopped" (Genesis 11:8), not "the tower could not stand". Abraham names "the place" (Genesis 22:14), not "the mountain". Abraham "became a type of God the Father", no longer "the only man in Scripture". Jacob "walked away limping" (Genesis 32:31), not "limped for the rest of his life". Fill-ins 8 and 9 follow.
- **Unit 2:** Moses was "the adopted son of Pharaoh's daughter" (Exodus 2:10). The sun is darkened "for three days" (Exodus 10:22), not "at noon".
- **Unit 3:** Israel was brought out of Egypt "by the blood of the lamb" (Exodus 12), not "by His blood".
- **Exams:** no answer or accepted answer changes. One explanation and two model answers change in the private assessment-keys repository.

## 2 January 2027 — Christian Worship, Lesson 8 and textbook chapter 9 (CTSWorship)

Approved by Dr. Cook on 2 January 2027.

- **Lesson 8 (b021), all seven languages:** "It is the most important because" became "I see it that way because", and one sentence was added: "Other faithful pastors would give that place to the preaching of the Word or to the Lord's Supper." Translations by Claude.
- **Textbook chapter 9, all seven languages:** the Orthodox are named among the churches that baptize infants. Word masters and PDFs remade.
- **Exams:** unchanged.
- `test/fixtures/prose-baseline.json`: only that lesson block's two hashes (English and Spanish) replaced.

## 2 January 2027 — Christian Worship textbook, four new chapters (CTSWorship)

Asked for by Dr. Cook on 2 January 2027; he approved summaries of the chapters and had them translated.

- **New chapters 17 to 20, all seven languages, before the Conclusion:** Personal and Family Worship; Pentecostal and Charismatic Worship; Contemporary Worship; Worship for Special Occasions. English by Claude. Translations by DeepSeek from a verse sheet (RVG, Louis Segond 1910, SUV, Almeida RC, Tamil Union Version, Bib La), checked by Claude: blocks, numbers, tags and every quoted verse by script, sensitive passages by reading. No native reader has seen them.
- Nothing already in the book changed; old heading ids are kept and the new headings are 92 to 119.
- Word masters: two paragraph styles they named but did not define are now defined, so bullets and numbers show in every program.
- **Exams:** unchanged.
