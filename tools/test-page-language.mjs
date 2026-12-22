/* Is a test page in the reader's language?
 *
 * A textbook test, reading test, review exam, ministry paper or oral exam is
 * interface text (marked data-cts-chrome) and questions its script writes, so
 * the page builder found no "content" on it and told a Spanish reader that the
 * page was not in Spanish (beta check, 22 Dec 2026). The questions decide:
 *
 *   'all' | 'some' | 'none'   of them have the language
 *   null                      not such a page, or one judged elsewhere: papers
 *                             and review exams in the dictionary languages
 *                             (tools/language-pages.mjs, paperTranslated)
 */
import fs from 'node:fs';
import { LAYOUT_LANGUAGES, SITE_LANGUAGES } from '../src/lib/languages.mjs';

const DIRS = { test: 'textbooks', 'reading-test': 'readings', final: 'finals', paper: 'papers' };
const cache = new Map();
/* The texts a student must read, each as { en, es, ... }. */
function questions(kind, slug) {
  const file = `src/content/${DIRS[kind]}/${slug}.json`;
  if (!cache.has(file)) {
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    cache.set(file, kind === 'final' ? [...d.fill, ...d.sa].map((q) => q.prompt)
      : kind === 'paper' ? [...d.topics, ...d.criteria.flatMap((c) => [c.name, c.look])]
      : d.test.questions.map((q) => q.prompt));
  }
  return cache.get(file);
}
export function coverage(texts, lang) {
  const n = texts.filter((t) => t?.[lang]).length;
  return n === 0 ? 'none' : n === texts.length ? 'all' : 'some';
}
export function testPageLanguage(root, lang) {
  const body = root.querySelector('body');
  // public/assets/js/cts-oral.js writes the whole page, in every language of the site.
  if (body?.hasAttribute('data-oral-exam')) return SITE_LANGUAGES.includes(lang) ? 'all' : 'none';
  const kind = body?.getAttribute('data-textbook-page'), slug = body?.getAttribute('data-textbook');
  if (!DIRS[kind] || !slug) return null;
  if ((kind === 'final' || kind === 'paper') && !LAYOUT_LANGUAGES.includes(lang)) return null;
  return coverage(questions(kind, slug), lang);
}
