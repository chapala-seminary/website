/* The master's "too soon to submit" notice (#620): a 425 reply carries
 * `earliest`, the time submit opens; the notice names that time and the
 * minutes left. The wait rule and the server are unchanged.
 *
 *   node --test test/too-soon-notice.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function load() {
  const window = {};
  const ctx = vm.createContext({ window, document: { readyState: 'complete', addEventListener() {}, documentElement: { lang: 'en' } }, setTimeout, clearTimeout, Date, Math, JSON, Promise, String, Number, isFinite, console });
  vm.runInContext(fs.readFileSync('public/assets/js/cts-grading.js', 'utf8'), ctx);
  return window.CTSGrading;
}
const G = load();
const bi = (lang) => (o) => o[lang] || o.en;
const LANGS = ['en', 'es', 'fr', 'pt', 'sw', 'ta', 'ht'];

test('a 425 with earliest names the time and the minutes left', () => {
  const earliest = new Date(Date.now() + 5.5 * 60000).toISOString();
  const html = G.troubleHtml({ ok: false, status: 425, data: { earliest } }, bi('en'));
  const w = G.tooSoonWhen(earliest);
  assert.equal(w.min, 6, 'whole minutes, rounded up');
  assert.match(html, new RegExp(`at ${w.time.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(in 6 min\\)`));
  assert.match(html, /15 minutes after it starts/);
  assert.match(html, /10 minutes/);
  assert.doesNotMatch(html, /\{time\}|\{min\}/);
});

test('minutes left are at least 1', () => {
  assert.equal(G.tooSoonWhen(new Date(Date.now() + 1000).toISOString()).min, 1);
  assert.equal(G.tooSoonWhen(new Date(Date.now() - 60000).toISOString()).min, 1);
});

test('every language fills the time and keeps the rule', () => {
  const earliest = new Date(Date.now() + 3 * 60000).toISOString();
  for (const lang of LANGS) {
    assert.ok(G.S.tooSoon[lang], `tooSoon.${lang}`);
    assert.ok(G.S.tooSoonAt[lang]?.includes('{time}') && G.S.tooSoonAt[lang].includes('{min}'), `tooSoonAt.${lang}`);
    const html = G.troubleHtml({ ok: false, status: 425, data: { earliest } }, bi(lang));
    assert.doesNotMatch(html, /\{time\}|\{min\}/, lang);
    assert.match(html, /\b3\b/, `${lang}: minutes left`);
    assert.match(html, /15/, `${lang}: unit-test minutes`);
    assert.match(html, /10/, `${lang}: textbook/readings minutes`);
  }
});

test('a 425 without earliest keeps the serverError notice', () => {
  const r = { ok: false, status: 425, data: {} };
  assert.equal(G.troubleKey(r), 'serverError');
  assert.equal(G.troubleHtml(r, bi('en')).includes(G.S.serverError.en), true);
  assert.equal(G.tooSoonWhen('not a date'), null);
});

test('other notices are unchanged', () => {
  const html = G.troubleHtml({ ok: false, status: 409, data: { otherOpen: true } }, bi('en'));
  assert.ok(html.includes(G.S.otherOpen.en));
  assert.doesNotMatch(html, /You can submit this test at/);
});
