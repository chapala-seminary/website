/* Every page a search engine may index has its own title and a real
 * description (Bing Webmaster Tools, Dec 2026, issue #631):
 *
 *   - no two indexable pages share a <title>, in any language;
 *   - every indexable page has a meta description of 110–160 characters;
 *   - pages that show a student's name (certificate scripts) are noindex;
 *   - the sitemap lists no noindex page.
 *
 *   node tools/verify-seo-meta.mjs        (checks ./dist)
 *
 * Runs in the "SEO and Lighthouse" workflow and in test/run-tests.sh.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'node-html-parser';

// Always the build folder of this checkout: no path is taken from the command line.
const DIST = 'dist';
const MIN = 110;
const MAX = 160;
const STUDENT_NAME_SCRIPTS = /<script[^>]+src="[^"]*(?:cts-certify|cts-completion|cts-genesis-completion|cts-cert-pdf)/i;

// Pages test/run-tests.sh copies into dist for its own checks and removes
// again; they are never deployed.
const SUITE_ONLY = new Set(['synctest.html', 'syncdown.html', '_reference-index.html']);

const files = [];
(function walk(folder, rel) {
  for (const name of fs.readdirSync(folder)) {
    const full = path.join(folder, name);
    const r = rel ? `${rel}/${name}` : name;
    if (fs.statSync(full).isDirectory()) { if (name !== 'admin' && !name.startsWith('_')) walk(full, r); }
    else if (name.endsWith('.html') && !SUITE_ONLY.has(r)) files.push(r);
  }
})(DIST, '');

const fails = [];
const titles = new Map();
const closed = new Set();
let indexable = 0;
for (const rel of files) {
  const html = fs.readFileSync(path.join(DIST, rel), 'utf8');
  if (!/<\/head>/i.test(html)) continue;
  const head = parse(html.slice(0, html.search(/<\/head>/i) + 7));
  const robots = head.querySelector('meta[name="robots"]')?.getAttribute('content') || '';
  if (/noindex/i.test(robots)) { closed.add(rel); continue; }
  if (STUDENT_NAME_SCRIPTS.test(html)) { fails.push(`${rel}: shows a student's name but is not noindex`); continue; }
  indexable++;
  const title = (head.querySelector('title')?.text || '').replace(/\s+/g, ' ').trim();
  if (!title) fails.push(`${rel}: no <title>`);
  else titles.set(title, [...(titles.get(title) || []), rel]);
  const desc = (head.querySelector('meta[name="description"]')?.getAttribute('content') || '').trim();
  if (desc.length < MIN || desc.length > MAX)
    fails.push(`${rel}: description is ${desc.length} characters (want ${MIN}–${MAX}): "${desc.slice(0, 70)}"`);
}
for (const [title, rels] of titles)
  if (rels.length > 1) fails.push(`${rels.length} pages share the title "${title}": ${rels.slice(0, 6).join(', ')}`);

const sitemap = fs.existsSync(path.join(DIST, 'sitemap.xml')) ? fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8') : '';
for (const m of sitemap.matchAll(/<loc>https:\/\/chapalaseminary\.org\/([^<]*)<\/loc>/g)) {
  const rel = m[1] === '' ? 'index.html' : m[1];
  if (closed.has(rel)) fails.push(`sitemap lists ${rel}, which is noindex`);
}

console.log(`${indexable} indexable pages checked for unique titles and ${MIN}–${MAX} character descriptions; ${closed.size} noindex`);
if (!fails.length) console.log('PASS — titles unique, descriptions full, no noindex page in the sitemap.');
else {
  console.log(`FAIL — ${fails.length}:`);
  fails.slice(0, 80).forEach((f) => console.log('  ' + f));
  if (fails.length > 80) console.log(`  … and ${fails.length - 80} more`);
  process.exitCode = 1;
}
