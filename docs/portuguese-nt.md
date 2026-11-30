# New Testament Survey Portuguese draft

Portuguese draft prepared for beta review; full-suite integration is blocked by
the existing PC1 French-provenance gate below. Wayne approves theological wording, glossary and
Scripture usage. Native review and Portuguese submission-policy approval remain
pending. No translation service, paid grading call or deployment was used.

## Startup receipt

Owner: CTS / chapala-seminary/website, verified from the Git remote. Read the
workspace AGENTS.md; brain MEMORY.md then CLAUDE.md and required company/project
context; website AGENTS.md and beta/content release runbooks. Shared reviewed
agent-ops main was freshly fetched on 30 November at
b9c38f337e47b8b28cb4605a857266e48b926cd4; committed AGENTS, README, task, routing,
delivery, review and batched-CI files were read from that SHA. The initial
unauthenticated fetch failed; retry using the authenticated gh helper succeeded.
No CTS company profile exists in that policy repository.

Primary branch: main. Explicit target: beta. This continuation uses isolated
branch codex/portuguese-nt-20261130 based on freshly fetched beta
13152ea12b4221023f20c57510f933c05df2204e. NT originals compare unchanged against
that base. The prior local NT draft is retained untouched. The language-page
byline helper, four small runtime/schema changes and 56 shared assessment/room
interface labels are reused from reviewed OTS PR #421; its course content is not imported here. Beta now includes the
services and shared English-source controls from419/422. Integration owner: Robert through the parent CTS integration chat. This task
publishes review branches only and does not merge or deploy; Wayne retains the
separate production gate.

On 30 November Robert explicitly authorized satoshisound to publish the new
private NT draft PR as well as continuing grading translations and journey tests.
The private candidate starts at d072720cd83612820c95f7f36ab241ee2c002ab5 and
adds Portuguese grading fields only. Wayne remains the theological reviewer.

## Draft content

- Five assigned Machen textbook excerpts: all title, subtitle, credit and body
  fields, with 33 paragraphs and fresh machine provenance. All original textbook
  values were preserved.
- Five complete inline reading digests, about 10,147 English source words;
  97 room/card display pairs and five source-paired bylines. The NT honors
  identifiers, maximum of three selections and English stored titles remain.
- All ten standalone Part I/II readers. Part I reuses complete reviewed inline
  prose, notes, reflections and quotations, with separate source-credit lines.
- Five complete Part II readers: 42/39/37/44/45 paragraphs, 207 total, covering
  21,057 English source words. Independent source review checked every paragraph,
  quotations, emphasis, numerical references and disputed-position framing.
- Masters guidance: 40 source-equal OTS leaves, six exact NT paper-topic reuses
  and 12 other translated leaves. Original links and requirements are retained.
- Course metadata, 17 paper display fields and all 94 public assessment prompts:
  40 textbook, 40 reading, ten final fill-ins and four written final questions.
  No private grading fields were added to public questions.
- Portuguese browser titles and draft notices for all 17 NT surfaces. The
  separate OTS declarations are not imported into this current-beta candidate.

English/source values, question order and IDs, blank counts, scoring weights,
word/character limits, formats, activation and student storage are unchanged.
Translations have machine status; no faculty approval is manufactured. Statements
attributing English material to CTS supervision describe that source, not
approval of the Portuguese wording. The two NKJV attribution statements refer
explicitly to English quotations; no Portuguese Scripture edition is claimed.

The prescribed elective-readings audit rejects CTSNT as unsupported; it is not
an automated audit pass. Manual comparison confirms these CTS surveys draw on
Stalker's Life of Jesus Christ and Life of St. Paul, Acts, Hebrews/general
letters and Revelation, distinct from Machen's textbook. Source coordination was checked before the original tranche. Current beta now
contains later faculty/Matos work in other courses; NT originals remain unchanged
at the refreshed baseline. This candidate does not edit those courses or treat
their review status as approval of NT Portuguese wording.

## Validation

On the 30 November current-beta candidate, the complete Mac/Node24 build,
nine focused source/built tests and 158 phone/desktop static browser checks pass.
The static sweep covers the room, all ten readers, masters guidance and textbook:
Portuguese, draft notices, source show/hide and no horizontal overflow.
All 67 stock journeys pass in 4.7 minutes.

The reproducible private NT journey also passes: all 12 units, both required
20-question draws, paper, ten final fill-ins/four written questions, original
signup email confirmation, certificate/PDF, Portuguese verification and phone
recovery with exactly one MDiv completion. All 40 drawn and 14 final prompts
must visibly match the Portuguese public source; the selected PT paper topic
and English-source controls are checked. One test passes in 3.0 minutes including
setup, with 47.8 seconds of student steps. The synthetic certificate PDF was
rendered and visually inspected with readable accents and no clipping.

The actual Worker matcher validates all 90 private Portuguese answer groups,
variants, accents and English fallback. The production message builder selects
Portuguese for all 90 fill prompts/expected answers and four written models,
while canonical English rubric criteria and all four English written payloads
remain unchanged. Actual Worker/SQLite refresh testing preserves prior English
passes, open/pending attempts, deferred jobs and earned credit. These tests use
synthetic records, fake grading and log-only mail, not native or real academic
acceptance. Private test fixtures and runtime logs remain private.

All 120 unit fill groups and 120 unit models already have Portuguese and are
unchanged. A fresh structural audit finds PT in all 1,289 English-language fields
across the 12 lessons/public exams, including 240 option arrays with matching
lengths. Presence and structure do not certify translation quality.

## Failed full-suite gate

The required full feature command was run and exited1 at
`test/french-import.test.mjs`: 18 stale French provenance jobs in Pentecostal
History (CTSElecPC1). They reproduce from unchanged beta
13152ea12b4221023f20c57510f933c05df2204e and private main
d072720cd83612820c95f7f36ab241ee2c002ab5. All ten PC1 lesson/question/key/merged
input sets are identical to the NT candidate. Independent review verified the
same failure indices; no NT change touches those inputs.

The remaining unchanged feature commands are checked separately against the
preserved synthetic database, with merge and throttle still last. This is
supplemental coverage; the original full-suite gate remains failed. The current
PR records its outcomes. No French stamp was bypassed or blindly refreshed,
and no PC1 source or grading bank was changed. Keep the NT PRs draft and block
readiness, integration and deployment until that independent source gate is fixed.

## Review and integration limits

Matching private grading and the reproducible complete course test are in
[assessment-keys #115](https://github.com/chapala-seminary/assessment-keys/pull/115).
Its banks, private matcher/refresh tests, journey and message-factory checks are
independently reviewed. Coordinate the reviewed private bank's availability with
this public draft before deployment; this chat does not merge either repository.

Review caught omitted standalone quotations, a missing masters Reading Room
anchor and one blank's article agreement in the original draft; all were fixed.
The initial current-base NT journey also exposed omitted shared assessment
labels: its paper source checkbox stayed disabled. The reviewed shared labels
are now included, the assertion retained, and the complete rerun passes.

Wayne must approve theological wording, glossary and Scripture edition. The
masters source currently permits EN/ES/FR/SW submissions; it is translated
faithfully, so Portuguese submission policy still needs his decision. Publisher
EN/ES links are retained, with no new PT edition/download/permission claim.
Full recommended books, optional faculty-preview material and the existing
English optional-video placeholder remain separate rights/source/interface work.
No native review, complete Portuguese program coverage or production approval
is claimed.
