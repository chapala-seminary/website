import {readingBankScope} from '../src/lib/reading-bank-scope.mjs';
import {legacyReadingBank,previousReadingBanks} from './legacy-reading-bank.mjs';
// The grading-key rows: one place that turns the content files into the
// `grading_keys` rows (docs/ai-grading.md, section 4).
//
// Used by tools/sync-grading-keys.mjs (writes them to D1) and by the grader
// eval (tools/eval-lib.mjs keyFor), so the eval hands the model exactly the
// data_json the server reads. Pure file reading: no network, no database.
import { SITE_LANGUAGES } from '../src/lib/languages.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { singleSections, singleRubrics } from './single-pages-lib.mjs';

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
/* Legacy or newly imported units may carry one generic sentence as the model
 * answer for every question in a language. The original Genesis placeholders
 * were replaced on 15 Oct 2026. Sent to the grader a placeholder reads as
 * a real model answer. A language whose model text repeats on three or more
 * of a unit's questions is left out of the key, so the grader falls back to a
 * language with a real model answer (worker/grading/prompt.js pickText). */
function placeholderModels(sa) {
  const generic = new Set();
  for (const l of SITE_LANGUAGES) {
    const counts = new Map();
    for (const q of sa) { const t = (q.model?.[l] || '').trim(); if (t) counts.set(t, (counts.get(t) || 0) + 1); }
    if ([...counts.values()].some((n) => n >= 3)) generic.add(l);
  }
  return generic;
}
const dropLangs = (model, langs) => (model && langs.size
  ? Object.fromEntries(Object.entries(model).filter(([l]) => !langs.has(l))) : model);
const keepOnly = (obj, fields) => Object.fromEntries(fields.filter((f) => obj[f] !== undefined).map((f) => [f, obj[f]]));

/* A private checkout of the textbook and reading banks, when one is present.
 * ASSESSMENT_KEYS wins. Otherwise a sibling ../assessment-keys that already
 * has textbooks/. Absent means the public content files, so a deploy that
 * does not have the private repo yet keeps grading the banks it has. */
export function resolveKeysRoot(root = '.') {
  const fromEnv = process.env.ASSESSMENT_KEYS;
  if (typeof fromEnv === 'string' && fromEnv.trim() && fs.existsSync(fromEnv)) return path.resolve(fromEnv);
  const sibling = path.resolve(root, '..', 'assessment-keys');
  if (fs.existsSync(path.join(sibling, 'textbooks'))) return sibling;
  return null;
}

/** Every question that is graded, as Map qid -> { qid, kind, source, data (JSON string), rubricVersion }.
 *  `root` is the repo root. `keysRoot` is the private textbook/reading checkout
 *  (resolveKeysRoot when omitted). Pass null to read the public files only.
 *  `warn` receives notes about skipped files. */
export function buildKeyRows({ root = '.', warn = () => {}, keysRoot } = {}) {
  const rows = new Map();
  const add = (qid, kind, source, data, rubricVersion = null, immutable = false) => {
    if (rows.has(qid)) throw new Error(`duplicate question id ${qid}`);
    rows.set(qid, { qid, kind, source, data: JSON.stringify(data), rubricVersion, ...(immutable ? {immutable:true} : {}) });
  };
  const keys = keysRoot === undefined ? resolveKeysRoot(root) : keysRoot;
  addUnitRows(root, add);
  const catalog = readJson(path.join(root, 'worker/catalog.json'));
  addTestRows(root, catalog, 'src/content/textbooks', 'tb', 'textbook', add, warn, keys);
  addTestRows(root, catalog, 'src/content/readings', 'rd', 'reading', add, warn, keys);
  addSingleRows(root, add, keys, warn);
  addFinalRows(root, catalog, add, warn, keys);
  return rows;
}

/** Only the single-page courses' rows (sp:<page>/...). For the tests. */
export function singleKeyRows({ root = '.', keysRoot = null, warn = () => {} } = {}) {
  const rows = new Map();
  addSingleRows(root, (qid, kind, source, data, rubricVersion = null) => rows.set(qid, { qid, kind, source, data: JSON.stringify(data), rubricVersion }), keysRoot, warn);
  return rows;
}

/** Only the reading-test rows (rd:<slug>/...), from `root`'s src/content/readings
 *  and the catalog given (worker/catalog.json shape). For the tests. */
export function readingKeyRows({ root = '.', catalog, keysRoot = null, warn = () => {} }) {
  const rows = new Map();
  addTestRows(root, catalog, 'src/content/readings', 'rd', 'reading', (qid, kind, source, data, rubricVersion = null, immutable = false) => {
    if (rows.has(qid)) throw new Error(`duplicate question id ${qid}`);
    rows.set(qid, { qid, kind, source, data: JSON.stringify(data), rubricVersion, ...(immutable ? {immutable:true} : {}) });
  }, warn, keysRoot);
  return rows;
}

/** Only the unit rows (u:<Prefix>/<n>/<kind>/<i>), which is all the eval grades. */
export function buildUnitKeyRows({ root = '.' } = {}) {
  const rows = new Map();
  addUnitRows(root, (qid, kind, source, data, rubricVersion = null, immutable = false) => {
    if (rows.has(qid)) throw new Error(`duplicate question id ${qid}`);
    rows.set(qid, { qid, kind, source, data: JSON.stringify(data), rubricVersion, ...(immutable ? {immutable:true} : {}) });
  });
  return rows;
}

function addUnitRows(root, add) {
  const dir = path.join(root, 'src/content/units');
  for (const prefix of fs.readdirSync(dir).sort()) {
    if (!fs.statSync(path.join(dir, prefix)).isDirectory()) continue;
    for (const f of fs.readdirSync(path.join(dir, prefix)).filter((x) => /^\d+\.json$/.test(x))) {
      const n = Number(f.replace('.json', ''));
      const u = readJson(path.join(dir, prefix, f));
      const base = `u:${prefix}/${n}`;
      (u.mc || []).forEach((q, i) => add(`${base}/mc/${i}`, 'mc', 'unit', { prompt: q.stem, options: q.options, answer: q.answer, why: q.why ?? null }));
      (u.fill || []).forEach((q, i) => add(`${base}/fill/${i}`, 'fill', 'unit', keepOnly(q, ['prompt', 'answer', 'accept'])));
      const generic = placeholderModels(u.sa || []);
      (u.sa || []).forEach((q, i) => add(`${base}/sa/${i}`, 'sa', 'unit',
        { ...keepOnly({ ...q, model: dropLangs(q.model, generic) }, ['prompt', 'model', 'keywords']), rubric: q.rubric ?? null }, q.rubric?.v ?? null));
    }
  }
}

export const hasAnswers = (qs) => Array.isArray(qs) && qs.length > 0 && qs.every((q) => q?.answer && typeof q.answer === 'object' && q.answer.en);

/* Private reading banks (docs/reading-rooms.md, "Private reading tests"). A
 * public src/content/readings/<slug>.json that says `keys: "private"` holds
 * prompts, reading numbers and titles only; answer, accept and the French
 * stamps (tr, which hash the answer) are in <keys>/readings/<slug>.json.
 * The 45 reading tests made before Oct 2026 keep their answers public. */
export const PRIVATE_READING_FIELDS = ['answer', 'accept', 'tr'];
export const isPrivateReading = (pub) => pub?.keys === 'private';

/** What a public reading (or textbook) file for a private bank must not
 *  carry: a list of problems, empty when the file is clean. A private
 *  textbook (keys: "private") follows the same rule. */
export function privateReadingLeaks(pub, where = pub?.slug || 'reading') {
  const out = [];
  if (!isPrivateReading(pub)) out.push(`${where}: a private reading bank must say keys: "private" in its public file`);
  for (const [i, q] of (pub?.test?.questions || []).entries())
    for (const f of PRIVATE_READING_FIELDS) if (q && q[f] !== undefined) out.push(`${where} #${i + 1}: the public file carries "${f}"; it belongs only in assessment-keys`);
  return out;
}

const isLangMap = v => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Same question in a pinned revision: identical English (and identical text
 *  in every language both sides carry). A language present on only one side
 *  is allowed, so a new translation can reach the private keys and the public
 *  page in separate releases without breaking either build. */
function samePrompt(a, b) {
  if (!isLangMap(a) || !isLangMap(b)) return JSON.stringify(a) === JSON.stringify(b);
  if (typeof a.en !== 'string' || a.en !== b.en) return false;
  return Object.keys(a).every(k => !(k in b) || JSON.stringify(a[k]) === JSON.stringify(b[k]));
}

/** A reading test's questions with their keys. A public bank that holds its
 *  answers (the 45 existing tests) is returned as it is. A private one is
 *  joined, question by question, with the private checkout; without it, or
 *  with a private file that does not match, this throws rather than hand on
 *  an answerless bank. `pubOrSlug` is the parsed public file or its slug. */
export function readingQuestions(root, pubOrSlug, warn = () => {}, keysRoot) {
  const pub = typeof pubOrSlug === 'string' ? readJson(path.join(root, 'src/content/readings', `${pubOrSlug}.json`)) : pubOrSlug;
  const publicQs = pub.test?.questions || [];
  if (!isPrivateReading(pub) && hasAnswers(publicQs)) return { reading: pub, questions: publicQs, fromPrivate: false };
  const keys = keysRoot === undefined ? resolveKeysRoot(root) : keysRoot;
  // A marked draft can select a versioned private bank without replacing the
  // active bank used by older deployments. Missing/misaligned revisions fail closed.
  const revision = pub.keyRevision;
  if (revision !== undefined && (typeof revision !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(revision)))
    throw new Error(`${pub.slug}: invalid private reading key revision`);
  const selected = revision && keys ? path.join(keys, 'reading-releases', revision) : keys;
  const overlay = overlayQuestions(selected, 'src/content/readings', `${pub.slug}.json`, pub.slug, publicQs, warn);
  if (revision && overlay && (overlay.length !== publicQs.length || overlay.some((q,i) =>
    !samePrompt(q.prompt, publicQs[i].prompt) || q.reading !== publicQs[i].reading)))
    throw new Error(`${pub.slug}: private reading revision does not match public prompts/order`);
  if (!overlay || overlay.length !== publicQs.length || !hasAnswers(overlay)) {
    throw new Error(`${pub.slug}.json: reading answers are only in the private assessment-keys checkout (readings/${pub.slug}.json, ${publicQs.length} questions); set ASSESSMENT_KEYS or place ../assessment-keys beside this repo`);
  }
  const questions = publicQs.map((q, i) => {
    const merged = { ...q, ...keepOnly(overlay[i], ['prompt', 'answer', 'accept', 'reading', 'group', 'tr']) };
    if (isLangMap(q.prompt) && isLangMap(overlay[i].prompt)) merged.prompt = { ...overlay[i].prompt, ...q.prompt };
    return merged;
  });
  return { reading: pub, questions, fromPrivate: true };
}

/* textbooks/<file> or readings/<file> in the private checkout. The public
 * file still supplies draw, pass and the catalog code. Question order is the
 * id, so a private file with a different length is ignored while the public
 * bank still has questions: sync deletes a grading_keys row whose qid is
 * gone, and a short file would drop answers students are still graded on.
 * Public textbook banks may omit answer/accept; then the private overlay is
 * required and an answerless public fallback is refused. */
export function overlayQuestions(keysRoot, rel, file, slug, publicQs, warn = () => {}) {
  if (!keysRoot) return null;
  const kind = rel.endsWith('readings') ? 'readings' : 'textbooks';
  const p = path.join(keysRoot, kind, file);
  if (!fs.existsSync(p)) return null;
  let o;
  try { o = readJson(p); } catch { warn(`  ${file}: assessment-keys file does not parse; refusing the malformed private bank`); return null; }
  if (o.slug && o.slug !== slug) { warn(`  ${file}: assessment-keys slug does not match the expected public bank; refusing this private bank`); return null; }
  const qs = o.test?.questions || o.questions;
  if (!Array.isArray(qs)) { warn(`  ${file}: assessment-keys file has no questions; using the public bank`); return null; }
  if (publicQs.length && qs.length !== publicQs.length) {
    if (!hasAnswers(publicQs)) {
      warn(`  ${file}: assessment-keys has ${qs.length} questions and the public bank has ${publicQs.length}; refusing an answerless public fallback`);
      return null;
    }
    warn(`  ${file}: assessment-keys has ${qs.length} questions and the public bank has ${publicQs.length}; using the public bank so a short file cannot delete grading keys`);
    return null;
  }
  return qs;
}

/** Public textbook file plus private answers when the checkout is present. */
export function textbookQuestions(root, slug, warn = () => {}) {
  const file = `${slug}.json`;
  const pub = readJson(path.join(root, 'src/content/textbooks', file));
  const publicQs = pub.test?.questions || [];
  const overlay = overlayQuestions(resolveKeysRoot(root), 'src/content/textbooks', file, slug, publicQs, warn);
  return { book: pub, questions: overlay || publicQs, fromPrivate: !!overlay };
}

function addTestRows(root, catalog, rel, tag, source, add, warn, keysRoot) {
  const emit=(base,b,t,qs,immutable=false)=>{
    add(`${base}/meta/0`, 'meta', source, {
      draw:b.test.draw??null,pass:b.test.pass??null,perReading:b.test.perReading??null,perChapter:b.test.perChapter??null,
      n:qs.length,code:t.code,kind:t.kind,page:t.page,
      ...(b.keyRevision?{keyRevision:b.keyRevision}:{})
    },null,immutable);
    qs.forEach((q,i)=>add(`${base}/fill/${i}`,'fill',source,
      {...keepOnly(q,['prompt','answer','accept']),group:q.reading??q.chapter??null},null,immutable));
  };
  for(const f of fs.readdirSync(path.join(root,rel)).filter(x=>x.endsWith('.json')).sort()){
    const b=readJson(path.join(root,rel,f)),t=catalog.textbooks[b.slug];
    if(!t||!b.test){warn(`  skipped ${f}: not a test in worker/catalog.json`);continue;}
    let qs;
    if(tag==='rd')qs=readingQuestions(root,b,warn,keysRoot).questions;
    else qs=overlayQuestions(keysRoot,rel,f,b.slug,b.test.questions||[],warn)||b.test.questions||[];
    if(!hasAnswers(qs))throw new Error(`${f}: ${tag==='rd'?'reading':'textbook'} answers are only in the private assessment-keys checkout; set ASSESSMENT_KEYS`);
    if(tag==='rd'&&b.keyRevision){
      if(b.test.revision!==b.keyRevision)throw new Error(`${b.slug}: public attempt revision must match the selected key revision`);
      const legacy=legacyReadingBank(keysRoot,b.keyRevision,b.slug);
      emit(readingBankScope(b.slug),legacy.reading,legacy.catalogRecord,legacy.questions,true);
      for(const old of previousReadingBanks(keysRoot,b.keyRevision,b.slug))
        emit(readingBankScope(b.slug,old.reading.keyRevision),old.reading,old.catalogRecord,old.questions,true);
      emit(readingBankScope(b.slug,b.keyRevision),b,t,qs,true);
    }else emit(`${tag}:${b.slug}`,b,t,qs);
  }
}
/* The model answers of the single-page courses in the languages whose exams are
 * translated apart from the page (sw, pt, ta, ht). They are only in the private
 * checkout, never here: singles/<course>/<unit>.json,
 *   { course, unit, sa: [ { model: {pt, sw, ta, ht}, tr: { <lang>: { status, from } } } ] }
 * one entry per short answer of the page, in page order. `from` is the stamp of
 * the English model it was translated from (singleModelStamp). English, Spanish
 * and French stay as they are, from the page and its French packet. */
export const SINGLE_MODEL_LANGS = SITE_LANGUAGES.filter((l) => !['en', 'es', 'fr'].includes(l));
export const singleModelStamp = (en) => createHash('sha256').update(JSON.stringify([en])).digest('hex').slice(0, 12);
/** One { lang: text } per short answer of section `sec`. An entry is empty, so
 *  the student is given the English model, when there is no checkout or file,
 *  when the file does not fit the page, or, for one language of one question,
 *  when the text is missing or its English has changed since. A warning names
 *  the file and question, never the text. */
export function privateSingleModels(keysRoot, sec, warn = () => {}) {
  const none = sec.sa.map(() => ({}));
  if (!keysRoot) return none;
  const rel = `singles/${sec.course}/${sec.unit}.json`, p = path.join(keysRoot, rel);
  if (!fs.existsSync(p)) return none;
  let k;
  try { k = readJson(p); } catch { warn(`  ${rel}: does not parse; the English model answers are used`); return none; }
  if (k?.course !== sec.course || k.unit !== sec.unit || !Array.isArray(k.sa) || k.sa.length !== sec.sa.length) {
    warn(`  ${rel}: does not match the page (course, unit or number of short answers); the English model answers are used`);
    return none;
  }
  return sec.sa.map((q, i) => {
    const stamp = singleModelStamp(q.model.en), out = {};
    for (const l of SINGLE_MODEL_LANGS) {
      const text = k.sa[i]?.model?.[l];
      if (typeof text !== 'string' || !text.trim()) continue;
      if (k.sa[i].tr?.[l]?.from !== stamp) { warn(`  ${rel}: short answer ${i + 1} (${l}) was translated from another English text; the English model answer is used`); continue; }
      out[l] = text;
    }
    return out;
  });
}

/** Where a private model answer (singles/) shows in a script of a built single-
 *  page course or in a file of assets/js: "<file>: <course> unit <n> short answer
 *  <i> (<lang>)", never the text. Its start, middle and end must all be there:
 *  one or two are phrases or verses the answer shares with a question or option.
 *  The lesson prose is not searched: an answer may quote it. */
export function singleModelLeaks(dir, keysRoot, { root = '.' } = {}) {
  // the same text whether or not a script escaped it
  const plain = (s) => s.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/[\\"']/g, '');
  const probes = [];
  const sections = singleSections({ root });
  for (const sec of sections) privateSingleModels(keysRoot, sec).forEach((m, i) => {
    for (const [l, text] of Object.entries(m)) {
      const t = plain(text), n = 40;
      if (t.length >= n) probes.push([[0, (t.length - n) >> 1, t.length - n].map((at) => t.slice(at, at + n)), `${sec.course} unit ${sec.unit} short answer ${i + 1} (${l})`]);
    }
  });
  if (!probes.length) return [];
  const out = [];
  const look = (rel, text) => {
    const hay = plain(text);
    for (const [runs, where] of probes) if (runs.every((r) => hay.includes(r))) out.push(`${rel}: ${where}`);
  };
  const files = [...new Set(sections.map((s) => s.file))];
  for (const l of SITE_LANGUAGES) for (const f of files) {
    const rel = path.join(l === 'en' ? '' : l, f), p = path.join(dir, rel);
    if (fs.existsSync(p)) look(rel, [...fs.readFileSync(p, 'utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n'));
  }
  const js = path.join(dir, 'assets/js');
  if (fs.existsSync(js)) for (const f of fs.readdirSync(js, { recursive: true })) if (/\.(js|json)$/.test(f)) look(path.join('assets/js', f), fs.readFileSync(path.join(js, f), 'utf8'));
  return out;
}

/* The single-page courses (Counseling, Narrative and WiseSpeak Preaching,
 * Ethics): `sp:<page>/<kind>/<i>`, one scope per graded section, and a meta row
 * `sp:<page>/meta/0` with what a pass records. The questions are read from the
 * pages as they are (tools/single-pages-lib.mjs); the rubrics from
 * src/data/single-rubrics, and the model answers in the later languages from the
 * private checkout (privateSingleModels). The key shapes are the unit rows' own. */
function addSingleRows(root, add, keysRoot = null, warn = () => {}) {
  const rubrics = singleRubrics(root);
  for (const sec of singleSections({ root })) {
    const base = sec.scope;
    add(`${base}/meta/0`, 'meta', 'single', {
      code: sec.code, course: sec.courseSlug, unit: sec.unit, units: sec.units, page: sec.page, file: sec.file,
      ...(sec.lockMinutes ? { lockMinutes: sec.lockMinutes } : {}),
    });
    sec.mc.forEach((q, i) => add(`${base}/mc/${i}`, 'mc', 'single', { prompt: q.stem, options: q.options, answer: q.answer, why: q.why ?? null }));
    sec.fill.forEach((q, i) => add(`${base}/fill/${i}`, 'fill', 'single', keepOnly(q, ['prompt', 'answer', 'accept'])));
    const more = privateSingleModels(keysRoot, sec, warn);
    const sa = sec.sa.map((q, i) => ({ ...q, model: { ...q.model, ...more[i] } }));
    const generic = placeholderModels(sa);
    sa.forEach((q, i) => {
      const rubric = rubrics[base]?.[i] ?? null;
      add(`${base}/sa/${i}`, 'sa', 'single',
        { ...keepOnly({ ...q, model: dropLangs(q.model, generic) }, ['prompt', 'model', 'keywords']), rubric }, rubric?.v ?? null);
    });
  }
}

/* ---- final synthesis exams (Dr. Cook, 2 Nov 2026) ----------------------------
 * The public file src/content/finals/<slug>.json holds the prompts only
 * (fill-ins and essays, keys: "private"); the answers, accepted answers, model
 * answers and rubrics are in <keys>/finals/<slug>.json, item for item in the
 * same order. Rows: `fn:<slug>/meta/0` {pass: {fill, sa}, maxChars, n, code,
 * kind: "final", page}, `fn:<slug>/fill/<i>` and `fn:<slug>/sa/<i>`, the key
 * shapes of a unit's. Without the private file (or with one whose counts do
 * not match) the final is skipped with a warning: the page still builds, and
 * the server says the test is not on it yet. Nothing is ever graded from the
 * public file alone. */
export const FINAL_PUBLIC_FIELDS = new Set(['prompt', 'reading', 'part']);
/** Problems with a public final file: any field beyond the prompt and its
 *  reading, or a missing keys: "private". Empty when it is clean. */
export function finalLeaks(pub, where = pub?.slug || 'final') {
  const out = [];
  if (pub?.keys !== 'private') out.push(`${where}: a final must say keys: "private" in its public file`);
  for (const part of ['fill', 'sa'])
    for (const [i, q] of (pub?.[part] || []).entries())
      for (const k of Object.keys(q || {})) if (!FINAL_PUBLIC_FIELDS.has(k)) out.push(`${where} ${part}[${i}]: the public file carries "${k}"; it belongs only in assessment-keys/finals`);
  return out;
}
/** The final's questions joined with the private keys, or null (with a warning) when they are not there. */
export function finalQuestions(keysRoot, pub, warn = () => {}) {
  if (!keysRoot) { warn(`  final ${pub.slug}: no assessment-keys checkout; not synced`); return null; }
  const p = path.join(keysRoot, 'finals', `${pub.slug}.json`);
  if (!fs.existsSync(p)) { warn(`  final ${pub.slug}: assessment-keys has no finals/${pub.slug}.json; not synced`); return null; }
  let k;
  try { k = readJson(p); } catch (e) { warn(`  final ${pub.slug}: finals/${pub.slug}.json does not parse (${e.message}); not synced`); return null; }
  if (k.slug !== pub.slug || (k.fill || []).length !== (pub.fill || []).length || (k.sa || []).length !== (pub.sa || []).length) {
    warn(`  final ${pub.slug}: the private file does not match the public questions (slug or counts); not synced`); return null;
  }
  if (!k.fill.every((q) => q?.answer?.en) || !k.sa.every((q) => q?.model?.en && q?.rubric?.points?.length)) {
    warn(`  final ${pub.slug}: a fill-in without an answer or an essay without a model answer and rubric; not synced`); return null;
  }
  return {
    fill: pub.fill.map((q, i) => ({ prompt: q.prompt, ...keepOnly(k.fill[i], ['answer', 'accept']), group: q.reading ?? null })),
    sa: pub.sa.map((q, i) => ({ prompt: q.prompt, model: k.sa[i].model, rubric: k.sa[i].rubric })),
  };
}
function addFinalRows(root, catalog, add, warn, keysRoot) {
  const dir = path.join(root, 'src/content/finals');
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const pub = readJson(path.join(dir, f));
    const t = catalog.assessments?.[pub.slug];
    if (!t || t.kind !== 'final') { warn(`  skipped finals/${f}: not a final in worker/catalog.json`); continue; }
    const qs = finalQuestions(keysRoot, pub, warn);
    if (!qs) continue;
    const base = `fn:${pub.slug}`;
    add(`${base}/meta/0`, 'meta', 'final', { pass: pub.pass, maxChars: pub.maxChars ?? null, n: qs.fill.length + qs.sa.length, code: t.code, kind: 'final', page: t.page });
    qs.fill.forEach((q, i) => add(`${base}/fill/${i}`, 'fill', 'final', q));
    qs.sa.forEach((q, i) => add(`${base}/sa/${i}`, 'sa', 'final', q, q.rubric?.v ?? null));
  }
}
