#!/usr/bin/env node
/* Public test questions whose wording lacks a language that the rest of the
 * course has. These can only be filled together with their answer keys in the
 * private assessment-keys repo (src/content.config.ts completeQuestionLanguages
 * refuses a prompt in a language its keys lack), so this is the work list for
 * a session that has that checkout.
 *
 *   node tools/question-language-gaps.mjs            pt, fr, sw
 *   node tools/question-language-gaps.mjs pt ta ht   chosen languages
 *
 * Prints one line per question and language: file, question path, language,
 * and the English text. Reads public files only; no keys.
 * tools/language-coverage.mjs uses languageFields() for the whole inventory.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TEXT = ['stem', 'prompt', 'options'];

export function* jsonFiles(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* jsonFiles(p);
    else if (e.name.endsWith('.json')) yield p;
  }
}
/* A field in a language: some words, or a list of the same length as the
   English with words in every place (answer options). */
export const present = (value, en) => (Array.isArray(value)
  ? value.length > 0 && value.every((v) => String(v ?? '').trim()) && (!Array.isArray(en) || value.length === en.length)
  : typeof value === 'string' && value.trim() !== '');

/* Every { en, es, fr, ... } in a record, as { where, key, text }. Provenance
   (`tr`), file paths (`files`) and the old unit list (`unitTitles`) hold no
   text a student reads there. */
const SKIP = new Set(['tr', 'files', 'unitTitles']);
export function* languageFields(node, where = '') {
  if (Array.isArray(node)) { for (const [i, v] of node.entries()) yield* languageFields(v, `${where}[${i}]`); return; }
  if (!node || typeof node !== 'object') return;
  const isText = (t) => t && typeof t === 'object' && !Array.isArray(t) && (typeof t.en === 'string' || Array.isArray(t.en));
  for (const [key, t] of Object.entries(node)) {
    if (SKIP.has(key)) continue;
    if (isText(t)) yield { where, key, text: t };
    else yield* languageFields(t, `${where}.${key}`);
  }
}
/* Only what a question says to the student. */
export function* questionFields(node) {
  for (const f of languageFields(node)) if (TEXT.includes(f.key)) yield f;
}

function main() {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const LANGS = process.argv.slice(2).filter((a) => /^[a-z]{2}$/.test(a));
  const langs = LANGS.length ? LANGS : ['pt', 'fr', 'sw'];
  const DIRS = ['units-public', 'textbooks', 'readings', 'finals'];
  const rows = [];
  for (const d of DIRS) {
    const dir = path.join(ROOT, 'src/content', d);
    if (!fs.existsSync(dir)) continue;
    for (const f of jsonFiles(dir)) for (const { where, key, text } of questionFields(JSON.parse(fs.readFileSync(f, 'utf8'))))
      for (const lang of langs) if (!present(text[lang], text.en))
        rows.push(`${path.relative(ROOT, f)}\t${where}.${key}\t${lang}\t${String(text.en).slice(0, 120)}`);
  }
  console.log(rows.join('\n'));
  console.error(`${rows.length} question field(s) missing ${langs.join(', ')}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
