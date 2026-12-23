#!/usr/bin/env node
/* What each course has in each language: 72 courses x 7 languages.
 *
 *   node tools/language-coverage.mjs                 summary, new gaps, warnings
 *   node tools/language-coverage.mjs --check         the same, exit 1 on a new gap or a stale list entry
 *   node tools/language-coverage.mjs --csv <file>    also write the 504-row inventory (issue #853)
 *   node tools/language-coverage.mjs --list          every gap as a line for tools/data/language-gaps.json
 *   node tools/language-coverage.mjs --verbose       every warning, not only the first few of each kind
 *
 * Reads public files only (src/, public/, _review/french): no answer keys, no
 * student records, no build. It looks at the sources the language pages are
 * made from and applies their rules (tools/language-pages.mjs), so "missing"
 * means: a student reading in that language meets English there.
 *
 * Known gaps are in tools/data/language-gaps.json, one per line, each with a
 * reason. A gap that is not there, or has grown, is NEW and fails --check. An
 * entry whose gap is filled is STALE and fails too, naming the line to delete.
 * If the entry has `pending` (a pull request or work in progress that fills
 * it) staleness is only a warning: several such PRs merge in any order, and
 * none of them should have to edit this list to pass. An entry with `arrives`
 * is a gap that such a PR will bring; until then nothing is said about it. An
 * `exception` is an absence we chose (it is not counted as missing).
 *
 * Not covered: whether a translation is good (only identical English is
 * noticed), the key files, text a layout or a script writes (the build reports
 * that, .astro/interface-missing-<lang>.json), text on a page that is not
 * marked with a language, and the stand-alone Part I digest pages, which
 * nothing links to (the reading rooms carry the same text).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';
import { SITE_LANGUAGES, DICTIONARY_LANGUAGES } from '../src/lib/languages.mjs';
import { markedLanguage, runPartner } from '../src/lib/language-content.ts';
import { hash } from '../src/lib/lesson.ts';
import { frenchPageDictionary } from '../src/lib/french-pages.ts';
import { dictionary } from './language-dictionary.mjs';
import { languageFields, questionFields, present } from './question-language-gaps.mjs';
import { loadStore, frenchCopy, chromeRoomKeys, roomKey, leaves, translatable, bodyLeaves, normText } from './french-readings-lib.mjs';
import { singleSections, COURSES as SINGLE } from './single-pages-lib.mjs';
import { frenchStaticCourse } from './french-static-courses.mjs';
import { frenchWiseSpeak } from './french-wisespeak.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const GAPS_FILE = 'tools/data/language-gaps.json';
export const LANGS = [...SITE_LANGUAGES];
/* The parts of a course, in the order of the CSV's columns. */
export const PARTS = ['catalog', 'lessons', 'unit_exams', 'textbook_body', 'textbook_test', 'textbook_pdf', 'readings_test',
  'readings_name', 'final', 'paper', 'room_digests', 'room_text', 'masters_page', 'part2_digests', 'course_page'];

const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const jsonDir = (d) => fs.readdirSync(d).filter((f) => f.endsWith('.json')).sort().map((f) => json(path.join(d, f)));
const collapse = (s) => String(s).replace(/\s+/g, ' ').trim();
const plain = (s) => normText(String(s).replaceAll('\\xa0', ' '));   // as tools/language-pages.mjs plainText()
const hasWords = (s) => /\p{L}{2}/u.test(s);
const SENTENCE = /\b(?:is|are|was|were|has|have|had|will|must|can|should|that|this|which|who|what|how|why|not|it|he|they|you|we|your|when|do|does|did|been|be|if|because)\b/g;
const HTML = { comment: true, parseNoneClosedTags: true };

/* ---- pages with English and other languages side by side ------------------ */

const LEGACY = '.cts-seg, .lang-toggle, .langbar, .lang-buttons, .lang-toggle-group, .toggle, #langToggle, #langBtn, #langToggleBtn, #langBtnEn, #langBtnEs, #langBtnBoth';
/* The English passages of a page (marked English, inside no other marked
   element), each with the languages that already stand beside it. */
function passages(root) {
  const legacy = new Set(root.querySelectorAll(LEGACY));
  const out = [];
  const walk = (el) => {
    for (const node of el.childNodes) {
      if (node.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(node.tagName) || legacy.has(node)) continue;
      const lang = markedLanguage(node);
      if (!lang) { walk(node); continue; }
      if (lang !== 'en' || !hasWords(node.text)) continue;
      const beside = new Map();
      for (let s = node.nextElementSibling; s && markedLanguage(s) !== 'en'; s = s.nextElementSibling) {
        const l = markedLanguage(s);
        if (l && s.text.trim()) beside.set(l, s);
      }
      // a run of English paragraphs, then as many in the other language: paired in order, as the build does
      for (const l of LANGS.slice(1)) { const t = runPartner(node, l); if (t?.text.trim()) beside.set(l, t); }
      out.push({ el: node, html: node.innerHTML, beside });
    }
  };
  walk(root);
  return out;
}
/* src/data/interface/static/<lang>/: page file -> Map(English text -> translation) */
const staticCache = new Map();
function staticPairs(lang, page) {
  if (!staticCache.has(lang)) {
    const byPage = new Map(), dir = `src/data/interface/static/${lang}`;
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.json')) : []) {
      const { pages, pairs } = json(path.join(dir, f));
      const map = new Map();
      for (const [en, t] of pairs) { const k = plain(en); if (!map.has(k)) map.set(k, t); }
      for (const p of pages) byPage.set(p, map);
    }
    staticCache.set(lang, byPage);
  }
  return staticCache.get(lang).get(page);
}
let frenchMemory = null;
const french = () => (frenchMemory ??= loadStore().memory);

/* The pieces of a passage that have no `lang`, as text: none when it is translated.
   An empty translation counts as none: the page shows the English, unmarked. */
function missingIn(passage, lang, page) {
  const { el, html, beside } = passage;
  const whole = [passage.plain ??= plain(html)];
  if (beside.has(lang)) return [];
  if (lang === 'es') return whole;
  if (lang === 'fr') {
    if (chromeRoomKeys().has(roomKey(html))) return [];
    const dict = page.french;
    if (dict && collapse(html) in dict) return [];
    return leaves(el).some(translatable) && !frenchCopy(el, french()) ? whole : [];
  }
  const map = staticPairs(lang, page.file);
  if (map?.get(passage.plain)) return [];
  if (map) {
    passage.kids ??= el.childNodes.filter((n) => n.nodeType === 1).map((n) => plain(n.innerHTML));
    if (passage.kids.length >= 2 && passage.kids.some((k) => map.has(k))) return passage.kids.filter((k) => hasWords(k) && !map.get(k));
  }
  return dictionary(lang).t(collapse(html)) != null ? [] : whole;
}

/* ---- the inventory --------------------------------------------------------- */

/* { courses, cells, gaps, warnings }
   cells: Map "<course>|<part>|<lang>" -> { done, total, absent? }
   gaps:  [{ gap: "<part>/<item>/<lang>", course, part, item, lang, n, total, sample }]
   lang is "all" when the course has no such part in any language. */
export function inventory() {
  const cells = new Map(), byGap = new Map(), warnings = { identical: [], stale: [], short: [] };
  /* A course written in fewer languages on purpose (its card's "languages"): the
     others show the English with the notice, and are neither counted nor gaps. */
  const chosen = new Map(jsonDir('src/content/courses').filter((c) => c.languages).map((c) => [c.code, new Set(c.languages)]));
  const wanted = (course, lang) => !chosen.has(course) || chosen.get(course).has(lang);
  const cell = (course, part, lang) => {
    const k = `${course}|${part}|${lang}`;
    if (!cells.has(k)) cells.set(k, { done: 0, total: 0 });
    return cells.get(k);
  };
  const add = (course, part, item, lang, total, missing, sample) => {
    if (!wanted(course, lang)) return;
    const c = cell(course, part, lang);
    c.total += total; c.done += total - Math.min(missing, total);
    if (!missing) return;
    const gap = `${part}/${item}/${lang}`;
    const g = byGap.get(gap) || { gap, course, part, item, lang, n: 0, total: 0, sample: collapse(plain(sample ?? '')).slice(0, 90) };
    g.n += missing; g.total += total;
    byGap.set(gap, g);
  };
  const absent = (course, part, item) => {
    byGap.set(`${part}/${item}/all`, { gap: `${part}/${item}/all`, course, part, item, lang: 'all', n: 1, total: 1, sample: 'the course has none, in any language' });
    for (const l of LANGS) cell(course, part, l).absent = true;
  };
  /* The same long text in both languages is text nobody translated. It must read
     as a sentence (two of these small words): book titles stay in English on purpose. */
  const identical = (course, part, item, lang, en, t) => {
    if (!wanted(course, lang) || lang === 'en' || typeof en !== 'string' || typeof t !== 'string') return;
    const a = plain(en);
    if (a.length < 40 || (a.match(SENTENCE) || []).length < 2) return;
    if (a === plain(t)) warnings.identical.push({ course, part, item, lang, text: a.slice(0, 110) });
  };
  /* A record's { en, es, ... } fields, all counted under one part. */
  const fields = (course, part, item, list, langs = LANGS) => {
    for (const { text } of list) for (const lang of langs) {
      const ok = present(text[lang], text.en);
      add(course, part, item, lang, 1, ok ? 0 : 1, Array.isArray(text.en) ? text.en.join(' / ') : text.en);
      if (!ok) continue;
      if (Array.isArray(text.en)) text.en.forEach((o, i) => identical(course, part, item, lang, o, text[lang][i]));
      else identical(course, part, item, lang, text.en, text[lang]);
    }
  };
  const stale = (course, part, item, tr, en) => {
    for (const [lang, t] of Object.entries(tr || {})) if (lang !== 'en' && t?.from && typeof en === 'string' && t.from !== hash(en)) warnings.stale.push({ course, part, item, lang, text: plain(en).slice(0, 110) });
  };

  const courses = jsonDir('src/content/courses').map((c) => ({ code: c.code, title: c.title.en, entry: c.entry, card: c }));
  const textbooks = jsonDir('src/content/textbooks'), readings = jsonDir('src/content/readings');
  const finals = jsonDir('src/content/finals').filter((f) => !f.replacedBy), papers = jsonDir('src/content/papers');
  const rooms = Object.entries(json('src/data/rooms.json').rooms).filter(([, r]) => r.kind !== 'honors');
  const sections = singleSections();
  const singleOf = (code) => Object.values(SINGLE).find((s) => (s.files || [s.file]).some((f) => f === courses.find((c) => c.code === code).entry));

  for (const { code, entry, card } of courses) {
    fields(code, 'catalog', code, [{ text: card.title }, { text: card.description }]);
    const menu = entry.replace(/(?:Unit\d+)?\.html$/, '');
    // the course's name in the <title> of its unit pages (tools/language-dictionary.mjs)
    if (/Unit\d+\.html$/.test(entry)) for (const lang of DICTIONARY_LANGUAGES)
      add(code, 'catalog', `${menu}-page-title`, lang, 1, dictionary(lang).dict['@course']?.[menu] ? 0 : 1, card.title.en);

    /* lessons and unit exams */
    const dir = `src/content/lessons/${code}`;
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => /^\d+\.json$/.test(x)) : []) {
      const lesson = json(path.join(dir, f)), item = `${code}/${f.replace('.json', '')}`;
      for (const b of lesson.blocks) {
        const source = b.text[lesson.sourceLang] || b.text.en || b.text.es;
        for (const lang of LANGS) {
          const has = b.text[lang] != null && b.text[lang] !== '';
          add(code, 'lessons', item, lang, 1, has ? 0 : 1, source);
          if (has) identical(code, 'lessons', item, lang, b.text.en, b.text[lang]);
        }
        stale(code, 'lessons', item, b.tr, b.text[lesson.sourceLang]);
      }
    }
    const exams = `src/content/units-public/${code}`;
    for (const f of fs.existsSync(exams) ? fs.readdirSync(exams).filter((x) => /^\d+\.json$/.test(x)) : [])
      fields(code, 'unit_exams', `${code}/${f.replace('.json', '')}`, questionFields(json(path.join(exams, f))));

    /* the four courses that are one hand-written page (Ethics: ten) */
    const single = singleOf(code);
    if (single) {
      for (const s of sections.filter((x) => x.course === single.key))
        fields(code, 'unit_exams', `${code}/${s.unit}`, [...s.mc.flatMap((q) => [{ text: q.stem }, { text: q.options }]), ...s.fill.map((q) => ({ text: q.prompt })), ...s.sa.map((q) => ({ text: q.prompt }))]);
      for (const file of single.files || [single.file]) {
        const html = fs.readFileSync(`public/${file}`, 'utf8');
        const root = parse(html, HTML), fr = parse(html, HTML);
        if (single.key === 'wisespeak') frenchWiseSpeak(fr); else frenchStaticCourse(fr, file);
        // the text left in English on the French page, by the passage's own wording
        const without = new Set(passages(fr).filter((p) => !p.beside.has('fr')).map((p) => p.html));
        page(code, () => 'course_page', file, root, LANGS.filter((l) => l !== 'fr'));
        for (const p of passages(root)) add(code, 'course_page', file.replace(/\.html$/, ''), 'fr', 1, without.has(p.html) ? 1 : 0, p.html);
      }
    }

    /* textbooks */
    const books = textbooks.filter((b) => b.course === code);
    if (!books.length) for (const p of ['textbook_body', 'textbook_test']) absent(code, p, code);
    for (const b of books) {
      fields(code, 'textbook_body', b.slug, ['title', 'subtitle', 'credits', 'body'].filter((k) => b[k]).map((k) => ({ text: b[k] })));
      fields(code, 'textbook_test', b.slug, questionFields(b.test));
      for (const k of ['subtitle', 'credits', 'body']) stale(code, 'textbook_body', b.slug, b.tr?.[k], b[k]?.en);
      const words = (h) => bodyLeaves(h).list.filter(translatable).map((l) => plain(l.innerHTML));
      const en = words(b.body.en), enSet = new Set(en);
      for (const lang of LANGS.slice(1)) if (b.body[lang]) {
        const own = words(b.body[lang]);
        for (const t of own) if (enSet.has(t)) identical(code, 'textbook_body', b.slug, lang, t, t);
        if (lang !== 'es' && own.length !== en.length) warnings.short.push({ course: code, part: 'textbook_body', item: b.slug, lang, text: `${own.length} passages, the English has ${en.length}` });
      }
      const files = b.files.pdf || b.files.html;
      if (files) for (const lang of LANGS) add(code, b.files.pdf ? 'textbook_pdf' : 'textbook_body', b.slug, lang, 1, files[lang] && fs.existsSync(`public/${files[lang]}`) ? 0 : 1, b.title.en);
    }

    /* required readings, final, paper */
    const tests = readings.filter((r) => r.course === code);
    if (!tests.length) for (const p of ['readings_test', 'readings_name']) absent(code, p, code);
    for (const r of tests) {
      fields(code, 'readings_test', r.slug, questionFields(r.test));
      fields(code, 'readings_name', r.slug, [{ text: r.title }, { text: r.room }]);
    }
    const synthesis = finals.filter((f) => f.course === code);
    if (!synthesis.length) absent(code, 'final', code);
    for (const f of synthesis) fields(code, 'final', f.slug, languageFields({ title: f.title, fill: f.fill, sa: f.sa }));
    const assignment = papers.filter((p) => p.course === code);
    if (!assignment.length) absent(code, 'paper', code);
    for (const p of assignment) fields(code, 'paper', p.slug, [...p.topics.map((t) => ({ text: t })), ...languageFields({ title: p.title, criteria: p.criteria })]);

    /* the reading room: the digests, and the text around them */
    const own = rooms.filter(([, r]) => r.course === code);
    if (!own.length) for (const p of ['room_digests', 'room_text']) absent(code, p, code);
    for (const [name, r] of own) {
      fields(code, 'room_text', name, languageFields({ heading: r.heading, tagline: r.tagline }));
      const root = parse(fs.readFileSync(`src/body/rooms/${name}.html`, 'utf8'), HTML);
      page(code, (p) => (p.el.classList.contains('dg-block') ? 'room_digests' : 'room_text'), `${name}.html`, root, LANGS, name);
    }

    /* the master's page and its Part II readings */
    const masters = assignment[0]?.page.replace(/Paper$/, 'Masters');
    if (!masters || !fs.existsSync(`public/${masters}.html`)) { for (const p of ['masters_page', 'part2_digests']) absent(code, p, code); continue; }
    const html = fs.readFileSync(`public/${masters}.html`, 'utf8');
    page(code, () => 'masters_page', `${masters}.html`, parse(html, HTML));
    const parts = [...new Set([...html.matchAll(/href="\/?([^"#?]*_Part2_digest\.html)"/g)].map((m) => m[1]))];
    if (!parts.length) absent(code, 'part2_digests', code);
    for (const f of parts) page(code, () => 'part2_digests', f, parse(fs.readFileSync(`public/${f}`, 'utf8'), HTML));
  }

  /* One page with its languages side by side. */
  function page(course, partOf, file, root, langs = LANGS, room = null) {
    const info = { file, french: frenchPageDictionary(file) }, item = file.replace(/\.html$/, '');
    const list = passages(root);
    /* A later language's digests and reading cards: src/data/interface/rooms/<lang>/<room>.json */
    const placed = new Map();
    if (room) for (const lang of DICTIONARY_LANGUAGES) {
      const f = `src/data/interface/rooms/${lang}/${room}.json`;
      if (!fs.existsSync(f)) continue;
      const d = json(f), done = new Set(), anchors = root.querySelectorAll(d.after);
      if (anchors.length === d.blocks.length) anchors.forEach((a, i) => {
        if (!hasWords(plain(d.blocks[i]))) return;
        done.add(a);
        const en = new Set(leaves(a).filter(translatable).map((l) => plain(l.innerHTML)));
        for (const l of leaves(parse(d.blocks[i], HTML)).filter(translatable)) { const t = plain(l.innerHTML); if (en.has(t)) identical(course, 'room_digests', item, lang, t, t); }
      });
      if (d.cards) root.querySelectorAll('#cts-readings article.reading').forEach((a, i) => {
        for (const [sel, key] of [['.num .lang-en', 'label'], ['h3 .lang-en', 'title'], ['.byline .lang-en', 'source'], ['p.lang-en', 'caption']])
          if (d.cards[i]?.[key]?.trim()) done.add(a.querySelector(sel));
      });
      placed.set(lang, done);
    }
    for (const p of list) for (const lang of langs) {
      const missing = lang === 'en' || placed.get(lang)?.has(p.el) ? [] : missingIn(p, lang, info);
      add(course, partOf(p), item, lang, Math.max(1, p.kids?.length || 1), missing.length, missing[0]);
      if (missing.length || lang === 'en') continue;
      const t = p.beside.get(lang)?.innerHTML ?? staticPairs(lang, file)?.get(p.plain);
      if (t) identical(course, partOf(p), item, lang, p.html, t);
    }
    /* English and its translation paired part by part (master's pages, Part II) */
    for (const lang of langs) for (const [en, t] of staticPairs(lang, file) || []) {
      const mine = list.some((p) => p.plain === en || p.kids?.includes(en));
      if (mine) identical(course, partOf(list[0]), item, lang, en, t);
    }
  }
  return { courses, cells, gaps: [...byGap.values()], warnings };
}

/* ---- the list of known gaps ------------------------------------------------ */

/* Compare gaps found with the list. `lines` (the file's text, split) lets a
   message name the line. Returns { fresh, stale, filled, open, excepted }:
   fresh and stale are failures, filled (pending entries) only warnings. */
export function compare(gaps, list, lines = []) {
  const known = new Map(), problems = [];
  const at = (e) => { const i = lines.findIndex((l) => l.includes(`"gap": "${e.gap}"`)); return i < 0 ? '' : `line ${i + 1}: ${lines[i].trim()}`; };
  for (const e of list.entries) {
    if (known.has(e.gap)) problems.push(`${e.gap} is listed twice (${at(e)})`);
    if (!list.reasons[e.why]) problems.push(`${e.gap} has no reason: "why" must name one of ${GAPS_FILE} "reasons" (${at(e)})`);
    known.set(e.gap, e);
  }
  const found = new Map(gaps.map((g) => [g.gap, g]));
  const out = { problems, fresh: [], stale: [], filled: [], open: [], excepted: [] };
  for (const g of gaps) {
    const e = known.get(g.gap);
    if (!e) out.fresh.push({ ...g, message: `${g.gap}: ${g.n} of ${g.total} without ${g.lang} -- "${g.sample}"` });
    else if (g.n > e.n) out.fresh.push({ ...g, message: `${g.gap}: now ${g.n} missing, ${e.n} were known -- "${g.sample}"` });
    else if (e.exception) out.excepted.push({ ...g, entry: e });
    else out.open.push({ ...g, entry: e });
  }
  for (const e of list.entries) {
    const g = found.get(e.gap);
    if (g && g.n >= e.n) continue;
    if (!g && e.arrives) continue;
    const message = g ? `${e.gap}: only ${g.n} of the ${e.n} listed are still missing; set "n": ${g.n} on ${at(e)}` : `${e.gap} is filled; delete ${at(e)}`;
    (e.pending || e.arrives ? out.filled : out.stale).push({ entry: e, message });
  }
  return out;
}
export function readList(file = GAPS_FILE) {
  const text = fs.readFileSync(file, 'utf8');
  return { list: JSON.parse(text), lines: text.split('\n') };
}

/* ---- output ----------------------------------------------------------------- */

const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
/* One row per course and language. A part's cell is "done/total", "none" when
   the course has no such part in any language, and "-" when it does not apply. */
export function csv(inv, result) {
  const catalog = json('worker/catalog.json');
  const sha = (() => { try { return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return ''; } })();
  const books = Object.fromEntries(['textbooks', 'readings'].map((d) => [d, jsonDir(`src/content/${d}`)]));
  const required = (code, dir) => books[dir].filter((r) => r.course === code && !r.countsAs)
    .map((r) => { const t = catalog.textbooks[r.slug]; return t && 'requiredFrom' in t ? t.requiredFrom ?? 'null (no date set)' : 'no date field (required since first published)'; }).join('; ') || 'none';
  const of = (list, code, lang) => list.filter((g) => g.course === code && (g.lang === lang || g.lang === 'all'));
  const count = (list, k, code, lang) => inv.warnings[list].filter((w) => w.course === code && w[k] === lang).length;
  const head = ['course', 'title', 'language', ...PARTS, 'textbook_test_required_from', 'readings_test_required_from', 'status', 'missing', 'missing_known', 'missing_new', 'missing_where', 'known_reasons', 'warn_same_as_english', 'warn_english_changed_since_translation', 'source_commit'];
  const rows = [head];
  for (const c of inv.courses) for (const lang of LANGS) {
    const fresh = of(result.fresh, c.code, lang), open = of(result.open, c.code, lang), all = [...fresh, ...open];
    const sum = (l) => l.reduce((n, g) => n + g.n, 0);
    rows.push([c.code, c.title, lang,
      ...PARTS.map((p) => { const x = inv.cells.get(`${c.code}|${p}|${lang}`); return !x ? '-' : x.absent && !x.total ? 'none' : `${x.done}/${x.total}`; }),
      required(c.code, 'textbooks'), required(c.code, 'readings'),
      fresh.length ? 'new gaps' : open.length ? 'known gaps' : 'complete', sum(all), sum(open), sum(fresh),
      all.map((g) => `${g.part} ${g.item} (${g.n})`).join('; '),
      [...new Set(open.map((g) => result.reasons[g.entry.why]))].join(' | '),
      count('identical', 'lang', c.code, lang), count('stale', 'lang', c.code, lang), sha]);
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}

function main() {
  const argv = process.argv.slice(2), has = (f) => argv.includes(f);
  const out = has('--csv') ? argv[argv.indexOf('--csv') + 1] : null;
  if (has('--csv') && (!out || out.startsWith('--'))) { console.error('usage: node tools/language-coverage.mjs [--check] [--list] [--verbose] [--csv <file>]'); process.exit(2); }
  const target = out && path.resolve(out);
  process.chdir(ROOT);
  const inv = inventory();
  if (has('--list')) { for (const g of inv.gaps) console.log(JSON.stringify({ gap: g.gap, n: g.n, of: g.total, sample: g.sample })); return; }
  const { list, lines } = readList();
  const result = { ...compare(inv.gaps, list, lines), reasons: list.reasons };

  console.log(`${inv.courses.length} courses x ${LANGS.length} languages (texts present / texts there are; a known gap is still a gap)\n`);
  const row = (cells) => console.log(cells.map((c, i) => (i ? String(c).padStart(14) : c.padEnd(15))).join(''));
  row(['part', ...LANGS]);
  for (const p of PARTS) row([p, ...LANGS.map((l) => {
    let d = 0, t = 0;
    for (const c of inv.courses) { const x = inv.cells.get(`${c.code}|${p}|${l}`); if (x) { d += x.done; t += x.total; } }
    return `${d}/${t}`;
  })]);
  const whole = (l) => inv.courses.filter((c) => ![...result.fresh, ...result.open].some((g) => g.course === c.code && (g.lang === l || g.lang === 'all'))).length;
  row(['no gap at all', ...LANGS.map((l) => `${whole(l)} of ${inv.courses.length}`)]);

  const why = new Map();
  for (const g of result.open) { const w = why.get(g.entry.why) || { places: 0, n: 0, pending: g.entry.pending }; w.places++; w.n += g.n; why.set(g.entry.why, w); }
  console.log('\nKnown gaps:');
  for (const [k, w] of why) console.log(`  ${w.n} text(s) in ${w.places} place(s): ${list.reasons[k]}${w.pending ? ` [being filled: ${w.pending}]` : ''}`);
  if (result.excepted.length) { console.log('\nLeft out on purpose:'); for (const g of result.excepted) console.log(`  ${g.gap}: ${list.reasons[g.entry.why]}`); }
  const show = (title, items, text) => {
    if (!items.length) return;
    console.log(`\n${title} (${items.length}):`);
    for (const i of has('--verbose') ? items : items.slice(0, 12)) console.log('  ' + text(i));
    if (!has('--verbose') && items.length > 12) console.log(`  ... and ${items.length - 12} more (--verbose)`);
  };
  const w = (x) => `${x.part}/${x.item}/${x.langs.join(',')}: ${x.text}`;
  const byText = (list) => {   // one line per text, with its languages
    const m = new Map();
    for (const x of list) { const k = `${x.part}/${x.item}/${x.text}`; if (m.has(k)) m.get(k).langs.push(x.lang); else m.set(k, { ...x, langs: [x.lang] }); }
    return [...m.values()];
  };
  show('WARNING, the same long text as the English', byText(inv.warnings.identical), w);
  show('WARNING, the English changed after the translation was made', byText(inv.warnings.stale), w);
  show('WARNING, a translated book with a different number of passages', byText(inv.warnings.short), w);
  show(`WARNING, filled: tidy ${GAPS_FILE} when convenient`, result.filled, (x) => x.message);
  if (out) { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, csv(inv, result)); console.log(`\nwrote ${target} (${inv.courses.length * LANGS.length} rows)`); }

  const failures = [...result.problems, ...result.stale.map((x) => `STALE  ${x.message}`), ...result.fresh.map((x) => `NEW    ${x.message}`)];
  if (failures.length) {
    console.log(`\n${result.fresh.length} new gap(s), ${result.stale.length} stale entr(ies), ${result.problems.length} problem(s) in ${GAPS_FILE}:`);
    failures.forEach((f) => console.log('  ' + f));
    console.log(`\nTranslate a NEW gap, or list it in ${GAPS_FILE} with a reason.`);
  } else console.log('\nPASS: no gap that is not listed, no stale entry.');
  if (has('--check') && failures.length) process.exitCode = 1;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
