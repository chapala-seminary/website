# Portuguese completion — measured coverage and remaining work

Status: course drafts under engineering review; Wayne's theological acceptance
is pending. Public integration target is beta. This task publishes review
branches only; it does not merge or deploy beta/main.

## Reproduce the inventory

```sh
node --test test/portuguese*coverage.test.mjs
node tools/portuguese-coverage.mjs --built --write
ASSESSMENT_KEYS=/path/to/private/assessment-keys node tools/portuguese-private-coverage.mjs > /tmp/portuguese-private-counts.json
```

The adjacent `portuguese-coverage.json` pins the implementation commit and tree,
records public file hashes and sizes, missing/stale language fields, references,
static pairs and built routes. It reads tracked public sources only. Regenerate
after beta moves or separate course drafts are combined. Its counts describe
this branch, not the union of all open Portuguese drafts. Source presence,
reported provenance and dictionary entries do not prove rendered use, theological
accuracy, answer acceptance or faculty approval. Missing source words include
repeated navigation and metadata; they are not a translation price or schedule.
Private audit output contains counts and parity only and remains local.

## Measured branch snapshot (2 December 2026)

Beta 8d0f27f8 plus this Systematic Theology candidate contains 3,224 tracked
public source/reference files and 86,223 measured English language fields:
9,035 Portuguese gaps, 36,251 machine/unreviewed fields and 40,937 other present
but unreviewed fields. Missing fields contain 969,529 repeated source-word
occurrences. The built snapshot observes 1,878 Portuguese HTML routes, all
Portuguese-declared, with 131 missing interface dictionary entries. These are
file/field diagnostics, not a quality score or a live-site acceptance claim.
HTML reader packets require separate source/render checks and do not translate
into an equivalent reduction of JSON field counts. The generated manifest pins
the implementation source and individual file hashes. The private count audit
finds 877 banks with matching public question counts; order and meaning still
require the separate semantic checks.

| Collection | Files | Missing Portuguese fields |
| --- | ---: | ---: |
| Lessons | 680 | 0 (machine/unreviewed content still needs acceptance) |
| Public unit banks | 680 | 400 |
| Textbooks | 66 | 2,890 |
| Reading tests | 66 | 2,730 |
| Papers | 66 | 1,105 |
| Finals | 65 | 960 |
| Course title/description | 66 | 130 |

## Delivery backlog

| Tranche | Reviewable delivery | Remaining acceptance |
| --- | --- | --- |
| Shared service/interface work | #419 and #422 merged | Remaining static/policy/interface and external resource audit; Portuguese graded-paper email wording (#441 currently falls back to English) |
| Old Testament Survey | Public #421 / private #114 | Pair integration, Wayne's review and deployed-beta acceptance |
| New Testament Survey | Public #429 / private #115 | Pair integration, Wayne's review and deployed-beta acceptance |
| Evangelism | Public #433 / private #121 | Pair integration, Wayne's review and deployed-beta acceptance |
| Pastoral Ministry | Public #435 / private #122 | Pair integration, Wayne's review and deployed-beta acceptance |
| Church History | Public #448 / private #123 | Pair integration, Wayne's review and deployed-beta acceptance |
| Systematic Theology | This branch and paired private draft; see `portuguese-systematic-theology.md` | Current-base checks, pair integration, held Unit 4 reconciliation, Wayne's review and deployed-beta acceptance |
| Preaching / WiseSpeak | Next foundation tranche | Verify accepted current source, then full teaching/assessment/journey coverage |
| Remaining courses | Inventory records identify missing/stale fields | Focused course tranches, legacy/static paths and semantic grading audits |
| Books, downloads and outside resources | Links inventoried; rights/source/translation states explicit | Check actual assignment, accepted Portuguese editions, rights and every linked reader; inline excerpts do not translate whole books |

When combining course drafts, preserve their Portuguese dictionary additions,
`@draftPages`, `@draftOnlyPages` and `@honorsPages` unions and current upstream languages. Do not
replace shared files with older course snapshots. Every course needs complete
assigned teaching and linked-reader coverage, public/private source alignment,
English controls, stable IDs and option positions, existing-attempt/credit
compatibility, full feature checks, desktop/phone journey and certificate review.
The private inventory's 877 banks require semantic review by tranche; count
parity alone cannot establish grading correctness. No private values belong in
public artifacts.

## Wayne's decisions and held source

Robert assigned Wayne approval of theological wording, glossary, Brazilian
Portuguese conventions, Scripture edition/quotations and Portuguese submission
policy. Keep machine-draft notices. Engineering review is not native or faculty
acceptance. No paid translation service is authorized.

Held #354 awaits Wayne's November 22 Systematic Theology revision. Robert does
not have its location and will follow up; this draft leaves current Unit 4 and
its grading unchanged. The merged #452 second-reader edits are not faculty
approval. Reconcile the source citation, author chronology, course-position and
paper-activation notice issues listed in the course note before acceptance.
Recheck #337/#411 and Matos #375–386 for accepted replacements before their
tranches; held packets are not canonical source or an approval grant.

Preserve grading rules, student storage and earned credit, activation dates and
English source controls throughout. Wayne's production promotion gate remains
separate from beta engineering review. No deployment or production acceptance
is claimed by this inventory.
