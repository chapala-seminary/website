/* The master's "too soon to submit" notice (#620, TWEB-9): a 425 reply carries
 * `earliest`, the time submit opens; the notice names that time and the
 * minutes left, and says when the clock starts. The wait rule and the server
 * are unchanged.
 *
 *   node --test test/too-soon-notice.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function load() {
  const window = {};
  const ctx = vm.createContext({ window, document: { readyState: 'complete', addEventListener() {}, documentElement: { lang: 'en' } }, setTimeout, clearTimeout, Date, Math, JSON, Promise, String, Number, isFinite, Intl, console });
  vm.runInContext(fs.readFileSync('public/assets/js/cts-grading.js', 'utf8'), ctx);
  return window.CTSGrading;
}
const G = load();
const bi = (lang) => (o) => o[lang] || o.en;
const LANGS = ['en', 'es', 'fr', 'pt', 'sw', 'ta', 'ht'];
const ahead = (ms) => new Date(Date.now() + ms).toISOString();
const r425 = (earliest) => ({ ok: false, status: 425, data: { earliest } });

test('a 425 with earliest names the time and the minutes left', () => {
  const earliest = ahead(5.5 * 60000);
  const html = G.troubleHtml(r425(earliest), bi('en'));
  const w = G.tooSoonWhen(earliest, undefined, 'en');
  assert.equal(w.min, 6, 'whole minutes, rounded up');
  assert.ok(html.includes(`You can submit this test at <time datetime="${w.iso}">${w.time}</time>, in 6 minutes.`));
  assert.match(html, /15 minutes after your first answer/);
  assert.match(html, /10 minutes after you open it/);
  assert.match(html, /Your answers are saved\./);
  assert.doesNotMatch(html, /Use the time to review|\{[a-z]+\}/);
});

test('minutes left are at least 1, rounded up, singular when 1', () => {
  assert.equal(G.tooSoonWhen(ahead(1000)).min, 1);
  assert.equal(G.tooSoonWhen(ahead(-60000)).min, 1);
  assert.equal(G.tooSoonWhen(ahead(5 * 60000 + 1000)).min, 6);
  assert.match(G.troubleHtml(r425(ahead(25000)), bi('en')), /in 1 minute\./);
  assert.match(G.troubleHtml(r425(ahead(25000)), bi('es')), /dentro de 1 minuto\./);
  assert.match(G.troubleHtml(r425(ahead(25000)), bi('fr')), /dans 1 minute\./);
});

test('every language fills the time and keeps the rule', () => {
  for (const lang of LANGS) {
    assert.ok(G.S.tooSoon[lang], `tooSoon.${lang}`);
    const html = G.troubleHtml(r425(ahead(3 * 60000)), bi(lang));
    assert.doesNotMatch(html, /\{[a-z]+\}/, lang);
    assert.match(html, /\b3\b/, `${lang}: minutes left`);
    assert.match(html, /15/, `${lang}: unit-test minutes`);
    assert.match(html, /10/, `${lang}: textbook/readings minutes`);
  }
  for (const lang of ['en', 'es', 'fr']) {
    const s = G.S.tooSoon[lang];
    assert.ok(s.includes('{time}') && s.includes('{n}') && s.includes('{rule}'), `template ${lang}`);
    assert.ok(G.S.tooSoonRule[lang].includes('15') && G.S.tooSoonRule[lang].includes('10'), `rule ${lang}`);
    assert.match(G.tooSoonMap(ahead(3 * 60000))[lang], /<time datetime=/, `${lang}: time`);
  }
});

test('Spanish says "a la" or "a las" before the time', () => {
  assert.match(G.tooSoonMap(ahead(3 * 60000)).es, /este examen a las? <time/);
});

test('a 425 without earliest keeps the serverError notice', () => {
  const r = { ok: false, status: 425, data: {} };
  assert.equal(G.troubleKey(r), 'serverError');
  assert.equal(G.troubleHtml(r, bi('en')).includes(G.S.serverError.en), true);
  assert.equal(G.tooSoonWhen('not a date'), null);
  assert.equal(G.troubleKey(r425('not a date')), 'serverError');
});

test('other notices are unchanged', () => {
  const html = G.troubleHtml({ ok: false, status: 409, data: { otherOpen: true } }, bi('en'));
  assert.ok(html.includes(G.S.otherOpen.en));
  assert.doesNotMatch(html, /You can submit this test at/);
});
