/* The sitemap, generated from what the build actually produces.
 *
 * The hand-maintained one had drifted badly: CTSPentecostal -- a complete
 * twelve-unit course linked from the front page -- was absent entirely, along
 * with twelve certificate pages and every reading room. None of that is
 * visible by looking at the site, which is exactly why it went unnoticed.
 *
 * Policy, decided deliberately rather than inferred from the old file:
 *
 *   in   every course unit, every course landing, every reading room, and
 *        the standalone pages a student would search for
 *   out  certificate-generation pages (they can show a student's name),
 *        the 205 reading digests, and the utility pages in EXCLUDE below
 *
 * No <lastmod>. A git checkout gives every file the same mtime, so any date
 * here would be the build date dressed up as a content date. An absent
 * lastmod is honest; a wrong one spends credibility for nothing.
 */
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import fs from 'node:fs';
import rooms from '../data/rooms.json';
import { landingFile } from '../lib/seo';

const SITE = 'https://chapalaseminary.org';

/** Pages that exist but are not for search engines, and why. */
const EXCLUDE = new Set([
  'cts-confirm-email.html', // private email-confirmation utility
  'cts-backup.html',            // a student's own save/restore utility
  'CTS_ARCHIVE_INDEX.html',     // internal index of every file in the site
  'START_HERE.html',            // internal note, not student-facing
  'Romans_Digest_01_Haldane_EN.html',                 // a reading digest under an older name
  '404.html',                                         // the miss page; not a document to index
]);

/** Standalone pages worth indexing, with the weight each carries. */
const STANDALONE: Record<string, number> = {
  'CTSAbout.html': 0.7,
  'FreeOnlineSeminary.html': 0.8, // bilingual guide for prospective students
  'FreeTheologyCoursesWithCertificate.html': 0.8, // for searches for free courses with a certificate
  'CTSBeforeYouBegin.html': 0.7,
  'CTSCatalog.html': 0.7,
  'CTSResources.html': 0.7,
  'CTSCounseling.html': 0.8,              // a course that is one page, not units
  'CTS_Narrative_Preaching.html': 0.8,    // likewise
  'CTS_WiseSpeak_Preaching.html': 0.8,    // likewise — and a foundation course
  /* Indexed deliberately, and low. A student who wants their record deleted
     will search for it rather than hunt through a footer, so this is one of
     the few utility pages that has to be findable from outside the site. */
  'CTSPrivacy.html': 0.3,
};

const isDigest = (f: string) => /_digest\.html$/i.test(f) || /_Digest_/i.test(f);
const isCertificate = (f: string) => /Certificate\.html$/i.test(f);
const isEthicsUnit = (f: string) => /^ethics_unit\d+\.html$/i.test(f);

export const GET: APIRoute = async () => {
  const urls = new Map<string, number>();
  const add = (path: string, priority: number) => urls.set(path, priority);

  add('', 1.0);                                        // the front page
  // The Study Library (src/pages/CTSStudyLibrary.astro, issue #186): the
  // textbook and reading directories that used to be on the front page.
  add('CTSStudyLibrary.html', 0.8);

  // A course offered on one track only (its card says which) is left out, with its tests and room.
  const cards = await getCollection('courses');
  const unlisted = new Set(cards.filter((c) => c.data.track).map((c) => c.data.code));

  // Generated course units, straight from the collection that builds them.
  for (const entry of await getCollection('units'))
    if (!unlisted.has(entry.data.pagePrefix)) add(`${entry.data.pagePrefix}Unit${entry.data.unit}.html`, 0.8);
  // One overview page per course. The first unit keeps its old URL.
  for (const entry of cards)
    if (!entry.data.track) add(landingFile(entry.data.entry), 0.9);
  // The Master's textbooks and their tests, generated from the same collection
  // that builds them (src/pages/[textbook].astro, [test].astro).
  for (const entry of await getCollection('textbooks')) {
    if (unlisted.has(entry.data.course)) continue;
    add(`${entry.data.page}.html`, 0.7);
    add(`${entry.data.page}Test.html`, 0.5);
  }
  // The required-reading tests (src/pages/[readingtest].astro); the readings
  // themselves are static pages, classified below.
  for (const entry of await getCollection('readings')) if (!unlisted.has(entry.data.course)) add(`${entry.data.page}Test.html`, 0.5);

  // The reading rooms, the World Religions required readings and the honors
  // page (src/pages/[room].astro), from the data that builds them.
  for (const [page, room] of Object.entries(rooms.rooms as Record<string, { kind: string; course?: string }>))
    if (!unlisted.has(room.course ?? '')) add(`${page}.html`, room.kind === 'honors' ? 0.7 : 0.6);

  // Everything else is a static page; classify by what it is.
  for (const f of fs.readdirSync('public').filter((f) => f.endsWith('.html'))) {
    if (EXCLUDE.has(f) || isDigest(f)) continue;
    if (f in STANDALONE) add(f, STANDALONE[f]);
    else if (isEthicsUnit(f)) add(f, 0.8);
    else if (isCertificate(f)) continue; // student documents — noindex, not listed
    // anything unrecognised is left out on purpose: a new kind of page should
    // be classified here deliberately, not swept in by a catch-all
  }

  const loc = (path: string, lang: 'en' | 'es' | 'fr') =>
    `${SITE}/${lang === 'en' ? '' : lang + '/'}${path}`;
  const body =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n` +
    [...urls.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, p]) => {
        const page = path || 'index.html';
        const fr = page === 'index.html'
          ? `\n    <xhtml:link rel="alternate" hreflang="fr" href="${loc(page, 'fr')}"/>`
          : '';
        return `  <url>\n    <loc>${SITE}/${path}</loc>\n    <priority>${p.toFixed(1)}</priority>\n    <xhtml:link rel="alternate" hreflang="en" href="${loc(page, 'en')}"/>\n    <xhtml:link rel="alternate" hreflang="es" href="${loc(page, 'es')}"/>${fr}\n    <xhtml:link rel="alternate" hreflang="x-default" href="${loc(page, 'en')}"/>\n  </url>`;
      })
      .join('\n') +
    `\n</urlset>\n`;

  return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
};
