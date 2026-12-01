# Church History Portuguese draft

This draft covers CTSCH and its ten units. It translates the five assigned
excerpts from John Fletcher Hurst's *Short History of the Christian Church*
(1893), the five inline reading digests, all ten standalone Part I/II readers,
and the master's guidance page. The assigned Hurst excerpts are inline; this
does not claim a Portuguese edition of the whole book or of the recommended
external books and downloads.

The course draft includes reading-room notices, card metadata, shelf descriptions,
page titles, ninety fill-in prompts, four written prompts, six paper topics and
five paper criteria with their display descriptions. Public assessments contain
prompts only. Coordinate restricted grading-bank availability through its own
review gate before deploying. The canonical English grading criteria remain
authoritative.

English source text and controls, question order, multiple-choice positions,
grading thresholds, activation dates, storage and earned credit are preserved.
The honors controls retain this room's existing English record format and
three-reading requirement. Portuguese titles, counters, dates and messages are
display translations. Mixed marked and unmarked source bylines are handled at
build time without changing the original English, Spanish or French source.

Wayne's review remains pending for theological wording, glossary and Brazilian
Portuguese conventions, Scripture edition and quotation choices, and Portuguese
submission policy. Machine-draft notices remain visible. The existing source
references to English, Spanish, French and Swahili submission languages are
preserved. Technical checks do not establish native or faculty acceptance.
English-source references to the New King James Version do not designate an
approved Portuguese edition: the quotations here are draft translations for
review. Historical claims and interpretive qualifications remain attributed to
the source; this translation does not independently certify them.

The optional whole Hurst book and external recommended modern volumes are not
claimed as translated or rights-cleared by this tranche. The existing paper
introduction still says it is not yet required, while the catalog activation is
1 December 2026 at 06:00 UTC. Notice consistency needs a separately reviewed
source correction; activation and credit rules remain unchanged.

The separate [assignment-email fix](https://github.com/chapala-seminary/website/pull/441)
remains a release dependency for Portuguese students with confirmed email. Its
proposed English fallback is not a completed Portuguese assignment-email translation.
The course's synthetic journey uses local email confirmation and certificate
verification; it must not be described as validation of Portuguese graded-paper mail.

When combining separately reviewed course drafts, preserve the union of their
`@draftPages` and `@honorsPages` declarations in the Portuguese dictionary.
Their shared runtime changes must be reconciled with the current beta source,
not replaced by a whole older dictionary file.

The generated editor configuration declares Portuguese course titles and
descriptions, so saving a course preserves them. Historical test fixtures use
explicit pre-paper clocks and check the recorded paper activation boundary.
The two-device certificate regression delays the real sync until the stale
page is visible, preserving its one-refresh assertion without a timing race.

Validation: the Node 24 live build and twelve focused Church History
source/built checks passed. Private Worker matcher/source/payload and SQLite
refresh checks passed. The complete synthetic Portuguese journey passed with
active reading/paper requirements: no completion after units or both tests,
then exactly one CTSCH M.Div. completion after the paper. It also checks honors,
optional final, email confirmation, certificate PDF/verification and phone
restore. Fake grading and log-only mail are used; no native review is implied.

The official full feature run is **not green**: it stopped on thirteen French
provenance failures in CTSElecPC2. Public beta still predates the matching
[Hennis Course 2 revision](https://github.com/chapala-seminary/website/pull/439),
while private main already contains revised keys. This candidate changes neither
PC2 public source nor its private keys. Resolve that pairing with its owners;
do not restamp superseded French or waive the assertions. A separate
continuation can exercise remaining checks but cannot turn this failed run green.
All 67 browser journeys passed, including the deterministic stale-device
certificate case. Supplementary checks do not replace the failed official run.
Integration, deployed-beta acceptance, native review and production promotion
remain separate gates.
