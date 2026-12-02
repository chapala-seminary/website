# Haitian Creole (Kreyòl) — draft language

Added 1 December 2026 at Dr. Cook's direction. Creole is mainly for lay
people, so it starts with the **Certificate of Ministry**: the twelve courses
below, plus the site's interface words. Master's-level materials are not
planned in Creole for now.

| Course | Units | Source |
| --- | ---: | --- |
| CTS (Old Testament Survey), CTSNT, CTSST, CTSEvangelism, CTSPM, CTSCH | 73 | aiba-tasks `ht-jobs`, job `ht-foundation` |
| CTSActs, CTSBibleCharacters, CTSCE, CTSHermeneutics, CTSLOC | 54 | job `ht-cert` |
| CTSBible, CTSRomans, CTSPsalms, CTSJohn, CTSApol, CTSMissions, CTSHS, CTSWorship, CTSGenesis, CTSMatt | 110 |
| CTS1Peter, CTSBibleCharacters2, CTSParables, CTSGalatians, CTSJosh, CTSRev, CTSCults, CTSDeaconFamilyMinistry | 95 | Claude translator agents, 1 Dec 2026 |
| CTSPent, CTSRE, CTSCG, CTSAL, CTSRadical, CTSEvanPreach, CTSCS, CTSWR | 91 | Claude translator agents, 1 Dec 2026 |
| CTSPT, CTSPentecostal, CTSIslam, CTSLA, CTSDP | 55 | Claude translator agents, 1 Dec 2026 | Claude translator agents, 1 Dec 2026 (beyond the certificate) |
| CTSElecRef1–5 (Presbyterian electives), CTSElecPC1–2 (Pentecostal electives, Dr. Hennis's approved revisions) | 72 | Claude translator agents, 1 Dec 2026, at Dr. Cook's direction |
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
