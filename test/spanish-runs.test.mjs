// Several English paragraphs, then as many Spanish ones: the build pairs them
// in order, and never drops an English paragraph that has no certain partner.
// Also the unit names on the course landing pages.
//   node --test test/spanish-runs.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from 'node-html-parser';
import { localizeMarkup } from '../src/lib/language-content.ts';
import { plainTitle, ethicsUnits } from '../src/lib/unit-names.ts';

const p = (lang, text) => `<p class="lang-${lang}">${text}</p>`;
const read = (html, lang) => {
  const root = parse(localizeMarkup(`<div>${html}</div>`, lang), { comment: true });
  return {
    shown: root.querySelectorAll('.cts-reading').map((e) => e.text),
    fallback: root.querySelectorAll('[data-cts-fallback]').map((e) => e.text),
    pairs: root.querySelectorAll('.cts-text-pair').map((e) => [e.querySelector('.cts-reading')?.text, e.querySelector('.cts-source')?.text]),
  };
};

test('a run of English, then as many Spanish: paired in order', () => {
  const html = [p('en', 'One'), p('en', 'Two'), p('en', 'Three'), p('es', 'Uno'), p('es', 'Dos'), p('es', 'Tres')].join('\n');
  assert.deepEqual(read(html, 'es').pairs, [['Uno', 'One'], ['Dos', 'Two'], ['Tres', 'Three']]);
  assert.deepEqual(read(html, 'en').shown, ['One', 'Two', 'Three']);
  // a language that is not there: all the English, marked as such, and no Spanish
  assert.deepEqual(read(html, 'sw').fallback, ['One', 'Two', 'Three']);
  assert.deepEqual(read(html, 'sw').shown, ['One', 'Two', 'Three']);
});

test('translations inserted beside each English paragraph still pair', () => {
  const html = [p('en', 'One'), p('fr', 'Un'), p('en', 'Two'), p('fr', 'Deux'), p('es', 'Uno'), p('es', 'Dos')].join('');
  assert.deepEqual(read(html, 'fr').pairs, [['Un', 'One'], ['Deux', 'Two']]);
  const runs = [p('en', 'One'), p('en', 'Two'), p('es', 'Uno'), p('es', 'Dos'), p('fr', 'Un'), p('fr', 'Deux')].join('');
  assert.deepEqual(read(runs, 'fr').pairs, [['Un', 'One'], ['Deux', 'Two']]);
});

test('another language beside each English paragraph does not hide the Spanish run', () => {
  const html = [p('en', 'One'), p('fr', 'Un'), p('en', 'Two'), p('fr', 'Deux'), p('es', 'Uno'), p('es', 'Dos')].join('');
  assert.deepEqual(read(html, 'es').pairs, [['Uno', 'One'], ['Dos', 'Two']]);
  assert.deepEqual(read(html, 'es').fallback, []);
});

test('no certain partner: the English stays visible', () => {
  const long = 'A long English paragraph that says a good deal more than a few words ever could, and goes on.';
  for (const [name, html] of Object.entries({
    'one Spanish paragraph too few': p('en', 'One') + p('en', 'Two') + p('en', 'Three') + p('es', 'Dos') + p('es', 'Tres'),
    'another kind of block': p('en', 'One') + p('en', 'Two') + p('es', 'Uno') + '<h3 class="lang-es">Dos</h3>',
    'something between them': p('en', 'One') + p('en', 'Two') + '<hr>' + p('es', 'Uno') + p('es', 'Dos'),
    'loose text between them': p('en', 'One') + p('en', 'Two') + 'loose' + p('es', 'Uno') + p('es', 'Dos'),
    'a length no translation has': p('en', 'One') + p('en', long) + p('es', 'Uno') + p('es', 'Dos'),
    'an empty Spanish paragraph': p('en', 'One') + p('en', 'Two') + p('es', '') + p('es', 'Dos'),
  })) assert.ok(read(html, 'es').fallback.includes('One'), name);
});

test('the pages this was written for show no English paragraph in Spanish', () => {
  for (const file of ['public/CTSCounseling.html', 'public/CTS_Narrative_Preaching.html', 'public/CTS_WiseSpeak_Preaching.html', 'src/body/rooms/CTSOTSReadings.html', 'src/body/rooms/CTSPentecostalReadings.html']) {
    const root = parse(localizeMarkup(fs.readFileSync(file, 'utf8'), 'es'), { comment: true, parseNoneClosedTags: true });
    const left = root.querySelectorAll('p[data-cts-fallback], p [data-cts-fallback]').map((e) => e.text.trim()).filter((t) => t.length > 60);
    assert.deepEqual(left, [], file);
  }
});

test('unit names on the landing pages: every language, and no entity left as text', () => {
  assert.equal(plainTitle('Undershepherd &amp; <em>Steward</em>'), 'Undershepherd & Steward');
  const units = ethicsUnits();
  assert.equal(units.length, 10);
  for (const u of units) {
    for (const lang of ['en', 'es', 'fr', 'sw', 'pt', 'ta', 'ht']) assert.ok(u[lang] && !/&\w+;|^Uni(t|dad) \d/.test(u[lang]), `unit ${u.n} ${lang}: ${u[lang]}`);
    assert.equal(new Set(['en', 'fr', 'sw', 'pt', 'ta', 'ht'].map((l) => u[l])).size, 6, `unit ${u.n}: a name is the English`);
  }
  assert.match(fs.readFileSync('src/pages/[landing].astro', 'utf8'), /unitList = ethicsUnits\(\)/);
});
