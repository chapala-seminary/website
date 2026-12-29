/* The course certificate pages in the languages that have an interface
 * dictionary (Portuguese, Swahili, Tamil, Haitian Creole).
 *
 * French is written beside the Spanish in the pages themselves
 * (tools/add-certificate-french.mjs), and what a page's script writes is put
 * in French by cts-certify.js. These languages get the same two steps from
 * here, at build time, so English, Spanish and French pages are not touched:
 *
 *   1. certificateText() puts the page's fixed wording in the language: the
 *      citation, the verse, the notices and the list of units;
 *   2. it leaves window.CTS_CERT_WORDS on the page, which cts-certify.js uses
 *      for what the page's script writes: unit names, progress, the date.
 *
 * The sentences are in src/data/interface/certificates/<lang>.json. Unit
 * names are not: they are read from the lessons (Christian Ethics: from its
 * pages), so a certificate always names a unit as the unit names itself.
 *
 * The student's name, the certificate number, the verification code and its
 * link are never changed. The page's <title> is left alone too: the record
 * takes the name of the award from it (cts-certify.js). */
import fs from 'node:fs';
import vm from 'node:vm';
import { parse } from 'node-html-parser';
import { makeTranslator } from '../src/lib/ui-dictionary.mjs';
import { ethicsUnits } from '../src/lib/unit-names.ts';
import { dictionary, courseTitle } from './language-dictionary.mjs';

/* English on purpose: the course only JTS students take has no translation. */
const ENGLISH_ONLY = new Set(['CTSST2C']);
const COURSE = { CTSOTS: 'CTS', CTSNarrativePreaching: 'CTS_Narrative_Preaching', CTSPreaching: 'CTS_WiseSpeak_Preaching', ethics_certificate: 'ethics_unit01' };
const DEGREE = /^(?:CTSCertificateOfMinistry|CTS(?:Associate|JTS|MDiv|ThM)Certificate)\.html$/;

/* The course a certificate page belongs to, or null for any other page. */
export function certificateCourse(file) {
  if (DEGREE.test(file)) return null;
  const base = file === 'ethics_certificate.html' ? 'ethics_certificate' : /^(CTS\w+?)(?:MDiv|ThM)?Certificate\.html$/.exec(file)?.[1];
  if (!base) return null;
  const course = COURSE[base] || base;
  return ENGLISH_ONLY.has(course) || !fs.existsSync(`src/content/courses/${course}.json`) ? null : course;
}

const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const plain = (s) => parse(String(s ?? '')).text.replace(/\s+/g, ' ').trim();
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* A course's unit names in one language, by unit number, from the lessons.
   The heading is "Course — Unit 3: Name"; in a few lessons "Unit 3" stands
   alone and the name is the next heading, or the name stands by itself. The
   number is the one students see, which a reordered course (src/data/unit-order.json)
   does not share with the file's. */
const unitCache = new Map();
export function unitNames(course, lang) {
  const key = `${course}/${lang}`;
  if (unitCache.has(key)) return unitCache.get(key);
  const names = {};
  if (course === 'ethics_unit01') for (const u of ethicsUnits()) { if (u[lang]) names[u.n] = u[lang]; }
  const dir = `src/content/lessons/${course}`;
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) {
    const n = Number(/^(\d+)\.json$/.exec(f)?.[1]);
    if (!n) continue;
    const head = json(`${dir}/${f}`).blocks.slice(0, 8).filter((b) => typeof b.text?.en === 'string' && b.text.en !== 'Español') // an old language button
      .map((b) => ({ type: b.type, en: plain(b.text.en), text: plain(b.text[lang]) }));
    const after = (text, shown) => new RegExp(`(?:^|\\D)${shown}\\s*[—–:·|-]\\s*(.+)$`).exec(text)?.[1];
    const title = (b) => ['title', 'masthead', 'heading'].includes(b.type) && b.en.length < 140;
    let name = null;
    for (let i = 0; i < head.length && !name; i++) {
      const m = /Unit\s*(\d+)(?:\s*[—–:·|-]\s*(.+))?$/i.exec(head[i].en);
      if (!m) continue;
      name = m[2] ? after(head[i].text, m[1]) : head.slice(i + 1).find(title)?.text;
    }
    name ||= head.find(title)?.text;
    if (name) names[n] = name.trim();
  }
  unitCache.set(key, names);
  return names;
}

/* The English unit names a page's script holds, by unit number. */
export function scriptUnitNames(source) {
  const list = /\b(?:unitTitlesEn|EN)\s*=\s*(\[[\s\S]*?\])\s*[;,\n]/.exec(source)?.[1]
    || /UNAMES\s*=\s*\{\s*en:\s*(\[[\s\S]*?\])\s*,\s*es:/.exec(source)?.[1]
    || /(?:unitTitles|UNIT_TITLES)\s*=\s*([[{][\s\S]*?[\]}])\s*;/.exec(source)?.[1];
  if (!list) return {};
  const value = vm.runInNewContext(`(${list})`, {}, { timeout: 1000 });
  const names = {};
  for (const [k, v] of Object.entries(value)) {
    const n = Array.isArray(value) ? Number(k) + 1 : Number(k);
    const text = plain(typeof v === 'string' ? v : Array.isArray(v) ? v[0] : v.en);
    if (/^Certificate$/i.test(text)) continue; // the grid's last cell
    names[n] = text.replace(/^Unit \d+\s*[-—:.]\s*/, '');
  }
  return names;
}

const wordCache = new Map();
function words(lang) {
  if (!wordCache.has(lang)) {
    const data = json(`src/data/interface/certificates/${lang}.json`);
    // A course's English names on certificates, each to its name in this language.
    const names = {};
    const add = (en, code) => {
      const t = courseTitle(lang, code) || json(`src/content/courses/${code}.json`).title[lang];
      if (en && t) for (const k of [en, escape(en)]) names[k] ??= escape(t.replaceAll('*', ''));
    };
    for (const c of Object.values(json('src/data/certificate-courses.json').courses)) if (fs.existsSync(`src/content/courses/${c.catalog}.json`)) add(c.en, c.catalog);
    for (const f of fs.readdirSync('src/content/courses')) add(json(`src/content/courses/${f}`).title.en, f.replace(/\.json$/, ''));
    wordCache.set(lang, { data, names });
  }
  return wordCache.get(lang);
}

/* The words cts-certify.js uses in the browser. `panel` in the data file is the
   wording of the panels under a certificate (registering it, honors, the PDF). */
function addWords(root, data, live) {
  root.querySelector('body').insertAdjacentHTML('afterbegin', `<script>window.CTS_CERT_WORDS={date:${JSON.stringify(data['@date'])},t:(${makeTranslator.toString()})(${JSON.stringify(live).replace(/</g, '\\u003c')})};</script>`);
}

/* Puts a certificate page in the language. False on any other page. Called
   by tools/language-pages.mjs after localizeMarkup, before applyDictionary. */
export function certificateText(root, file, lang) {
  const course = certificateCourse(file);
  if (!fs.existsSync(`src/data/interface/certificates/${lang}.json`)) return false;
  if (!course) {
    // A degree certificate is in the interface dictionary; only a sentence that is not there comes from here.
    if (DEGREE.test(file)) for (const node of root.querySelectorAll('.cts-reading[data-cts-fallback]')) {
      const key = norm(node.innerHTML), { data } = words(lang);
      if (!Object.hasOwn(data.text, key) || dictionary(lang).t(key) != null) continue;
      node.set_content(data.text[key]); node.setAttribute('lang', lang); node.removeAttribute('data-cts-fallback');
    }
    if (DEGREE.test(file)) addWords(root, words(lang).data, { ...words(lang).data.panel });
    return false;
  }
  const { data, names } = words(lang), { flat } = dictionary(lang);
  const units = unitNames(course, lang);
  const unit = (n) => dictionary(lang).t(`Unit ${n}`);
  const t = makeTranslator({ ...names, ...flat, ...data.text });

  // The list of units on the diploma: each line from its lesson.
  for (const list of root.querySelectorAll('ol, ul')) {
    const items = list.querySelectorAll('li');
    if (items.length < 5 || !list.querySelector('[data-cts-fallback]') && !list.closest('[data-cts-fallback]') && !list.hasAttribute('data-cts-fallback')) continue;
    const numbered = items.every((li, i) => norm(li.text).startsWith(`Unit ${i + 1}`));
    const curriculum = numbered || list.closest('.curriculum');
    if (!curriculum || !items.every((_li, i) => units[i + 1])) continue;
    const bold = numbered && items[0].querySelector('strong');
    const reading = list.querySelector('.cts-reading') || list.closest('.cts-reading');
    const html = items.map((_li, i) => {
      const name = escape(units[i + 1]);
      return `<li>${!numbered ? name : bold ? `<strong>${unit(i + 1)}.</strong> ${name}` : `${unit(i + 1)} &mdash; ${name}`}</li>`;
    }).join('\n');
    if (reading) { reading.set_content(html); reading.setAttribute('lang', lang); reading.removeAttribute('data-cts-fallback'); }
    else { list.set_content(html); list.setAttribute('lang', lang); }
  }
  // The sentences.
  const own = makeTranslator(data.text);
  for (const node of root.querySelectorAll('.cts-reading[data-cts-fallback]')) {
    if (node.closest('[data-cts-legacy-control]')) continue;
    const key = norm(node.innerHTML);
    // The interface dictionary keeps its own wording where it has the whole text.
    if (Object.hasOwn(flat, key) && !Object.hasOwn(data.text, key)) continue;
    const value = own(key) == null && dictionary(lang).t(key) != null ? null : t(key);
    if (value == null) continue;
    node.set_content(value);
    node.setAttribute('lang', lang);
    node.removeAttribute('data-cts-fallback');
  }
  // Wording the page shows without a language mark ("Acts 1:8 · Hechos 1:8").
  for (const node of root.querySelectorAll('body *')) {
    if (node.querySelector('*') || node.closest('script, style, .cts-reading, .cts-source, [data-cts-legacy-control]')) continue;
    const key = norm(node.innerHTML);
    if (key && Object.hasOwn(data.text, key)) node.set_content(data.text[key]);
  }

  // What the page's script will write, for cts-certify.js.
  const live = {};
  for (const [k, v] of Object.entries(data.text)) if (!/<(?!br)/.test(k) && !k.includes('&ldquo;')) live[plain(k)] = plain(v);
  for (const [k, v] of Object.entries(names)) live[plain(k)] ??= plain(v);
  const sourceNames = scriptUnitNames(root.querySelectorAll('script').map((s) => s.innerHTML).join('\n'));
  for (const [n, en] of Object.entries(sourceNames)) if (units[n]) live[en] = units[n];
  live['Unit {0}'] = unit(1).replace('1', '{0}');
  Object.assign(live, data.panel);
  addWords(root, data, live);
  return true;
}
