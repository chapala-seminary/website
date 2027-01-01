#!/usr/bin/env node
/* The 66 ministry-paper pages (CTS<Course>Paper.html, src/pages/[paper].astro)
 * in a dictionary language (Swahili, Portuguese, Tamil, Haitian Creole). Same
 * mechanism as the master's pages (tools/language-static-pages.mjs):
 * tools/language-pages.mjs pairs each English-marked passage of a page listed
 * in src/data/interface/static/<lang>/Papers.json with its translation. The
 * form itself speaks the language through public/assets/js/cts-paper.js.
 *
 *   node tools/language-paper-pages.mjs extract --out <dir>
 *   node tools/language-paper-pages.mjs apply --lang ht --from <dir> [--write]
 *
 * extract writes <dir>/papers.src.json: { fixed: [english], papers: [{ page,
 * title, topics: [english], criteria: [english] }] } -- every English passage
 * a paper page shows: the template's own text, the course title, the topics
 * (the hidden #pp-topic-text list the form's topic menu reads) and the rubric.
 * The translator returns one or more <dir>/papers.<lang>*.json files, each an
 * object { "<english>": "<translation>" }. apply merges them, checks that
 * every passage has one with the same tags, and writes
 * src/data/interface/static/<lang>/Papers.json for all 66 pages. A passage
 * without a translation stays English and is listed. */
import { writtenIn } from './written-in.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'node-html-parser';
import { tagProblem } from './french-readings-lib.mjs';

export const PAPER_LANGS = ['sw', 'pt', 'ta', 'ht'];
const PAPERS = 'src/content/papers';
/* The same "plain" text tools/language-pages.mjs matches on. */
export const plain = (s) => parse(String(s).replaceAll('\\xa0', ' ')).text.replace(/\s+/g, ' ').trim();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* The English the template and its layout put on every paper page
   (src/pages/[paper].astro; Textbook.astro's eyebrow; the back link, which is
   "The course" for a course with no master's page yet). {pass} is the paper's
   pass mark. */
const TEMPLATE = 'src/pages/[paper].astro';
export function fixedPassages(pass = 80) {
  const src = fs.readFileSync(TEMPLATE, 'utf8');
  const spans = [...src.matchAll(/<span class="lang-en">([^<]*)<\/span>/g)].map((m) => m[1])
    .filter((s) => !/\{(?!paper\.pass\})/.test(s)).map((s) => s.replaceAll('{paper.pass}', String(pass)));
  const layout = fs.readFileSync('src/layouts/Textbook.astro', 'utf8');
  const eyebrow = /kind === 'paper' \? \{ en: "([^"]+)"/.exec(layout)?.[1];
  const back = [...src.matchAll(/\ben: (?:"([^"]+)"|'([^']+)')/g)].map((m) => m[1] || m[2]);
  if (!eyebrow || back.length !== 2) throw new Error('language-paper-pages: the paper layout changed; update fixedPassages()');
  return [...new Set([eyebrow, ...back, ...spans].map(plain))];
}
export function paperSources() {
  return fs.readdirSync(PAPERS).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const p = JSON.parse(fs.readFileSync(path.join(PAPERS, f), 'utf8'));
    if (!writtenIn(p.course, 'pt')) return null;   // a course in English only
    return {
      page: `${p.page}.html`, pass: p.pass, title: p.title.en,
      topics: p.topics.map((t) => t.en),
      criteria: p.criteria.flatMap((c) => [c.name.en, c.look.en]),
    };
  }).filter(Boolean);
}
/* Every English passage, plain, once. */
export function allPassages() {
  const papers = paperSources();
  const out = new Set();
  for (const pass of new Set(papers.map((p) => p.pass))) for (const s of fixedPassages(pass)) out.add(s);
  for (const p of papers) for (const s of [p.title, ...p.topics, ...p.criteria]) out.add(plain(esc(s)));
  return [...out];
}

function main() {
  const [cmd, ...argv] = process.argv.slice(2);
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const LANG = opt('--lang'), DIR = opt('--out') || opt('--from'), WRITE = argv.includes('--write');
  if (!['extract', 'apply'].includes(cmd) || !DIR || (cmd === 'apply' && !PAPER_LANGS.includes(LANG))) {
    console.error(`usage: node tools/language-paper-pages.mjs extract --out <dir> | apply --lang ${PAPER_LANGS.join('|')} --from <dir> [--write]`); process.exit(2);
  }
  if (cmd === 'extract') {
    const papers = paperSources();
    const src = { fixed: [...new Set(papers.flatMap((p) => fixedPassages(p.pass)))], papers: papers.map(({ pass, ...p }) => p) };
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(path.join(DIR, 'papers.src.json'), JSON.stringify(src, null, 1) + '\n');
    const all = allPassages();
    console.log(`${papers.length} paper pages, ${all.length} distinct passages, ~${all.join(' ').split(/\s+/).length} words`);
    return;
  }
  const given = new Map();
  for (const f of fs.readdirSync(DIR).filter((f) => new RegExp(`^papers\\.${LANG}[^/]*\\.json$`).test(f)).sort()) {
    for (const [en, t] of Object.entries(JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')))) given.set(plain(en), t);
  }
  const pairs = [], missing = [], bad = [];
  for (const en of allPassages()) {
    const t = given.get(en);
    if (typeof t !== 'string' || !t.trim()) { missing.push(en); continue; }
    const problem = tagProblem(en, t) || (/[<>]/.test(t.replace(/<\/?[a-z][^>]*>/gi, '')) ? 'stray < or >' : null);
    if (problem) { bad.push(`${en.slice(0, 60)}…: ${problem}`); continue; }
    pairs.push([en, t.trim()]);
  }
  console.log(`Papers (${LANG}): ${pairs.length} of ${pairs.length + missing.length + bad.length} passages`);
  if (missing.length) console.log(`  no translation (stays English):\n    ${missing.slice(0, 20).map((s) => s.slice(0, 90)).join('\n    ')}${missing.length > 20 ? `\n    … ${missing.length - 20} more` : ''}`);
  if (bad.length) console.log(`  tags differ (stays English):\n    ${bad.join('\n    ')}`);
  if (WRITE && pairs.length) {
    const NAMES = { sw: 'Swahili', pt: 'Portuguese', ta: 'Tamil', ht: 'Haitian Creole', id: 'Indonesian' };
    const out = `src/data/interface/static/${LANG}/Papers.json`;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const date = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(out, JSON.stringify({
      course: 'Papers', lang: LANG,
      note: `${NAMES[LANG]} for the 66 ministry-paper pages (CTS<Course>Paper.html): the page text, course titles, topics and rubric. Machine draft, Claude, ${date}, for review. Made with tools/language-paper-pages.mjs.`,
      pages: paperSources().map((p) => p.page), pairs,
    }, null, 1) + '\n');
    console.log(`  wrote ${out}`);
  }
  if (missing.length || bad.length) process.exitCode = 1;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
