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
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LANGS = process.argv.slice(2).filter((a) => /^[a-z]{2}$/.test(a));
const langs = LANGS.length ? LANGS : ['pt', 'fr', 'sw'];
const DIRS = ['units-public', 'textbooks', 'readings', 'finals'];
const TEXT = ['stem', 'prompt', 'options'];

function* jsonFiles(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* jsonFiles(p);
    else if (e.name.endsWith('.json')) yield p;
  }
}

const rows = [];
function walk(node, where, file) {
  if (Array.isArray(node)) { node.forEach((v, i) => walk(v, `${where}[${i}]`, file)); return; }
  if (!node || typeof node !== 'object') return;
  for (const key of TEXT) {
    const t = node[key];
    if (!t || typeof t !== 'object' || Array.isArray(t) || t.en == null) continue;
    for (const lang of langs) if (t[lang] == null || t[lang] === '')
      rows.push(`${file}\t${where}.${key}\t${lang}\t${String(t.en).slice(0, 120)}`);
  }
  for (const [k, v] of Object.entries(node)) if (!TEXT.includes(k)) walk(v, `${where}.${k}`, file);
}

for (const d of DIRS) {
  const dir = path.join(ROOT, 'src/content', d);
  if (fs.existsSync(dir)) for (const f of jsonFiles(dir)) walk(JSON.parse(fs.readFileSync(f, 'utf8')), '', path.relative(ROOT, f));
}
console.log(rows.join('\n'));
console.error(`${rows.length} question field(s) missing ${langs.join(', ')}`);
