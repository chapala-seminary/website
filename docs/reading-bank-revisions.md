# Revised private reading banks

A published reading revision has an immutable grading scope,
`rd:<canonical-slug>@<keyRevision>`. URLs, local-storage keys, course codes and
`textbook_results` keep the canonical slug. A new scope starts a new sitting;
old open/pending/closed attempts continue to name their original questions.
Their caches, faculty rulings, queued answers and scores cannot be reused for
new questions. Failed-attempt waits apply across the canonical scope and every
retained revision. Prior passes and their earliest dates are preserved.

For the first versioned release, retain the exact deployed public manifests,
private keys and catalog metadata in the private checkout under
`reading-releases/<revision>/legacy/`. Its manifest hashes every archive file;
`row-hashes.json` pins the deployed server rows. The importer emits those exact
legacy rows plus the selected new bank. It never changes the legacy rows during
the old-Worker/new-assets deployment overlap. The new Worker then recognizes the
new scope, while saved old clients and pending work keep their original keys.

Public `test.revision` must equal `keyRevision`. Shadow submissions also carry
the versioned scope. The importer uses `readingQuestions` to select the versioned
private bank; page generation and server grading must not use different loaders.

The sync planner validates every immutable legacy/versioned row before writing
any key batch. It refuses changed data at a published identity, and retains
older versioned rows when a later revision becomes current. Static key/accepted-
variant corrections require a new revision. A faculty override remains usable
for its existing question identity; `apply-accepts` refuses to edit a published
revision in place.

Teaching-review assets for current banks include `@<revision>` in their file
names and carry the matching revision in JSON. Old unqualified teaching assets
are archived privately; they are not replaced with new-source passages. Old
passed attempts retain their original prompts, individual answer feedback,
recorded outcome and credit. Their historical teaching excerpt may be absent.

For a later release, declare `legacySourceRevision`, `previousRevisions` and
`reviewLanguages` in its private manifest. The first resolves the original
canonical archive without modifying it. Each previous version lives in
`reading-releases/<revision>/history/<previous>/`, with checked public/private
banks, catalog metadata and byte-exact review assets. The compiler emits all
retained question scopes, not merely rows that happen to remain in an existing
database. Previous versioned teaching assets and source anchors remain usable;
old unqualified excerpts follow the historical policy above.

The Pentecostal C2–5 Swahili draft (`sw-pc-20261201`) retains
`wayne-20261130`, adds 164 rows and generates English, Spanish, French and
Swahili reviews for its four banks. Other banks keep their declared languages.
Key synchronization uploads new versioned metadata after all questions: the
previously deployed Worker cannot select the new revision until its metadata
exists. The new Worker also rejects a count or noncontiguous indices that differ
from metadata. The regression exercises every prefix of a fresh upload.

The Tamil release (3 Dec 2026) adds only Tamil prompts, answers and accepted
answers to the eight Baptist and Pentecostal C2–5 banks. A pinned revision
cannot change in place, so it is published as two new revisions, one per
previous revision: `ta-bap-20261203` retains `wayne-20261130` and
`ta-pc-20261203` retains both `sw-pc-20261201` and `wayne-20261130`
(previous revisions are not inherited; a release lists every version it keeps).
Each frozen version keeps the review languages its own release declared
(`wayne-20261130`: English, Spanish, French; `sw-pc-20261201`: plus Swahili).
The new revisions generate Tamil reviews as well. The sync adds 328 rows and
changes none. `test/tamil-pinned-release.test.mjs` proves that only Tamil was
added, against the frozen copies in each release's `history/`.

The Creole release (3 Dec 2026) adds only Haitian Creole prompts, answers and
accepted answers to the Baptist C2–5 and Pentecostal C3–5 banks, as two new
revisions: `ht-bap-20261203` retains `ta-bap-20261203` and `wayne-20261130`;
`ht-pc-20261203` retains `ta-pc-20261203`, `sw-pc-20261201` and
`wayne-20261130`. Pentecostal C2 already had Creole and stays on
`ta-pc-20261203`. A frozen review may contain passages that are still English text on the
language page (three Tamil Baptist passages are); those are kept as served.
The sync adds 287 rows and changes no pinned row.
`test/creole-pinned-release.test.mjs` proves that only Creole was added.

The Portuguese release (6 Dec 2026) adds only Brazilian Portuguese prompts,
answers and accepted answers to the eight Baptist and Pentecostal C2–5 banks.
Each bank's own selected revision is retained, so there are three new
revisions: `pt-bap-20261206` retains `ht-bap-20261203`, `ta-bap-20261203` and
`wayne-20261130`; `pt-pc-20261206` (Pentecostal C3–5) retains
`ht-pc-20261203`, `ta-pc-20261203`, `sw-pc-20261201` and `wayne-20261130`;
`pt-pc2-20261206` (Pentecostal C2, which was still on `ta-pc-20261203`)
retains `ta-pc-20261203`, `sw-pc-20261201` and `wayne-20261130`. Each adds
Portuguese reviews (`pt` is now an allowed review language). Scripture in
the Portuguese prompts follows Almeida Revista e Corrigida (ARC), as the
Portuguese reading digests do, and every Portuguese answer appears in that
course's Portuguese digest. The sync adds 328 rows and changes none.
`test/portuguese-pinned-release.test.mjs` proves that only Portuguese was
added; the Creole and Tamil tests check their revisions' frozen copies.

The Tamil Bible-wording release (7 Dec 2026) puts the Tamil Union Version
quotations, held back on 3 Dec 2026, into the Tamil digests of seven pinned
rooms (Baptist C2–4, Pentecostal C2–5). No question, key or language changes;
the new revisions only re-pin the same banks so that new Tamil reviews quote
the corrected digests: `ta2-bap-20261207` (Baptist C2–4) retains
`pt-bap-20261206`, `ht-bap-20261203`, `ta-bap-20261203` and `wayne-20261130`;
`ta2-pc-20261207` (Pentecostal C3–5) retains `pt-pc-20261206`,
`ht-pc-20261203`, `ta-pc-20261203`, `sw-pc-20261201` and `wayne-20261130`;
`ta2-pc2-20261207` (Pentecostal C2) retains `pt-pc2-20261206`,
`ta-pc-20261203`, `sw-pc-20261201` and `wayne-20261130`. Baptist C5 had no
correction and stays on `pt-bap-20261206`. A review anchor is a fingerprint of
its paragraph, so a corrected paragraph would lose the anchor a frozen review
links to; `src/data/exam-review-anchor-aliases.json` names, per page, each such
old anchor and the corrected paragraph that now carries it (12 anchors), and
`tools/exam-review.mjs` adds it there. Review pins are copied from the previous
revisions; the 17 Tamil pins whose passage was corrected follow it. The sync
adds 287 rows and changes none. `test/tamil-bible-pinned-release.test.mjs`
proves that only Tamil review passages changed, and only to the corrected
paragraph.

The Pentecostal C1 readings v2 release (7 Dec 2026), `pc1v2-20261207`,
replaces the five CTSElecPC1 readings, which were digests of the course's own
textbook (*The Apostolic Faith*), with digests of five other pre-1931 books
(Sarah Parham, Bartleman, Abrams, Barratt, Tomlinson), and a new 40-question
bank in all seven languages. It is the first versioned release of
`elecpconereadings`, so, like `wayne-20261130`, it keeps its own
`legacy/` archive of the deployed unversioned bank and declares no previous
revisions. The sync re-emits the 41 legacy rows unchanged and adds 41 new
ones; earlier passes keep their credit.

The World Missions readings v2 release (7 Dec 2026), `misv2-20261207`,
re-anchors Reading 3 (*Planting Churches That Last*), which had been a digest
of Allen's *Missionary Methods*, the course textbook, on Nevius, Venn and
Anderson, and Speer, and replaces question 18 (it asked for Allen) in all
seven languages. It is the first versioned release of `missionsreadings`, a
core course, so it keeps its own `legacy/` archive of the deployed
unversioned bank and declares no previous revisions. The sync re-emits the 41
legacy rows unchanged and adds 41 new ones; earlier passes keep their credit.

The Reformed and Wesleyan readings v2 release (11 Dec 2026), `refwes-20261211`,
replaces the five readings of nine courses (CTSElecRef1–5, CTSElecWes1, 3, 4
and 5), which were digests of each course’s own textbook, with digests of other
public-domain works, and gives each a new 40-question bank. It is the first
versioned release of those nine banks, so it keeps one `legacy/` archive of the
nine deployed unversioned banks and declares no previous revisions. The sync
re-emits the 369 legacy rows unchanged and adds 369 new ones; earlier passes
keep their credit. English and Spanish are written. French, Swahili, Tamil,
Haitian Creole and Portuguese are merged from the translators’ files by the
release script (PR #576); until every bank has a language, the private
manifest lists it under `pendingLanguages`, the new questions do not carry
it, and the release is not ready to activate.

The Church Growth readings v2 release (11 Dec 2026), `cgv2-20261211`,
re-anchors Reading 5, which summarized Nevius, the course textbook, on Rufus
Anderson and Henry Venn, and replaces question 33 (it asked for Nevius; it now asks for Rufus Anderson). It
is the first versioned release of `cgreadings`, a core course, so, like
`misv2-20261207`, it keeps its own `legacy/` archive and declares no previous
revisions. The sync re-emits the 41 legacy rows unchanged and adds 41 new
ones; earlier passes keep their credit. Question 33 is written in English,
Spanish and French; the other four languages are pending in the same way.

The Language Appreciation laboratories release (11 Dec 2026), `lalabs-20261211`,
makes the room's two laboratories graded (Dr. Cook's decision of the same day).
The Hebrew laboratory (Genesis 1) replaces Reading 3, *The Beauty of Hebrew*, and
the Greek laboratory (John 1) replaces Reading 4, *The Precision of Greek*, in
the Master's reading test. The two essays stay in the room as optional reading.
Questions 17–24 and 25–32 are new, still numbered reading 3 and 4. They are in
English and Spanish only; the other five languages show the English prompt
until a later revision, retaining this one, adds them. The other 24 questions
are unchanged. It is the first versioned release of `lareadings`, a core
course, so it keeps its own `legacy/` archive and declares no previous
revisions. The sync re-emits the 41 legacy rows unchanged and adds 41 new
ones; earlier passes keep their credit. In the room the two laboratories take the
essays' places among the five honors selections, and their study notes
(`.cts-study`, not `.dg-block`) carry the teaching passages that
`tools/exam-review.mjs` pins for questions 17–32.

The second laboratories release (22 Dec 2026), `lalabs2-20261222`, adds French,
Portuguese, Swahili, Tamil and Haitian Creole to questions 17–32 and changes
nothing else. It retains `lalabs-20261211` and takes the legacy archive from it.
The sync adds 41 rows and changes none.
`test/lalabs-languages-release.test.mjs` proves that only those languages were
added.

A pinned page's `title` and `room` are display text: they are in no question,
private bank or grading row. Naming them in a further language therefore needs
no new revision (which would open a new sitting for every student).
`test/lib/pinned-display-text.mjs` allows exactly that and nothing else: wording
the frozen copy already has, and every other field, must still match it. The
missing titles of Baptist C2–5 and Pentecostal C2–5 were added this way on
22 Dec 2026.

Run the complete site suite and journeys before publication. Focused checks are:

```sh
node --test test/reading-bank-key-plan.test.mjs test/reading-bank-transition.test.mjs test/reading-history.test.mjs
ASSESSMENT_KEYS=/path/to/private/keys node test/reading-bank-release.test.mjs
ASSESSMENT_KEYS=/path/to/private/keys node test/swahili-pentecostal-release.test.mjs --built
ASSESSMENT_KEYS=/path/to/private/keys node test/tamil-pinned-release.test.mjs --built
ASSESSMENT_KEYS=/path/to/private/keys node test/creole-pinned-release.test.mjs --built
ASSESSMENT_KEYS=/path/to/private/keys node test/portuguese-pinned-release.test.mjs --built
ASSESSMENT_KEYS=/path/to/private/keys node test/tamil-bible-pinned-release.test.mjs --built
```

These exercise the actual importer, sync plan, production API handlers and queue
against SQLite with synthetic records. They cover old/current attempts,
cache/override isolation, cross-version locks, queued grading, canonical credit,
legacy-sync evidence, immutable metadata/questions and retained prior revisions.
The release check never prints private answer data in failures.
