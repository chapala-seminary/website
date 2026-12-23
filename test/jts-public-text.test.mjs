/* Until the JTS agreement is signed, no page the live site sends may carry JTS
 * wording where a search engine or AI crawler reads it (21 Dec 2026: the front
 * page was indexed with it although visitors never saw it). The Worker removes
 * JTS_SELECTORS from every page; this applies the same selectors to every built
 * page and fails if any wording is left outside the page's own scripts. The
 * data written for search engines (application/ld+json) is a script too, but
 * one they read, so it is checked; so is every text, XML, JSON and feed file.
 * The build itself must still carry the program, for the test site. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'node-html-parser';
import { JTS_SELECTORS, jtsPageRedirect } from '../worker/jts-gate.js';

const WORDING = /\bJTS\b|Jamaica Theological|Seminario Teol[oó]gico de Jamaica/;
assert.equal(jtsPageRedirect('/CTSJTSCertificate.html'), '/index.html');
assert.equal(jtsPageRedirect('/es/CTSJTSCertificate.html'), '/es/index.html');
assert.equal(jtsPageRedirect('/CTSMDivCertificate.html'), null);

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
// Files a search engine or AI assistant reads as they are: llms.txt, robots.txt, sitemap, feeds, data.
const DATA_FILE = /\.(?:txt|xml|json|jsonld|webmanifest|rss|atom|md|csv)$/i;
const LD = 'script[type="application/ld+json"]';
let pages = 0, held = 0, files = 0, markedPrograms = 0;
const left = [];
for (const file of walk('dist')) {
  const url = '/' + path.relative('dist', file);
  if (DATA_FILE.test(file)) {
    files++;
    const text = fs.readFileSync(file, 'utf8');
    if (WORDING.test(text) || text.includes('CTSJTSCertificate')) left.push(url);
    continue;
  }
  if (!file.endsWith('.html')) continue;
  pages++;
  if (jtsPageRedirect(url)) { held++; continue; }
  const html = fs.readFileSync(file, 'utf8');
  if (!WORDING.test(html)) continue;
  const root = parse(html, { comment: true });
  if (/\/CTSBeforeYouBegin\.html$/.test(url)) markedPrograms += root.querySelectorAll(`${LD}[data-jts]`).length;
  for (const sel of JTS_SELECTORS) for (const el of root.querySelectorAll(sel)) el.remove();
  for (const el of root.querySelectorAll(LD)) if (WORDING.test(el.innerHTML)) left.push(`${url}: search-engine data ${el.innerHTML.slice(0, 160)}`);
  for (const el of root.querySelectorAll('script, style')) el.remove();
  const rest = root.toString(), at = rest.search(WORDING);
  if (at >= 0) left.push(`${url}: ${rest.slice(Math.max(0, at - 60), at + 60).replace(/\s+/g, ' ')}`);
}
assert.deepEqual(left.slice(0, 20), [], `${left.length} page(s) would still send JTS wording`);
assert.ok(pages > 1000 && held >= 1 && files >= 4);
// The test site shows the program (JTS reviews it there): English, Spanish and French pages list it, marked.
assert.equal(markedPrograms, 3, 'CTSBeforeYouBegin lists the JTS program for the test site, marked data-jts');
console.log(`PASS: no JTS wording left in ${pages} built pages, their search-engine data and ${files} text and data files; ${held} award page(s) answer with the front page.`);
