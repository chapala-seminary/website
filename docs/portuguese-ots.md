# Old Testament Survey Portuguese draft tranche

Status: machine draft in progress; not faculty-approved or a complete Portuguese
course. Wayne approves the theological wording, glossary and Scripture edition.
English is the source. No paid translation service is used.

## Startup receipt

CTS / chapala-seminary/website verified from its remote. Instructions read:
workspace AGENTS.md; brain MEMORY.md then CLAUDE.md, USER.md, AGENTS.md,
AGENT_RULES.md, GIT_WORKFLOW.md, SECURITY.md, website PROJECT/DECISIONS/GLOSSARY;
website AGENTS.md and beta/content release runbooks. Shared reviewed agent-ops
main b9c38f337e47b8b28cb4605a857266e48b926cd4 verified via current-main GitHub
retrieval and committed policy reads (AGENTS, README, task contract, task-routing,
delivery, pr-review-repair, batched-ci). Local policy fetch failed outside writable
roots and was reported; no CTS profile exists. Primary main is
726ace61bbf8f7d2bbe261a8ccde887237714e82; explicit PR target beta, source/base
e73359d2bb08db0d6d9939970a6c9483d68edf40. Isolated branch
codex/portuguese-ots-20261127. Refreshed beta before source work: textbook,
readings, paper, final and room sources unchanged from d1dda572. Parent remains
beta integrator for #406/#331/#412. No beta/main write or deployment here.
Robert requested satoshisound beta publication permission; documentation PR #418
is separate. Codex owns this draft; independent technical and Wayne language
review remain gates. Startup receipt also recorded in task chat before writing.

## Scope and review limits

Begin with all five assigned James Oscar Boyd textbook excerpts, preserving the
English body and original author's interpretations. Translate title, subtitle,
credits and body; record machine provenance against current English source hashes.
The historical author's claims are translated faithfully, not corrected or
endorsed. Existing public-domain attribution is retained; no new rights claim or
Portuguese Scripture edition is manufactured. Quotations are draft translations
of the English source, pending Wayne's Scripture decision.

Faculty wording questions include the historical source's divine name Jehovah
(draft Jeová), covenant (aliança), birthright (direito de primogenitura), and
conquest terminology devoted (consagrados à destruição). Historical chronological
claims remain the source author's. No accepted faculty Portuguese for these
excerpts was found in canonical textbook data; Matos/Hennis held packets concern
other courses and are not substituted here.

Public PT assessment prompts are paired with a separately reviewed private draft:
40textbook prompts,40reading prompts,10finalfill prompts and4finalwritten prompts.
The public paper adds its title,six topics andten rubric display fields; point
weights,requirements,activation,stable question order and IDs remain unchanged.
Private primary/alternate answers,models and grading rubrics remain private.
Structural/security review is not theological acceptance.

## Linked resources and completed draft scope (28 November)

Five Boyd excerpts (34paragraphs),five complete inline CTS digests,95room/card
pairs,all five standalone PartI readers and all five PartII readers are now
Portuguese machine drafts. PartII covers21,361English source words. PartI reuse
was based on exact normalized source-leaf matches (33or34perreader); each
standalone source-credit line was translated separately. All packets retain
machine provenance and source hashes. Masters guidance and course metadata are
also translated. Existing source claims of supervision/attribution describe the
English material; they do not constitute approval of this Portuguese wording.

The publisher offers Randall McElwain's modern course in Portuguese online:
[Explorando o Antigo Testamento](https://courses.shepherdsglobal.org/portuguese/exploring-the-old-testament).
The PT masters guidance links that existing edition. The linked print package
returned404; only the online course is verified available. Do not present a
working PT download or create a translation of the publisher's copyrighted book
without permission. No purchase or publisher contact was submitted.

The separate complete-books shelf remains faculty-preview material with EN/ES/FR/SW
original downloads and no verified PT download. Keep it coordinated with held
source/review work (#337/private#25) before changing its mapping or publishing it.
The full recommended Boyd portion beyond the assigned excerpts is not translated
here. The masters source lists EN/ES/FR/SW submission languages; that constraint is
translated faithfully rather than silently adding a new approved language.
Wayne must decide the final Portuguese submission wording and source equivalence.

## Validation and remaining gates

Five focused tests check complete block structure/provenance and preserve every
pre-existing public source value,array order and requirement. PT/EN/ES phone
reading-room checks pass: disclosures,English source toggle,three-reading limit,
PTcounter/date/validation,titles and unchanged English-backed honor storage;
no horizontal overflow. Synthetic phone output was visually inspected. No
student record or earned credit is used by that room test.

A full current draft build with paired private keys is in progress. Standalone
readers,masters,textbook/reading tests,paper/final interactions and private-key
absence still require built/browser review. Service outputs are separate PR#419;
this branch does not include that service commit. No deployed or full-course
acceptance is claimed. Keep all draft notices and Wayne's production gate.

## Browser/schema repair

The initial source review passed, but interaction tracing found three gaps:
live textbook prompt installation and fill rendering omitted PT; paper topic
selection read only EN/ES; Astro’s paper-topic schema stripped the new PT field.
The clients now retain/render PT prompts (including missed-question review),the
PT topic field is explicitly optional in the schema,and only PT selects its
translated topic/placeholder. Existing English/Spanish/French behavior is kept.
55paper/final interface dictionary entries now cover controls,validation,pending,
results and recovery messages. No grading,storage,ID or activation rules change.

The actual clients passed a phone browser regression using public prompts and
synthetic API replies:20textbook/20reading questions including reload/typed-text
retention,six paper topics and short-paper validation,and14final prompts. This
proves display/request-language behavior,not actual server grading or credit.
Separately,the paired private test passes90fill groups through the real Worker
exact matcher. The initial complete build passed the no-public-keys audit and
451existing masters requirement checks. A fresh build is running for the schema
and copied-client repair; built topic preservation and all-reader checks remain
required. Faculty acceptance and the preview companion/download limits remain.

## Final built/browser checks and draft notices

The complete de80d4dc build passed seven focused source/built checks and the
full no-public-keys audit. Actual-client synthetic browser regression passes;
all ten readers plus masters guidance pass phone/desktop source toggles and
horizontal-overflow checks. Phone/desktop sample renders were inspected.

A final notice audit found that fully translated non-lesson pages could omit a
reader-facing draft notice. An explicit @draftPages dictionary registry now
covers these17newcourse surfaces; the existing localized draft/draftAnswers
notices are applied by the language builder. This is presentation metadata,
not approval. A built test requires the notice on every declared page.

Beta advanced through #331 to359b3858fdea3a8e8fa3247e2b9790f6cc6dad6c.
Read its committed AGENTS.md and new readings-source rule. The prescribed
`node tools/audit-elective-readings.mjs --course CTS` rejects CTS because the
tool supports only20electives. No automated pass is claimed. Explicit manual
source comparison: assigned textbook is James Oscar Boyd; the five CTS reading
surveys draw on other works by Edersheim,Kirkpatrick,Arnot,Robinson and Baron.
English sources are unchanged; none of these readings is a summary of Boyd's
assigned textbook. The held companion/source-mapping limits still apply.

## Current technical verification and integration gate

The complete combined course/service build and full feature suite pass,
including11,268language/browser renders,privacy/credit/activation checks and
no-public-keys audits. All67existingjourneys and an additional local synthetic
whole-course journey pass:13units,20textbook+20reading answers,paper,14final
items,original registration email-link confirmation/token cleanup,certificate/
PDF,PTpublicverification and phone restore with one MDiv course completion.
The downloaded PTcourse PDF was rendered/visually inspected with readable
accents,labels,verification link and draft footer; no clipping. Fake grading,
log-only mail and synthetic records only; no native or faculty acceptance.

The final repairs add a Portuguese accessible fill label/Reading room label
and regenerate only four PTcatalog title fields plus eight optional CMS course
title/description lines. Without the CMS fields,a teacher save could delete
the new PTmetadata. Source-language data,IDs,order,rules,activation and student
contracts remain unchanged. Independent technical review accepts these blobs.

Portuguese grading depends on private draft assessment-keys#114,not yet merged.
Do not deploy these PTassessments until the separately reviewed private change
is approved and available. Local PTgrading checks use its draft head; public CI
checking out private main does not establish PTanswer acceptance. No private
main merge or deployment is authorized here. Shared reading-interface fixes
remain a separate focused branch. Wayne language/Scripture/submission-policy
decisions and native review remain open. No full-course or live acceptance claim.

### Standalone display correction

A further source comparison found that the five Part I introductory/reflection
boxes still contained English inside Portuguese wrappers. They now reuse the
complete Portuguese text from the five already reviewed inline room digests.
Four standalone quotation blocks likewise reuse complete reviewed inline text.
Five previously unmarked room bylines now have strict source-paired PTmetadata.
The builder adds their English/PTspans only to this language build, leaving
canonical markup and the French dictionary intact. Count/source mismatches fail
the build. English wording,author names,links and assessment/credit behavior are
preserved. The corrected complete build and nine source/rendered checks pass,
including all ten boxes,four quotations and five bylines. Independent technical
review accepts. The full feature suite and all 66 existing journeys also passed before
publication. The feature run includes 11,268 language/device renders.

Shared controls in #422 are a separate deployment prerequisite alongside private
assessment-keys #114: dynamically loaded assessment text must enable its English
source control, and the selected paper topic must expose its original English.
Those source-control repairs are independently reviewed; their fresh full checks
and the combined Portuguese course journey are still running. No deployment or
faculty approval is claimed.
