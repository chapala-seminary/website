# Portuguese reading and assessment controls

Machine draft; Wayne approves theological wording, glossary and Scripture usage.
No course content or private grading data is bundled here. Student storage,
question IDs, grading, credit and activation are unchanged.

## Startup receipt

Owner: CTS / chapala-seminary/website, verified Git remote. Read workspace
AGENTS.md; brain MEMORY.md then CLAUDE.md and required company/project context;
website AGENTS.md and release runbooks. Shared reviewed agent-ops main
b9c38f337e47b8b28cb4605a857266e48b926cd4 was verified through current-main
GitHub retrieval and committed AGENTS/README/task/routing/delivery/review/
batched-CI reads. Local fetch outside writable roots failed and was reported;
committed retrieval succeeded. No CTS policy company profile exists.

Primary branch: main. Explicit target: beta. Isolated branch
codex/portuguese-reading-ui-20261128 began from beta 359b3858. Beta was refreshed
to 20e0ebf6b614cd610d9342bcb16600b1daf83080 before handoff; its ten homepage/SEO
paths are disjoint. Parent remains beta integrator. Robert authorizes
satoshisound website beta publication; policy documentation #418 is separate.
No beta/main push, merge or deployment by this task.

## Result

Textbook layout honors optional Portuguese title, subtitle and credits with
escaped, guarded spans. Speech controls add Portuguese labels, messages,
chapter/verse terms and voice-help directions. Voice selection, preferences,
playback, fallback behavior and exam exclusions retain their existing behavior.
Device directions translate the existing source; platform menus are not
independently certified. Tests use fake voices, with no paid speech calls.

Three missing dictionary messages cover the paper authorship pledge, opening its
form and an unchecked exam pledge. Enforcement and assessment logic are unchanged.

The static build cannot see questions loaded afterward, leaving their existing
English-source checkbox disabled. The language client now watches only the
assessment host, requires an actual translated/source pair, enables that
checkbox and disconnects. Untranslated content or translated interface outside
the host cannot enable it. The existing source preference remains authoritative.

For a selected paper topic with Spanish or Portuguese text, a read-only English
preview follows the selection. It uses the existing source visibility and safe
textContent; changing or restoring a topic updates its source without changing
the selected ID, option positions or saved draft.

## Validation

Independent non-author review accepted the exact source changes. The final Mac
build and full feature suite passed, including 11,268 language and device renders,
135 speech checks and 36 new source-control checks in Portuguese, French and
Spanish. All 66
existing journeys passed. The source regression failed on the old behaviors,
then verified delayed source availability, fallback handling, actual selected
English topic text, show/hide once, preference recovery and unchanged typed
answers, question IDs and saved paper draft. It makes no grading submission.

A separate final combined Portuguese OTS journey passed 13 units, 20 textbook and
20 reading questions, the paper, all 14 final items, original email confirmation,
certificate/PDF, public verification and phone restore with exactly one MDiv
completion. It also opened the actual English question/topic sources. Synthetic
students, fake grading, log-only mail and private draft keys only; no real-student
or native grading acceptance. The downloaded PDF was rendered and inspected.

Two concurrent local journey attempts exceeded the five-minute server-bootstrap
window before student steps. Serial retries used temporary, local-only ten-minute
bootstrap configs; all assertions, per-test timeouts, fresh databases and no-reuse
were retained. No checked-in CI or production timeout changed. The current 66
journeys and complete course results supersede those startup failures. An earlier
temporary inspector override was removed; test configuration is restored.

Hosted checks for this additional repair must pass before integration. #421 owns
OTS content; private assessment-keys #114 remains its separate deployment gate.
Wayne's language/Scripture/submission-policy decisions remain pending. No faculty
approval is claimed.
