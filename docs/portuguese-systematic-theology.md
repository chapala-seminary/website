# Systematic Theology Portuguese draft

This draft covers CTSST's support journey alongside its 13 existing Portuguese
units. It adds the five assigned Torrey excerpts from *The Fundamental Doctrines
of the Christian Faith* (1918), five inline reading digests, all ten standalone
Part I/II readers, master's guidance, reading-room cards and fourteen shelf
entries. The assigned excerpts are inline. This is not a Portuguese edition of
the whole Torrey book or of the external recommended books and downloads.

The required readings remain other works than the assigned textbook: Paley's
*Natural Theology*, Orr's *The Christian View of God and the World*, Athanasius's
*On the Incarnation*, Greenleaf's *The Testimony of the Evangelists*, Wesley's
*Free Grace*, Spurgeon's *All of Grace*, and Torrey's separate 1910 *The Person
and Work of the Holy Spirit*, alongside CTS's biblical eschatology survey.
The elective audit command was attempted with CTSST; that CLI supports elective
codes only and rejected this core course. Source identities were checked directly;
no assigned textbook excerpt was substituted for a required reading.

Public assessments add 90 fill-in prompts, four written prompts, six paper topics
and five criteria with descriptions. Grading banks and models remain in their
private repository. The canonical English rubric remains authoritative. Coordinate
paired private-bank publication and review before integrating this course draft.
The actual default-main key builder remains compatible, but all ninety new
Portuguese primary-answer fields are absent there. English-path CI success
therefore cannot certify the Portuguese grading journey without the pair.

English source values, controls, question order, stable IDs, multiple-choice
positions, dates, thresholds, storage and earned credit remain unchanged.
Portuguese honors titles, dates and messages are display translations; the
existing ST honors record format and three-reading requirement remain intact.
When combining separate course drafts, preserve the union of their
`@draftPages`, `@draftOnlyPages` and `@honorsPages` declarations and reconcile shared runtime changes
against current beta, rather than replacing the dictionary with an older file.

## Wayne's review and held source

Unit 4 and its grading are unchanged. Held #354 requires Wayne's November 22
revision, which has not been located; Robert will follow up with him. Do not
adopt that held branch or infer approval from this translation. Merged #452 is included in the refreshed beta baseline. Its second-reader
changes remain machine edits, not faculty acceptance; the held Unit 4 source is
unchanged.

Wayne retains theological wording, glossary and Brazilian conventions, Scripture
edition/quotation choices, and Portuguese submission-policy approval. Existing
EN/ES/FR/SW submission-language instructions are preserved. Portuguese quotes
are provisional translations of the source, not an approved Portuguese Bible
edition. References to NKJV or R.V. identify the English source edition.
Machine-draft notices remain visible; engineering checks are not native or
faculty review.

Source issues remain explicit review gates:

- Torrey's assigned excerpt cites John 8:57 for the before-Abraham saying; the
  source and its Portuguese translation retain that number pending correction.
- The Sin and Salvation Part I passage says Wesley and Spurgeon loved and honored
  one another "to the end," while its author dates do not overlap. The Part II
  passage instead describes Wesley and Whitefield. Reconcile the English source.
- The room lead and digests present differing views, while its Sin/Salvation card
  and Spurgeon shelf caption still name a particular CTS course position. Wayne
  must reconcile those source claims with the held Unit 4 revision.
- Existing language-availability copy and textbook expansion promises are stale;
  the optional external volumes are not newly translated by this draft.
- The paper introduction says it is not yet required, although catalog activation
  is December 1, 2026. Correct source notice wording separately without changing
  activation or earned credit.

The merged paper-email fallback (#441) prevents a missing Portuguese translation
from failing delivery by using English. Portuguese graded-paper email wording
remains incomplete; course tests must not be described as validating that wording.

## Validation status

Source-preservation checks pass. Private matcher/source/payload checks pass for
90 fill groups, four written models and sixteen rubric labels. The actual Worker
and SQLite refresh test preserves open English draws, pending grading jobs, prior
passes and earned credit. Independent semantic reviews covered the complete
assigned draft and private grading additions; identified wording repairs are
applied. Current-base integration preserves every earlier reviewed Portuguese
assessment map, 591 original public bank values, 1,922 original private values
and 320 private Creole fields.

The Node 24 live build and all fifteen source/render checks pass on beta
8d0f27f8 paired directly with private main 79550fb plus these Portuguese changes.
The complete Portuguese journey passes: sixty desktop/phone study visits,
thirteen units, both required tests, honors, paper, optional final, email
confirmation, certificate/public verification and phone restore. No CTSST
M.Div. completion after units/tests; exactly one after the required paper.
The newly exported one-page PDF was rendered and visually inspected with
Portuguese accents, long synthetic name, honors, program, date and draft footer.
The corrected live build, fifteen focused checks, all 67 stock journeys and the
complete Portuguese journey pass. Eight representative desktop/phone layouts
and the fresh PDF were visually inspected. The complete feature/fresh-shadow
suite exits zero, including all 36 Th.M. recovery assertions.
No merge, deployment, native acceptance or faculty approval is claimed.

Current-base integration includes the master's pacing rules from #438. The two
new pacing messages have Portuguese dictionary entries. The private course
journey enables those rules, checks the one-open-test restriction and the early
submission notice, then advances only its synthetic attempts' study clock.
Production time limits and short-answer minimums are unchanged.

The public candidate is based on beta 8d0f27f8; the final private branch starts from main 4e239518. Beta #459 now contains the matching Creole PC2 release; no compatibility repair is required. The strict public/private source guard remains unchanged.

The paper keeps the general machine-draft/source notice without asserting
Portuguese submission-policy approval. Explicit support-page drafts with no
remaining fallback content omit contradictory English-only warnings. Pages
with actual fallback content retain their warning. The reading-room masthead
translates its nested choose-three pattern completely.

Journey fixtures retain the source reading/paper activation dates and use a
past local activation for the undated textbook so both test gates are exercised.
Production activation is unchanged; the fixture is not a deployment configuration.

Reproduce public validation with Node 24 and the paired private checkout:

```sh
ASSESSMENT_KEYS=/path/to/assessment-keys npm run build
ASSESSMENT_KEYS=/path/to/assessment-keys bash test/run-tests.sh
CI=1 ASSESSMENT_KEYS=/path/to/assessment-keys npm run test:e2e
```

Private matcher, refresh and complete Portuguese journey commands are documented
only in the paired private draft. Journey logs/artifacts stay local and private.

Final private-base verification: the complete public suite and both journey suites
ran against frozen private 79550fb plus these ST additions. Private main then
advanced to 4e239518 with Creole-only corrections in eight unrelated banks.
All non-Creole fields/shapes and all three ST source-bank blobs are identical.
After bringing the private branch forward, actual matcher/source/payload and
Worker/SQLite refresh checks were repeated. This is bounded verification of that
upstream delta, not a claim that the entire suite was rerun on 4e239518.
