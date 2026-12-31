# Handoff after the Claude Max sprint (24 Dec 2026)

Dr. Cook's Claude Max plan ends on 24 Dec 2026. From then on the daily Claude
sessions stop, and the work is shared between **ChatGPT**, **GitHub Copilot**
(the coding agent that works on GitHub issues and opens pull requests) and
**Robert**. This page lists everything the sprint ([#631]) left open on
23 Dec 2026, 21:23 Mexico City, and who picks up each part.

The rules do not change: work goes to `beta` only; Dr. Cook merges `beta` into
`main` himself; never use his `ChapalaTheological1` account; no student data in
git; follow `AGENTS.md` and the brain repo's decisions. Anything doctrinal,
financial or a partnership commitment goes to Dr. Cook.

**Who does what, in short**

- **Robert** — anything that needs the Mac, the private `assessment-keys`
  repository, Cloudflare, or a human approval. He has the only access to keys.
- **Copilot** — small, focused code pull requests into `beta`: test fixes,
  refreshing a pull request from `beta`, guard tests. One issue, one pull
  request. Copilot cannot reach `assessment-keys`, so give it nothing that
  changes answers or exam questions.
- **ChatGPT** — reading and writing: checking translations and wording,
  drafting text for Dr. Cook to approve, and a second opinion on neutrality.

## 1. First, before anything else: get beta green (Robert)

- Beta has not passed since `#870` (merged 23 Dec 23:43 UTC). Runs
  51466061744 and 51472081772 failed in the test step.
- **[#874]** fixes every cause found locally. When its checks pass, merge it
  into `beta` and let the "Test and deploy beta" run finish before merging
  anything else (a new merge cancels the run).
- Then check `beta.chapalaseminary.org/version.txt` shows the new commit, and
  open one unit of **Systematic Theology II** (`CTSST2Masters.html`) and the
  new **Systematic Theology II: Contextual** pages.
- When beta is green and checked, open the `beta` → `main` release pull
  request for Dr. Cook (as `chapalatheological-ai`, as in
  `docs/beta-staging.md`).

## 2. Item 3 — master's level complete in every course

State on beta: every one of the 69 catalog courses has a ministry paper, a
textbook test and a readings test. All are dated except the seven original
textbook tests that have counted since before dating began, and the Genesis
and World Religions reading tests, which have counted since 4 Oct (the test
suite checks this). Systematic Theology II and II: Contextual came in with
`#870`; their new tests are required from **1 Jan 2027**.

| What is left | Who |
|---|---|
| Confirm on beta, after #874, that both Systematic Theology II courses show the paper, textbook test and readings test to an M.Div. test account, in English and Spanish. Then tick item 3 on #631. | Robert |
| **[#664]** (guard test: every denominational elective keeps its paper and both tests). Green and merges cleanly. Refresh it from beta after #874, re-run checks, merge. | Copilot, then Robert merges |

## 3. Item 8 — Tamil refinement (#474)

Every course's Tamil lesson prose has had one full English-against-Tamil pass
(about 2,400 fixes, merged through `#851`, `#655`, `#825` and `#870`). What is
left cannot be done by another prose pass:

| What is left | Who |
|---|---|
| **Course-wide Tamil terms.** One decision per term, then the lessons, exam questions and keys changed together: "Apologetics", "Incarnation", "canon" (now நியதி, "rule"), "Scripture interprets Scripture" (now reads "verse interprets verse"), "evangelicals" (reads as "evangelists"), "ordination", the Thirty-Nine Articles (4–5 different Tamil names), "archdeacon" (now "chief deacon"). The lists are in the flags of #825–#846 and #866. | ChatGPT drafts one table (term, current Tamil, proposed Tamil, where used); a native Tamil reader confirms; Robert applies it with keys |
| **"Amillennial" in Matthew 11** is rendered as "the view that there is no millennial reign" — not neutral, fix early. | Same as above (it appears in exam text too) |
| **Tamil exam-question wording** (the questions live with the keys). | ChatGPT reviews; Robert applies |
| **Bible quotations** checked against the Tamil Bible Society Old Version, using the flagged lists in each Tamil pull request. | ChatGPT, then a native reader |
| **NT Survey Unit 10, block b051:** Philippians 1:1 renders "deacons" as உபதேசிகள் ("teachers"). | Native reader |

**Where the terms occur** (counted on beta, 23 Dec, Tamil text of lessons and
public question files; keys not counted). Raw counts: some uses are correct
(வேதவசனம் is right for a single verse, அபிஷேகம் is right for "anointing"), so
each hit needs reading in context.

| Term (current Tamil) | Hits | Most in |
|---|---|---|
| Apologetics (மன்னிப்பியல்) | 25 | Islam, Apologetics (lessons and questions) |
| Incarnation (அவதார-) | 36 | ST II, Life of Christ, Church History |
| canon (நியதி) | 117 | How We Got the Bible (22 + 17 in questions), Apologetics, Anglican 2, Hermeneutics |
| ordination / anointing (அபிஷேக-) | 437 | Wesleyan 4, Pentecostal 4, Anglican 4, Bible Characters |
| evangelicals (சுவிசேஷகர்) | 201 | Evangelism, Anglican 4, Pentecostal 1 and 5, John |
| Scripture as "verse" (வேதவசன-) | 592 | Hermeneutics (38 + 37), Pentecostalism, Joshua, Cults questions |
| "no millennial reign" for amillennial | 5 places | Matthew 11 (lesson and a question) is the one to fix; check ST II 12, Revelation 14 and the Pentecostal 2 unit 3 question against their English (some only gloss the word). NT Survey 12 already has the even wording "அ-ஆயிரவருடக் கொள்கை", glossed "no literal future millennium"; use it as the model. |

NT Survey Unit 12 was re-read on 23 Dec: one fix, in #876.

## 4. Open pull requests into beta

| PR | What | Next step | Who |
|---|---|---|---|
| [#874] | Fixes the beta run | Merge when green (section 1) | Robert |
| [#872] | Correspondence Console: notes for staff on technical problems. Notes only; nothing is sent. Green. | Refresh from beta, merge when beta is open | Copilot refreshes; Robert merges |
| [#664] | Elective master's-set guard test | See item 3 | Copilot / Robert |
| [#752] | Neutral wording: How We Got the Bible unit 6, Genesis unit 2 (approved by Dr. Cook 21 Dec). Has a keys pair, assessment-keys #250. Now conflicts with beta. | Refresh from beta; merge keys #250 and #752 back to back | Robert |
| [#648] | Grader quote rule | Replaced by #804 (merged); closed on 23 Dec | — |
| [#612] | Presbyterianism in Mexico elective (draft) | Waits for Dr. Reyes's review | Dr. Cook |
| [#607] | MINTS partnership structure (draft) | Waits for the signed agreement; do not merge | Dr. Cook |
| [#460] | Transfer pathway prototype (inactive) | Leave as it is | — |

## 5. Correspondence Console (#163)

Built and tested, never switched on; auto-sending stays **off**. The next
steps are Dr. Cook's eight decisions in the 21 Dec status comment on #163
(read-only Gmail sign-in, which mailboxes, who opens it, which messages may
ever get an automatic reply, approving each text, a shadow week, then live
sending and AI summaries). Nobody builds further until he answers. After
that: Robert sets up the sign-in; Copilot can build the smaller pieces listed
there (checking the site's own records, reviewer drafts, links to the support
form) one pull request each.

## 6. Questions only Dr. Cook can answer

1. Approve the `beta` → `main` release once beta is green (section 1).
2. Should `CTSOTSurveyBooks.html` (the Old Testament Survey offline books) be
   found by search engines? It stays hidden (`noindex`) until he says so.
3. The Correspondence Console decisions (section 5).
4. The Tamil term table (section 3), once ChatGPT and a native reader have
   prepared it — terms such as "amillennial" touch the neutrality rule.
5. #612 and #607: Dr. Reyes's review and the MINTS agreement.

## 7. Where to look

- The sprint list and every session's notes: [#631].
- Merge queue rule that worked well: one batch pull request, merged only after
  the previous beta run finished, and a keys pull request merged immediately
  before its website pair (builds read keys `main`).
- Project memory (status, decisions, glossary): the brain repo,
  `chapala-seminary/brain`. **This handoff could not be copied there** from
  the cloud session (no access); Robert or the next session with brain access
  should add a short pointer to this page in its coordination notes.

[#631]: https://github.com/chapala-seminary/website/issues/631
[#664]: https://github.com/chapala-seminary/website/pull/664
[#648]: https://github.com/chapala-seminary/website/pull/648
[#752]: https://github.com/chapala-seminary/website/pull/752
[#872]: https://github.com/chapala-seminary/website/pull/872
[#874]: https://github.com/chapala-seminary/website/pull/874
[#612]: https://github.com/chapala-seminary/website/pull/612
[#607]: https://github.com/chapala-seminary/website/pull/607
[#460]: https://github.com/chapala-seminary/website/pull/460
