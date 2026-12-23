# Haitian Creole (Kreyòl) — draft language

Added 1 December 2026 at Dr. Cook's direction. Creole is mainly for lay
people, so it starts with the **Certificate of Ministry**: the twelve courses
below, plus the site's interface words. On 2 December 2026 Dr. Cook asked for
the master's-level books too (see "Textbooks, tests and digests" below).

| Course | Units | Source |
| --- | ---: | --- |
| CTS (Old Testament Survey), CTSNT, CTSST, CTSEvangelism, CTSPM, CTSCH | 73 | aiba-tasks `ht-jobs`, job `ht-foundation` |
| CTSActs, CTSBibleCharacters, CTSCE, CTSHermeneutics, CTSLOC | 54 | job `ht-cert` |
| CTSBible, CTSRomans, CTSPsalms, CTSJohn, CTSApol, CTSMissions, CTSHS, CTSWorship, CTSGenesis, CTSMatt | 110 |
| CTS1Peter, CTSBibleCharacters2, CTSParables, CTSGalatians, CTSJosh, CTSRev, CTSCults, CTSDeaconFamilyMinistry | 95 | Claude translator agents, 1 Dec 2026 |
| CTSPent, CTSRE, CTSCG, CTSAL, CTSRadical, CTSEvanPreach, CTSCS, CTSWR | 91 | Claude translator agents, 1 Dec 2026 |
| CTSPT, CTSPentecostal, CTSIslam, CTSLA, CTSDP | 55 | Claude translator agents, 1 Dec 2026 | Claude translator agents, 1 Dec 2026 (beyond the certificate) |
| CTSElecRef1–5 (Presbyterian electives), CTSElecPC1–2 (Pentecostal electives, Dr. Hennis's approved revisions) | 72 | Claude translator agents, 1 Dec 2026, at Dr. Cook's direction |
| CTSElecBap1–5 (Baptist), CTSElecWes1–5 (Wesleyan), CTSElecPC3–5 (Pentecostal) electives: textbooks, tests, reading digests, master's pages and Part II readings | 13 courses | Claude translator agents, 3 Dec 2026, at Dr. Cook's direction |
| WiseSpeak (single page) | 511 passages | job `ht-cert`, `src/data/interface/static/ht/WiseSpeak.json` |

- **Code:** `ht` in `src/lib/languages.mjs`, a dictionary language like
  Swahili, Portuguese and Tamil. Toggle name "Kreyòl"; dates use `fr-HT`.
- **Interface:** `src/data/interface/ht.json`, translated by Claude from the
  English keys (686 entries). Main pages (home, About, catalog, programs,
  privacy, certificates): `src/data/interface/static/ht/MainPages.json`
  (467 passages), also by Claude.
- **Lessons and exams:** DeepSeek drafts, imported with
  `tools/import-language.mjs --lang ht` and stamped `machine`. Keys are in
  assessment-keys `eb7fd2c`. Fill-in answers are accepted in Creole or English
  (`worker/grading/text.js`, `public/assets/js/cts-fill.js`).
- **Glossary:** one Kreyòl rendering per recurring term, the variants found and
  the question-side terms still to align: `docs/creole-glossary.md`.
- **Status:** draft. Every page carries the draft-translation notice. Dr. Cook
  is reviewing the Creole himself, and a native-speaker review is still to come.
- **Emails:** verification, student code, certificate, welcome, progress
  notes, graded answers, reviews, ministry assignments and the confirmation
  invite are in Creole (`test/creole-services.test.mjs`). Award titles inside
  them stay English.
- **Not yet in Creole:** the other 22 courses, and textbooks and readings.
- **Elective units (4 Dec 2026):** the lesson units and unit exams of Baptist 1–5,
  Wesleyan 1–5 and Pentecostal 3–5 (CTSElecBap1–5, CTSElecWes1–5, CTSElecPC3–5;
  130 units, 9,675 blocks, 5,200 questions), by Claude translator agents at
  Dr. Cook's direction, imported with `tools/import-language.mjs --lang ht` and
  stamped `machine`. Packets and the translators' notes on the English are in
  assessment-keys `review/creole/elective-units/`. Holy Spirit is "Sentespri a"
  (glossary); Bible quotations are labelled "(Bib La)" but most are faithful
  renderings of the English, not yet checked against Bib La.

## Textbooks, tests and digests (master's level)

Added 2 December 2026 at Dr. Cook's direction, by Claude translator agents, one
course at a time: each course's textbook (`body.ht`), textbook test, readings
test and the five reading-room digests (`src/data/interface/rooms/ht/`).
Answers and accepted forms are in assessment-keys (`tr.ht`, status `machine`).

    ASSESSMENT_KEYS=../assessment-keys node tools/language-books.mjs extract --lang ht --room CTSNTReadings --out <dir>
    # translator writes <dir>/CTSNTReadings.ht.json, same shape
    ASSESSMENT_KEYS=../assessment-keys node tools/language-books.mjs apply --lang ht --room CTSNTReadings --from <dir> --write

`apply` checks every passage keeps the English tags and every question one
blank; a part that does not pair stays in English. Bible quotations follow
Bib La where the translator was confident and are otherwise faithful
translations: they still need a check against a printed Bib La.

**PDFs** (22 Dec 2026): the nine older textbooks also have a Creole PDF, with
the draft-translation notice on its cover, printed from `body.ht` by
`tools/textbook-pdfs.mjs --lang ht --write`. Print it again when `body.ht` changes.

**Master's pages and Part II readings** (same day): each course's master's
page and its five Part II readings, 312 pages, in
`src/data/interface/static/ht/<Course>Masters.json`, made with
`tools/language-static-pages.mjs` (extract/apply; same checks).

**Ministry-paper pages** (3 Dec 2026): the 66 `CTS<Course>Paper.html` pages
in Creole, Swahili, Portuguese and Tamil, from
`src/data/interface/static/<lang>/Papers.json`, made with
`tools/language-paper-pages.mjs` (extract/apply). The Creole topics reuse the
wording already on the Creole master's pages; the form's own words are in
`public/assets/js/cts-paper.js`. Checked by `test/paper-languages.test.mjs`.

**Baptist, Wesleyan and Pentecostal C3–5 electives** (3 Dec 2026): Bible
quotations checked against Bib La (Sosyete Biblik Ayisyen, 1985) and labelled
"(Bib La)"; quotations kept in faithful wording on purpose (the explanation
uses the quoted word, or discusses wording, tongues or prophecy) are listed in
the check report kept with the translation files. Methodist and Baptist terms
follow `docs/creole-glossary.md` and the brief: fèt fratènèl, vèy priyè,
reyinyon klas, gras prevenyan, sanktifikasyon konplè, koneksyon, kominyon
fèmen / pwòch / ouvè, moun nwa. The pinned readings tests are new revisions
`ht-bap-20261203` and `ht-pc-20261203` (`docs/reading-bank-revisions.md`).

