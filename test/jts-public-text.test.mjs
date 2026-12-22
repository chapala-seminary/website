/* Until the JTS agreement is signed, no page the live site sends may carry JTS
 * wording where a search engine or AI crawler reads it (21 Dec 2026: the front
 * page was indexed with it although visitors never saw it). The Worker removes
 * JTS_SELECTORS from every page; this applies the same selectors to every built
 * page and fails if any wording is left outside scripts. */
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
let pages = 0, held = 0;
const left = [];
for (const file of walk('dist')) {
  const url = '/' + path.relative('dist', file);
  if (/\.(?:txt|xml)$/.test(file)) { if (WORDING.test(fs.readFileSync(file, 'utf8'))) left.push(url); continue; }
  if (!file.endsWith('.html')) continue;
  pages++;
  if (jtsPageRedirect(url)) { held++; continue; }
  const html = fs.readFileSync(file, 'utf8');
  if (!WORDING.test(html)) continue;
  const root = parse(html, { comment: true });
  for (const sel of [...JTS_SELECTORS, 'script', 'style']) for (const el of root.querySelectorAll(sel)) el.remove();
  const rest = root.toString(), at = rest.search(WORDING);
  if (at >= 0) left.push(`${url}: ${rest.slice(Math.max(0, at - 60), at + 60).replace(/\s+/g, ' ')}`);
}
assert.deepEqual(left.slice(0, 20), [], `${left.length} page(s) would still send JTS wording`);
assert.ok(pages > 1000 && held >= 1);
console.log(`PASS: no JTS wording left in ${pages} built pages; ${held} award page(s) answer with the front page.`);
