/* The single-page courses' exams in Swahili, Portuguese, Tamil and Creole
 * (tools/static-exams-lib.mjs, tools/static-exam-languages.mjs):
 *   - a translated item is used only while its English is unchanged;
 *   - the server's keys accept the translated fill-in answers and English;
 *   - the page gets the wording, and the live build takes every answer out.
 *   node --test test/static-exam-languages.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from 'node-html-parser';
import { singleSections } from '../tools/single-pages-lib.mjs';
import { unitTranslation, srcOf, EXAM_LANGUAGES } from '../tools/static-exams-lib.mjs';
import { examLanguagePage } from '../tools/static-exam-languages.mjs';
import { livePage, stripFrench } from '../tools/single-pages.mjs';
import { languageExam } from '../tools/private-singles.mjs';
import { STARTING_LANGUAGES } from '../src/lib/languages.mjs';
import { exactFill } from '../worker/grading/text.js';

const english = (s) => JSON.parse(JSON.stringify(s, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) && 'en' in v ? { en: v.en, es: v.es } : v)));
const narrative = singleSections({ only: 'narrative' });

test('a translation is used only while its English is unchanged', () => {
  const sec = english(narrative[0]);
  const t = unitTranslation(sec, 'pt');
  assert.ok(t && t.mc[0] && t.fill[0] && t.sa[0], 'Narrative unit 1 has Portuguese');
  const changed = JSON.parse(JSON.stringify(sec));
  changed.mc[0].stem.en += ' (revised)';
  changed.fill[0].answer.en = 'something else';
  const u = unitTranslation(changed, 'pt');
  assert.equal(u.mc[0], null, 'a changed question stays English');
  assert.equal(u.fill[0], null, 'a changed fill-in stays English');
  assert.ok(u.mc[1], 'the others are kept');
  assert.ok(u.stale.some((s) => /mc 1: English changed/.test(s)));
  assert.equal(srcOf.mc(sec.mc[0]), languageExam('.', 'pt', 'narrative', 1).mc[0].src);
});

test('the server keys accept the translated fill-in answers, and English', () => {
  for (const sec of narrative) for (const q of sec.fill) for (const l of EXAM_LANGUAGES.filter((x) => !STARTING_LANGUAGES.includes(x))) {
    assert.ok(q.answer[l], `${sec.scope} has a ${l} answer`);
    assert.ok(exactFill(q, q.answer[l], l), `${sec.scope} ${l} answer accepted`);
    assert.ok(exactFill(q, q.answer.en, l), `${sec.scope} English answer accepted on the ${l} page`);
    for (const a of q.accept?.[l] || []) assert.ok(exactFill(q, a, l));
  }
  assert.ok(narrative[0].mc[0].stem.sw && narrative[0].mc[0].why.ta && narrative[0].sa[0].prompt.ht);
});

test('the page carries the wording; the live page carries no answer', () => {
  const html = fs.readFileSync('public/CTS_Narrative_Preaching.html', 'utf8');
  const root = parse(html, { comment: true, parseNoneClosedTags: true });
  assert.deepEqual(examLanguagePage(root, 'CTS_Narrative_Preaching.html', 'ta'), { complete: true });
  const page = root.toString();
  assert.match(page, /const LANG_EXAMS=\{"1":/);
  assert.match(page, /stBi\(\(i\+1\)\+"\. "\+q\.textEn/);
  assert.doesNotMatch(page, /<span class="lang-en">\$\{i\+1\}\. \$\{q\.textEn\}<\/span>/, 'the question template is replaced');
  const live = livePage(page, 'narrative', 'CTS_Narrative_Preaching.html');
  const data = JSON.parse(/const LANG_EXAMS=(.*);\n/.exec(live)[1]);
  const keys = JSON.stringify(data);
  assert.doesNotMatch(keys, /"(answer|accept|why)"/, 'no answer, accepted form or explanation on the live page');
  assert.ok(data[1].mc[0].stem && data[1].fill[0].prompt && data[1].sa[0].prompt);
  assert.equal(stripFrench('const LANG_EXAMS={"1":{"fill":[{"prompt":"p","answer":"a","accept":["b"]}]}};\n'), 'const LANG_EXAMS={"1":{"fill":[{"prompt":"p"}]}};\n');
});

test('other languages and courses are untouched; Ethics no longer falls to Spanish', () => {
  const root = parse(fs.readFileSync('public/ethics_unit01.html', 'utf8'), { comment: true, parseNoneClosedTags: true });
  assert.equal(examLanguagePage(root, 'ethics_unit01.html', 'fr'), false);
  assert.equal(examLanguagePage(root, 'index.html', 'sw'), false);
  const r = examLanguagePage(root, 'ethics_unit01.html', 'sw');
  assert.equal(r.complete, true, 'Ethics unit 1 has Swahili');
  assert.match(root.toString(), /currentLang = 'en';/);
  assert.match(root.toString(), /const LANG_EXAMS=\{"1":/);
});
