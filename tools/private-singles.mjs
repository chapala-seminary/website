#!/usr/bin/env node
/* The four single-page courses (Counseling, Narrative Preaching, WiseSpeak
 * Preaching, Pastoral & Christian Ethics): their questions are in this
 * repository, their grading data is in the private assessment-keys repo, as for
 * every other course (tools/private-units.mjs).
 *
 *   node tools/private-singles.mjs           check that every question has its data
 *                                            and that the public files hold only questions
 *   node tools/private-singles.mjs --split   after an edit that wrote grading data into
 *                                            a public file: move it to the private
 *                                            checkout, and leave the questions
 *   node tools/private-singles.mjs --stub <dir>   placeholder data of the right shape
 *                                            (tools/offline-zim.py)
 *
 * Public, questions only, in page order:
 *   public/CTSCounseling.html, public/CTS_*_Preaching.html, public/ethics_unit*.html
 *   public/assets/js/fill/<course>.js                     fill-in sentences
 *   _review/french/<Folder>/<Folder>-<part>-{source,fr}.json   the French packets
 *   src/data/static-exams/<lang>/<course>/<unit>.json     Swahili, Portuguese, Tamil, Creole
 *
 * Private, assessment-keys/singles/<course>/<unit>.json, one entry per public
 * question, same order (do not reorder a file):
 *   { course, unit,
 *     mc:   [{ answer, why: {en, es} }],
 *     fill: [{ answer: {en, es}, accept?: {en?, es?} }],
 *     sa:   [{ model: {en, es, pt, sw, ta, ht}, tr, keywords: {en, es}, rubric }],
 *     languages: { fr: { mc: [{why}], fill: [{answer, accept}], sa: [{model, keywords, labels}], notes? },
 *                  sw|pt|ta|ht: { mc: [{src, whySrc?, why?}], fill: [{src, answer, accept}] } } }
 * and singles/wisespeak/french-keywords.json and french-labels.json.
 *
 * Nothing joined is written into this repository: the readers below join the two
 * in memory, and only the shadow test build writes joined pages, into its own
 * output folder (tools/single-pages.mjs). A missing or ill-fitting private file
 * is an error that names the file and never quotes it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { SINGLES } from '../worker/grading/singles.js';
import { srcOf } from './static-exams-lib.mjs';

/* code, course slug, units and lock minutes come from the Worker's own table */
const S = (code) => ({ code, course: SINGLES[code].course, units: SINGLES[code].units,
  ...(SINGLES[code].lockMinutes ? { lockMinutes: SINGLES[code].lockMinutes } : {}) });

export const COURSES = {
  counseling: {
    key: 'counseling', file: 'CTSCounseling.html', folder: 'Counseling', fill: 'counseling', family: 'units',
    ...S('COUNSELING'), page: (n) => `CTSCounseling-u${n}`,
  },
  narrative: {
    key: 'narrative', file: 'CTS_Narrative_Preaching.html', folder: 'NarrativePreaching', fill: 'narrative', family: 'units',
    ...S('STORYTEL'), page: (n) => `CTS_Narrative_Preaching-u${n}`,
  },
  wisespeak: {
    key: 'wisespeak', file: 'CTS_WiseSpeak_Preaching.html', folder: 'WiseSpeak', fill: 'wisespeak', family: 'units',
    ...S('WISESPEAK'), page: (n) => `CTS_WiseSpeak_Preaching-u${n}`,
  },
  ethics: {
    key: 'ethics', files: Array.from({ length: 10 }, (_, i) => `ethics_unit${String(i + 1).padStart(2, '0')}.html`),
    folder: 'Ethics', fill: 'ethics', family: 'ethics',
    ...S('ETHICS'), page: (n) => `ethics_unit${String(n).padStart(2, '0')}`,
  },
};
const LATER = ['sw', 'pt', 'ta', 'ht', 'id'];
const VOCABULARY = ['french-keywords', 'french-labels'];
const filesOf = (c) => c.files || [c.file];
/** The course whose page `file` is, or undefined. */
export const courseOfFile = (file) => Object.values(COURSES).find((c) => filesOf(c).includes(file));

const read = (f) => fs.readFileSync(f, 'utf8');
const readJson = (f) => JSON.parse(read(f));
const jsonText = (v) => JSON.stringify(v, null, 1) + '\n';

/* ---- the private side ------------------------------------------------------- */
const HOW = 'Set ASSESSMENT_KEYS or check out assessment-keys at ../assessment-keys (it needs singles/).';
/** The private checkout that holds singles/, or null. */
export function singlesKeysRoot(root = '.') {
  const env = process.env.ASSESSMENT_KEYS;
  if (env && env.trim() && fs.existsSync(env)) return path.resolve(env);
  const sib = path.resolve(root, '..', 'assessment-keys');
  return fs.existsSync(path.join(sib, 'singles')) ? sib : null;
}
const need = (root, keysRoot) => {
  const k = keysRoot === undefined ? singlesKeysRoot(root) : keysRoot;
  if (!k) throw new Error(`The grading data of Counseling, Narrative Preaching, WiseSpeak and Ethics is in the private assessment-keys repo. ${HOW}`);
  return k;
};
function privateJson(keysRoot, rel) {
  const f = path.join(keysRoot, rel);
  if (!fs.existsSync(f)) throw new Error(`missing private file ${rel}. ${HOW}`);
  try { return readJson(f); } catch { throw new Error(`private file ${rel} does not parse`); }
}
const unitRel = (key, unit) => `singles/${key}/${unit}.json`;
const text = (s) => typeof s === 'string' && s.trim() !== '';
/** The private data of one unit, checked for shape. */
export function unitKeys(key, unit, { root = '.', keysRoot } = {}) {
  const rel = unitRel(key, unit), k = privateJson(need(root, keysRoot), rel);
  if (k.course !== key || k.unit !== unit) throw new Error(`${rel} is for another course or unit`);
  for (const kind of ['mc', 'fill', 'sa']) if (!Array.isArray(k[kind]) || !k[kind].length) throw new Error(`${rel} has no "${kind}" entries`);
  k.mc.forEach((q, i) => { if (!Number.isInteger(q.answer)) throw new Error(`${rel}: multiple choice ${i + 1} is incomplete`); });
  k.fill.forEach((q, i) => { if (!text(q.answer?.en) || !text(q.answer?.es)) throw new Error(`${rel}: fill-in ${i + 1} is incomplete`); });
  k.sa.forEach((q, i) => { if (!text(q.model?.en) || !text(q.model?.es) || !q.keywords?.en || !q.keywords?.es || !q.rubric) throw new Error(`${rel}: short answer ${i + 1} is incomplete`); });
  return k;
}
/** WiseSpeak's French keyword forms and their readable names. */
export const wiseSpeakFrench = ({ root = '.', keysRoot } = {}) => {
  const k = need(root, keysRoot);
  return { vocabulary: privateJson(k, 'singles/wisespeak/french-keywords.json'), labels: privateJson(k, 'singles/wisespeak/french-labels.json') };
};

/* ---- reading a question object of a page script ---------------------------------
   The page keeps its questions as JavaScript object literals. These find the
   end of a value and the properties of an object, strings and nesting included. */
function valueEnd(code, i) {
  let depth = 0;
  for (; i < code.length; i++) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === '`') { for (i++; code[i] !== ch; i++) if (code[i] === '\\') i++; }
    else if ('[{('.includes(ch)) depth++;
    else if (']})'.includes(ch)) { if (!depth) return i; depth--; }
    else if (ch === ',' && !depth) return i;
    else if (ch === '/' && (code[i + 1] === '/' || code[i + 1] === '*')) throw new Error('a comment inside the question data');
  }
  throw new Error('unterminated question data');
}
/* The next character that is not space, a comma or a line comment. */
function nextToken(code, i) {
  for (;;) {
    while (/[\s,]/.test(code[i])) i++;
    if (code.slice(i, i + 2) !== '//') return i;
    i = code.indexOf('\n', i);
  }
}
/** The properties of the object literal at `at`: { props: [{name, start, end, value}], end }. */
function objectAt(code, at) {
  const props = [];
  let i = at + 1;
  for (;;) {
    i = nextToken(code, i);
    if (code[i] === '}') return { props, end: i };
    const m = /^(?:"(\w+)"|(\w+))\s*:\s*/.exec(code.slice(i, i + 80));
    if (!m) throw new Error('the question data of the page is not where the build expects it');
    const value = i + m[0].length, end = valueEnd(code, value);
    props.push({ name: m[1] || m[2], start: i, end, value });
    i = end;
  }
}
/** The starts of the objects of the array literal at `at`. */
function itemsAt(code, at) {
  const out = [];
  let i = at + 1;
  for (;;) {
    i = nextToken(code, i);
    if (code[i] === ']') return out;
    if (code[i] !== '{') throw new Error('the question data of the page is not where the build expects it');
    out.push(i);
    i = valueEnd(code, i);
  }
}
/* Every question list of a page: { kind: 'mc' | 'sa', unit, items: [start of each object] }. */
function questionLists(html, c, file) {
  const out = [];
  if (c.family === 'ethics') {
    const unit = c.files.indexOf(file) + 1;
    for (const [kind, name] of [['mc', 'mcQuestions'], ['sa', 'kwQuestions']]) {
      const at = html.indexOf(`const ${name} = [`);
      if (at < 0) throw new Error(`${file}: no ${name}`);
      out.push({ kind, unit, items: itemsAt(html, html.indexOf('[', at)) });
    }
    return out;
  }
  const from = html.indexOf('const UNITS = {}'), to = html.indexOf('// ============= STATE =============', from);
  if (from < 0 || to < 0) throw new Error(`${file}: the question data of the page is not where the build expects it`);
  for (const m of html.slice(from, to).matchAll(/^UNITS\[(\d+)\] = \{/gm)) {
    for (const p of objectAt(html, from + m.index + m[0].length - 1).props) {
      const kind = { mcq: 'mc', shortAnswer: 'sa', essays: 'sa' }[p.name];
      if (!kind) throw new Error(`${file}: unit ${m[1]} has a field the build does not know: ${p.name}`);
      out.push({ kind, unit: Number(m[1]), items: itemsAt(html, p.value) });
    }
  }
  return out;
}
/* The names each page gives the private fields. */
const NAMES = (c) => ({
  mc: c.family === 'ethics' ? ['correct', 'explanationEn', 'explanationEs'] : ['correct', 'explainEn', 'explainEs'],
  sa: ['kw_en', 'kw_es', ...(c.key === 'narrative' || c.key === 'wisespeak' ? ['rubricEn', 'rubricEs'] : ['modelEn', 'modelEs'])],
});
const PRIVATE_NAMES = new Set(['correct', 'explanationEn', 'explanationEs', 'explainEn', 'explainEs', 'kw_en', 'kw_es', 'modelEn', 'modelEs', 'rubricEn', 'rubricEs']);
const toEntry = { // the values of NAMES, in order -> the private entry
  mc: ([answer, en, es]) => ({ answer, why: { en, es } }),
  sa: ([kwEn, kwEs, en, es]) => ({ model: { en, es }, keywords: { en: kwEn, es: kwEs } }),
};
const fromEntry = {
  mc: (k) => [k.answer, k.why?.en, k.why?.es],
  sa: (k) => [k.keywords.en, k.keywords.es, k.model.en, k.model.es],
};
const literal = (v) => JSON.stringify(v).replace(/<(?=\/script|!--)/gi, '\\u003c');   // it stands in a <script>
const splice = (s, edits) => edits.sort((a, b) => b.from - a.from).reduce((t, e) => t.slice(0, e.from) + e.to + t.slice(e.end), s);

/** The page with the private fields put back into its question objects, as the
 *  courses' own (pre-server) grading and the answer-reading tools expect them. */
export function joinPage(html, file, opts = {}) {
  const c = courseOfFile(file), edits = [], keys = {};
  for (const { kind, unit, items } of questionLists(html, c, file)) {
    const list = (keys[unit] ??= unitKeys(c.key, unit, opts))[kind];
    if (list.length !== items.length) throw new Error(`${file} unit ${unit}: ${kind} has ${items.length} public questions but ${list.length} private entries`);
    items.forEach((at, i) => {
      const { props, end } = objectAt(html, at);
      const has = props.find((p) => PRIVATE_NAMES.has(p.name));
      if (has) throw new Error(`public/${file} unit ${unit}: ${kind} ${i + 1} carries "${has.name}", which belongs only in assessment-keys; run node tools/private-singles.mjs --split`);
      const values = fromEntry[kind](list[i]);
      const more = NAMES(c)[kind].flatMap((n, j) => (values[j] === undefined ? [] : [`${n}: ${literal(values[j])}`])).join(', ');
      edits.push({ from: end, end, to: `, ${more}` });
    });
  }
  return splice(html, edits);
}
/** { html, units: { n: { mc?, sa? } } }: the page without its private fields, and those fields. */
export function splitPage(html, file) {
  const c = courseOfFile(file), edits = [], units = {};
  for (const { kind, unit, items } of questionLists(html, c, file)) {
    const got = items.map((at) => {
      const { props } = objectAt(html, at), mine = props.filter((p) => PRIVATE_NAMES.has(p.name));
      if (!mine.length) return null;
      const values = NAMES(c)[kind].map((n) => { const p = mine.find((x) => x.name === n); return p && new Function(`return (${html.slice(p.value, p.end)});`)(); });
      if (mine.length !== NAMES(c)[kind].length || values.some((v) => v === undefined)) throw new Error(`${file} unit ${unit}: a ${kind} question holds only some of its private fields; give it all of them or none`);
      for (const p of mine) {
        const before = props[props.indexOf(p) - 1];
        if (!before) throw new Error(`${file} unit ${unit}: a question starts with a private field`);
        edits.push({ from: before.end, end: p.end, to: '' });
      }
      return toEntry[kind](values);
    });
    if (got.some(Boolean)) (units[unit] ??= {})[kind] = got;
  }
  return { html: splice(html, edits), units };
}

/* ---- the fill-in data files -------------------------------------------------- */
const fillPath = (root, key) => path.join(root, `public/assets/js/fill/${COURSES[key].fill}.js`);
function evalFill(code, key) {
  const window = {};
  new Function('window', code)(window);
  return window.CTS_FILL_DATA[COURSES[key].fill];
}
/** The text of a fill-in data file with other data under the same heading. */
export function fillFileText(old, key, bank) {
  const mark = `window.CTS_FILL_DATA[${JSON.stringify(COURSES[key].fill)}] = `, at = old.indexOf(mark);
  if (at < 0) throw new Error(`fill/${COURSES[key].fill}.js is not in the form the build expects`);
  return old.slice(0, at + mark.length) + JSON.stringify(bank, null, 1) + ';\n';
}
/** A course's fill-ins with their answers: { unit: [{prompt, answer, accept?}] }. */
export function fillBank(root, key, opts = {}) {
  const bank = evalFill(read(fillPath(root, key)), key), out = {};
  for (const [n, list] of Object.entries(bank)) {
    const keys = unitKeys(key, Number(n), { root, ...opts }).fill;
    if (keys.length !== list.length) throw new Error(`fill/${key}.js unit ${n}: ${list.length} public questions but ${keys.length} private entries`);
    out[n] = list.map((q, i) => joinItem(q, keys[i], ['answer', 'accept'], `fill/${key}.js unit ${n} question ${i + 1}`));
  }
  return out;
}
/** A course's fill-in sentences, as published. */
export const fillPrompts = (root, key) => evalFill(read(fillPath(root, key)), key);
/** The joined fill-in data file, as text. */
export const joinedFillFile = (root, key, opts) => fillFileText(read(fillPath(root, key)), key, fillBank(root, key, opts));

/* ---- the translated exams -------------------------------------------------------- */
const FR = { mc: ['answer', 'why'], fill: ['answer', 'accept'], sa: ['model', 'keywords', 'labels', 'minHits'] };
const LATER_FIELDS = { mc: ['src', 'whySrc', 'why'], fill: ['src', 'answer', 'accept'], sa: [] };
function joinItem(q, k, fields, where) {
  for (const f of fields) if (q[f] !== undefined) throw new Error(`${where} carries "${f}", which belongs only in assessment-keys; run node tools/private-singles.mjs --split`);
  return { ...q, ...Object.fromEntries(fields.filter((f) => k?.[f] !== undefined).map((f) => [f, k[f]])) };
}
function joinLanguage(pub, keys, fields, where) {
  const out = { ...pub };
  for (const [kind, list] of Object.entries(fields)) {
    if (!pub[kind]?.length) continue;
    if (list.length && keys?.[kind]?.length !== pub[kind].length) throw new Error(`${where}: ${kind} has ${pub[kind].length} public questions but ${keys?.[kind]?.length ?? 0} private entries`);
    out[kind] = pub[kind].map((q, i) => joinItem(q, keys?.[kind]?.[i], list, `${where} ${kind} ${i + 1}`));
  }
  return out;
}
const frenchPath = (folder, part, which) => `_review/french/${folder}/${folder}-${part === 'page' ? 'page' : `unit${part}`}-${which}.json`;
/** A French packet with its answers, or null when there is none. `part` is a unit number or "page". */
export function frenchPacket(root, folder, part, opts = {}) {
  const rel = frenchPath(folder, part, 'fr'), f = path.join(root, rel);
  if (!fs.existsSync(f)) return null;
  const pub = readJson(f), c = Object.values(COURSES).find((x) => x.folder === folder);
  if (!pub.mc?.length && !pub.fill?.length && !pub.sa?.length) return pub;
  return joinLanguage(pub, unitKeys(c.key, Number(part), { root, ...opts }).languages?.fr, FR, rel);
}
/** An English source packet as it is kept here: lesson blocks and question wording. */
export function publicSource(packet) {
  const strip = (q, kind) => {
    const drop = ['answer', 'accept', 'why', 'model', 'keywords', 'labels', 'minHits'];
    const o = Object.fromEntries(Object.entries(q).filter(([k]) => !drop.includes(k)));
    if (o.es_reference) o.es_reference = Object.fromEntries(Object.entries(o.es_reference).filter(([k]) => !drop.includes(k)));
    return o;
  };
  const out = { ...packet };
  delete out.note;
  for (const kind of ['mc', 'fill', 'sa']) if (out[kind]) out[kind] = out[kind].map((q) => strip(q, kind));
  return out;
}
/** A Swahili, Portuguese, Tamil or Creole unit exam with its answers, or null when there is none. */
export function languageExam(root, lang, key, unit, opts = {}) {
  const rel = `src/data/static-exams/${lang}/${key}/${unit}.json`, f = path.join(root, rel);
  if (!fs.existsSync(f)) return null;
  return joinLanguage(readJson(f), unitKeys(key, unit, { root, ...opts }).languages?.[lang], LATER_FIELDS, rel);
}
/** A public item and its private entry, for tools that write a translation. */
export function splitLanguage(lang, joined) {
  const fields = lang === 'fr' ? FR : LATER_FIELDS, pub = { ...joined }, keys = {};
  for (const [kind, list] of Object.entries(fields)) {
    if (!joined[kind]?.length || !list.length) continue;
    keys[kind] = joined[kind].map((q) => Object.fromEntries(list.filter((f) => q[f] !== undefined).map((f) => [f, q[f]])));
    pub[kind] = joined[kind].map((q) => Object.fromEntries(Object.entries(q).filter(([k]) => !list.includes(k))));
  }
  if (lang === 'fr' && joined.mc?.length && joined.notes !== undefined) { keys.notes = joined.notes; delete pub.notes; }
  return { pub, keys };
}
/** Writes a translated exam: the wording here, its answers to the private file. */
export function writeLanguage(root, lang, key, unit, joined, opts = {}) {
  const keysRoot = need(root, opts.keysRoot), { pub, keys } = splitLanguage(lang, joined);
  const f = path.join(root, lang === 'fr' ? frenchPath(COURSES[key].folder, unit, 'fr') : `src/data/static-exams/${lang}/${key}/${unit}.json`);
  if (Object.keys(keys).length) updateUnit(keysRoot, key, Number(unit), (k) => { (k.languages ??= {})[lang] = { ...k.languages[lang], ...keys }; });
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, jsonText(pub));
  return f;
}
function updateUnit(keysRoot, key, unit, change) {
  const f = path.join(keysRoot, unitRel(key, unit)), old = fs.existsSync(f) ? readJson(f) : { course: key, unit };
  change(old);
  const { course, unit: n, mc, fill, sa, languages, ...rest } = old;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, jsonText({ course, unit: n, mc, fill, sa, languages, ...rest }));
}
/** Writes a course's fill-ins: the sentences here, the answers to the private files. */
export function writeFillBank(root, key, bank, opts = {}) {
  const keysRoot = need(root, opts.keysRoot);
  for (const [n, list] of Object.entries(bank)) updateUnit(keysRoot, key, Number(n), (k) => { k.fill = list.map(({ prompt, ...rest }) => rest); });
  const f = fillPath(root, key);
  fs.writeFileSync(f, fillFileText(read(f), key, Object.fromEntries(Object.entries(bank).map(([n, l]) => [n, l.map((q) => ({ prompt: q.prompt }))]))));
}

/* ---- pages and rubrics for the readers ---------------------------------------------- */
/** public/<file> with its private fields, as text. */
export const joinedPage = (root, file, opts = {}) => joinPage(read(path.join(root, 'public', file)), file, { root, ...opts });
/** { scope: [rubric per short answer] } for every unit. */
export function singleRubrics(root = '.', opts = {}) {
  const out = {};
  for (const c of Object.values(COURSES)) for (const n of c.units) out[`sp:${c.page(n)}`] = unitKeys(c.key, n, { root, ...opts }).sa.map((q) => q.rubric);
  return out;
}

/* ---- the check ------------------------------------------------------------------------ */
/** What is wrong in the public files: "<file>: ...", never the text itself. */
export function publicLeaks(root = '.') {
  const out = [];
  const bad = /^(answer|accept|correct|why|explain\w*|explanation\w*|model\w*|rubric\w*|kw_\w+|keywords|labels|minHits|notes?)$/;
  const walk = (v, where, more = null) => {
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${where}[${i}]`, more));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) (bad.test(k) || more?.has(k) ? out.push(`${where}.${k}`) : walk(x, `${where}.${k}`, more));
  };
  for (const c of Object.values(COURSES)) {
    for (const file of filesOf(c)) for (const { kind, unit, items } of questionLists(read(path.join(root, 'public', file)), c, file)) items.forEach((at, i) => {
      for (const p of objectAt(read(path.join(root, 'public', file)), at).props) if (bad.test(p.name)) out.push(`public/${file} unit ${unit} ${kind} ${i + 1}.${p.name}`);
    });
    walk(fillPrompts(root, c.key), `public/assets/js/fill/${c.fill}.js`);
    const dir = path.join(root, '_review/french', c.folder);
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      const rel = `_review/french/${c.folder}/${f}`;
      if (!f.endsWith('.json')) { out.push(`${rel}: a review sheet`); continue; }
      const d = readJson(path.join(root, rel));
      if (d.mc?.length) walk(d, rel);
    }
    for (const l of LATER) for (const n of c.units) {
      const rel = `src/data/static-exams/${l}/${c.key}/${n}.json`, f = path.join(root, rel);
      if (!fs.existsSync(f)) continue;
      const d = readJson(f);
      walk({ mc: d.mc, fill: d.fill }, rel, new Set(['src', 'whySrc']));
      walk({ sa: d.sa }, rel);
    }
  }
  for (const f of ['src/data/single-rubrics', 'tools/data/french-wisespeak-keywords.json', 'tools/data/french-wisespeak-labels.json']) if (fs.existsSync(path.join(root, f))) out.push(f);
  return out;
}
/** Every unit joined once, in every language; throws at the first thing that does not fit. */
export function checkSingles(root = '.', opts = {}) {
  const keysRoot = need(root, opts.keysRoot);
  let units = 0;
  for (const c of Object.values(COURSES)) {
    for (const file of filesOf(c)) joinedPage(root, file, { keysRoot });
    const bank = fillBank(root, c.key, { keysRoot });
    for (const n of c.units) {
      if (!bank[n]) throw new Error(`fill/${c.fill}.js has no unit ${n}`);
      frenchPacket(root, c.folder, n, { keysRoot });
      for (const l of LATER) languageExam(root, l, c.key, n, { keysRoot });
      units++;
    }
  }
  wiseSpeakFrench({ root, keysRoot });
  const leaks = publicLeaks(root);
  if (leaks.length) throw new Error(`${leaks.length} field(s) in public files belong only in assessment-keys; run node tools/private-singles.mjs --split\n  ${leaks.slice(0, 10).join('\n  ')}`);
  return units;
}

/* ---- --split ---------------------------------------------------------------------------- */
function split(root, keysRoot) {
  const wrote = new Set();
  const put = (f, t) => { if (read(f) !== t) { fs.writeFileSync(f, t); wrote.add(path.relative(root, f)); } };
  const merge = (old, got) => got.map((g, i) => (g ? { ...old?.[i], ...g, ...(g.model ? { model: { ...old?.[i]?.model, ...g.model } } : {}) } : old?.[i]));
  for (const c of Object.values(COURSES)) {
    for (const file of filesOf(c)) {
      const f = path.join(root, 'public', file), { html, units } = splitPage(read(f), file);
      for (const [n, u] of Object.entries(units)) updateUnit(keysRoot, c.key, Number(n), (k) => { for (const kind of Object.keys(u)) k[kind] = merge(k[kind], u[kind]); });
      put(f, html);
    }
    const bank = fillPrompts(root, c.key);
    if (Object.values(bank).flat().some((q) => q.answer || q.accept)) {
      for (const [n, list] of Object.entries(bank)) updateUnit(keysRoot, c.key, Number(n), (k) => {
        k.fill = list.map((q, i) => (q.answer ? { answer: q.answer, ...(q.accept ? { accept: q.accept } : {}) } : k.fill[i]));
      });
      put(fillPath(root, c.key), fillFileText(read(fillPath(root, c.key)), c.key, Object.fromEntries(Object.entries(bank).map(([n, l]) => [n, l.map((q) => ({ prompt: q.prompt }))]))));
    }
    for (const n of c.units) {
      const rub = path.join(root, `src/data/single-rubrics/${c.key}/${n}.json`);
      if (fs.existsSync(rub)) { const r = readJson(rub); updateUnit(keysRoot, c.key, n, (k) => { if (r.length !== k.sa.length) throw new Error(`${rub}: ${r.length} rubrics`); k.sa.forEach((q, i) => { q.rubric = r[i]; }); }); fs.rmSync(rub); wrote.add(path.relative(root, rub)); }
      const src = path.join(root, frenchPath(c.folder, n, 'source'));
      if (fs.existsSync(src)) put(src, jsonText(publicSource(readJson(src))));
      for (const l of ['fr', ...LATER]) {
        const f = path.join(root, l === 'fr' ? frenchPath(c.folder, n, 'fr') : `src/data/static-exams/${l}/${c.key}/${n}.json`);
        if (!fs.existsSync(f)) continue;
        const d = readJson(f), fields = l === 'fr' ? FR : LATER_FIELDS, old = fs.existsSync(path.join(keysRoot, unitRel(c.key, n))) ? readJson(path.join(keysRoot, unitRel(c.key, n))).languages?.[l] : null;
        // a file that is already split keeps the private entries it has
        const joined = { ...d };
        for (const [kind, list] of Object.entries(fields)) if (d[kind] && list.length) joined[kind] = d[kind].map((q, i) => ({ ...q, ...Object.fromEntries(list.filter((x) => q[x] === undefined && old?.[kind]?.[i]?.[x] !== undefined).map((x) => [x, old[kind][i][x]])) }));
        const { pub, keys } = splitLanguage(l, joined);
        updateUnit(keysRoot, c.key, n, (k) => { (k.languages ??= {})[l] = { ...k.languages[l], ...keys }; });
        put(f, jsonText(pub));
      }
    }
  }
  for (const v of VOCABULARY) {
    const f = path.join(root, `tools/data/${v.replace('french-', 'french-wisespeak-')}.json`);
    if (fs.existsSync(f)) { fs.writeFileSync(path.join(keysRoot, `singles/wisespeak/${v}.json`), read(f)); fs.rmSync(f); wrote.add(path.relative(root, f)); }
  }
  return [...wrote];
}

/* ---- --stub: the right shape, no real answer (tools/offline-zim.py) ------------------------ */
function stub(root, dir) {
  const out = (rel, v) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); };
  const two = { en: '-', es: '-' };
  for (const c of Object.values(COURSES)) {
    const units = {};
    for (const file of filesOf(c)) {
      const html = read(path.join(root, 'public', file));
      for (const { kind, unit, items } of questionLists(html, c, file)) (units[unit] ??= {})[kind] = items.map((at) => {
        const v = Object.fromEntries(objectAt(html, at).props.map((p) => [p.name, new Function(`return (${html.slice(p.value, p.end)});`)()]));
        return { stem: v.textEn, options: v.optionsEn || v.options?.map((o) => o.en) };
      });
    }
    const bank = fillPrompts(root, c.key);
    for (const n of c.units) {
      const u = units[n], languages = {
        fr: { mc: u.mc.map(() => ({ why: '-' })), fill: bank[n].map(() => ({ answer: '-', accept: [] })), sa: u.sa.map(() => ({ model: '-', keywords: [], labels: [] })) },
      };
      for (const l of LATER) languages[l] = {
        mc: u.mc.map((q) => ({ src: srcOf.mc({ stem: { en: q.stem }, options: { en: q.options }, answer: 0 }) })),
        fill: bank[n].map((q) => ({ src: srcOf.fill({ prompt: q.prompt, answer: two }), answer: '-', accept: [] })),
      };
      out(unitRel(c.key, n), { course: c.key, unit: n, mc: u.mc.map(() => ({ answer: 0, why: two })), fill: bank[n].map(() => ({ answer: two })),
        sa: u.sa.map(() => ({ model: two, keywords: { en: [], es: [] }, rubric: {} })), languages });
    }
  }
  for (const v of VOCABULARY) out(`singles/wisespeak/${v}.json`, {});
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), args = process.argv.slice(2);
  try {
    if (args[0] === '--stub') { if (!args[1]) throw new Error('--stub needs a folder'); stub(root, args[1]); console.log(`private-singles: placeholder data in ${args[1]}`); }
    else {
      if (args[0] === '--split') { const w = split(root, need(root)); console.log(`private-singles: ${w.length} public file(s) changed`); }
      console.log(`private-singles: checked ${checkSingles(root)} unit(s) in ${Object.keys(COURSES).length} course(s)`);
    }
  } catch (e) { console.error(`private-singles: ${e.message}`); process.exit(1); }
}
