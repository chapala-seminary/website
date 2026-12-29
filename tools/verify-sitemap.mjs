// The sitemap is generated now (src/pages/sitemap.xml.ts). This checks it
// against the build, in both directions.
//
// It used to only report, because the inclusion policy was unwritten and a
// tool guessing at one would have quietly enforced a guess. The policy is now
// written down in the generator, so this can hold it to it:
//
//   every course unit, course landing and reading room in the build is listed
//   no certificate or reading digest is listed, and no page the generator excludes
//   every listed URL is a page the build actually produces
//
// The last one is what a hand-maintained sitemap gets wrong first, and the
// first is how a whole twelve-unit course (CTSPentecostal) stayed invisible to
// search engines while sitting on the front page.
//
//   node tools/verify-sitemap.mjs [dist]

import fs from 'fs';
import path from 'path';
import { isJtsCoursePage } from '../worker/jts-gate.js';

const DIST = process.argv[2] || 'dist';
const MAP = path.join(DIST, 'sitemap.xml');
if (!fs.existsSync(MAP)) { console.error(`no sitemap at ${MAP} — build first`); process.exit(2); }

// kept in step with src/pages/sitemap.xml.ts
const EXCLUDE = new Set([
  'cts-confirm-email.html', // private email-confirmation utility
  'cts-backup.html', 'CTS_ARCHIVE_INDEX.html', 'START_HERE.html',
  'Romans_Digest_01_Haldane_EN.html',
  '404.html',
]);
const isDigest = (f) => /_digest\.html$/i.test(f) || /_Digest_/i.test(f);
const isUnit = (f) => /Unit\d+\.html$/i.test(f) || /^ethics_unit\d+\.html$/i.test(f);
const isCertificate = (f) => /Certificate\.html$/i.test(f);
/* A course offered on one track only is left out on purpose (src/content.config.ts `track`; its pages: worker/jts-gate.js). */
const onTrack = (f) => isJtsCoursePage('/' + f);
const isLanding = (f) => /Course\.html$/i.test(f);
const isReadingRoom = (f) => /Readings\.html$/i.test(f);
const isTextbook = (f) => /^CTSTextbook[A-Za-z0-9]+(Test)?\.html$/.test(f);

const xml = fs.readFileSync(MAP, 'utf8');
const listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((m) => m[1].replace(/^https?:\/\/[^/]+\//, '') || 'index.html');
const listedSet = new Set(listed);
/* A noindex page (a working draft, for example) must not be listed, so it is
   not "missing" either (issue #631). */
const noindex = (f) => /<meta name="robots" content="[^"]*noindex/i.test(fs.readFileSync(path.join(DIST, f), 'utf8'));
const built = ['', 'es/'].flatMap(prefix => fs.readdirSync(path.join(DIST,prefix)).filter(f => f.endsWith('.html')).map(f=>prefix+f))
  .filter((f) => !noindex(f) && !onTrack(f));
const basename = p => p.split('/').pop();

const fails = [];
const report = (label, items) => {
  if (items.length) fails.push(`${label} (${items.length}):\n      ` + items.sort().slice(0, 12).join('\n      ') +
    (items.length > 12 ? `\n      … and ${items.length - 12} more` : ''));
};

report('listed but the build does not produce them', listed.filter((p) => !fs.existsSync(path.join(DIST, p))));
report('course units missing from the sitemap', built.filter((f) => isUnit(f) && !listedSet.has(f)));
report('course landings missing from the sitemap', built.filter((f) => isLanding(f) && !listedSet.has(f)));
report('certificates listed that should not be', listed.filter((p) => isCertificate(basename(p))));
report('reading rooms missing from the sitemap', built.filter((f) => isReadingRoom(f) && !listedSet.has(f)));
report('textbook pages missing from the sitemap', built.filter((f) => isTextbook(basename(f)) && !listedSet.has(f)));
report('reading digests that should not be listed', listed.filter(isDigest));
report('pages of a one-track course that should not be listed', listed.filter(onTrack));
report('excluded pages that should not be listed', listed.filter((p) => EXCLUDE.has(basename(p))));
/* The editing interface is not content. It is also the one page on the site
   where being found by a search engine is actively unhelpful. */
report('the editing interface should not be listed', listed.filter((p) => p.startsWith('admin/')));
if (fs.existsSync(path.join(DIST, 'admin/index.html'))
    && !/^\s*Disallow:\s*\/admin\//m.test(fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8')))
  fails.push('robots.txt does not disallow /admin/, and the editing interface is published');

// a sitemap of nothing would satisfy every "must not" rule above
if (listed.length < 500) fails.push(`only ${listed.length} URLs — the site has ${built.length} pages, so something is wrong`);

const count = (fn) => built.filter(fn).length;
console.log(`${listed.length} URLs listed; the build has ${built.length} pages`);
console.log(`  units ${count(isUnit)}  landings ${count(isLanding)}  certificates ${count(isCertificate)} (kept out of the sitemap)  reading rooms ${count(isReadingRoom)}  textbook pages ${count(isTextbook)}` +
            `  digests ${count(isDigest)} (excluded on purpose)`);

if (!fails.length) console.log('PASS — the sitemap matches the build and the stated policy.');
else { console.log(`FAIL — ${fails.length}:`); fails.forEach((f) => console.log('  ' + f)); process.exitCode = 1; }
