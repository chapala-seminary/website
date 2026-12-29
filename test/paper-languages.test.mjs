// The 66 ministry-paper pages (CTS<Course>Paper.html) in the dictionary
// languages: Swahili, Portuguese, Tamil and Haitian Creole (3 Dec 2026).
// Their text comes from src/data/interface/static/<lang>/Papers.json
// (tools/language-paper-pages.mjs, paired by tools/language-pages.mjs); the
// form's words come from public/assets/js/cts-paper.js. With --built, the
// built pages in dist/ are checked too: nothing left in English on them.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import { parse } from 'node-html-parser';
import { PAPER_LANGS, allPassages, paperSources, plain } from '../tools/language-paper-pages.mjs';
import { writtenIn } from '../tools/written-in.mjs';
import { tagProblem } from '../tools/french-readings-lib.mjs';

const SITE_LANGS = ['en', 'es', 'fr', ...PAPER_LANGS];
const papers = paperSources();
const passages = allPassages();

test('cts-paper.js carries every form string in all seven languages', () => {
  const src = fs.readFileSync('public/assets/js/cts-paper.js', 'utf8');
  const block = /\n  var W = (\{[\s\S]*?\n  \});/.exec(src);
  assert.ok(block, 'the W table of cts-paper.js');
  const W = vm.runInNewContext(`(${block[1]})`);
  assert.ok(Object.keys(W).length >= 30);
  for (const [key, words] of Object.entries(W)) {
    for (const lang of SITE_LANGS) {
      assert.ok(typeof words[lang] === 'string' && words[lang].trim(), `${key}.${lang}`);
      if (PAPER_LANGS.includes(lang)) assert.notEqual(words[lang], words.en, `${key}.${lang} is still English`);
      // A string joined to a number keeps its edge spaces (" words", "Score: ");
      // "chars" closes the sentence, and Swahili names the unit before the number.
      if (key !== 'chars') assert.equal(/^\s/.test(words[lang]), /^\s/.test(words.en), `${key}.${lang} leading space`);
    }
  }
  // Topics and rubric names come from the page in a dictionary language.
  assert.match(src, /#pp-topic-text li\[data-topic=/);
  assert.match(src, /tr\[data-criterion=/);
  assert.match(src, /W\.choose\[lang\(\)\]/);
});

test('the template gives the form its topics and rubric rows to read', () => {
  const tpl = fs.readFileSync('src/pages/[paper].astro', 'utf8');
  assert.match(tpl, /<ul id="pp-topic-text" hidden>/);
  assert.match(tpl, /<tr data-criterion=\{c\.id\}>/);
});

test('every paper carries its title, topics and rubric in French, and the template shows them', () => {
  for (const f of fs.readdirSync('src/content/papers')) {
    const p = JSON.parse(fs.readFileSync(`src/content/papers/${f}`, 'utf8'));
    if (!writtenIn(p.course, 'fr')) continue;   // a course in English only
    assert.ok(p.title.fr?.trim() && p.title.fr !== p.title.en, `${f}: title.fr`);
    for (const t of p.topics) assert.ok(t.fr?.trim() && t.fr !== t.en, `${f}: topic ${t.id}`);
    for (const c of p.criteria) for (const k of ['name', 'look']) assert.ok(c[k].fr?.trim() && c[k].fr !== c[k].en, `${f}: ${c.id}.${k}`);
  }
  const tpl = fs.readFileSync('src/pages/[paper].astro', 'utf8');
  for (const s of ['{tp.fr ?? tp.en}', '{c.name.fr ?? c.name.en}', '{c.look.fr ?? c.look.en}', 'fr: paper.title.fr ?? paper.title.en']) assert.ok(tpl.includes(s), s);
  // The grader reads English only: the catalog's topics and criteria carry no French.
  const catalog = JSON.parse(fs.readFileSync('worker/catalog.json', 'utf8'));
  for (const a of Object.values(catalog.assessments).filter((a) => a.kind === 'paper')) {
    for (const t of a.topics) assert.deepEqual(Object.keys(t), ['id', 'en']);
    for (const c of a.criteria) assert.deepEqual(Object.keys(c), ['id', 'points', 'en']);
  }
});

for (const lang of PAPER_LANGS) {
  test(`${lang}: Papers.json translates every passage of all ${papers.length} paper pages`, () => {
    const file = `src/data/interface/static/${lang}/Papers.json`;
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(data.lang, lang);
    assert.match(data.note, /Machine draft/);
    assert.deepEqual([...data.pages].sort(), papers.map((p) => p.page).sort());
    const map = new Map(data.pairs);
    const missing = passages.filter((en) => !map.has(en));
    assert.deepEqual(missing, [], `${missing.length} passages without a ${lang} translation`);
    for (const [en, t] of data.pairs) {
      assert.ok(typeof t === 'string' && t.trim(), `empty: ${en.slice(0, 50)}`);
      assert.equal(tagProblem(en, t), null, en.slice(0, 50));
      if (/[a-z]{4}/.test(en) && en.length > 12) assert.notEqual(plain(t), en, `untranslated: ${en.slice(0, 50)}`);
      // The verse numbers of a topic survive translation.
      const nums = (s) => (s.match(/\d+/g) || []).sort().join(',');
      if (papers.some((p) => p.topics.includes(en))) assert.equal(nums(t), nums(en), `numbers: ${en.slice(0, 50)}`);
    }
    if (lang === 'ta') for (const [en, t] of data.pairs) if (en.length > 12) assert.match(t, /[஀-௿]/, `not Tamil: ${en.slice(0, 50)}`);
  });
}

const built = process.argv.includes('--built') || process.env.CTS_TEST_BUILT === '1';
test('built paper pages leave nothing in English', { skip: !built && 'run with --built after npm run build' }, () => {
  const notice = Object.fromEntries(PAPER_LANGS.map((l) => [l, JSON.parse(fs.readFileSync(`src/data/interface/${l}.json`, 'utf8'))['@notice'].draftAnswers]));
  for (const lang of PAPER_LANGS) for (const p of papers) {
    const file = `dist/${lang}/${p.page}`;
    const root = parse(fs.readFileSync(file, 'utf8'));
    const left = root.querySelectorAll('.cts-reading[data-cts-fallback]')
      .filter((el) => el.text.trim() && /[A-Za-z]/.test(el.text) && !el.closest('[data-cts-legacy-control]'))
      .map((el) => el.text.trim().slice(0, 60));
    assert.deepEqual(left, [], `${file}: English left`);
    const topics = root.querySelectorAll('#pp-topic-text li');
    assert.equal(topics.length, p.topics.length, `${file}: topic list`);
    for (const li of topics) assert.ok(li.querySelector(`.cts-reading[lang="${lang}"]`), `${file}: topic ${li.getAttribute('data-topic')}`);
    assert.equal(root.querySelectorAll('tr[data-criterion]').length, 5, `${file}: rubric rows`);
    assert.ok(root.querySelector('aside.cts-translation-pending')?.innerHTML.includes(notice[lang].slice(0, 40)), `${file}: draft notice`);
    assert.ok(!root.querySelector('#cts-show-source')?.hasAttribute('disabled'), `${file}: Show English enabled`);
  }
  // English, Spanish and French pages are unchanged in what they show.
  const en = parse(fs.readFileSync(`dist/${papers[0].page}`, 'utf8'));
  assert.ok(en.querySelector('#pp-topic-text[hidden]'));
});
