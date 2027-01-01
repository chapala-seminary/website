/* After language pages exist, give each one a title, description, cards and
 * JSON-LD in that page's language. Certificate titles stay as they are
 * (cts-certify.js reads document.title). Private pages get noindex.
 *
 *   tools/inject-seo.mjs runs from astro.config.mjs on astro:build:done.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'node-html-parser';
import {
  PAGE_META, courseLandingMeta, unitMeta, organizationJsonLd, websiteJsonLd,
  programsJsonLd, facultyJsonLd, breadcrumbJsonLd, localeUrl, SITE, SITE_NAME,
  isPrivatePage, landingFile, HOME_DESCRIPTION_MORE, fullDescription, describe, LANGUAGE_LABEL, VERSION_WORD, DESCRIPTION_MIN, DESCRIPTION_MAX, clip, fitTitle,
} from '../src/lib/seo.ts';

const LANGUAGES = ['en', 'es', 'fr'];

function loadJsonDir(dir) {
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}

const courses = loadJsonDir('src/content/courses');
const byPrefix = new Map(courses.map((c) => [c.entry.replace(/Unit\d+\.html$/, '').replace(/\.html$/i, ''), c]));
const landingOf = new Map(courses.map((c) => [landingFile(c.entry), c]));

function unitInfo(file) {
  const m = /^(ethics)_unit0*(\d+)\.html$/i.exec(file) || /^(.*)Unit(\d+)\.html$/i.exec(file);
  if (!m) return null;
  const prefix = m[1] === 'ethics' ? 'ethics_unit01' : m[1];
  const course = byPrefix.get(prefix);
  if (!course) return null;
  return { course, unit: Number(m[2]), landing: landingFile(course.entry) };
}

function metaFor(file, lang, root) {
  if (PAGE_META[file]) return PAGE_META[file][lang];
  const course = landingOf.get(file);
  if (course) return courseLandingMeta(course.title, course.description, lang);
  const unit = unitInfo(file);
  if (unit) {
    const title = unit.course.title[lang] || unit.course.title.en;
    return unitMeta(title, unit.unit, pageHeading(root, lang), lang);
  }
  return null;
}

/* The page's own main heading, in the page's language: the English source
   line printed beside a translation (.cts-source) and the other languages'
   spans are left out, and so is a leading emoji. */
export function pageHeading(root, lang) {
  const h1 = root.querySelector('h1');
  if (!h1) return '';
  const copy = parse(h1.outerHTML);
  for (const el of copy.querySelectorAll('.cts-source')) el.remove();
  const own = copy.querySelectorAll(`.lang-${lang}`).length > 0;
  for (const code of ['en', 'es', 'fr', 'pt', 'sw', 'ta', 'ht', 'id']) {
    if (code === lang || (code === 'en' && !own)) continue;
    for (const el of copy.querySelectorAll(`.lang-${code}`)) el.remove();
  }
  const text = copy.text.replace(/\s+/g, ' ').trim();
  // drop a leading emoji and trailing punctuation, without a backtracking regex
  const chars = [...text];
  let a = 0;
  while (a < chars.length && !/[\p{L}\p{N}]/u.test(chars[a])) a++;
  let b = chars.length;
  while (b > a && !/[\p{L}\p{M}\p{N}).?!»”'’]/u.test(chars[b - 1])) b--;
  return chars.slice(a, b).join('').trim();
}

function setAttr(root, selector, name, value) {
  const el = root.querySelector(selector);
  if (el) el.setAttribute(name, value);
  return el;
}

function ensureMeta(head, attr, key, value) {
  const sel = `meta[${attr}="${key}"]`;
  let el = head.querySelector(sel);
  if (!el) {
    head.insertAdjacentHTML('beforeend', `<meta ${attr}="${key}" content="">`);
    el = head.querySelector(sel);
  }
  el.setAttribute('content', value);
}

/* JTS wording is held off the live site until the agreement is signed: data that
   names it is marked data-jts, and the Worker takes marked elements out where
   the track is closed (worker/jts-gate.js), scripts included. */
const JTS_WORDING = /\bJTS\b|Jamaica Theological/;

function ensureLd(head, type, data) {
  const mark = JTS_WORDING.test(JSON.stringify(data)) ? ' data-jts' : '';
  const name = data.name;
  for (const script of head.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const parsed = JSON.parse(script.innerHTML);
      if (parsed['@type'] === type && (!name || parsed.name === name)) {
        script.set_content(JSON.stringify(data).replace(/</g, '\\u003c'));
        if (mark) script.setAttribute('data-jts', '');
        return;
      }
    } catch { /* leave broken scripts alone */ }
  }
  head.insertAdjacentHTML('beforeend', `<script type="application/ld+json"${mark}>${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`);
}

function applyPage(filePath, file, lang, descriptionOnly) {
  const html = fs.readFileSync(filePath, 'utf8');
  if (!new RegExp('</head>', 'i').test(html)) return false;
  const root = parse(html, { comment: true, parseNoneClosedTags: true });
  const head = root.querySelector('head');
  const title = root.querySelector('title');
  if (!head || !title) return false;
  // Later-language homepages have localized descriptions but retain their
  // existing title, structured data and all other metadata.
  if (descriptionOnly) {
    for (const [attr, name] of [['name', 'description'], ['property', 'og:description'], ['name', 'twitter:description']])
      ensureMeta(head, attr, name, descriptionOnly);
    fs.writeFileSync(filePath, root.toString());
    return true;
  }

  if (isPrivatePage(file) && !head.querySelector('meta[name="robots"]'))
    head.insertAdjacentHTML('beforeend', '<meta name="robots" content="noindex,follow">');

  const meta = metaFor(file, lang, root);
  if (meta && !root.querySelector('script[src*="cts-certify"], script[src*="cts-completion"]')) {
    title.set_content(meta.title.replace(/&/g, '&amp;').replace(/</g, '&lt;'));
    ensureMeta(head, 'name', 'description', meta.description);
    ensureMeta(head, 'property', 'og:title', meta.title);
    ensureMeta(head, 'property', 'og:description', meta.description);
    ensureMeta(head, 'property', 'og:url', localeUrl(file, lang));
    ensureMeta(head, 'property', 'og:image', `${SITE}/cts-share.png`);
    ensureMeta(head, 'property', 'og:image:width', '1200');
    ensureMeta(head, 'property', 'og:image:height', '630');
    ensureMeta(head, 'property', 'og:image:alt', SITE_NAME[lang]);
    ensureMeta(head, 'property', 'og:locale', lang === 'es' ? 'es_MX' : lang === 'fr' ? 'fr_FR' : 'en_US');
    ensureMeta(head, 'name', 'twitter:card', 'summary_large_image');
    ensureMeta(head, 'name', 'twitter:title', meta.title);
    ensureMeta(head, 'name', 'twitter:description', meta.description);
    ensureMeta(head, 'name', 'twitter:image', `${SITE}/cts-share.png`);
    setAttr(root, 'html', 'lang', lang);
  }

  if (file === 'index.html') {
    ensureLd(head, 'EducationalOrganization', organizationJsonLd(lang));
    ensureLd(head, 'WebSite', websiteJsonLd(lang));
  }
  if (file === 'CTSAbout.html') {
    for (const person of facultyJsonLd()) ensureLd(head, 'Person', person);
  }
  if (file === 'CTSBeforeYouBegin.html') {
    for (const program of programsJsonLd(lang)) ensureLd(head, 'EducationalOccupationalProgram', program);
  }
  const unit = unitInfo(file);
  if (unit) {
    const name = unit.course.title[lang] || unit.course.title.en;
    ensureLd(head, 'BreadcrumbList', breadcrumbJsonLd([
      { name: SITE_NAME[lang], url: localeUrl('index.html', lang) },
      { name, url: localeUrl(unit.landing, lang) },
      { name: `${name} · ${lang === 'es' ? 'Unidad' : lang === 'fr' ? 'Unité' : 'Unit'} ${unit.unit}`, url: localeUrl(file, lang) },
    ]));
  }

  for (const img of root.querySelectorAll('img:not([alt])')) {
    img.setAttribute('alt', SITE_NAME[lang]);
  }
  fs.writeFileSync(filePath, root.toString());
  return true;
}

export function injectSeo(dir) {
  let n = 0;
  for (const lang of LANGUAGES) {
    const folder = lang === 'en' ? dir : path.join(dir, lang);
    if (!fs.existsSync(folder)) continue;
    for (const file of fs.readdirSync(folder).filter((f) => f.endsWith('.html'))) {
      if (applyPage(path.join(folder, file), file, lang)) n++;
    }
  }
  for (const [lang, description] of Object.entries(HOME_DESCRIPTION_MORE)) {
    const filePath = path.join(dir, lang, 'index.html');
    if (!fs.existsSync(filePath)) continue;
    if (applyPage(filePath, 'index.html', lang, description)) n++;
  }
  return n;
}

/* ---- Every language, every page (Bing Webmaster Tools, Dec 2026, #631) ----
 *
 * After the per-language work above, one pass over the whole build:
 *   1. pages that show a student's name (they load the certificate scripts)
 *      are noindex in every language, not only en/es/fr;
 *   2. a translated page that still carries the English page's title takes
 *      its own heading, in its own language, when it has one;
 *   3. titles shared by two indexable pages are told apart: a rewritten
 *      exam by its version, a page in another language by that language;
 *   4. an indexable page with no description, or one under DESCRIPTION_MIN
 *      characters, gets one from its own heading and a sentence about the
 *      seminary, in its language;
 *   5. the sitemap stops offering pages that are noindex.
 * Certificate pages keep their titles: cts-certify.js reads document.title.
 * tools/verify-seo-meta.mjs checks the result.
 */
const STUDENT_NAME_SCRIPTS = 'script[src*="cts-certify"], script[src*="cts-completion"], script[src*="cts-genesis-completion"], script[src*="cts-cert-pdf"]';
const STUDENT_NAME_SCRIPT_RE = /<script[^>]+src="[^"]*(?:cts-certify|cts-completion|cts-genesis-completion|cts-cert-pdf)/i;
const ALL_LANGUAGES = ['en', 'es', 'fr', 'pt', 'sw', 'ta', 'ht', 'id'];
const escapeText = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export const isNoindex = (root) => /noindex/i.test(root.querySelector('meta[name="robots"]')?.getAttribute('content') || '');

function htmlFiles(dir) {
  const out = [];
  const walk = (folder, rel) => {
    for (const name of fs.readdirSync(folder)) {
      const full = path.join(folder, name);
      const r = rel ? `${rel}/${name}` : name;
      if (fs.statSync(full).isDirectory()) { if (name !== 'admin' && !name.startsWith('_')) walk(full, r); }
      else if (name.endsWith('.html')) out.push(r);
    }
  };
  walk(dir, '');
  return out;
}

function pageLanguage(rel, root) {
  const top = rel.split('/')[0];
  if (rel.includes('/') && ALL_LANGUAGES.includes(top)) return top;
  const l = (root.querySelector('html')?.getAttribute('lang') || 'en').slice(0, 2).toLowerCase();
  return ALL_LANGUAGES.includes(l) ? l : 'en';
}

const attrEscape = (t) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const metaContent = (html, re) => {
  const tag = re.exec(html)?.[0];
  return tag ? (/content="([^"]*)"/i.exec(tag)?.[1] ?? '') : null;
};
/* A long heading made into a title: shorten the front, keep the ending that
   says what the page is ("…: Optional Review Exam", "… — Unit 3"). */
export function fitHeading(h, max = 70) {
  if (h.length <= max) return h;
  const at = Math.max(h.lastIndexOf(': '), h.lastIndexOf(' — '), h.lastIndexOf(' · '));
  if (at > 20 && h.length - at <= 40) return fitTitle(h.slice(0, at), h.slice(at), max);
  return clip(h, max);
}
/* The course a page belongs to, from its file name (CTSNTPaper.html → CTSNT). */
function courseOfPage(file) {
  const m = /^(.*?)(?:V\d+)?(?:Unit\d+|Course|Readings|ReadingsTest|Final|Masters|Paper|Test)\.html$/.exec(file);
  return m ? byPrefix.get(m[1]) || null : null;
}
const DESC_RE = /<meta\s+name="description"[^>]*>/i;
const ROBOTS_RE = /<meta\s+name="robots"[^>]*>/i;
const decode = (t) => parse(`<p>${t}</p>`).text;

/* Read once, keep only what the decisions need (the build has ~15,000
   pages), then write the few edits back with plain text replacement so
   nothing else in a page is re-serialised. */
export function finishSeo(dir) {
  const pages = [];
  for (const rel of htmlFiles(dir)) {
    const html = fs.readFileSync(path.join(dir, rel), 'utf8');
    if (!/<\/head>/i.test(html)) continue;
    /* Only the <html> tag, the head and the first <h1> are parsed: the full
       build is near the heap limit by now, and whole pages do not fit. */
    const htmlTag = /<html\b[^>]*>/i.exec(html)?.[0] || '<html>';
    const headHtml = html.slice(0, html.search(/<\/head>/i) + 7).replace(/^[\s\S]*?<head\b/i, '<head');
    const h1Html = /<h1\b[\s\S]*?<\/h1>/i.exec(html)?.[0] || '';
    const root = parse(`${htmlTag}${headHtml}<body>${h1Html}</body></html>`, { comment: true, parseNoneClosedTags: true });
    const file = rel.split('/').pop();
    const lang = pageLanguage(rel, root);
    const studentPage = STUDENT_NAME_SCRIPT_RE.test(html);
    const noindexNow = isNoindex(root);
    const closeIt = (studentPage || isPrivatePage(file)) && !noindexNow;
    const titleEl = root.querySelector('title');
    const top = rel.includes('/') ? rel.split('/')[0] : '';
    pages.push({
      rel, file, lang, closeIt,
      section: ALL_LANGUAGES.includes(top) ? top : '',
      fixed: studentPage || !titleEl, // titles of student-name pages are read by their scripts
      indexable: !noindexNow && !closeIt,
      title: titleEl ? titleEl.text.replace(/\s+/g, ' ').trim() : '',
      oldTitle: titleEl ? titleEl.text.replace(/\s+/g, ' ').trim() : '',
      desc: decode(metaContent(html, DESC_RE) ?? '').trim(),
      newDesc: null,
      heading: pageHeading(root, lang),
    });
  }

  const englishOf = new Map(pages.filter((p) => !p.rel.includes('/')).map((p) => [p.file, p]));
  const live = () => pages.filter((p) => p.indexable && !p.fixed);
  /* Retitle a set of pages only where the new title is used by no other
     indexable page and by no other page in the set: a fix must never make a
     new duplicate. */
  const retitle = (changes) => {
    const used = new Map();
    for (const p of live()) used.set(p.title, (used.get(p.title) || 0) + 1);
    const wanted = new Map();
    for (const [, t] of changes) wanted.set(t, (wanted.get(t) || 0) + 1);
    for (const [p, t] of changes) {
      if (t === p.title || wanted.get(t) > 1 || used.get(t)) continue;
      used.set(p.title, used.get(p.title) - 1);
      used.set(t, 1);
      p.title = t;
    }
  };
  const groups = () => {
    const m = new Map();
    for (const p of live()) m.set(p.title, [...(m.get(p.title) || []), p]);
    return [...m.values()].filter((g) => g.length > 1);
  };

  // 2. untranslated titles on translated pages
  retitle(live().flatMap((p) => {
    if (!p.section || p.section === 'en') return [];
    const en = englishOf.get(p.file);
    if (!en || !p.heading || p.heading === en.heading) return [];
    if (p.title !== en.title && !(en.heading && p.title.includes(en.heading))) return [];
    const v = /V(\d+)Final\.html$/.exec(p.file);
    const ending = v ? ` · ${VERSION_WORD[p.lang] || VERSION_WORD.en} ${v[1]}` : '';
    return [[p, ending ? fitTitle(fitHeading(p.heading), ending, 75) : fitHeading(p.heading)]];
  }));

  // 3. titles two indexable pages share: a rewritten exam by its version…
  retitle(groups().flat().flatMap((p) => {
    const v = /V(\d+)Final\.html$/.exec(p.file);
    return v ? [[p, `${p.title} · ${VERSION_WORD[p.lang] || VERSION_WORD.en} ${v[1]}`]] : [];
  }));
  // …a page in another language section by its language…
  retitle(groups().flatMap((g) => new Set(g.map((p) => p.section)).size < 2 ? []
    : g.filter((p) => p.section).map((p) => [p, `${p.title} · ${LANGUAGE_LABEL[p.section]}`])));
  // …and what is still shared, by the page's own heading.
  retitle(groups().flat().filter((p) => p.heading).map((p) => [p, fitHeading(p.heading)]));
  // …or, last, the heading and the course.
  retitle(groups().flat().filter((p) => p.heading).map((p) => {
    const c = courseOfPage(p.file);
    const name = c ? (c.title[p.lang] || c.title.en) : '';
    return [p, name && !p.heading.startsWith(name) ? fitTitle(name, ` · ${p.heading}`, 70) : fitHeading(p.heading)];
  }));

  // 4. descriptions
  for (const p of pages) {
    if (!p.indexable) continue;
    if (p.desc.length > DESCRIPTION_MAX + 5) { p.newDesc = clip(p.desc, DESCRIPTION_MAX); continue; }
    if (p.desc.length >= DESCRIPTION_MIN) continue;
    const bare = p.title.replace(/^CTS\s+/, '');
    let lead = p.heading && bare.includes(p.heading) && bare.length > p.heading.length ? bare : p.heading || bare;
    if (p.desc.length > lead.length) lead = p.desc;
    p.newDesc = describe(lead, p.lang, /Unit\d+\.html$|_unit\d+\.html$/i.test(p.file) ? 'lesson' : 'page');
  }

  let written = 0;
  for (const p of pages) {
    const titleChanged = p.title !== p.oldTitle;
    if (!p.closeIt && !titleChanged && p.newDesc === null) continue;
    const full = path.join(dir, p.rel);
    let html = fs.readFileSync(full, 'utf8');
    const add = [];
    if (p.closeIt) {
      if (ROBOTS_RE.test(html)) html = html.replace(ROBOTS_RE, '<meta name="robots" content="noindex,follow">');
      else add.push('<meta name="robots" content="noindex,follow">');
    }
    if (titleChanged) {
      html = html.replace(/<title([^>]*)>[\s\S]*?<\/title>/i, (_m, at) => `<title${at}>${escapeText(p.title)}</title>`);
      html = html.replace(/(<meta\s+(?:property="og:title"|name="twitter:title")\s+content=")[^"]*(")/gi, `$1${attrEscape(p.title)}$2`);
    }
    if (p.newDesc !== null) {
      const tag = `<meta name="description" content="${attrEscape(p.newDesc)}">`;
      if (DESC_RE.test(html)) html = html.replace(DESC_RE, tag);
      else add.push(tag);
      html = html.replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/i, `$1${attrEscape(p.newDesc)}$2`);
    }
    if (add.length) html = html.replace(/<\/head>/i, add.join('') + '</head>');
    fs.writeFileSync(full, html);
    written++;
  }

  // 5. the sitemap offers no noindex page
  const map = path.join(dir, 'sitemap.xml');
  const dropped = [];
  if (fs.existsSync(map)) {
    const closed = new Set(pages.filter((p) => !p.indexable).map((p) => p.rel));
    const LOC = '<loc>https://chapalaseminary.org/';
    const parts = fs.readFileSync(map, 'utf8').split('</url>');
    let xml = '';
    parts.forEach((chunk, i) => {
      const last = i === parts.length - 1;
      const at = chunk.indexOf(LOC);
      if (!last && at >= 0 && chunk.includes('<url>')) {
        const loc = chunk.slice(at + LOC.length, chunk.indexOf('</loc>', at));
        const rel = loc === '' ? 'index.html' : loc.endsWith('/') ? loc + 'index.html' : loc;
        if (closed.has(rel)) { dropped.push(rel); xml += chunk.slice(0, chunk.lastIndexOf('<url>')).trimEnd(); return; }
      }
      xml += last ? chunk : chunk + '</url>';
    });
    fs.writeFileSync(map, xml);
  }
  return { written, dropped };
}

export default function seoIntegration() {
  return {
    name: 'cts-seo',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const out = dir instanceof URL ? dir.pathname : String(dir);
        const n = injectSeo(out);
        logger.info(`SEO metadata on ${n} pages`);
        const { written, dropped } = finishSeo(out);
        logger.info(`SEO titles, descriptions and noindex checked in every language: ${written} pages updated; ${dropped.length} noindex page(s) left out of the sitemap`);
      },
    },
  };
}
