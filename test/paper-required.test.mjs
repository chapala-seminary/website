// The ministry-paper pages say who must pass the paper, and from when, as the
// server applies it (23 Dec 2026: they still said "not yet required" three
// weeks after the papers' date). The date in the text is the catalog's own.
//   node test/paper-required.test.mjs [--built]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { register } from 'node:module';
import { parse } from 'node-html-parser';
import { paperRequirement, paperDate, PAPER_JTS } from '../src/lib/paper-required.mjs';
import { SITE_LANGUAGES } from '../src/lib/languages.mjs';
register('data:text/javascript,' + encodeURIComponent(
  `export async function load(url, ctx, next) {
     if (url.endsWith('.json')) return next(url, { ...ctx, importAttributes: { ...ctx.importAttributes, type: 'json' } });
     return next(url, ctx);
   }`));
const A = await import('../worker/awards.js');
const catalog = JSON.parse(fs.readFileSync('worker/catalog.json', 'utf8'));
const papers = Object.entries(catalog.assessments).filter(([, a]) => a.kind === 'paper');
const DAY = 86400000;

/* Does the server hold a course for its paper alone? Every other test of the
   course is passed, and its oral exam. */
function held(slug, a, level, now, completions = []) {
  const others = [...Object.keys(catalog.textbooks), ...Object.keys(catalog.assessments)].filter((s) => s !== slug);
  const why = A.textbookShortfall(a.code, level, others, { now: new Date(now).toISOString(), completions });
  if (why) assert.match(why, new RegExp(`ministry paper not recorded as passed: ${slug}$`));
  return !!why;
}

test('what the page says is what the server does, for each track', () => {
  assert.equal(papers.length, fs.readdirSync('src/content/papers').length);
  for (const [slug, a] of papers) {
    if (a.requiredFrom === null) {
      for (const level of ['cert', 'assoc', 'thm', 'mdiv', 'jts']) assert.equal(held(slug, a, level, Date.now() + 3650 * DAY), false, `${slug} ${level}: undated`);
      continue;
    }
    const from = Date.parse(a.requiredFrom), at = (t) => new Date(t).toISOString();
    for (const level of ['thm', 'mdiv', 'jts']) {
      assert.equal(held(slug, a, level, from), true, `${slug} ${level}: required from the date`);
      assert.equal(held(slug, a, level, from - 1000), false, `${slug} ${level}: not before it`);
      // "already complete in your record before that date stays complete, at the level recorded"
      assert.equal(held(slug, a, level, from + DAY, [{ code: a.code, track: level, completed_at: at(from - DAY) }]), false, `${slug} ${level}: earlier completion stands`);
      assert.equal(held(slug, a, level, from + DAY, [{ code: a.code, track: 'cert', completed_at: at(from - DAY) }]), true, `${slug} ${level}: an earlier Certificate completion is not a master's one`);
      assert.equal(held(slug, a, level, from + DAY, [{ code: a.code, track: level, completed_at: at(from + 1000) }]), true, `${slug} ${level}: a later one does not stand`);
    }
    for (const level of ['cert', 'assoc']) assert.equal(held(slug, a, level, from + DAY), false, `${slug} ${level}: never required`);
  }
});

test('the date shown is the catalog date, in every language', () => {
  assert.deepEqual(SITE_LANGUAGES.map((l) => paperDate('2026-12-01T06:00:00Z', l)),
    ['December 1, 2026', '1 de diciembre de 2026', '1er décembre 2026', '1 Desemba 2026', '1 de dezembro de 2026', '1 டிசம்பர், 2026', '1 desanm 2026', '1 Desember 2026']);
  assert.equal(paperDate('2027-01-01T06:00:00Z', 'ht'), '1 janvye 2027');
  for (const from of [...new Set(papers.map(([, a]) => a.requiredFrom)), null]) {
    const text = paperRequirement(from);
    assert.deepEqual(Object.keys(text).sort(), [...SITE_LANGUAGES].sort());
    for (const l of SITE_LANGUAGES) {
      if (from) assert.ok(text[l].includes(paperDate(from, l)) && /M\.Div\./.test(text[l]) && /Th\.M\./.test(text[l]), `${l}: ${text[l]}`);
      else assert.ok(!/\d/.test(text[l]), `${l}: no date where there is none`);
      if (l !== 'en') assert.notEqual(text[l], text.en);
      assert.ok(!/JTS/.test(text[l]), `${l}: JTS is named only in its own marked line`);
      assert.ok(/JTS/.test(PAPER_JTS[l]), l);
    }
  }
  assert.throws(() => paperDate('soon', 'en'));
});

test('the page takes the sentence from the catalog, and no old wording is left', () => {
  const page = fs.readFileSync('src/pages/[paper].astro', 'utf8');
  assert.ok(page.includes('paperRequirement(entry.requiredFrom)'));
  assert.match(page, /<p data-jts hidden>/);
  for (const f of ['src/pages/[paper].astro', ...['sw', 'pt', 'ta', 'ht'].map((l) => `src/data/interface/static/${l}/Papers.json`)])
    assert.ok(!/is being introduced|not yet required|aún no es obligatoria|pas encore obligatoire/.test(fs.readFileSync(f, 'utf8')), f);
});

const built = process.argv.includes('--built');
test('every built paper page shows it, in every language', { skip: !built && 'run with --built after npm run build' }, () => {
  for (const [slug, a] of papers) for (const l of SITE_LANGUAGES) {
    const file = `dist/${l === 'en' ? '' : l + '/'}${a.page}.html`;
    const root = parse(fs.readFileSync(file, 'utf8'));
    const shown = root.querySelectorAll('#pp-required .cts-reading').map((n) => n.text.replace(/[\u00a0\u202f]/g, ' ').trim());
    assert.deepEqual(shown, [paperRequirement(a.requiredFrom)[l]], `${file} (${slug})`);
    const jts = root.querySelector('p[data-jts]');
    assert.equal(!!jts, !!a.requiredFrom, file);
    if (jts) assert.ok(jts.hasAttribute('hidden') && jts.querySelector('.cts-reading').text.includes(PAPER_JTS[l].slice(0, 12)), file);
  }
});
