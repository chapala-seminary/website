// What a new student meets first (beta check, 22 Dec 2026): no unfinished
// placeholder, no raw markup in a title, no "not in your language" notice on a
// test that is, no unexplained "after activation", Bible texts as the version
// named has them, and one registration box that says what the others say.
import { writtenIn } from '../tools/written-in.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'node-html-parser';
import { testPageLanguage, coverage } from '../tools/test-page-language.mjs';
import { SITE_LANGUAGES, DICTIONARY_LANGUAGES, STARTING_LANGUAGES } from '../src/lib/languages.mjs';

const read = (p) => fs.readFileSync(p, 'utf8');
const json = (p) => JSON.parse(read(p));
const files = (dir, ext) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(path.join(dir, e.name), ext) : e.name.endsWith(ext) ? [path.join(dir, e.name)] : []);

test('no reading room shows a place kept for a video nobody has chosen', () => {
  for (const f of files('src/body/rooms', '.html'))
    assert.ok(!/chosen video goes here|A place for a specific video/.test(read(f)), f);
});

test('titles are plain text: no <em> to show on the page', () => {
  for (const dir of ['textbooks', 'readings', 'finals', 'papers']) for (const f of files(`src/content/${dir}`, '.json')) {
    const d = json(f);
    for (const k of ['title', 'subtitle']) for (const [lang, v] of Object.entries(d[k] || {}))
      assert.ok(!/<\/?[a-z]/i.test(v), `${f} ${k}.${lang}: ${v}`);
  }
  // credits keep their marks in the data, and the layout takes them out
  const layout = read('src/layouts/Textbook.astro');
  for (const m of layout.matchAll(/\{book\.(?:title|subtitle|credits)\.\w+\}/g)) assert.fail(`Textbook.astro prints ${m[0]} without plain()`);
  // a reading card's label, title and caption are escaped (tools/language-pages.mjs)
  for (const f of files('src/data/interface/rooms', '.json')) for (const c of json(f).cards || [])
    for (const k of ['label', 'title', 'caption']) assert.ok(!/<\/?[a-z]/i.test(c[k] || ''), `${f} ${k}: ${c[k]}`);
});

test('a test page counts as translated when its questions are', () => {
  assert.equal(coverage([{ en: 'a', es: 'b' }, { en: 'c', es: 'd' }], 'es'), 'all');
  assert.equal(coverage([{ en: 'a', es: 'b' }, { en: 'c' }], 'es'), 'some');
  assert.equal(coverage([{ en: 'a' }], 'es'), 'none');
  const page = (attrs) => parse(`<html><body ${attrs}></body></html>`);
  for (const [kind, dir] of [['reading-test', 'readings'], ['test', 'textbooks'], ['final', 'finals'], ['paper', 'papers']])
    for (const f of files(`src/content/${dir}`, '.json')) {
      if (!writtenIn(json(f).course, 'es')) continue;   // a course in English only
      const slug = json(f).slug, root = page(`data-textbook-page="${kind}" data-textbook="${slug}"`);
      assert.equal(testPageLanguage(root, 'es'), 'all', `${slug} in Spanish`);
      if (kind === 'reading-test') for (const l of ['fr', ...DICTIONARY_LANGUAGES.filter((x) => !STARTING_LANGUAGES.includes(x))])
        assert.notEqual(testPageLanguage(root, l), 'none', `${slug} in ${l}`);
    }
  for (const l of SITE_LANGUAGES) assert.equal(testPageLanguage(page('data-oral-exam'), l), 'all');
  assert.equal(testPageLanguage(page('data-textbook-page="book" data-textbook="pastor"'), 'es'), null, 'a book is judged by its text');
  assert.equal(testPageLanguage(page(''), 'es'), null);
});

test('"after activation" is gone, and the tests called required are dated', () => {
  const old = /after activation|después de su activación|après (?:son|leur) activation|após (?:a|sua) ativação|baada ya kuanzishwa|apre aktivasyon/;
  const where = ['src/body', 'src/layouts', 'src/lib', 'src/pages', 'src/data/interface', 'src/data/french-pages', 'src/data/french-readings/room']
    .flatMap((d) => ['.html', '.astro', '.ts', '.json'].flatMap((x) => files(d, x)))
    .concat(['src/data/french-landing.json', 'tools/data/french-static-chrome.json'], fs.readdirSync('public').filter((f) => f.endsWith('.html')).map((f) => `public/${f}`));
  // (the translated digests may say "after it was founded")
  for (const f of where) if (!f.startsWith('src/data/interface/rooms/')) assert.ok(!old.test(read(f)), f);
  // The home page, library, rooms and units say a master's student must pass both tests of a course.
  const { textbooks } = json('worker/catalog.json');
  for (const [slug, t] of Object.entries(textbooks)) if (!t.countsAs)
    assert.ok(!('requiredFrom' in t) || t.requiredFrom, `${slug} is called required but has no date`);
  const rule = 'M.Div. and Th.M. students must pass this test. Certificate and Associate students may take it if they wish.';
  for (const f of ['CTS_WiseSpeak_Preaching.html', ...Array.from({ length: 10 }, (_, i) => `ethics_unit${String(i + 1).padStart(2, '0')}.html`)])
    assert.ok(read(`public/${f}`).includes(rule), f);
});

test('2 Timothy 2:15 is the Reina-Valera Gómez wording', () => {
  for (const f of ['src/body/index/head.html', ...['CTSAssociate', 'CTSCertificateOfMinistry', 'CTSLA', 'CTSLAMDiv', 'CTSLAThM', 'CTSDP', 'CTSST']
    .map((n) => `public/${n}${n.endsWith('Ministry') ? '' : 'Certificate'}.html`)]) {
    const text = read(f).replace(/&eacute;/g, 'é');
    assert.ok(text.includes('Estudia con diligencia para presentarte a Dios aprobado, como obrero que no tiene de qué avergonzarse, que traza bien la palabra de verdad'), f);
    assert.ok(!/Procura con diligencia/.test(text), f);
  }
});

test('the exam pledge quotes the NKJV, and each dictionary has that wording', () => {
  const verse = '“And whatever you do, do it heartily, as to the Lord and not to men.” — Colossians 3:23 (NKJV)';
  assert.ok(read('public/assets/js/cts-integrity.js').includes(verse));
  for (const l of DICTIONARY_LANGUAGES) assert.ok(json(`src/data/interface/${l}.json`)[verse], l);
});

test('the Preaching registration box says what the other foundation courses say', () => {
  const root = parse(read('public/CTS_WiseSpeak_Preaching.html'));
  const email = root.querySelector('#studentEmail');
  assert.equal(email.getAttribute('data-en'), 'Email (optional)');
  assert.equal(email.getAttribute('data-es'), 'Correo (opcional)');
  const note = 'You will start on the Certificate track. You can change it later with Change track. Write down the student code that appears.';
  assert.ok(root.querySelector('#regStatus .reg-start .lang-en').text === note);
  assert.ok(json('tools/data/french-wisespeak-ui.json').extraBlocks[note]);
  for (const l of DICTIONARY_LANGUAGES) assert.ok(json(`src/data/interface/${l}.json`).registration[note], l);
});

test('the Listen controls speak every language of the site', () => {
  const js = read('public/assets/js/cts-listen.js');
  for (const l of SITE_LANGUAGES) assert.match(js, new RegExp(`\\n    ${l}: \\{ voice: `), l);
});
