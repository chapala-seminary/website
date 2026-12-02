# Portuguese Preaching/WiseSpeak draft

The Portuguese draft covers the ten current WiseSpeak units, their 200 multiple
choice questions, 100 fill-ins and 100 written questions; five assigned Broadus
excerpts; all five required reading digests and five recommended Part II readers;
the 40-question textbook and reading banks; ministry-assignment topics and criteria;
the optional final's ten fill-ins and four written questions; and master's guidance.
English source controls and draft notices remain available.

This is machine-assisted translation reviewed independently for source alignment.
It is not native Portuguese theological acceptance or Wayne's approval.

## Source and grading boundaries

Public source: beta `812b94879eb2cf10beaabdef054bbdd79e60a77e`. The legacy course,
its English/Spanish fill source, English reading room, ten reader sources and
master's policy remain unchanged. Public JSON adds Portuguese alongside existing
values. The build adds source-bound reader packets and public question wording.
The public question packet fixes scope, question ID, array count and original
English wording; stale or malformed packets fail validation.

New Portuguese graded answers, explanation text, models and source fingerprints
belong only in the private assessment checkout. The server export joins its
Portuguese-only single-course overlay after reading public prompts. It refuses a
supplied stale or malformed overlay. Frontend generation never reads that overlay.
English rubric points and versions remain in use; no grading threshold, numeric
MC answer, question position, credit rule or activation rule changes.

Publish the reviewed private grading changes before integrating the website change
and syncing keys. Both reviews remain drafts until the responsible CTS integrator
accepts the pair. This document does not authorize deployment or protected-branch
writes. Production promotion remains Wayne's separate gate.

WiseSpeak uses the completion code `WISESPEAK`, course slug `wisespeak`, and scopes
`sp:CTS_WiseSpeak_Preaching-u1` through `-u10`. The existing layout-2 migration
still moves historical units 7–9 to 8–10 exactly once and retains earned nine-unit
completion. Portuguese pages use the same student state and scope IDs.

A separate Portuguese display adapter wraps the existing navigation, progress,
registration and inline certificate display. It preserves original handlers and
option values, reads no student storage, and retains the saved English-source
preference. Form examples, accessible names and country labels are localized.

The Unit 7 practice words in the public Portuguese adapter are explicitly
**ungraded exercises**, separate from the private 100 graded fill keys. Its checks
provide Portuguese grammar guidance and write no student storage, grades or credit.

## Wayne's review list

- Theological wording, glossary and Brazilian Portuguese conventions.
- Scripture edition, quotation wording, Greek/Hebrew transliteration and rights.
  NKJV labels identify quotations in the English original; they do not claim a
  Portuguese NKJV edition or approval.
- Portuguese submission permission for the ministry assignment. The source policy
  still permits English, Spanish, French and Swahili. The translated guidance
  retains that list; the paper's general draft banner does not promise Portuguese
  submission approval.
- Existing source issues: Unit 4's living-stones verse reference; Unit 8's broad
  research/statistical claims; Unit 9's historical claims; historical Broadus
  polemical wording and its author-attribution notice; Wayne's personal illustration
  and authorship/rights matters. Translation review does not settle these claims.

The paper remains required on the master's tracks from 1 December 2026, with
80/100 and revision; prior credit remains valid. Part II and the second textbook
remain recommended, and the final remains optional. All dates and limits retain
source values.

## Linked resources and remaining limits

The ten CTS reader routes and the five **assigned** Broadus excerpts are translated.
This does not translate the complete Broadus book or external library works. The
master's page still describes a forthcoming full-book link and links McCain's
English/Spanish PDFs. These external sources retain their original language and
require a separate source/rights/availability decision before any Portuguese edition
is claimed. Original publication titles on the library shelf remain identified as
original titles beside translated descriptions.

The complete Portuguese program backlog remains in `portuguese-completion.md`.
Presence in the coverage manifest is not rendered acceptance or faculty approval.

## Reproduce local checks

```sh
node --test test/single-portuguese-packets.test.mjs test/single-portuguese-coverage.test.mjs
node --test test/portuguese-preaching-source.test.mjs test/wisespeak-portuguese-practice.test.mjs test/wisespeak-portuguese-display.test.mjs
node tools/verify-cms-config.mjs
node tools/gen-worker-catalog.mjs --check
ASSESSMENT_KEYS=/path/to/private-checkout npm run build
node tools/verify-no-keys.mjs dist
ASSESSMENT_KEYS=/path/to/private-checkout npm test
```

Private source/acceptance and real Worker/SQLite checks, and the integrated paced
browser journey, live in the paired private checkout. They use synthetic records,
`AI_FAKE=1`, log-only mail and isolated local databases. Browser evidence containing
graded material remains private. Their test fixtures can advance only synthetic
attempt timestamps; the production spacing and hourly-cap rules remain intact.
