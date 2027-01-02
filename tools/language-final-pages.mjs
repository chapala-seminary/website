/* The optional review exams (CTS<Course>Final.html) in a dictionary language
 * (Swahili, Portuguese, Tamil, Haitian Creole). Same mechanism as the ministry-paper pages
 * (tools/language-paper-pages.mjs): tools/language-pages.mjs pairs each
 * English-marked passage of a page listed in
 * src/data/interface/static/<lang>/Finals.json with its translation. The
 * questions themselves are in each final's own file (prompt.<lang>), and the
 * form speaks the language through public/assets/js/cts-final.js.
 *
 *   node tools/language-final-pages.mjs [--write] [--lang <code>]
 *
 * --lang limits the check and the write to one language, so writing one
 * language leaves the others' files (and their notes and dates) as they are.
 *
 * Reads the page's fixed English (src/pages/[final].astro, with each final's
 * numbers filled in) and the course titles, pairs them with
 * src/data/finals-chrome.json ({ <lang>: { <english>: <translation> } })
 * and each final's title.<lang>, and writes Finals.json for every language
 * whose finals all carry that language. A passage without a translation is
 * listed and stays English. */
import fs from 'node:fs';
import path from 'node:path';
import { plain } from './language-paper-pages.mjs';

const FINALS = 'src/content/finals';
const TEMPLATE = 'src/pages/[final].astro';
const CHROME = 'src/data/finals-chrome.json';
const LANGS = { sw: 'Swahili', pt: 'Portuguese', ta: 'Tamil', ht: 'Haitian Creole', id: 'Indonesian' };
/* Who drafted each language's page text (the note in its Finals.json). */
const DRAFTED = { pt: 'Machine draft (Claude)' };
const DEFAULT_DRAFTED = 'Machine draft (DeepSeek, reviewed by Claude)';

const finals = fs.readdirSync(FINALS).filter((f) => f.endsWith('.json')).sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(FINALS, f), 'utf8')));

/* The template's English with one final's numbers in it. */
function fixedPassages(fin) {
  const src = fs.readFileSync(TEMPLATE, 'utf8');
  const nf = fin.fill.length, ns = fin.sa.length;
  const vars = {
    nf, ns, 'final.pass.fill': fin.pass.fill, 'final.pass.sa': fin.pass.sa,
    "final.maxChars.toLocaleString('en-US')": fin.maxChars.toLocaleString('en-US'),
    'Math.round(final.maxChars / 6 / 10) * 10': Math.round(fin.maxChars / 6 / 10) * 10,
  };
  const spans = [...src.matchAll(/<span class="lang-en">([^<]*)<\/span>/g)].map((m) =>
    m[1].replace(/\{([^}]+)\}/g, (all, k) => (k in vars ? String(vars[k]) : all)));
  if (spans.some((s) => /\{[^}]+\}/.test(s))) throw new Error('language-final-pages: the final template changed; update fixedPassages()');
  const layout = fs.readFileSync('src/layouts/Textbook.astro', 'utf8');
  const eyebrow = /kind === 'final' \? \{ en: "([^"]+)"/.exec(layout)?.[1];
  const back = [...src.matchAll(/\ben: (?:"([^"]+)"|'([^']+)')/g)].map((m) => m[1] || m[2]);
  if (!eyebrow || back.length !== 2) throw new Error('language-final-pages: the final layout changed; update fixedPassages()');
  return [eyebrow, ...back, ...spans].map(plain);
}

const chrome = JSON.parse(fs.readFileSync(CHROME, 'utf8'));
const write = process.argv.includes('--write');
const onlyLang = process.argv.includes('--lang') ? process.argv[process.argv.indexOf('--lang') + 1] : null;
if (onlyLang && !LANGS[onlyLang]) throw new Error(`language-final-pages: unknown --lang ${onlyLang}`);
let missingAny = false;
for (const [lang, name] of Object.entries(LANGS)) {
  if (onlyLang && lang !== onlyLang) continue;
  if (!finals.every((f) => f.title[lang] && f.fill.every((q) => q.prompt[lang]) && f.sa.every((q) => q.prompt[lang]))) {
    console.log(`Finals (${lang}): not every final carries ${name} yet; skipped`);
    continue;
  }
  const dict = new Map(Object.entries(chrome[lang] || {}).map(([en, t]) => [plain(en), t]));
  const pairs = new Map(), missing = new Set();
  for (const fin of finals) {
    for (const en of fixedPassages(fin)) {
      const t = dict.get(en);
      if (t) pairs.set(en, t); else missing.add(en);
    }
    pairs.set(plain(fin.title.en), fin.title[lang]);
  }
  console.log(`Finals (${lang}): ${pairs.size} passages${missing.size ? `, ${missing.size} without a translation:\n  ${[...missing].map((s) => s.slice(0, 90)).join('\n  ')}` : ''}`);
  if (missing.size) missingAny = true;
  if (write) {
    const out = `src/data/interface/static/${lang}/Finals.json`;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify({
      course: 'Finals', lang,
      note: `${name} for the ${finals.length} optional review exam pages (CTS<Course>Final.html): the page text and titles. The questions are in each final's own file. ${DRAFTED[lang] || DEFAULT_DRAFTED}, ${new Date().toISOString().slice(0, 10)}. Made with tools/language-final-pages.mjs.`,
      pages: finals.map((f) => `${f.page}.html`), pairs: [...pairs],
    }, null, 1) + '\n');
    console.log(`  wrote ${out}`);
  }
}
if (missingAny) process.exitCode = 1;
