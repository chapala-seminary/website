/* The model answers of the single-page courses in Swahili, Portuguese, Tamil and
 * Creole are in the private checkout with the rest of the grading data
 * (singles/<course>/<unit>.json; tools/grading-keys-lib.mjs privateSingleModels).
 * The private file with fixtures for those languages, no real answer of theirs:
 *   - the grading row carries the reader's language beside en/es/fr, unchanged;
 *   - an unknown stamp or an empty text falls back to English;
 *   - the built pages, the fill-in data and the translated exams carry none.
 *   node --test test/single-private-models.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'node-html-parser';
import { singleKeyRows, singleModelStamp, singleModelLeaks, SINGLE_MODEL_LANGS } from '../tools/grading-keys-lib.mjs';
import { singleSections, COURSES } from '../tools/single-pages-lib.mjs';
import { singlesKeysRoot } from '../tools/private-singles.mjs';
import { examLanguagePage } from '../tools/static-exam-languages.mjs';
import { livePage, liveFillFile } from '../tools/single-pages.mjs';
import { STARTING_LANGUAGES } from '../src/lib/languages.mjs';
import { pickText } from '../worker/grading/prompt.js';

const sections = singleSections();
const text = (sec, i, l) => {
  const id = `${l} ${sec.course} ${sec.unit} ${i + 1}`;   // in every part of the text, so each fixture is its own
  return `FIXTURE ${id}: invented words, not an answer. Middle of ${id}, more invented words. End of ${id}, invented too.`;
};
const KEYS = singlesKeysRoot('.');
/** A private checkout with a fixture for every section; `change(file, sec)` may edit one. `langs` = the later languages it has. */
function checkout(change = (f) => f, langs = SINGLE_MODEL_LANGS) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cts-singles-'));
  fs.cpSync(path.join(KEYS, 'singles'), path.join(dir, 'singles'), { recursive: true });
  for (const sec of sections) {
    const f = path.join(dir, 'singles', sec.course, `${sec.unit}.json`), own = JSON.parse(fs.readFileSync(f, 'utf8'));
    own.sa = own.sa.map((q, i) => ({
      ...q, model: { en: q.model.en, es: q.model.es, ...Object.fromEntries(langs.map((l) => [l, text(sec, i, l)])) },
      tr: Object.fromEntries(langs.map((l) => [l, { status: 'machine', from: singleModelStamp(q.model.en) }])),
    }));
    fs.writeFileSync(f, JSON.stringify(change(own, sec)));
  }
  return dir;
}
const gone = (dir) => fs.rmSync(dir, { recursive: true, force: true });
const model = (rows, sec, i) => JSON.parse(rows.get(`${sec.scope}/sa/${i}`).data).model;
/** What a reader of `lang` is given from the grading rows. */
const seen = (sec, rows, i, lang) => pickText(model(rows, sec, i), lang);

test('each language gets its own model answer; English, Spanish and French are the page\'s', () => {
  assert.deepEqual([...SINGLE_MODEL_LANGS].sort(), ['ht', 'id', 'pt', 'sw', 'ta']);
  assert.equal(sections.reduce((n, s) => n + s.sa.length, 0), 390);
  const dir = checkout(), bare = checkout(undefined, []);
  try {
    const notes = [], rows = singleKeyRows({ keysRoot: dir, warn: (m) => notes.push(m) }), plain = singleKeyRows({ keysRoot: bare });
    assert.deepEqual(notes, []);
    for (const sec of sections) sec.sa.forEach((q, i) => {
      for (const l of SINGLE_MODEL_LANGS) assert.deepEqual(seen(sec, rows, i, l), { text: text(sec, i, l), lang: l });
      const { sw, pt, ta, ht, id, ...rest } = model(rows, sec, i);
      assert.deepEqual(rest, model(plain, sec, i));
    });
    // nothing else in the rows moves: questions, keywords, rubrics, accepted answers, ids
    assert.deepEqual([...rows.keys()], [...plain.keys()]);
    for (const [qid, r] of rows) {
      const a = JSON.parse(r.data), b = JSON.parse(plain.get(qid).data);
      delete a.model; delete b.model;
      assert.deepEqual([a, r.rubricVersion], [b, plain.get(qid).rubricVersion], qid);
    }
  } finally { gone(dir); gone(bare); }
});

test('without a usable private text the reader gets the English one', () => {
  const [one] = sections;
  const dir = checkout((f, sec) => {
    if (sec === one) { delete f.sa[0].model.ta; f.sa[1].model.pt = '  '; f.sa[2].tr.sw.from = '000000000000'; delete f.sa[3].tr; }
    return f;
  });
  try {
    const notes = [], rows = singleKeyRows({ keysRoot: dir, warn: (m) => notes.push(m) });
    const lang = (i, l) => seen(one, rows, i, l).lang;
    assert.deepEqual([lang(0, 'ta'), lang(0, 'pt'), lang(1, 'pt'), lang(2, 'sw'), lang(2, 'ht'), lang(3, 'ht')], ['en', 'pt', 'en', 'en', 'ht', 'en']);
    assert.equal(seen(one, rows, 0, 'ta').text, one.sa[0].model.en.trim());
    assert.ok(notes.length === 6 && notes.every((m) => !m.includes('FIXTURE')), 'a warning never holds an answer');
  } finally { gone(dir); }
});

test('the pages built from the source carry none of it, and one that did is caught', () => {
  const dir = checkout(), dist = fs.mkdtempSync(path.join(os.tmpdir(), 'cts-singles-dist-')), before = process.env.ASSESSMENT_KEYS;
  process.env.ASSESSMENT_KEYS = dir;                 // as in a deploy: the checkout is there while the pages are built
  try {
    const write = (rel, body) => { const p = path.join(dist, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); };
    for (const c of Object.values(COURSES)) {
      write(`assets/js/fill/${c.fill}.js`, liveFillFile('.', c.key));
      for (const file of c.family === 'ethics' ? c.files : [c.file]) {
        const source = fs.readFileSync(`public/${file}`, 'utf8');
        write(file, livePage(source, c.key, file));
        for (const l of SINGLE_MODEL_LANGS) {
          if (STARTING_LANGUAGES.includes(l) && c.key !== 'wisespeak') continue;   // no translated exam yet
          const page = parse(source, { comment: true });
          examLanguagePage(page, file, l);
          const html = page.toString();
          assert.ok(html.includes('LANG_EXAMS'), `${l}/${file} has the translated exam`);
          assert.ok(!html.includes('FIXTURE'), `${l}/${file} before the live build`);
          write(`${l}/${file}`, livePage(html, c.key, file));
        }
      }
    }
    for (const f of fs.readdirSync(dist, { recursive: true })) if (/\.(html|js)$/.test(f)) assert.ok(!fs.readFileSync(path.join(dist, f), 'utf8').includes('FIXTURE'), f);
    assert.deepEqual(singleModelLeaks(dist, dir), []);
    const sec = sections.find((s) => s.course === 'ethics');
    fs.appendFileSync(path.join(dist, 'ta', sec.file), `<script>x=${JSON.stringify({ model: text(sec, 2, 'ta') })}</script>`);
    fs.appendFileSync(path.join(dist, 'assets/js/fill/ethics.js'), JSON.stringify(text(sec, 0, 'pt')));
    // one shared phrase is not a leak (an answer may repeat a question's words)
    fs.appendFileSync(path.join(dist, 'ht', sec.file), `<script>y=${JSON.stringify(text(sec, 4, 'ht').slice(0, 45))}</script>`);
    const leaks = singleModelLeaks(dist, dir);
    assert.equal(leaks.length, 2);
    assert.ok(leaks.some((m) => m.startsWith(`ta/${sec.file}: ethics unit 1 short answer 3 (ta)`)) && leaks.every((m) => !m.includes('FIXTURE')));
  } finally {
    if (before === undefined) delete process.env.ASSESSMENT_KEYS; else process.env.ASSESSMENT_KEYS = before;
    gone(dir); gone(dist);
  }
});
