/* Systematic Theology II: Contextual (CTSST2C, 23 Dec 2026): the course only JTS students
 * take, in the place of Systematic Theology II. What must hold: it is in no
 * public list or count; its pages are held where the track is closed, and
 * Systematic Theology II's never are; it counts toward the JTS award alone;
 * either course fills that one place; every other track is as it was; and no
 * answer is in this repository.
 *   node --test test/jts-only-course.test.mjs     (no build, no server) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isJtsCoursePage, jtsPageRedirect } from '../worker/jts-gate.js';

const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const catalog = json('worker/catalog.json');
const A = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync('worker/awards.js', 'utf8')
  .replace(/import catalog from '\.\/catalog\.json';/, `const catalog = ${JSON.stringify(catalog)};`)));
const store = {};
const D = new Function('window', 'localStorage', fs.readFileSync('public/assets/js/cts-degrees.js', 'utf8') + '; return window.CTSDegrees;')(
  {}, { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } });
const at = (codes, track) => codes.map((code) => ({ code, track }));
const NEW = 'CTSST2C', OLD = 'CTSST2';
const held = (codes) => { store.cts_jts_done_codes = JSON.stringify(codes); store.cts_done_codes = JSON.stringify(codes); return D.status('jts'); };

test('the course is marked JTS only and English only, and the public count does not include it', () => {
  const cards = fs.readdirSync('src/content/courses').map((f) => json(`src/content/courses/${f}`));
  assert.deepEqual(cards.filter((c) => c.track).map((c) => [c.code, c.track, c.languages]), [[NEW, 'jts', ['en']]]);
  assert.equal(cards.filter((c) => !c.track).length, json('src/data/catalog-intro.json').statedCount);
  assert.equal(Object.values(catalog.completions).filter((c) => !c.track).length, 72);
  for (const f of ['public/CTSCatalog.html', 'public/llms.txt', 'public/llms-full.txt', 'src/body/index/head.html', 'src/body/index/tail.html', 'public/CTSAbout.html'])
    assert.ok(!/CTSST2C(?=[A-Z])|Systematic Theology II: Contextual/.test(fs.readFileSync(f, 'utf8')), f);
});

test('its pages are held where the track is closed, in every language; no other page is', () => {
  const own = ['CTSST2CCourse', 'CTSST2CUnit1', 'CTSST2CUnit12', 'CTSST2CCertificate', 'CTSST2CReadings', 'CTSST2CReadingsTest', 'CTSST2CPaper', 'CTSST2CMasters',
    'CTSTextbookTheologyInContext', 'CTSTextbookTheologyInContextTest'];
  for (const p of own) for (const l of ['', '/es', '/fr', '/sw', '/pt', '/ta', '/ht']) for (const x of ['', '.html'])
    assert.equal(jtsPageRedirect(`${l}/${p}${x}`), `${l}/index.html`, p);
  assert.ok(isJtsCoursePage('/%43TSST2CUnit1.html') && isJtsCoursePage('//CTSST2CUnit1.html'), 'however the address is written');
  for (const p of ['CTSST2Certificate', 'CTSST2Course', 'CTSST2Unit1', 'CTSST2Paper', 'CTSST2Readings', 'CTSSTCertificate', 'CTSTextbookSTTwo', 'index'])
    assert.equal(jtsPageRedirect(`/${p}.html`), null, p);
  // every page the content gives it has one of those names
  const pages = [...Object.values(catalog.textbooks), ...Object.values(catalog.assessments)].filter((t) => t.code === NEW && t.kind !== 'oral').map((t) => t.page);
  assert.equal(pages.length, 3);
  for (const p of pages) assert.ok(isJtsCoursePage(`/${p}.html`), p);
});

test('either course fills the one place in the JTS award, in the Worker and the browser', () => {
  const others = A.JTS_REQUIRED.filter((c) => c !== NEW);
  assert.equal(A.JTS_REQUIRED.length, 23);
  assert.ok(!A.JTS_REQUIRED.includes(OLD));
  assert.deepEqual([D.JTS_EITHER, Object.keys(D.JTS_ONLY)], [A.JTS_EITHER, Object.keys(catalog.completions).filter((c) => A.onlyTrack(c))]);
  for (const [codes, earned, count] of [[[...others, NEW], true, 23], [[...others, OLD], true, 23], [[...others, NEW, OLD], true, 23], [others, false, 22]]) {
    assert.equal(A.degreeShortfall('jts', at(codes, 'jts'), 'jts') === null, earned);
    const st = held(codes);
    assert.deepEqual([st.earned, st.count], [earned, count]);
  }
  assert.equal(held([...others, OLD]).by[NEW], OLD, 'the progress page names the course the student took');
  // the two together fill one place only, and Systematic Theology II done on another track fills none
  assert.notEqual(A.degreeShortfall('jts', at([...others.slice(1), NEW, OLD], 'jts'), 'jts'), null);
  assert.notEqual(A.degreeShortfall('jts', [...at(others, 'jts'), ...at([OLD], 'thm')], 'jts'), null);
});

test('it counts toward no other award, and Systematic Theology II counts as it did', () => {
  const need = { certificate: 12, associate: 25, thm: 15, mdiv: 30 }, level = { certificate: 'cert', associate: 'assoc', thm: 'thm', mdiv: 'mdiv' };
  const all = Object.keys(catalog.completions).filter((c) => c !== NEW && c !== OLD);
  for (const [award, n] of Object.entries(need)) {
    const core = A.DEGREES[award].core, short = [...core, ...all.filter((c) => !core.includes(c))].slice(0, n - 1);
    assert.notEqual(A.degreeShortfall(award, at([...short, NEW], level[award]), level[award]), null, `${award}: the JTS course adds nothing`);
    assert.equal(A.degreeShortfall(award, at([...short, OLD], level[award]), level[award]), null, `${award}: Systematic Theology II still counts`);
  }
  const plan = Object.fromEntries(['CTSOTS', 'CTSNT', 'CTSEVANGELISM', 'CTSPM', 'CTSCH'].map((c, i) => [c, ['CTSJOHN', 'CTSACTS', 'CTSROMANS', 'CTSHS', OLD][i]]));
  assert.equal(A.validThmSubstitutions(plan), true);
  assert.equal(A.validThmSubstitutions({ ...plan, CTSCH: NEW }), false, 'not a replacement in a Th.M. plan');
});

test('the public files carry the questions and no answers', () => {
  const KEYED = ['answer', 'why', 'keywords', 'model', 'accept', 'rubric', 'minHits', 'tr', 'sentence', 'basis'];
  const look = (o, where) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { assert.ok(!KEYED.includes(k), `${where}: ${k}`); look(v, where); } };
  for (let n = 1; n <= 12; n++) {
    const u = json(`src/content/units-public/${NEW}/${n}.json`);
    assert.deepEqual([u.mc.length, u.sa.length, u.fill.length], [20, 10, 10]);
    look(u, `unit ${n}`);
  }
  for (const f of ['textbooks/theologyincontext', 'readings/contextreadings']) {
    const t = json(`src/content/${f}.json`).test;
    assert.deepEqual([t.questions.length, t.draw, t.pass], [40, 20, 18]);
    look(t.questions, f);
  }
});
