# Portuguese Christian Education draft journey

Machine-assisted Portuguese draft for Wayne's review; no native or faculty
acceptance claimed. Integration source: beta 2e7eb8cf5abd4507fd39d5ccbb59af2a16eaa1d2.
Explicit destination: beta draft PR; CTS owns integration and Wayne the separate
production gate. This work does not merge, deploy or change activation.

## Scope

- Existing ten CTSCE lessons and unit questions/grading remain in place,
  including Andi Cook's byline, dedication and labeled CTS editorial notes.
- Five assigned Trumbull excerpts, five inline required digests and all ten
  linked CTS Part I/II readers have Portuguese drafts. Textbook title, subtitle,
  credits, room cards, honors display, shelf and master's guidance are included.
- 94 public textbook/readings/final prompts and 17 paper title/topic/criterion
  fields add Portuguese. IDs/order, MC positions, pass marks, rubric points,
  storage keys, previous credit and dates are preserved.
- Private support/final grading translations stay in the private repository.
  Integrate the coordinated grading candidate before syncing or releasing PT
  assessments. Public CI alone does not certify Portuguese answer acceptance.
- Reuse the existing reviewed Portuguese prompt/source and honors adapters
  additively. The original handlers own storage and credit. No API or grading
  authority is added to the display adapter.

The complete external Trumbull book, Jones curriculum book and McCain/Gibson
books are not newly translated here. Publisher-hosted Portuguese resources are
linked without copying their content:
[McCain, communication](https://courses.shepherdsglobal.org/portuguese/principles-of-communication)
and [Gibson, evangelism/discipleship](https://courses.shepherdsglobal.org/portuguese/biblical-evangelism-and-discipleship),
checked 3 December 2026. Wayne must confirm edition and lesson mapping. Jones's
[current publisher page](https://pressbooks.palni.org/curriculumdevelopmentforchristianministry/)
remains available in English; no accepted Portuguese edition was located.

## Source and faculty flags

Wayne owns theology, glossary/Brazilian conventions, Scripture edition/quotation
permission and acceptance. Biblical quotations here are draft renderings of the
English source, not a certified quotation of a named Portuguese Bible edition.
Keep all draft notices and English source controls.

Retain these source decisions for review rather than silently changing English:

- Trumbull's dated language and generalizations, emotional conversion appeals,
  and advice to meet pupils alone must be read alongside the modern CTS child
  protection guidance, which prohibits an adult being alone out of sight with
  a child. Safeguarding instructions and reporting language are preserved.
- Rabbinic/historical generalizations, Comenius chronology and educational
  claims, the frequency claim about Jesus being called Teacher, and uncited
  modern learning/research statements need faculty/source checking.
- The readings present several evangelical views on women teaching, baptism,
  children and sanctification. Translation must not make one CTS's position.
- The master's page still describes some support material as English/Spanish,
  proposes future textbook-test expansion and recommends the full Trumbull
  book without a full-book link. Its source status/requirements wording needs
  Wayne's reconciliation; the existing exams and dates are unchanged.
- Current English master's instructions explicitly allow Portuguese papers.
  Preserve that seven-language list. Translation readiness and theological
  approval remain separate from submission-language permission.

Held #337/#354/#411 and Matos review material do not replace this course's current
assigned sources. No held material is imported or activated. No accepted faculty
Portuguese CE support packet was found; do not label these drafts approved.

## Verification

Source checks compare all old public values against the pinned beta, including
IDs, array positions, catalog and activation; reading packets bind exact source
blocks and preserve paragraph/list/emphasis counts and Scripture references.
Built checks cover 27 CE study routes, source controls, notices, paper fields and
marked English fallbacks. Private audits use the actual matcher, grading prompt
builder and Worker/SQLite key-refresh path, with counts/verdicts only.

The full browser journey uses fresh local D1, fake grading and log-only mail.
It exercises study routes on desktop/phone, ten units, pacing/open-attempt gates,
honors, both support tests, paper hold/completion, optional final, confirmation,
PDF/verification and restored progress. Synthetic clocks shorten normal study;
production rate caps and source activation are retained. These tests establish
integration behavior, not real-model accuracy, faculty acceptance or deployed-beta
acceptance. Execution results and independent exact-head review belong in the PR.

Reconcile shared dictionary/adapter additions with the other Portuguese drafts
when integrating; verify the combined beta candidate and its published journey.

Required-readings screen: the original audit CLI rejected CTSCE because it only
selected electives. Explicit core-course selection is now supported without
changing the default twenty-elective scope. The CTSCE strict screen reports all
five digests, zero textbook containment, no same-source/quotation flags and no
high-overlap cross-course pair. A synthetic copied-text/source negative control
remains rejected. This is a screen, not rights or faculty approval.

The honors display has page-specific Portuguese counter/date slots while all
original legacy handler IDs remain intact. Existing flattened dictionary values
are preserved. Dynamic honors and assessment messages are covered separately
from static-page fallbacks; the paper form retains its English topic source.
Shared message translations reuse the reviewed Portuguese Preaching draft.

The current beta multilingual paper renderer is retained unchanged. CE paper
PT metadata matches its existing static paper translations; Tamil and Creole
changes are preserved. Assigned English CE prose did not change during that
refresh. The generated room adds only the Portuguese publisher link; removing
that anchor reproduces its pinned source byte for byte.

Final local checks on this refreshed candidate pass: fresh live build; complete
feature/API/browser regression suite (exit 0); 67 standard cross-device journeys;
and the complete Portuguese CE journey (one test, 3.7 minutes with fresh setup).
Focused source/audit/built/final-key checks pass 17/17. Ten study views and the
synthetic one-page landscape certificate PDF were inspected. The generated-room
check passes for all 66 rooms. Private matcher/payload and actual Worker/SQLite
refresh checks pass. Hosted results and final committed-head review are recorded
on the draft PR, not claimed by this local verification note.
