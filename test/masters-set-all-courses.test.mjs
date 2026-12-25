// Every course in the catalog carries the full master's set (sprint #631
// item 3, Completion Plan 5): a ministry paper with topics, a textbook test
// and a readings test, each with its question bank, and each either
// required always (no requiredFrom, as since 4 Oct 2026) or from a date.
// A test whose requiredFrom is null counts for no one (worker/awards.js
// testCounts), so null fails here: a rebuilt course must not lose its set.
// Extends the electives-only guard of #664 to all courses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const catalog = JSON.parse(fs.readFileSync('worker/catalog.json', 'utf8'));
const schedule = JSON.parse(fs.readFileSync('src/data/required-from.json', 'utf8'));
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

function checkDate(slug, rec) {
  if (!('requiredFrom' in rec)) {
    assert.equal(schedule[slug], undefined, `${slug}: required always in catalog, but dated in required-from.json`);
    return;
  }
  assert.match(String(rec.requiredFrom), ISO, `${slug}: requiredFrom is ${rec.requiredFrom} (null counts for no one)`);
  assert.equal(schedule[slug], rec.requiredFrom, `${slug}: catalog and required-from.json disagree`);
}

const courses = Object.entries(catalog.courses);

test('the catalog lists every course (69 on 24 Dec 2026)', () => {
  assert.ok(courses.length >= 69, `only ${courses.length} courses`);
});

for (const [key, course] of courses) {
  test(`${key}: ministry paper, textbook test and readings test`, () => {
    const tests = course.tests || [];
    const textbook = tests.filter((t) => catalog.textbooks[t]?.kind === 'textbook');
    const readings = tests.filter((t) => catalog.textbooks[t]?.kind === 'reading');
    assert.equal(textbook.length, 1, `${key}: textbook tests ${JSON.stringify(textbook)}`);
    assert.equal(readings.length, 1, `${key}: readings tests ${JSON.stringify(readings)}`);

    for (const [slug, dir] of [[textbook[0], 'textbooks'], [readings[0], 'readings']]) {
      const file = `src/content/${dir}/${slug}.json`;
      assert.ok(fs.existsSync(file), `${slug}: no ${file}`);
      const qs = read(file).test?.questions || [];
      assert.ok(qs.length >= 20, `${slug}: ${qs.length} questions in ${file}`);
      checkDate(slug, catalog.textbooks[slug]);
    }

    const paper = `${key}paper`;
    const rec = catalog.assessments[paper];
    assert.ok(rec && rec.kind !== 'final', `${key}: no ministry paper in the catalog`);
    const file = `src/content/papers/${paper}.json`;
    assert.ok(fs.existsSync(file), `${paper}: no ${file}`);
    assert.ok((read(file).topics || []).length > 0, `${paper}: no topics`);
    checkDate(paper, rec);
  });
}
