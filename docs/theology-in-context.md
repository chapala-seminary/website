# Systematic Theology II: Theology in Context (`CTSST2C`)

Twelve units, a textbook with its test, five readings with their test, a
ministry paper and the course oral. Offered on the JTS track only and written
in English only (`track` and `languages` on its catalog card). It takes the
place of `CTSST2` in that track's 23 courses; a student who passed `CTSST2` on
that track keeps the place (`JTS_EITHER` in `worker/awards.js`). Its pages are
held wherever the track is closed (`worker/jts-gate.js`).

## To change the course

Never edit the files in `src/content` by hand: they are written from the
sources in the private `assessment-keys` repository, `sources/st2c/`.

| Source | What it holds |
|---|---|
| `units/U<n>-en-lesson.md` | the lesson |
| `units/U<n>-en-exam.md` | the unit exam with its key |
| `textbook/` | introduction, five excerpts, 40 test questions |
| `readings/` | five digests, 40 test questions |
| `course/paper-topics.md` | the six topics of the paper |

1. Make a branch in each repository and edit the sources.
2. Run one command from the website checkout:

   ```
   ASSESSMENT_KEYS=../assessment-keys node tools/import-st2c.mjs ../assessment-keys/sources/st2c ../assessment-keys --write
   ```

   It rewrites the whole course and every generated file that follows from it,
   and stops with a message if a source does not have the expected shape.
3. `node tools/verify-rubrics.mjs`. A short answer whose question changed has
   lost its grading rubric on purpose; write a new one in
   `assessment-keys/units/CTSST2C/<n>.json` (`tools/rubric-guidelines.md`).
4. If the textbook, a reading or one of their questions changed, the passages
   shown after a passed test must be chosen again: `npm run build` stops at
   "Review reference needs editorial refresh"; then run
   `node tools/exam-review.mjs dist --refresh-missing` and build again.
5. `node --test test/jts-only-course.test.mjs`, then open both pull requests.
   The private one is merged first: without its keys the website cannot build.
