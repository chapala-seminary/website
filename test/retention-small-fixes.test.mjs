/* Three small helps where new students stop (retention check, Dec 2026):
 * the note after registering names the button that opens the questions; a note
 * after the last multiple choice says where the attempt stands; and the front
 * page links a returning student to the unit opened last.
 *
 *   node --test test/retention-small-fixes.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (f) => fs.readFileSync(f, 'utf8');
const engine = read('public/assets/js/cts-engine.js');
const LANGS = ['en', 'es', 'fr', 'pt', 'sw', 'ta', 'ht'];
const slice = (from, to) => { const a = engine.indexOf(from), b = engine.indexOf(to, a); assert.ok(a > 0 && b > a, from); return engine.slice(a, b); };

/* ---- after registering ---- */
test('the note after registering names the exam button as the page names it', () => {
  const src = slice('  function showNextStep() {', '  function renderGreeting() {');
  const map = vm.runInNewContext('(' + src.slice(src.indexOf('pick({') + 5, src.indexOf('});') + 1) + ')');
  const view = read('public/assets/js/cts-exam-view.js');
  const [, en, es, fr] = /cts-exam-open">' \+ wording\('([^']+)', '([^']+)', '([^']+)'/.exec(view);
  const button = { en, es, fr: fr.replace('\\u2019', '’') };
  for (const l of ['pt', 'sw', 'ta', 'ht']) {
    const find = (o) => { for (const k in o) { if (k === 'Take the exam') return o[k]; if (o[k] && typeof o[k] === 'object') { const r = find(o[k]); if (r) return r; } } return null; };
    button[l] = find(JSON.parse(read(`src/data/interface/${l}.json`)));
  }
  for (const l of LANGS) assert.ok(button[l] && map[l].includes(button[l]), `${l}: ${button[l]}`);
});

/* ---- after the last multiple choice ---- */
function note({ right, answered = 20, needs = { fill: 0, sa: 0 }, wait = 2, ...over }) {
  const mc = Array.from({ length: 20 }, (_, i) => ({ qid: 'q' + i }));
  const mcRes = {};
  for (let i = 0; i < answered; i++) mcRes['q' + i] = { right: i < right };
  let seen = null;
  const ctx = { mc, fill: Array(10).fill({}), sa: Array(10).fill({}), unitPassed: false, mcPassed: false, graded: false, locked: 0,
    live: { status: 'ready', mcRes }, C_BAD: 'red', C_GOOD: 'green',
    needMC: () => 18, lockMinutes: () => wait, lockedMinutes: () => ctx.locked,
    fillCounts: () => !!needs.fill, saCounts: () => !!needs.sa,
    bi: (o) => { seen = seen || o; return o.en; }, ...over };
  const html = vm.runInNewContext(slice('  function afterChoiceNote() {', '  function renderLive() {') + '\nafterChoiceNote()', ctx);
  return { html, words: seen };
}
test('too few right: says so, how to retake, and leads to Submit', () => {
  const { html, words } = note({ right: 16 });
  assert.match(html, /16 of 20 right, and 18 are needed/);
  assert.match(html, /after 2 minutes/);
  assert.match(html, /data-cts-go-submit/);
  for (const l of LANGS) for (const n of ['16', '20', '18', '2']) assert.ok(words[l].includes(n), `${l}: ${n}`);
  assert.match(note({ right: 10, wait: 15, needs: { fill: 1, sa: 1 } }).html, /after 15 minutes/);
});
test('enough right with other parts to do: the answers are saved, no Submit button', () => {
  const { html, words } = note({ right: 18, needs: { fill: 1, sa: 1 } });
  assert.match(html, /enough to pass this part/);
  assert.doesNotMatch(html, /data-cts-go-submit/);
  for (const l of LANGS) assert.ok(words[l].includes('18') && words[l].includes('20'), l);
  assert.ok(note({ right: 19, needs: { fill: 1 } }).html, 'the Associate has the fill-ins still to do');
});
test('silent when there is nothing to say', () => {
  assert.equal(note({ right: 12, answered: 19 }).html, '', 'a question is still open');
  assert.equal(note({ right: 20 }).html, '', 'a Certificate pass is recorded by itself');
  for (const o of [{ unitPassed: true }, { mcPassed: true }, { graded: true }, { locked: 5 }, { live: { status: 'pending', mcRes: {} } }])
    assert.equal(note({ right: 10, ...o, ...(o.locked ? { lockedMinutes: () => 5 } : {}) }).html, '');
});
test('the button goes to Submit and submits nothing', () => {
  const src = slice('querySelectorAll("[data-cts-go-submit]")', 'querySelectorAll("[data-cts-retry]")');
  assert.match(src, /scrollIntoView/);
  assert.doesNotMatch(src, /submit\(\)|\.click\(|liveSubmit/);
});

/* ---- the front page ---- */
function resume(store, { unit = null, path = '/index.html' } = {}) {
  const window = { CTS_UNIT: unit };
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  vm.runInNewContext(read('public/assets/js/cts-resume.js'), { window, localStorage, location: { pathname: path }, document: { getElementById: () => null } });
  return window.CTSResume;
}
const U1 = { course: 'ots', unit: 1, nextHref: 'CTSUnit2.html' };
test('a unit page notes itself, and the front page returns to it or to the next', () => {
  const store = {};
  resume(store, { unit: U1, path: '/es/CTSUnit1.html' });
  assert.deepEqual(Object.keys(store), ['cts_last_unit'], 'nothing else in the browser is touched');
  assert.deepEqual({ ...resume(store).target() }, { page: 'CTSUnit1.html', n: 1 });
  store.cts_ots_progress = '{"unit1":true}';
  assert.deepEqual({ ...resume(store).target() }, { page: 'CTSUnit2.html', n: 2 });
});
test('the last unit passed, no note, or a damaged note: no link', () => {
  const store = { cts_ots_progress: '{"unit13":true}' };
  resume(store, { unit: { course: 'ots', unit: 13, nextHref: 'CTSCertificate.html' }, path: '/CTSUnit13' });
  assert.equal(JSON.parse(store.cts_last_unit).page, 'CTSUnit13.html');
  assert.equal(resume(store).target(), null);
  assert.equal(resume({}).target(), null);
  for (const bad of ['x', '"y"', '{"page":"javascript:alert(1)"}', '{"page":"//evil.example/CTSUnit1.html"}'])
    assert.equal(resume({ cts_last_unit: bad }).target(), null, bad);
});
test('unit pages and the front page load it; the sync does not send it', () => {
  assert.match(read('src/layouts/Unit.astro'), /version\('\/assets\/js\/cts-resume\.js'\)/);
  assert.match(read('src/body/index/tail.html'), /assets\/js\/cts-resume\.js/);
  assert.doesNotMatch(read('public/assets/js/cts-sync.js'), /cts_last_unit/);
});
