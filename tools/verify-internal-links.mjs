#!/usr/bin/env node
/* Broken internal links in the built site.
 *
 *   node tools/verify-internal-links.mjs [dist]
 *
 * Reads every .html page in dist/ and checks each link and file it points to
 * on this site (href= and src= that start with "/" or are relative). A link is
 * fine when dist/ holds that file, that path + ".html", or that folder's
 * index.html. Outside sites, mailto:, tel:, javascript: and "#..." links are
 * not checked, and neither are /api/ addresses (the Worker answers those, not
 * a file). Prints each broken link with the pages that use it and exits 1 if
 * there is any. Asked for by Dr. Cook, 17 Dec 2026 (issue #626).
 */
import fs from 'node:fs';
import path from 'node:path';

const DIST = path.resolve(process.argv[2] || 'dist');
if (!fs.existsSync(DIST)) { console.error(`verify-internal-links: no ${DIST}; run npm run build first`); process.exit(2); }

const pages = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.html')) pages.push(p);
  }
})(DIST);

const SKIP = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\{|\$)/i; // http:, mailto:, //cdn, #frag, template text
const exists = new Map();
function found(rel) {
  if (exists.has(rel)) return exists.get(rel);
  const abs = path.join(DIST, rel);
  const ok = [abs, abs + '.html', path.join(abs, 'index.html')].some((f) => fs.existsSync(f) && fs.statSync(f).isFile());
  exists.set(rel, ok);
  return ok;
}

const attr = /\s(?:href|src)\s*=\s*"([^"]*)"/gi;
const broken = new Map(); // target -> Set of pages
let checked = 0;
for (const page of pages) {
  const html = fs.readFileSync(page, 'utf8').replace(/<script\b[\s\S]*?<\/script>/gi, '');
  const from = path.dirname(path.relative(DIST, page));
  for (const m of html.matchAll(attr)) {
    let url = m[1].trim();
    if (!url || SKIP.test(url)) continue;
    url = url.split('#')[0].split('?')[0];
    if (!url) continue;
    let rel;
    try { rel = decodeURIComponent(url.startsWith('/') ? url.slice(1) : path.posix.join(from, url)); } catch { rel = url; }
    rel = path.posix.normalize(rel).replace(/^(\.\.\/)+/, '');
    if (rel === '' || rel === '.' || rel.startsWith('api/')) continue;
    checked++;
    if (!found(rel)) {
      if (!broken.has(rel)) broken.set(rel, new Set());
      broken.get(rel).add(path.relative(DIST, page));
    }
  }
}

console.log(`verify-internal-links: ${pages.length} pages, ${checked} internal links checked.`);
if (!broken.size) { console.log('No broken internal links.'); process.exit(0); }
console.log(`${broken.size} missing target(s):`);
for (const [target, from] of [...broken].sort(([a], [b]) => a.localeCompare(b))) {
  const list = [...from].sort((a, b) => a.localeCompare(b));
  console.log(`  /${target}  <- ${list.slice(0, 5).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''}`);
}
process.exit(1);
