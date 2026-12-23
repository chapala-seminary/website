# Curriculum rules: where they live, and the two exceptions that are not bugs

_25 Sept 2026. Written after Wayne's consolidated audit of the beta (items 12 and 14)._

## The rules

| Rule | Value |
|---|---|
| Foundation courses (required of everyone; every other course is locked until all seven are done) | Old Testament Survey `CTSOTS`, New Testament Survey `CTSNT`, Systematic Theology `CTSST`, Evangelism `CTSEVANGELISM`, Pastoral Ministries `CTSPM`, Church History `CTSCH`, Preaching / WiseSpeak `WISESPEAK` |
| Certificate of Ministry | 12 courses including the seven foundation courses |
| Associate of Divinity | 25 courses including the seven foundation courses |
| Master of Theology (Th.M.) | 15 courses including the seven foundation courses, earned on a master's track |
| Master of Divinity (M.Div.) | 30 courses including the 20 M.Div. core courses, earned on a master's track |
| M.Div. core (20) | the seven foundation courses plus Hermeneutics `CTSHERMENEUTICS`, Language Appreciation `CTSLA`, Genesis Intensive `CTSGENESIS`, Psalms `CTSPSALMS`, Matthew Intensive `CTSMATT`, Romans `CTSROMANS`, Acts Intensive `CTSACTS`, Apologetics `CTSAPOL`, Counseling `COUNSELING`, Church Administration & Leadership `CTSAL`, Christian Worship `CTSWORSHIP`, Christian Education `CTSCE`, World Missions `CTSMISSIONS` |
| JTS Transfer Associate (`jts`, Dr. Cook, 2 Dec 2026) | 23 required courses, fixed 9 Dec 2026, with no student-chosen electives (`JTS_ELECTIVE_POOL` is empty and `JTS_ELECTIVES` is 0). JTS credits 20 of them: the 16 Dr. Thompson marked for transfer on 8 Dec 2026 plus How We Got the Bible, Romans, The Gospel of John and The Holy Spirit. The other three, Systematic Theology II: Theology in Context `CTSST2C`, Language Appreciation `CTSLA` and Genesis Intensive `CTSGENESIS`, are CTS's bridging courses (`JTS_BRIDGING`); the progress page labels each course "Transfers to JTS" or "CTS bridging course". Required: `CTSOTS`, `CTSNT`, `CTSST`, `CTSHERMENEUTICS`, `CTSCH`, `CTSAL`, `CTSCS` (Counseling Situations), `CTSAPOL`, `WISESPEAK`, `CTSCE`, `CTSMISSIONS`, `CTSEVANGELISM`, `CTSWORSHIP`, `CTSPM`, `COUNSELING`, `ETHICS`, `CTSBIBLE`, `CTSROMANS`, `CTSJOHN`, `CTSHS`, `CTSST2C`, `CTSLA`, `CTSGENESIS`. `CTSST2C` (Dr. Cook, 23 Dec 2026; `tools/import-st2c.mjs`) is offered on this track only and in English only: it is in no public list or count, counts toward no other award, and its pages are held where the track is closed. It took the place of Systematic Theology II `CTSST2`, which still fills that place for a student who passed it on the JTS track (`JTS_EITHER`). All are completed **on the JTS track** (level `jts`) to the full master's standard (written answers, textbook and reading tests, ministry paper, master's pace, and the course oral from 1 Jan 2027). JTS work counts toward no other award, and no other level counts toward it. The track is open only where `JTS_TRACK` is `open` (beta and the local test server) until the JTS agreement is signed: the live site hides it and the Worker refuses it (`worker/jts-gate.js`). |

## Two courses are open before the foundation — on purpose

Every course except the seven foundation courses is locked until the foundation is complete. Two are deliberately open from the start. **Do not "fix" either of these as a gating bug.**

1. **How We Got the Bible** (`CTSBibleUnit1.html`, prefix `ctsbible`) — opened at Wayne's request so that a new student has an apologetics course available before finishing the foundation.
2. **Deacon Family Ministry Plan** (`CTSDeaconFamilyMinistryUnit1.html`, prefix `ctsdeaconfamilyministry`) — always open; it is a church-programme course, not part of a degree sequence.

Both are listed in `OPEN_ENTRY` / `OPEN_PREFIX` in `public/cts-curriculum.js` with a comment, and `tools/verify-gating.mjs` checks the locked/open state of every catalog entry against the hand-written front page, so a change to either would fail that check.

## Where the rules are defined today (and why that is a risk)

The same seven foundation codes and 20 core codes are written out in each of these places. They agree today; Wayne's audit (item 12) pointed out that a change to one and not the others is a future risk.

| File | What it holds |
|---|---|
| `worker/awards.js` | `FOUNDATION`, `MDIV_CORE`, `DEGREES` — the server-side award rules |
| `public/cts-curriculum.js` | `CORE` (the seven foundation codes) and the open-entry lists — gating in the browser |
| `migrations/0003_tracker.sql` | the seven codes and the 20 core codes inside the `degree_progress` view |
| `public/CTSCertificateOfMinistry.html` and the other degree pages | the counts and core lists the student sees |
| `tools/verify-certificate-unlock.mjs`, `test/api.test.mjs` | the numbers the checks pin |
| `worker/awards.js` `JTS_REQUIRED` / `JTS_BRIDGING` / `JTS_ELECTIVE_POOL` / `JTS_ELECTIVES` | the JTS Transfer Associate's lists, in one place; `public/assets/js/cts-degrees.js` mirrors them and `src/lib/seo.ts` repeats the required list for course-page labels (`tools/verify-degrees.mjs` holds all three equal) |

Planned (Phase 3 of `claude/wayne-audit-response-plan.md` in the project): one `src/data/curriculum.json` generated into the Worker catalog, the gating script and the SQL view, with a verify script that fails the build if any copy drifts. Until then, **a change to the foundation or the core list must be made in every file above.**
