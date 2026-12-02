#!/usr/bin/env node
/* A course's master's-level books in a later language (Haitian Creole first):
 * its textbook(s) and their tests, its required-reading test and its reading
 * room's digests. JSON in, JSON out, one leaf of markup per string, so the
 * translation keeps the English structure exactly.
 *
 *   node tools/language-books.mjs extract --lang ht --room CTSNTReadings --out <dir>
 *   node tools/language-books.mjs apply   --lang ht --room CTSNTReadings --from <dir> [--write]
 *
 * extract writes <dir>/<room>.src.json:
 *   { room, textbooks: [{ slug, leaves: [html], test: [{ prompt, answer, accept }] }],
 *     readings: { slug, test: [...] } | null, digests: [[html]] }
 * The translator returns <dir>/<room>.<lang>.json in the same shape (every
 * string in <lang>; each prompt keeps exactly one ____; accept lists forms a
 * student may write). apply checks counts and tags, then writes
 *   src/content/textbooks/<slug>.json     body.<lang>, test prompt.<lang>
 *   src/content/readings/<slug>.json      test prompt.<lang>
 *   <keys>/textbooks|readings/<slug>.json prompt, answer, accept, tr.<lang> (private)
 *   src/data/interface/rooms/<lang>/<room>.json   the digests
 * A part with a problem stays in English and is listed; the others are written.
 * Needs ASSESSMENT_KEYS (the private assessment-keys checkout). */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'node-html-parser';
import { bodyLeaves, translatable, frenchBody, leaves, leafKey, tagProblem } from './french-readings-lib.mjs';
import { translationPlan } from './translation-plan.mjs';
import { resolveKeysRoot } from './grading-keys-lib.mjs';

const [cmd, ...argv] = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const LANG = opt('--lang'), ROOM = opt('--room'), DIR = opt('--out') || opt('--from'), WRITE = argv.includes('--write');
if (!['extract', 'apply'].includes(cmd) || !LANG || !ROOM || !DIR) {
  console.error('usage: node tools/language-books.mjs extract|apply --lang ht --room <Page> --out|--from <dir> [--write]'); process.exit(2);
}
const KEYS = resolveKeysRoot();
if (!KEYS) { console.error('set ASSESSMENT_KEYS to the assessment-keys checkout'); process.exit(2); }
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
/* Keep each file's own indentation and final newline, so a diff shows only the added language. */
const writeJson = (f, d) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const old = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  const indent = (/^\{\n( +)"/.exec(old) || [, '  '])[1].length;
  fs.writeFileSync(f, JSON.stringify(d, null, indent) + (old && !old.endsWith('\n') ? '' : '\n'));
};

/* ---- what belongs to the room */
const readingFiles = fs.readdirSync('src/content/readings').filter((f) => f.endsWith('.json'));
const reading = readingFiles.map((f) => readJson(`src/content/readings/${f}`)).find((r) => r.page === ROOM) || null;
const roomSrc = `src/body/rooms/${ROOM}.html`;
if (!fs.existsSync(roomSrc)) { console.error(`no ${roomSrc}`); process.exit(2); }
const course = reading?.course || null;
const books = course ? fs.readdirSync('src/content/textbooks').filter((f) => f.endsWith('.json'))
  .map((f) => readJson(`src/content/textbooks/${f}`)).filter((t) => t.course === course).sort((a, b) => a.number - b.number) : [];
/* A reading test with a keyRevision is graded from reading-releases/<revision>/ (tools/grading-keys-lib.mjs). */
const keyFile = (kind, slug) => (kind === 'readings' && reading?.slug === slug && reading.keyRevision)
  ? path.join(KEYS, 'reading-releases', reading.keyRevision, 'readings', `${slug}.json`) : path.join(KEYS, kind, `${slug}.json`);
const privQs = (kind, slug) => { const f = keyFile(kind, slug); return fs.existsSync(f) ? readJson(f) : null; };
const room = parse(fs.readFileSync(roomSrc, 'utf8'), { comment: true });
const digests = room.querySelectorAll('.lang-en.dg-block');
const digestLeaves = (d) => leaves(d).filter(translatable);
const qOut = (q) => ({ prompt: q.prompt.en, answer: q.answer?.en ?? '', accept: q.accept?.en ?? [] });

if (cmd === 'extract') {
  const src = {
    room: ROOM, course,
    textbooks: books.map((b) => ({ slug: b.slug, title: b.title.en, leaves: bodyLeaves(b.body.en).list.filter(translatable).map((l) => l.innerHTML),
      test: (privQs('textbooks', b.slug)?.test.questions || []).map(qOut) })),
    readings: reading ? { slug: reading.slug, test: (privQs('readings', reading.slug)?.test.questions || []).map(qOut) } : null,
    digests: digests.map((d) => digestLeaves(d).map((l) => l.innerHTML)),
  };
  writeJson(path.join(DIR, `${ROOM}.src.json`), src);
  const words = JSON.stringify(src).split(/\s+/).length;
  console.log(`${ROOM}: ${src.textbooks.length} textbook(s), ${src.readings ? 'reading test' : 'no reading test'}, ${src.digests.length} digests, ~${words} words`);
  process.exit(0);
}

/* ---- apply */
const tr = readJson(path.join(DIR, `${ROOM}.${LANG}.json`));
const notes = [], done = [], writes = [];
const blank = (s) => (String(s).match(/_{4}/g) || []).length === 1 && !/_{5}/.test(s);
const norm = (a) => String(a ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
const leafCheck = (en, out, where) => {
  if (en.length !== out.length) return `${where}: ${out.length} passages, English has ${en.length}`;
  for (let i = 0; i < en.length; i++) {
    if (typeof out[i] !== 'string' || !out[i].trim()) return `${where} passage ${i + 1}: empty`;
    const p = tagProblem(en[i], out[i]); if (p) return `${where} passage ${i + 1}: ${p}`;
  }
  return null;
};
const stamps = (qs) => translationPlan({ sourceLang: 'en', blocks: [] },
  { fill: qs.map((q) => ({ prompt: { en: q.prompt.en }, answer: { en: q.answer.en }, ...(q.accept?.en ? { accept: { en: q.accept.en } } : {}) })) }, LANG).jobs.map((j) => j.stamp);
/* A test: public prompts and private keys, question by question. */
function test(label, pub, priv, out) {
  if (!priv) { notes.push(`${label}: no private keys`); return false; }
  if (!out || out.length !== priv.test.questions.length || pub.test.questions.length !== priv.test.questions.length) { notes.push(`${label}: ${out?.length ?? 0} ${LANG} questions, ${priv.test.questions.length} on the site; stays in English`); return false; }
  const st = stamps(priv.test.questions);
  let n = 0;
  priv.test.questions.forEach((q, i) => {
    const t = out[i];
    if (!t || !blank(t.prompt) || !String(t.answer || '').trim()) { notes.push(`${label} ${i + 1}: needs one ____ and an answer; stays in English`); return; }
    q.prompt[LANG] = pub.test.questions[i].prompt[LANG] = t.prompt.trim();
    q.answer[LANG] = String(t.answer).trim();
    if (q.accept) q.accept[LANG] = [...new Set((t.accept || []).map((a) => String(a).trim()).filter((a) => a && norm(a) !== norm(t.answer)))];
    q.tr = { ...(q.tr || {}), [LANG]: { status: 'machine', from: st[i] } };
    n++;
  });
  done.push(`${label}: ${n}/${out.length}`);
  return n > 0;
}

books.forEach((b, bi) => {
  const t = (tr.textbooks || []).find((x) => x.slug === b.slug) || (tr.textbooks || [])[bi];
  const file = `src/content/textbooks/${b.slug}.json`, keyFile = path.join(KEYS, 'textbooks', `${b.slug}.json`);
  const priv = privQs('textbooks', b.slug);
  const en = bodyLeaves(b.body.en).list.filter(translatable).map((l) => l.innerHTML);
  const p = t ? leafCheck(en, t.leaves || [], `textbook ${b.slug}`) : `textbook ${b.slug}: missing`;
  if (p) notes.push(`${p}; stays in English`);
  else { b.body[LANG] = frenchBody(b.body.en, t.leaves); done.push(`textbook ${b.slug}`); }
  test(`textbook test ${b.slug}`, b, priv, t?.test);
  writes.push([file, b]); if (priv) writes.push([keyFile, priv]);
});
if (reading) {
  const priv = privQs('readings', reading.slug);
  test(`reading test ${reading.slug}`, reading, priv, tr.readings?.test);
  writes.push([`src/content/readings/${reading.slug}.json`, reading]);
  if (priv) writes.push([keyFile('readings', reading.slug), priv]);
}
/* The digests: each the English block's markup with its words in LANG. */
const out = tr.digests || [];
const blocks = [];
let roomOk = out.length === digests.length;
if (!roomOk) notes.push(`room: ${out.length} ${LANG} digests, ${digests.length} English; stays in English`);
else digests.forEach((d, i) => {
  const copy = parse(d.toString()).firstChild;
  const ls = digestLeaves(copy), en = ls.map((l) => l.innerHTML);
  const p = leafCheck(en, out[i], `digest ${i + 1}`);
  if (p) { notes.push(`${p}; room stays in English`); roomOk = false; return; }
  ls.forEach((l, j) => l.set_content(out[i][j]));
  copy.setAttribute('class', (copy.getAttribute('class') || '').replace(/\blang-en\b/, `lang-${LANG}`));
  copy.setAttribute('lang', LANG);
  blocks.push(copy.toString());
});
if (roomOk && digests.length) {
  const articles = room.querySelectorAll('#cts-readings article.reading');
  const translation = articles.length ? null : {
    sourceBlockKeys: digests.map((d) => leafKey(d.innerHTML)),
    sourceLeafKeys: digests.map((d) => digestLeaves(d).map((l) => leafKey(l.innerHTML))),
    sourceCardKeys: [],
  };
  writes.push([`src/data/interface/rooms/${LANG}/${ROOM}.json`, { page: `${ROOM}.html`, lang: LANG, after: '.lang-en.dg-block', blocks, ...(translation ? { translation } : {}) }]);
  done.push(`room: ${blocks.length} digests`);
}
console.log(`${ROOM} (${LANG})\n  done: ${done.join('; ') || 'nothing'}`);
if (notes.length) console.log('  left in English:\n    ' + notes.join('\n    '));
if (WRITE) { for (const [f, d] of writes) writeJson(f, d); console.log(`  wrote ${writes.length} file(s)`); }
else console.log('  (dry run; --write to save)');
