#!/usr/bin/env node
/* A question may not be public in a language its private key lacks.
 *
 *   node tools/verify-private-languages.mjs [--list-models]
 *
 * WHY. src/content.config.ts completeQuestionLanguages compares the language
 * maps of ONE question object. A unit's merged file has the prompt and the key
 * in one object, so units were covered. A textbook, reading or final file is
 * public WITHOUT its key: the schema sees only the prompt, has nothing to
 * compare it with, and passes. One textbook test was public in Tamil and
 * Creole while its key had neither, so right answers in those languages were
 * marked wrong. This check reads the public file beside its private twin.
 *
 * `npm run build` runs it before Astro. For every language of a public prompt
 * or stem, the key must have that language in each of answer, accept,
 * keywords, model and why that it has in English. English and Spanish are the
 * schema's own requirement and are left to it, except that an answer is
 * always needed. A final's missing model answer is a warning only: a final's
 * written answers are graded on the rubric (--list-models names them).
 *
 * Reads the keys (ASSESSMENT_KEYS or ../assessment-keys). Prints file,
 * question, language and field names; never an answer. */
import fs from 'node:fs';
import path from 'node:path';
import { resolveKeysRoot } from './grading-keys-lib.mjs';

const FIELDS = ['answer', 'accept', 'keywords', 'model', 'why'];
const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const empty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);

/** The key fields that lack a language the public wording has: [[lang, field], ...]. */
export function missingLanguages(pub, key) {
  const text = pub.stem || pub.prompt, out = [];
  if (!isMap(text)) return out;
  if (!key) return [['*', 'key']];
  for (const lang of Object.keys(text)) for (const f of FIELDS) {
    if (!isMap(key[f]) || key[f].en == null) continue;
    if (lang === 'es' && f !== 'answer') continue;
    // an empty accept list is a statement ("no other form"); an absent one is a gap
    if (f === 'accept' ? key[f][lang] == null : empty(key[f][lang]) && !empty(key[f].en)) out.push([lang, f]);
  }
  return out;
}

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
/** Every public question with its private twin: { file, kind, question, pub, key }. */
export function* questionPairs(root, keys) {
  const src = path.join(root, 'src/content');
  const json = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.json')).sort() : []);
  const twin = (f) => (fs.existsSync(f) ? readJson(f) : {});
  for (const p of fs.existsSync(`${src}/units-public`) ? fs.readdirSync(`${src}/units-public`).sort() : [])
    for (const f of json(`${src}/units-public/${p}`)) {
      const pub = readJson(`${src}/units-public/${p}/${f}`), key = twin(`${keys}/units/${p}/${f}`);
      for (const s of ['mc', 'sa', 'fill']) for (const [i, q] of (pub[s] || []).entries()) yield { file: `units/${p}/${f}`, kind: s, question: i + 1, pub: q, key: key[s]?.[i] };
    }
  for (const dir of ['textbooks', 'readings']) for (const f of json(`${src}/${dir}`)) {
    const pub = readJson(`${src}/${dir}/${f}`);
    const file = pub.keyRevision ? `reading-releases/${pub.keyRevision}/readings/${f}` : `${dir}/${f}`;
    const key = twin(`${keys}/${file}`), ks = key.test?.questions || key.questions;
    for (const [i, q] of (pub.test?.questions || []).entries()) yield { file, kind: 'fill', question: i + 1, pub: q, key: ks?.[i] ?? (q.answer ? q : undefined) };
  }
  for (const f of json(`${src}/finals`)) {
    const pub = readJson(`${src}/finals/${f}`), key = twin(`${keys}/finals/${f}`);
    for (const s of ['fill', 'sa']) for (const [i, q] of (pub[s] || []).entries()) yield { file: `finals/${f}`, kind: s, question: i + 1, pub: q, key: key[s]?.[i] };
  }
}

export function checkLanguages(root, keys) {
  const errors = [], models = [];
  let n = 0;
  for (const r of questionPairs(root, keys)) {
    n++;
    for (const [lang, field] of missingLanguages(r.pub, r.key))
      (r.file.startsWith('finals/') && field === 'model' ? models : errors).push(`${r.file} ${r.kind} ${r.question}: ${lang} has no private ${field}`);
  }
  return { n, errors, models };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const keys = resolveKeysRoot(root);
  if (!keys) { console.error('verify-private-languages: set ASSESSMENT_KEYS or check assessment-keys out at ../assessment-keys'); process.exit(2); }
  const { n, errors, models } = checkLanguages(root, keys);
  if (models.length) console.log(`note: ${models.length} model answer(s) of finals lack a public language${process.argv.includes('--list-models') ? ':\n  ' + models.join('\n  ') : ' (--list-models)'}`);
  if (errors.length) {
    console.error(`FAIL: ${errors.length} private field(s) lack a language the public question has:\n  ${errors.slice(0, 60).join('\n  ')}${errors.length > 60 ? `\n  ... and ${errors.length - 60} more` : ''}`);
    process.exit(1);
  }
  console.log(`PASS: ${n} public questions; every public language is in its private key`);
}
