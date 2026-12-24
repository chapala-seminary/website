// Every denominational elective (Anglican, Baptist, Pentecostal-Charismatic,
// Reformed-Presbyterian, Wesleyan; 1-5 each) carries the full master's set:
// a ministry paper, a textbook test and a five-reading test, each with a
// requiredFrom date (sprint #631 item 3). Guards against one being dropped or
// left undated when a course is rebuilt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const catalog = JSON.parse(fs.readFileSync('worker/catalog.json', 'utf8'));
const schedule = JSON.parse(fs.readFileSync('src/data/required-from.json', 'utf8'));
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

for (const fam of ['ang', 'bap', 'pc', 'ref', 'wes']) {
  for (let n = 1; n <= 5; n++) {
    const key = `elec${fam}${n}`;
    test(`${key}: paper, textbook test and readings test all dated`, () => {
      const course = catalog.courses[key];
      assert.ok(course, `${key} missing from worker/catalog.json`);
      const tests = course.tests || [];
      const textbook = tests.find((t) => !t.endsWith('readings'));
      const readings = tests.find((t) => t.endsWith('readings'));
      assert.ok(textbook, `${key}: no textbook test`);
      assert.ok(readings, `${key}: no readings test`);
      const paper = `${key}paper`;
      assert.ok(catalog.assessments[paper], `${key}: no ministry paper`);
      for (const slug of [textbook, readings, paper]) {
        const rec = catalog.textbooks[slug] || catalog.assessments[slug];
        assert.match(String(rec?.requiredFrom), ISO, `${slug}: requiredFrom not set in catalog`);
        assert.equal(schedule[slug], rec.requiredFrom, `${slug}: catalog and required-from.json disagree`);
      }
    });
  }
}
