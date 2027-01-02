/* The four single-page courses (Counseling, Narrative Preaching, WiseSpeak,
 * Ethics): questions in this repository, grading data in assessment-keys/singles
 * (tools/private-singles.mjs).
 *   - the public files hold questions only, and a field put back is named;
 *   - every question has its private entry, in all seven languages;
 *   - a missing, short or mixed-up private file stops with a clear message that
 *     never quotes the file;
 *   - splitting a joined page gives the public page and the same data back;
 *   - placeholder data (the offline package) has the right shape.
 *   node --test test/private-singles.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { COURSES, checkSingles, publicLeaks, joinPage, joinedPage, splitPage, singlesKeysRoot, unitKeys, languageExam, splitLanguage, fillBank, fillPrompts, frenchPacket } from '../tools/private-singles.mjs';
import { singleSections } from '../tools/single-pages-lib.mjs';
import { livePage, shadowPage } from '../tools/single-pages.mjs';
import { SITE_LANGUAGES, STARTING_LANGUAGES } from '../src/lib/languages.mjs';

const KEYS = singlesKeysRoot('.');
const read = (f) => fs.readFileSync(f, 'utf8');
const pages = Object.values(COURSES).flatMap((c) => (c.files || [c.file]).map((file) => [c, file]));

test('the public files hold questions only', () => {
  assert.deepEqual(publicLeaks('.'), []);
  assert.equal(checkSingles('.'), 39);
});

test('every question has its data in every language', () => {
  const secs = singleSections();
  assert.deepEqual([secs.length, ...['mc', 'fill', 'sa'].map((k) => secs.reduce((n, s) => n + s[k].length, 0))], [39, 780, 390, 390]);
  for (const s of secs) for (const l of SITE_LANGUAGES) {
    if (STARTING_LANGUAGES.includes(l) && s.course !== 'wisespeak') continue;   // not translated yet
    s.mc.forEach((q, i) => assert.ok(q.stem[l] && q.options[l]?.length === q.options.en.length && q.answer < q.options.en.length && q.why[l], `${s.scope} mc ${i + 1} ${l}`));
    s.fill.forEach((q, i) => assert.ok(q.prompt[l] && q.answer[l], `${s.scope} fill ${i + 1} ${l}`));
    s.sa.forEach((q, i) => assert.ok(q.prompt[l] && q.model.en && q.keywords.en.length, `${s.scope} sa ${i + 1} ${l}`));
  }
});

test('a private file that is missing or does not fit stops the build and is named', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cts-singles-'));
  const file = path.join(dir, 'singles/ethics/3.json');
  const good = read(path.join(KEYS, 'singles/ethics/3.json'));
  const fails = (change, message) => {
    if (change === null) fs.rmSync(file); else { const k = JSON.parse(good); change(k); fs.writeFileSync(file, JSON.stringify(k)); }
    assert.throws(() => checkSingles('.', { keysRoot: dir }), message);
    assert.throws(() => singleSections({ keysRoot: dir }), message);
    fs.writeFileSync(file, good);
  };
  try {
    fs.cpSync(path.join(KEYS, 'singles'), path.join(dir, 'singles'), { recursive: true });
    assert.equal(checkSingles('.', { keysRoot: dir }), 39);
    fails(null, /missing private file singles\/ethics\/3\.json.*ASSESSMENT_KEYS/);
    fails((k) => k.mc.pop(), /ethics_unit03\.html unit 3: mc has 20 public questions but 19 private entries/);
    fails((k) => k.fill.pop(), /unit 3: 10 public questions but 9 private entries/);
    fails((k) => { delete k.mc[4].answer; }, /singles\/ethics\/3\.json: multiple choice 5 is incomplete/);
    fails((k) => { delete k.sa[1].rubric; }, /singles\/ethics\/3\.json: short answer 2 is incomplete/);
    fails((k) => { delete k.fill; }, /singles\/ethics\/3\.json has no "fill" entries/);
    fails((k) => { k.unit = 4; }, /another course or unit/);
    fails((k) => k.languages.ht.mc.pop(), /static-exams\/ht\/ethics\/3\.json: mc has 20 public questions but 19/);
    fails((k) => { delete k.languages.fr; }, /Ethics-unit3-fr\.json: mc has 20 public questions but 0/);
    assert.throws(() => checkSingles('.', { keysRoot: null }), /private assessment-keys repo.*needs singles\//);
    // as the build runs it
    fs.rmSync(file);
    const run = spawnSync(process.execPath, ['tools/private-singles.mjs'], { encoding: 'utf8', env: { ...process.env, ASSESSMENT_KEYS: dir } });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /^private-singles: missing private file singles\/ethics\/3\.json/);
    const scripts = JSON.parse(read('package.json')).scripts;
    for (const s of ['prebuild', 'deploy', 'deploy:beta:publish', 'build:shadow']) assert.match(scripts[s], /node tools\/private-singles\.mjs &&/, s);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('joined and split again, a page is the public page and the data is the same', () => {
  for (const [c, file] of pages) {
    const pub = read(`public/${file}`), joined = joinedPage('.', file), back = splitPage(joined, file);
    assert.notEqual(joined, pub);
    assert.equal(back.html, pub, file);
    for (const [n, u] of Object.entries(back.units)) {
      const k = unitKeys(c.key, Number(n));
      assert.deepEqual(u.mc, k.mc.map(({ answer, why }) => ({ answer, why })), `${file} ${n}`);
      assert.deepEqual(u.sa, k.sa.map((q) => ({ model: { en: q.model.en, es: q.model.es }, keywords: q.keywords })), `${file} ${n}`);
    }
    assert.throws(() => joinPage(joined, file), /belongs only in assessment-keys/);
    // the live page is the same whether or not its source was joined; only the shadow page has the data
    assert.equal(livePage(pub, c.key, file), livePage(joined, c.key, file));
    assert.match(shadowPage(joined, c.key, file), /\bcorrect: \d/);
  }
  const pt = languageExam('.', 'pt', 'counseling', 4), s = splitLanguage('pt', pt);
  assert.deepEqual(s.pub, JSON.parse(read('src/data/static-exams/pt/counseling/4.json')));
  assert.deepEqual(s.keys, unitKeys('counseling', 4).languages.pt);
  assert.ok(frenchPacket('.', 'WiseSpeak', 1).fill[0].answer && fillBank('.', 'ethics')[1][0].answer.en);
  assert.deepEqual(Object.keys(fillPrompts('.', 'ethics')[1][0]), ['prompt']);
});

test('a private field in a public file is found, named and not quoted', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cts-singles-pub-'));
  try {
    for (const p of ['public/assets/js/fill', '_review/french', 'src/data/static-exams']) fs.cpSync(p, path.join(root, p), { recursive: true });
    for (const [, file] of pages) fs.copyFileSync(`public/${file}`, path.join(root, 'public', file));
    assert.deepEqual(publicLeaks(root), []);
    const edit = (f, from, to) => { const p = path.join(root, f), t = fs.readFileSync(p, 'utf8'); assert.ok(t.includes(from), f); fs.writeFileSync(p, t.replace(from, () => to)); };
    edit('public/ethics_unit02.html', '{ textEn: "1.', '{ correct: 0, textEn: "1.');
    edit('public/assets/js/fill/narrative.js', '"prompt": {', '"answer": {"en": "FIXTURE"}, "prompt": {');
    edit('src/data/static-exams/ta/wisespeak/2.json', '"stem":', '"src": "0", "stem":');
    edit('_review/french/Ethics/Ethics-unit2-source.json', '"stem":', '"why": "FIXTURE", "stem":');
    fs.mkdirSync(path.join(root, 'src/data/single-rubrics'));
    const leaks = publicLeaks(root);
    assert.equal(leaks.length, 5);
    assert.ok(leaks.every((m) => !m.includes('FIXTURE')) && leaks.includes('public/ethics_unit02.html unit 2 mc 1.correct'));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('placeholder data fits every question', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cts-singles-stub-'));
  try {
    assert.equal(spawnSync(process.execPath, ['tools/private-singles.mjs', '--stub', dir]).status, 0);
    assert.equal(checkSingles('.', { keysRoot: dir }), 39);
    const s = singleSections({ keysRoot: dir }), real = singleSections();
    s.forEach((x, i) => ['mc', 'fill', 'sa'].forEach((k) => x[k].forEach((q, j) => assert.deepEqual([q.stem, q.options, q.prompt], [real[i][k][j].stem, real[i][k][j].options, real[i][k][j].prompt], `${x.scope} ${k} ${j}`))));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
