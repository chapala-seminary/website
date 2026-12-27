#!/usr/bin/env node
/* Links from the site to OTHER sites, checked weekly with Lychee
 * (.github/workflows/external-links.yml). Links inside the site are checked by
 * verify-internal-links.mjs on every change; this covers the rest: readings on
 * Archive.org or CCEL, textbooks, partner videos.
 *
 *   node tools/list-external-links.mjs list <out-dir>
 *       writes links.txt (one address a line) and where.json (address -> files)
 *   node tools/list-external-links.mjs report <out-dir> <lychee.json>
 *       writes report.md and exits 1 when a link is really dead
 *
 * Many libraries refuse automatic visitors (403, 429, a timeout) while the
 * page opens normally for a student. Those are counted, not called dead.
 */
import fs from 'node:fs';
import path from 'node:path';

const [mode, out, resultFile] = process.argv.slice(2);
const ROOTS = ['src', 'public'];
const TEXT = /\.(?:html|json|astro|ts|md)$/;
const OWN = /(?:^|\.)chapalaseminary\.org$|\.workers\.dev$|^localhost$|^127\.|(?:^|\.)example\.(?:com|org)$/;
// Names, not pages: XML/JSON-LD vocabularies and addresses that only exist to be prefixed.
const NOT_A_PAGE = /^https?:\/\/(?:www\.w3\.org\/(?:1999|2000)|(?:www\.)?schema\.org|www\.sitemaps\.org\/schemas|fonts\.(?:googleapis|gstatic)\.com\/?$)/;

// Ready-made searches at a library or Google: they always answer, and asking hundreds of them gets the checker blocked.
const SEARCH = /^https?:\/\/(?:archive\.org\/(?:advancedsearch|search)|(?:www\.)?google\.com\/search|www\.gutenberg\.org\/ebooks\/search|search\.worldcat\.org)/;

export function linksIn(text) {
  const plain = text.replace(/\\(["'/])/g, '$1').replace(/\\u0026/gi, '&');
  const found = new Set();
  for (const m of plain.matchAll(/(["'])(https?:\/\/[^"'<>\s\\`]+)\1/g)) {
    const raw = m[2].replace(/&amp;/g, '&');
    if (/[{}$]/.test(raw)) continue;
    let u;
    try { u = new URL(raw); } catch { continue; }
    if (OWN.test(u.hostname) || NOT_A_PAGE.test(raw) || SEARCH.test(raw)) continue;
    u.hash = '';
    found.add(u.href);
  }
  return found;
}

function list() {
  const where = {};
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (TEXT.test(e.name)) for (const u of linksIn(fs.readFileSync(p, 'utf8'))) (where[u] ??= []).push(p);
    }
  };
  ROOTS.forEach(walk);
  const urls = Object.keys(where).sort();
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'links.txt'), urls.join('\n') + '\n');
  fs.writeFileSync(path.join(out, 'where.json'), JSON.stringify(where));
  console.log(`${urls.length} outside links listed`);
}

export function isDead(status) {
  if (status.code) return status.code === 404 || status.code === 410;
  return /dns|resolve|lookup address|name or service/i.test(`${status.text} ${status.details ?? ''}`);
}

function report() {
  const where = JSON.parse(fs.readFileSync(path.join(out, 'where.json'), 'utf8'));
  const r = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
  if (!r.total) { console.error('Lychee checked nothing; not a clean result.'); process.exit(2); }
  const seen = new Map();
  for (const map of [r.error_map, r.timeout_map]) for (const items of Object.values(map ?? {})) for (const i of items) seen.set(i.url, i.status ?? {});
  const dead = [], unsure = [];
  for (const [url, s] of seen) (isDead(s) ? dead : unsure).push({ url, why: s.code ? `HTTP ${s.code}` : s.text ?? 'no answer', files: where[url] ?? [] });
  dead.sort((a, b) => b.files.length - a.files.length);
  const line = (d) => `- ${d.url} (${d.why}): ${d.files.slice(0, 3).map((f) => `\`${f}\``).join(', ')}${d.files.length > 3 ? ` and ${d.files.length - 3} more` : ''}`;
  const md = [
    `${r.total} outside links checked: **${dead.length} dead**, ${unsure.length} could not be confirmed (the other site refused an automatic visitor or was slow; usually fine for a student).`,
    '', ...(dead.length ? ['### Dead links', ...dead.map(line)] : []),
    '', ...(unsure.length ? ['<details><summary>Could not be confirmed</summary>', '', ...unsure.map(line), '', '</details>'] : []),
  ].join('\n');
  // GitHub refuses an issue body over 65,536 characters.
  fs.writeFileSync(path.join(out, 'report.md'), md.length > 60000 ? md.slice(0, 60000) + '\n\n(cut short; the full list is in the run)' : md);
  console.log(md);
  process.exitCode = dead.length ? 1 : 0;
}

if (mode === 'list' && out) list();
else if (mode === 'report' && resultFile) report();
else if (mode) { console.error('usage: list <out-dir> | report <out-dir> <lychee.json>'); process.exit(2); }
