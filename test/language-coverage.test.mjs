// No course loses a language unnoticed. tools/language-coverage.mjs counts what
// every course has in all seven languages, from public files; what is missing
// must be in tools/data/language-gaps.json with a reason. A new gap fails here,
// and so does a listed gap that has been filled (the message names the line to
// delete), unless the entry says which PR or work was filling it.
//   node --test test/language-coverage.test.mjs     (about 40 seconds)
import test from 'node:test';
import assert from 'node:assert/strict';
import { inventory, compare, csv, readList, LANGS, PARTS } from '../tools/language-coverage.mjs';
import { writtenIn } from '../tools/written-in.mjs';
import { questionFields, present } from '../tools/question-language-gaps.mjs';

const gap = (name, n = 1) => ({ gap: name, course: 'X', part: 'lessons', item: 'X/1', lang: 'ht', n, total: 9, sample: 'Some English' });
const list = (...entries) => ({ reasons: { r: 'a reason' }, entries: entries.map((e) => ({ n: 1, why: 'r', ...e })) });
const lines = ['{', '  {"gap": "lessons/X/1/ht", "n": 1, "why": "r"},', '}'];

test('a gap that is not listed, or has grown, is new', () => {
  assert.equal(compare([gap('lessons/X/1/ht')], list()).fresh.length, 1);
  assert.match(compare([gap('lessons/X/1/ht', 3)], list({ gap: 'lessons/X/1/ht' })).fresh[0].message, /now 3 missing, 1 were known/);
  const known = compare([gap('lessons/X/1/ht')], list({ gap: 'lessons/X/1/ht' }));
  assert.deepEqual([known.fresh.length, known.stale.length, known.open.length], [0, 0, 1]);
});

test('a filled gap must leave the list, and the message names its line', () => {
  const r = compare([], list({ gap: 'lessons/X/1/ht' }), lines);
  assert.equal(r.stale[0].message, 'lessons/X/1/ht is filled; delete line 2: {"gap": "lessons/X/1/ht", "n": 1, "why": "r"},');
  assert.match(compare([gap('lessons/X/1/ht', 2)], list({ gap: 'lessons/X/1/ht', n: 5 }), lines).stale[0].message, /only 2 of the 5 listed.*set "n": 2 on line 2/);
});

test('work that is under way may land in any order: only a warning', () => {
  const r = compare([], list({ gap: 'lessons/X/1/ht', pending: '#1' }), lines);
  assert.deepEqual([r.stale.length, r.filled.length], [0, 1]);
  // a gap that a waiting PR will bring: silent before it, known after it
  const soon = list({ gap: 'lessons/X/1/ht', arrives: '#1' });
  assert.deepEqual([compare([], soon).stale.length, compare([], soon).filled.length], [0, 0]);
  assert.equal(compare([gap('lessons/X/1/ht')], soon).open.length, 1);
});

test('a chosen absence is not a gap; every entry needs a reason and appears once', () => {
  assert.equal(compare([gap('lessons/X/1/ht')], list({ gap: 'lessons/X/1/ht', exception: true })).excepted.length, 1);
  assert.match(compare([], list({ gap: 'a', why: 'nothing', pending: '#1' })).problems[0], /has no reason/);
  assert.match(compare([], list({ gap: 'a', pending: '#1' }, { gap: 'a', pending: '#1' })).problems[0], /listed twice/);
});

test('blank text and a short option list are missing', () => {
  assert.equal(present('  ', 'x'), false);
  assert.equal(present(['a', ' '], ['a', 'b']), false);
  assert.equal(present(['a'], ['a', 'b']), false);
  assert.equal(present(['a', 'b'], ['a', 'b']), true);
  const found = [...questionFields({ mc: [{ stem: { en: 'Q' }, options: { en: ['a', 'b'] }, why: { en: 'no' } }] })];
  assert.deepEqual(found.map((f) => `${f.where}.${f.key}`), ['.mc[0].stem', '.mc[0].options']);
});

test('the site: every course in every language, and no gap that is not listed', () => {
  const inv = inventory();
  const { list: known, lines: text } = readList();
  const result = compare(inv.gaps, known, text);
  assert.equal(LANGS.length, 7);
  assert.ok(inv.courses.length >= 72);
  // every course was looked at: each has a card, lessons or its own page, and unit exams
  for (const { code } of inv.courses) for (const lang of LANGS.filter((l) => writtenIn(code, l))) {
    const total = (part) => inv.cells.get(`${code}|${part}|${lang}`)?.total || 0;
    assert.ok(total('catalog') && total('unit_exams') && (total('lessons') || total('course_page')), `${code} ${lang} was not counted`);
  }
  const rows = csv(inv, { ...result, reasons: known.reasons }).trim().split('\n');
  assert.equal(rows.length, inv.courses.length * 7 + 1);
  assert.ok(PARTS.every((p) => rows[0].split(',').includes(p)));
  for (const w of result.filled) console.log(`warning: ${w.message}`);
  assert.deepEqual([...result.problems, ...result.stale.map((x) => x.message), ...result.fresh.map((x) => x.message)], [],
    'translate the text, or list the gap in tools/data/language-gaps.json with a reason; delete a line whose gap is filled');
});
