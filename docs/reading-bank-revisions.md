# Revised private reading banks

A published reading revision has an immutable grading scope,
`rd:<canonical-slug>@<keyRevision>`. URLs, local-storage keys, course codes and
`textbook_results` keep the canonical slug. A new scope starts a new sitting;
old open/pending/closed attempts continue to name their original questions.
Their caches, faculty rulings, queued answers and scores cannot be reused for
new questions. Failed-attempt waits apply across the canonical scope and every
retained revision. Prior passes and their earliest dates are preserved.

For the first versioned release, retain the exact deployed public manifests,
private keys and catalog metadata in the private checkout under
`reading-releases/<revision>/legacy/`. Its manifest hashes every archive file;
`row-hashes.json` pins the deployed server rows. The importer emits those exact
legacy rows plus the selected new bank. It never changes the legacy rows during
the old-Worker/new-assets deployment overlap. The new Worker then recognizes the
new scope, while saved old clients and pending work keep their original keys.

Public `test.revision` must equal `keyRevision`. Shadow submissions also carry
the versioned scope. The importer uses `readingQuestions` to select the versioned
private bank; page generation and server grading must not use different loaders.

The sync planner validates every immutable legacy/versioned row before writing
any key batch. It refuses changed data at a published identity, and retains
older versioned rows when a later revision becomes current. Static key/accepted-
variant corrections require a new revision. A faculty override remains usable
for its existing question identity; `apply-accepts` refuses to edit a published
revision in place.

Teaching-review assets for current banks include `@<revision>` in their file
names and carry the matching revision in JSON. Old unqualified teaching assets
are archived privately; they are not replaced with new-source passages. Old
passed attempts retain their original prompts, individual answer feedback,
recorded outcome and credit. Their historical teaching excerpt may be absent.

Run the complete site suite and journeys before publication. Focused checks are:

```sh
node --test test/reading-bank-key-plan.test.mjs test/reading-bank-transition.test.mjs
ASSESSMENT_KEYS=/path/to/private/keys node test/reading-bank-release.test.mjs
```

These exercise the actual importer, sync plan, production API handlers and queue
against SQLite with synthetic records. They cover old/current attempts,
cache/override isolation, cross-version locks, queued grading, canonical credit,
legacy-sync evidence, immutable metadata/questions and retained prior revisions.
The release check never prints private answer data in failures.
