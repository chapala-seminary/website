#!/usr/bin/env node
/* A course's master's page and its five Part II readings in a later language
 * (Haitian Creole first). These are hand-built pages in public/ with one
 * English block (<div class="lang lang-en">); tools/language-pages.mjs pairs
 * each of its top-level parts with a translation from
 * src/data/interface/static/<lang>/<Name>.json ({ pages, pairs }).
 *
 *   node tools/language-static-pages.mjs extract --lang ht --masters CTSNTMasters --out <dir>
 *   node tools/language-static-pages.mjs apply   --lang ht --masters CTSNTMasters --from <dir> [--write]
 *
 * extract writes <dir>/<masters>.pages.src.json: { pages: [{ page, parts: [html] }] }.
 * The translator returns <dir>/<masters>.pages.<lang>.json, same shape, each
 * part the same markup with its words in <lang>. apply checks counts and tags
 * and writes src/data/interface/static/<lang>/<masters>.json. A page whose
 * parts do not pair is left out (it stays English) and listed. */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'node-html-parser';
import { tagProblem } from './french-readings-lib.mjs';

const [cmd, ...argv] = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const LANG = opt('--lang'), MASTERS = opt('--masters'), DIR = opt('--out') || opt('--from'), WRITE = argv.includes('--write');
if (!['extract', 'apply'].includes(cmd) || !LANG || !MASTERS || !DIR) {
  console.error('usage: node tools/language-static-pages.mjs extract|apply --lang ht --masters <Page> --out|--from <dir> [--write]'); process.exit(2);
}
const mFile = `public/${MASTERS}.html`;
if (!fs.existsSync(mFile)) { console.error(`no ${mFile}`); process.exit(2); }
const links = [...new Set([...fs.readFileSync(mFile, 'utf8').matchAll(/href="\/?([^"#?]*_Part2_digest\.html)"/g)].map((m) => m[1]))];
const pages = [`${MASTERS}.html`, ...links];
/* the same "plain" text tools/language-pages.mjs matches on */
const plain = (s) => parse(String(s).replaceAll('\\xa0', ' ')).text.replace(/\s+/g, ' ').trim();
function parts(page) {
  const root = parse(fs.readFileSync(`public/${page}`, 'utf8'), { comment: true, parseNoneClosedTags: true });
  const block = root.querySelectorAll('.lang-en').find((el) => { let up = el.parentNode; while (up) { if (up.classList?.contains('lang-en') || up.classList?.contains('lang-es')) return false; up = up.parentNode; } return true; });
  if (!block) return [];
  return block.childNodes.filter((n) => n.nodeType === 1 && /\p{L}/u.test(plain(n.innerHTML))).map((n) => n.innerHTML.trim());
}
if (cmd === 'extract') {
  const src = { masters: MASTERS, pages: pages.map((page) => ({ page, parts: parts(page) })) };
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, `${MASTERS}.pages.src.json`), JSON.stringify(src, null, 1) + '\n');
  console.log(`${MASTERS}: ${src.pages.length} pages, ${src.pages.reduce((a, p) => a + p.parts.length, 0)} parts, ~${JSON.stringify(src).split(/\s+/).length} words`);
  process.exit(0);
}
const tr = JSON.parse(fs.readFileSync(path.join(DIR, `${MASTERS}.pages.${LANG}.json`), 'utf8'));
const pairs = [], done = [], notes = [];
for (const page of pages) {
  const en = parts(page), t = (tr.pages || []).find((p) => p.page === page);
  if (!t || (t.parts || []).length !== en.length) { notes.push(`${page}: ${t?.parts?.length ?? 0} ${LANG} parts, English has ${en.length}; stays English`); continue; }
  const bad = en.map((e, i) => (typeof t.parts[i] !== 'string' || !t.parts[i].trim()) ? 'empty' : tagProblem(e, t.parts[i])).map((p, i) => p && `part ${i + 1}: ${p}`).filter(Boolean);
  if (bad.length) { notes.push(`${page}: ${bad.slice(0, 3).join('; ')}; stays English`); continue; }
  en.forEach((e, i) => pairs.push([plain(e), t.parts[i].trim()]));
  done.push(page);
}
console.log(`${MASTERS} (${LANG}): ${done.length}/${pages.length} pages`);
if (notes.length) console.log('  left in English:\n    ' + notes.join('\n    '));
if (WRITE && done.length) {
  const out = `src/data/interface/static/${LANG}/${MASTERS}.json`;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ pages: done, pairs }, null, 1) + '\n');
  console.log(`  wrote ${out}`);
}
