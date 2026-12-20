// Every public course text that has English also has Portuguese, French and
// Swahili (sprint #631 items 6 and 7).
// Lessons, public unit pages, textbooks, reading tests, papers, finals and
// course pages: a new English field with none of these beside it fails here, so
// those students never meet an English sentence in the middle of a course.
// Not checked: file paths/hashes (`files`), the legacy en/es `unitTitles` list,
// and test questions. A question's prompt may only gain a language together
// with its answer keys, which live in the private assessment-keys repo; the
// build (src/content.config.ts completeQuestionLanguages) enforces that pairing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIRS = ['lessons', 'units-public', 'textbooks', 'readings', 'papers', 'finals', 'courses'];
const SKIP_KEYS = new Set(['files', 'unitTitles']);
// Question text: translated only together with its private keys (see above).
const QUESTION_KEYS = new Set(['stem', 'prompt', 'options', 'why', 'answer', 'accept', 'keywords', 'model']);

function* jsonFiles(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* jsonFiles(p);
    else if (e.name.endsWith('.json')) yield p;
  }
}

const has = (v) => (typeof v === 'string' ? v.trim() : Array.isArray(v) && v.length);

function missing(node, where, out, lang) {
  if (Array.isArray(node)) { node.forEach((v, i) => missing(v, `${where}[${i}]`, out, lang)); return; }
  if (!node || typeof node !== 'object') return;
  const en = node.en;
  if ((typeof en === 'string' && en.trim()) || (Array.isArray(en) && en.length)) {
    if (!has(node[lang])) out.push(where);
  }
  for (const [k, v] of Object.entries(node)) if (!SKIP_KEYS.has(k) && !QUESTION_KEYS.has(k)) missing(v, `${where}.${k}`, out, lang);
}

const files = DIRS.map((d) => path.join(ROOT, 'src/content', d)).filter((d) => fs.existsSync(d))
  .flatMap((d) => [...jsonFiles(d)]).map((f) => [path.relative(ROOT, f), JSON.parse(fs.readFileSync(f, 'utf8'))]);

for (const [lang, name] of [['pt', 'Portuguese'], ['fr', 'French'], ['sw', 'Swahili']]) {
  test(`every public English course field has ${name}`, () => {
    const gaps = [];
    for (const [rel, json] of files) {
      // A pinned reading page (keyRevision) changes only through a new release in
      // assessment-keys; the release tests prove it byte-for-byte. The Baptist and
      // Pentecostal 2-5 titles await such a release.
      if (json.keyRevision && rel.includes('/readings/')) continue;
      missing(json, rel, gaps, lang);
    }
    assert.deepEqual(gaps, [], `English with no ${name}:\n  ${gaps.slice(0, 40).join('\n  ')}`);
  });
}
