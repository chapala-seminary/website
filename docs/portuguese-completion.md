# Portuguese completion — source baseline and delivery backlog

Status: implementation in progress; no native theological acceptance claimed.
Owner: Robert Allen. Executor: Codex. Integration target: beta; the parent
repair session owns the current #406 → #331 → #412 merge/deployment sequence.
This task never pushes or merges beta/main or changes those PR branches.

## Startup receipt (27 November 2026)

CTS website remote verified as chapala-seminary/website; brain remote verified
as chapala-seminary/brain. Read workspace AGENTS.md, brain MEMORY.md then
CLAUDE.md, USER.md, AGENTS.md, AGENT_RULES.md, GIT_WORKFLOW.md, SECURITY.md,
projects/website/PROJECT.md; website AGENTS.md and release runbooks.
Shared policy: tirith-tech/agent-ops reviewed main
b9c38f337e47b8b28cb4605a857266e48b926cd4, verified through GitHub's current-main
commit endpoint; read committed AGENTS.md, README.md, contracts/task.md,
docs/task-routing.md, workflows/delivery.md, workflows/pr-review-repair.md,
workflows/batched-ci.md at that SHA. No CTS company profile exists there.
The local policy fetch failed because its git directory is outside writable
roots; website fetch initially lacked network, then succeeded with escalation.
Actual primary: main, 726ace61bbf8f7d2bbe261a8ccde887237714e82.
Explicit implementation/PR base: beta, d1dda57247c818fad2247351b4196869aa28f0ea.
CTS is outside generic feature-batching adoption. Isolated writer branch:
codex/portuguese-coverage-20261127. Connector identity was satoshisound; new
Robert subsequently authorized satoshisound for beta publication; documentation
PR #418 records both permitted accounts while preserving human production gates.
The 27 November review note was read as a proposal, not canonical policy.

## Reproduce the inventory

From this checkout:

```sh
node --test test/portuguese*coverage.test.mjs
node tools/portuguese-coverage.mjs --built > /tmp/portuguese-coverage.json
# To update only the fixed committed report path:
node tools/portuguese-coverage.mjs --built --write
ASSESSMENT_KEYS=/path/to/private/assessment-keys node tools/portuguese-private-coverage.mjs > /tmp/portuguese-private-counts.json
```

The committed `portuguese-coverage.json` records every allowed public source
file's SHA-256 and byte size, candidate content routes, missing/stale JSON
pointers, field-state counts, static-pair counts and binary audit work. It reads
tracked public files only; no private banks, student records or review packets.
It includes legacy bodies, page templates, layouts/components/libraries, reading-room metadata, reader assets,
downloads, dictionaries, browser scripts and Worker service modules. French
reader packets are recorded as reference assets, not extra Portuguese source
fields. Generated routes still require a built-site crawl; candidates are not
an assertion that a URL exists. Every non-measured surface remains explicitly
unaudited. Compare file hashes before reusing the report; regenerate after beta
moves. Tests distinguish missing, stale, machine and reported human status,
and verify blank options and exclusion of key/rubric text.

Refreshed against beta e73359d2bb08db0d6d9939970a6c9483d68edf40 (#406),
merged only into this isolated branch. Manifest source commit
040c766b578e5751535458bbd5667323efadcf4a contains that beta plus inventory
tooling/docs; it does not include later #331/#412 changes. At this baseline: 3,152 source/reference files, 86,001 English language fields;
9,155 missing Portuguese fields, 36,046 machine/unreviewed lesson fields,
40,800 other present but unreviewed fields. Missing fields contain 974,795
English source word occurrences, including repeated navigation/metadata. This
is not a unique translation-word count, price quote or schedule. HTML scripts,
linked resources and private keys require additional measured work.

| Collection | Files | Missing language fields |
| --- | ---: | ---: |
| Lessons | 680 | 0 (36,046 machine/unreviewed blocks) |
| Public unit banks | 680 | 400 (unit-title arrays) |
| Textbooks | 66 | 2,934 |
| Reading tests | 66 | 2,772 |
| Papers | 66 | 1,122 |
| Finals | 65 | 975 |
| Course title/description | 66 | 132 |

Source-field gaps may already have dictionary-based display translations;
rendered output must determine visible fallback. Presence does not certify
meaning, answer acceptance or alignment.

## Ordered delivery and acceptance

- [x] Reproducible initial public-source manifest and explicit unknown states.
- [ ] Build/crawl every Portuguese route and freeze the reviewed fallback baseline.
- [ ] Inventory every linked reading resource and download, source rights,
  assigned excerpts and existing accepted Portuguese. De-duplicate source words.
- [x] Reproducible private field/count audit: 877 banks, zero public/private question-count mismatches.
- [ ] Private semantic audit: stable IDs, option positions, fill acceptance, explanations,
  models/rubrics and public-key absence. Export counts/verdicts only.
- [ ] Service tranche: verification/recovery/certificate messages, welcome,
  outreach, appeals, Portuguese links, award names, PDF and public verification.
- [ ] First foundation journey: Old Testament Survey (CTSOTS/CTS), including
  textbook, five assigned readings and every linked reader, tests, paper and
  final; registration, restore, remembered PT and all completion outputs.
- [ ] Remaining foundation courses: NT, Systematic Theology, Evangelism,
  Pastoral Ministry, Church History, Preaching. Each course gets a focused PR.
- [ ] Remaining course tranches, then Counseling/Ethics/Narrative/Preaching
  legacy question paths and static/support/policy/interface gaps.
- [ ] Build, full feature suite, journey suite, phone/desktop visual review,
  English source controls, no published keys; deployed-beta acceptance.
- [ ] Qualified Portuguese/theological review, then Wayne's separate production gate.

Do not translate held source as if accepted: #337 depends on reconciled readings
and private assessment-keys #25; #354 awaits Wayne's Systematic Theology source;
#411 remains Hennis review material. Matos #375–386 are review packets, with
storage/display mapping and question alignment unresolved. Reuse accepted
faculty Portuguese after verifying acceptance and current source mapping. Refresh
#406 Statement of Faith and #412 homepage/SEO sources after the parent's merges.

## Pending faculty decisions

Robert assigned Wayne approval of Portuguese theological wording, glossary and
Scripture edition in this chat. Brazilian Portuguese conventions, terminology
and Scripture quotation permission remain for that review. Retain draft
notices. Do not label machine text approved or invent faculty acceptance.
No paid translation service is authorized. Preserve English source controls,
all storage keys/credit, grading rules, stable question IDs/option order and
activation dates in every tranche. Private grading material stays private.

## Current verification and publication limits

Six focused inventory tests pass. The baseline build passed and observed 1,878 Portuguese HTML routes, all declaring
Portuguese, with 157 missing dictionary entries. This is a built-file audit, not
a live interaction claim. The full feature suite is running; independent
review remains pending; this baseline is not ready to merge. No beta deployment or live acceptance is claimed. Robert authorized satoshisound
for beta publication; the separate documentation candidate is PR #418. The source manifest PR is the
first delivery; subsequent tranches stay open until their own acceptance passes.

## First foundation private coverage (counts only)

CTS Old Testament Survey has PT on 260 unit MC explanations, 130 fill answers,
130 short-answer models and 130 keyword maps. Two of 77 optional alternate-answer
maps and 332 rubric language fields lack PT. Its textbook and reading banks each
lack PT on 40 primary-answer and 40 alternate-answer maps. The optional final
lacks PT on ten primary-answer maps, ten alternates, four models and sixteen
rubric fields. Rubric source fallback can be intentional; Wayne must decide the
required language coverage. Counts do not establish answer acceptance, option
meaning or faculty approval. The private audit output remains local.

## Foundation linked-reader backlog refresh (28 November)

The OTS room contains five inline digests, but the masters page additionally
links five separate Part II readers (21,361 English words). Standalone Part I
readers and the complete-books shelf also require coverage and source alignment.
Do not mark the foundation journey complete from the five inline cards alone.
Wayne must approve theological terms and Scripture choices. Existing publisher
Portuguese resources should be linked after availability/rights verification.

## Code-health repair (28 November)

The first hosted scan reported a potentially slow HTML-tag regular expression
and unrestricted CLI output/build paths. The tool now uses the existing HTML
parser for word counts and accepts only --built/--write switches: build input is
this checkout’s dist; write output is docs/portuguese-coverage.json. Use stdout
redirection for a separate report. No caller-supplied path reaches filesystem I/O.

The parser-based count is974,795missing English word occurrences, replacing
976,537from the initial regex-based report. The difference reflects decoded
markup/word boundaries, not completed translation work. Public field and route
counts are unchanged.


## Preaching/WiseSpeak draft tranche (2 December 2026)

The current source for this tranche is beta
`812b94879eb2cf10beaabdef054bbdd79e60a77e`; the November counts above are a
historical receipt. See `portuguese-preaching.md` for scope, checks and the
source-preserving grading boundary. The draft adds all ten legacy question
sets, five assigned Broadus excerpts, five required digests, five recommended
Part II readers, support tests, paper/final wording and master's guidance.

This advances the Preaching foundation tranche; it does not close program-wide
coverage, external-book translation, deployed-beta acceptance or faculty review.
Wayne still owns theological/glossary/Scripture decisions and Portuguese paper
submission permission. The English/Spanish/French/Swahili submission policy and
all activation, grading, storage and prior-credit rules remain unchanged.

The remaining program work includes the other course tranches, legacy
Counseling/Ethics/Narrative question paths, linked external resources and static,
service and policy gaps. Completed local drafts in other focused PRs must be
checked against current beta and their own review/acceptance evidence before
being counted as integrated. Held faculty material remains held.


Manifest refresh for this tranche pins implementation commit
`7f4901854f00dbecb0d399dcda5860bd1f7ed69a`: 3,226 public source/reference
files, 86,804 measured English language fields, 9,035 missing Portuguese fields,
36,250 machine/unreviewed fields and 41,519 other present/unreviewed fields.
Missing fields contain 969,298 source word occurrences, including repetition.
The built-file observation covers 1,878 Portuguese HTML routes and 131 missing
interface dictionary entries across the program. These are diagnostics, not a
claim that every Portuguese route is complete. The legacy WiseSpeak question
packet contributes 600 public language maps; public reports include no keys.

Beta was rechecked at `42a7c2c3e80625ea8ebb0dfe1048f239d0eac9c7` after the
separate Creole master's tranche landed. Its delta leaves the English/PT sources
and grading files used here unchanged. This draft retains its explicit source
baseline; the CTS integrator must verify the final combined beta candidate.
