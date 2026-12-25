/* Build each language from the same canonical pages and lesson files. The
 * old render/prose baselines remain checked against the pre-language build;
 * verify-language-pages checks the final language pages independently. */
import fs from 'node:fs';
import {addDisciplineGuidance} from './discipline-restoration.mjs';
import {addDraftReleaseNotice} from './draft-release-notices.mjs';
import path from 'node:path';
import { parse } from 'node-html-parser';
import {validateRoomTranslationSource} from './room-translation-source.mjs';
import { courseReadingsBox, READING_ROOM } from '../src/lib/partials.ts';
import { shell } from '../src/lib/shell.ts';
import { LANGUAGES, NAMES, localeHref, localizeMarkup, renderLanguageLesson, markedLanguage } from '../src/lib/language-content.ts';

import { frenchLanding, frenchLibraryCards } from '../src/lib/french-landing.ts';
import { frenchWiseSpeak } from './french-wisespeak.mjs';
import { frenchStaticCourse } from './french-static-courses.mjs';
import { examLanguagePage } from './static-exam-languages.mjs';
import { testPageLanguage } from './test-page-language.mjs';
import { certificateText } from './certificate-languages.mjs';
import { frenchInterface } from '../src/lib/french-interface.ts';
import { frenchPage, frenchPageDictionary, frenchRoom, checkRoomDictionary, fallbackNotice, frenchTypography } from '../src/lib/french-pages.ts';
import { frenchTitle, frCompletionNames, frBookTitle } from '../src/lib/french-titles.ts';
import roomsData from '../src/data/rooms.json' with { type: 'json' };
import { DICTIONARY_LANGUAGES } from '../src/lib/languages.mjs';
import { applyDictionary, writeBrowserScript, notice as dictNotice, hasNotice as dictHasNotice, showSourceLabel, languageGroupLabel, reportMisses } from './language-dictionary.mjs';

/* Swahili and any later language: interface words from a dictionary
   (tools/language-dictionary.mjs), not from the layouts. */
const fromDictionary = (lang) => DICTIONARY_LANGUAGES.includes(lang);

const SITE = 'https://chapalaseminary.org';
export const REFERENCE = '.astro/language-base';
function rewriteLinks(root, file, lang, files) {
  for (const node of root.querySelectorAll('[href], [src], [action]')) {
    for (const attr of ['href', 'src', 'action']) {
      const v = node.getAttribute(attr);
      if (!v || /^(?:[a-z]+:|\/\/|#)/i.test(v)) continue;
      // A link written inside a page script's template text (`href="CTSJohnUnit${i}.html"`)
      // is not a real link: rewriting it turned "${" into "$%7B" and broke every
      // numbered unit button on the certificate and Ethics pages (audit, 6 Nov 2026).
      if (v.includes('${')) continue;
      const url = new URL(v, `${SITE}/${file}`);
      if (url.origin !== SITE) continue;
      const page = url.pathname.slice(1);
      const local = files.has(page) || page === '';
      node.setAttribute(attr, (attr === 'href' && local ? localeHref(page || 'index.html', lang) : url.pathname) + url.search + url.hash);
    }
  }
}
/* src/data/interface/rooms/<lang>/<Page>.json: { after, blocks } -- each block
   goes right after the matching English element, where localizeMarkup pairs it. */
function addLanguageBlocks(root, file, lang) {
  const data = `src/data/interface/rooms/${lang}/${file.replace(/\.html$/, '')}.json`;
  if (!fs.existsSync(data)) return;
  const { after, blocks, cards, translation } = JSON.parse(fs.readFileSync(data, 'utf8'));
  const anchors = root.querySelectorAll(after);
  if (anchors.length !== blocks.length) throw new Error(`${data}: ${blocks.length} blocks, but ${file} has ${anchors.length} "${after}"`);
  validateRoomTranslationSource(anchors,root.querySelectorAll('#cts-readings article.reading'),translation,data);
  anchors.forEach((node, i) => node.insertAdjacentHTML('afterend', blocks[i]));
  // Reading-card metadata belongs beside the English card text, just like the
  // digest translation. Preserve the source's intentional <em> book titles.
  if (cards) {
    const articles = root.querySelectorAll('#cts-readings article.reading');
    if (articles.length !== cards.length) throw new Error(`${data}: ${cards.length} cards, but ${file} has ${articles.length} reading articles`);
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const fields = [
      ['.num .lang-en', 'label', 'span', false],
      ['h3 .lang-en', 'title', 'span', false],
      ['.byline .lang-en', 'source', 'span', true],
      ['p.lang-en', 'caption', 'p', false],
    ];
    articles.forEach((article, i) => fields.forEach(([selector, key, tag, markup]) => {
      const english = article.querySelector(selector);
      if (!english || typeof cards[i][key] !== 'string' || !cards[i][key].trim()) throw new Error(`${data}: missing ${key} for reading ${i + 1}`);
      const translated = markup ? cards[i][key] : esc(cards[i][key]);
      english.insertAdjacentHTML('afterend', `<${tag} class="lang-${lang}">${translated}</${tag}>`);
    }));
    // A card may name this language's own reader of the text (tools/wr-readers.mjs): the
    // card's link to the Spanish reader then opens that one.
    articles.forEach((article, i) => {
      if (!cards[i].reader) return;
      const { href, label } = cards[i].reader, link = article.querySelector('a[href^="CTSWRLectura"]');
      if (!link || !label || !fs.existsSync(path.join('public', href))) throw new Error(`${data}: no reader ${href} for reading ${i + 1}`);
      link.setAttribute('href', href);
      link.querySelector('.lang-en').set_content('CTS translation'); // the shown English, no longer "Spanish"
      link.querySelector('.lang-en').insertAdjacentHTML('afterend', `<span class="lang-${lang}">${esc(label)}</span>`);
    });
  }
}
/* The single-page courses: src/data/interface/static/<lang>/<Course>.json pairs
   English passages with their translation (tools/import-language-static.mjs).
   Each English-marked passage that has one gets it as a sibling; a container
   of paragraphs is translated paragraph by paragraph. */
const staticPairs = new Map();
const plainText = (s) => parse(String(s).replaceAll('\\xa0', ' ')).text.replace(/\s+/g, ' ').trim();
function addStaticPairs(root, file, lang) {
  const dir = `src/data/interface/static/${lang}`;
  if (!staticPairs.has(lang)) {
    const byPage = new Map();
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) {
      const { pages, pairs } = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      const map = new Map(); for (const [en, t] of pairs) { const key = plainText(en); if (!map.has(key)) map.set(key, t); }
      for (const p of pages) byPage.set(p, map);
    }
    staticPairs.set(lang, byPage);
  }
  const map = staticPairs.get(lang).get(file);
  if (!map) return false;
  const plain = plainText;
  for (const el of root.querySelectorAll('*')) {
    if (markedLanguage(el) !== 'en' || el.closest('[data-cts-legacy-control]')) continue;
    let up = el.parentNode, inside = false; while (up) { if (up.tagName && markedLanguage(up)) { inside = true; break; } up = up.parentNode; }
    if (inside) continue;
    const next = el.nextElementSibling;
    if (next && markedLanguage(next) === lang) continue;
    const tag = el.tagName.toLowerCase();
    const whole = map.get(plain(el.innerHTML));
    if (whole) { el.insertAdjacentHTML('afterend', `<${tag} class="lang-${lang}">${whole}</${tag}>`); continue; }
    const kids = el.childNodes.filter((n) => n.nodeType === 1);
    if (kids.length >= 2 && kids.some((k) => map.has(plain(k.innerHTML)))) {
      const copy = parse(el.toString(), { comment: true, parseNoneClosedTags: true }).firstChild;
      copy.setAttribute('class', (copy.getAttribute('class') || '').replace(/\blang-en\b/, `lang-${lang}`));
      copy.removeAttribute('id');
      for (const k of copy.childNodes.filter((n) => n.nodeType === 1)) { const t = map.get(plain(k.innerHTML)); if (t) k.set_content(t); else k.setAttribute('lang', 'en'); }
      el.insertAdjacentHTML('afterend', copy.toString());
    }
  }
  return true;
}
function control(file, lang, sourceLang, translated) {
  const choices = LANGUAGES.map(l => `<a class="cts-language-choice${l === lang ? ' active' : ''}" translate="no" lang="${l}" data-cts-lang="${l}" aria-current="${l === lang ? 'page' : 'false'}" href="${localeHref(file, l)}?cts_lang=${l}">${NAMES[l]}</a>`).join('');
  const label = fromDictionary(lang) ? showSourceLabel(lang) : lang === 'es' ? `Mostrar ${NAMES[sourceLang] || sourceLang}` : lang === 'fr' ? `Afficher ${sourceLang === 'en' ? 'l’anglais' : NAMES[sourceLang] || sourceLang}` : `Show ${NAMES[sourceLang] || sourceLang}`;
  return `<div class="cts-language-controls"><div class="cts-language-choices" role="group" aria-label="${fromDictionary(lang) ? languageGroupLabel(lang) : lang === 'fr' ? 'Langue' : lang === 'es' ? 'Idioma' : 'Language'}">${choices}</div>${lang !== sourceLang ? `<label class="cts-source-control"><input type="checkbox" id="cts-show-source"${translated ? '' : ' disabled'}> ${label}</label>` : ''}</div>`;
}
/* CTSWRLectura<n><Name>.html is the Spanish reader; -fr.html is the French one. */
const frenchReader = (page) => page.replace(/^(CTSWRLectura\d[A-Za-z]+)\.html$/, '$1-fr.html');
function frenchReaderLinks(root, files) {
  for (const a of root.querySelectorAll('a[href^="CTSWRLectura"]')) {
    const own = frenchReader(a.getAttribute('href'));
    if (files.has(own)) a.setAttribute('href', own);
  }
}
export function buildLanguagePages(dir) {
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.html') && !f.startsWith('_') && f !== '404.html');
  const fileSet = new Set(files);
  fs.rmSync(REFERENCE, { recursive: true, force: true });
  const uiScripts = Object.fromEntries(DICTIONARY_LANGUAGES.map((l) => [l, writeBrowserScript(dir, l)]));
  fs.mkdirSync(REFERENCE, { recursive: true });
  for (const file of files) fs.copyFileSync(path.join(dir, file), path.join(REFERENCE, file));
  for (const file of files) {
    const canonical = fs.readFileSync(path.join(REFERENCE, file), 'utf8');
    const m = /^(.*)Unit(\d+)\.html$/.exec(file);
    const lessonFile = m && `src/content/lessons/${m[1]}/${m[2]}.json`;
    const lesson = lessonFile && fs.existsSync(lessonFile) ? JSON.parse(fs.readFileSync(lessonFile, 'utf8')) : null;
    const declaredSource = parse(canonical).querySelector('body')?.getAttribute('data-source-lang');
    const sourceLang = lesson?.sourceLang || (LANGUAGES.includes(declaredSource) ? declaredSource : 'en');
    for (const lang of LANGUAGES) {
      let root = parse(canonical, { comment: true, parseNoneClosedTags: true });
      if (lang === 'fr' && file === 'CTS_WiseSpeak_Preaching.html') frenchWiseSpeak(root);
      // Narrative Preaching, Counseling and Ethics: French machine drafts (tools/french-static-courses.mjs).
      const staticDraft = lang === 'fr' && frenchStaticCourse(root, file);
      // Their exams in Swahili, Portuguese, Tamil and Creole (tools/static-exam-languages.mjs).
      const staticExam = fromDictionary(lang) && examLanguagePage(root, file, lang);
      const html = root.querySelector('html'), body = root.querySelector('body'), head = root.querySelector('head');
      if (!html || !body || !head) continue;
      // The legacy controls stay as hidden hooks for old inline scripts. All
      // student interaction goes through the shared URL-based controls.
      for (const old of root.querySelectorAll('.cts-seg, .lang-toggle, .langbar, .lang-buttons, .lang-toggle-group, .toggle, #langToggle, #langBtn, #langToggleBtn, #langBtnEn, #langBtnEs, #langBtnBoth')) old.setAttribute('data-cts-legacy-control', 'true');
      if (lesson) {
        const rendered = shell(renderLanguageLesson(lesson, lang));
        const main = root.querySelector('#lesson');
        if (!main) throw new Error(`unit ${file} has no #lesson`);
        const keep = main.childNodes.filter(n => ['cts-register', 'greeting', 'cts-textbook', 'cts-textbook-2', 'cts-required-readings'].includes(n.id)).map(n => n.toString()).join('');
        main.set_content(keep + rendered.content);
        const header = root.querySelector('.cts-masthead .wrap');
        if (header && rendered.masthead) header.set_content(rendered.masthead);
      }
      // Older single-page courses have a literal copy instead of a lesson partial.
      for (const box of root.querySelectorAll('[data-cts-rrbox]')) {
        if (!box.text.includes('Honors Readings')) continue;
        const link = box.querySelector('a[href]')?.getAttribute('href');
        const room = link?.replace(/^\//, '').replace(/\.html.*$/, '');
        const course = roomsData.rooms[room]?.course;
        if (room && course) box.replaceWith(courseReadingsBox(`${room}.html`, course));
      }
      if (lesson && !root.querySelector('[data-cts-rrbox]') && READING_ROOM[lesson.course]) {
        root.querySelector('#lesson')?.insertAdjacentHTML('beforeend',courseReadingsBox(READING_ROOM[lesson.course],lesson.course));
      }
      if (lang === 'fr' && file === 'index.html') frenchLanding(root);
      if (lang === 'fr' && file === 'CTSStudyLibrary.html') frenchLibraryCards(root, frenchPageDictionary(file) || {});
      // A static page with its own French dictionary (src/data/french-pages).
      const frenchStatic = lang === 'fr' && !lesson && frenchPage(root, file);
      const room = roomsData.rooms[file.replace(/\.html$/, '')];
      if (lang === 'fr' && room && room.kind !== 'honors') frenchRoom(root, frBookTitle);
      // The World Religions required readings: French students open CTS's French readers (tools/wr-readers.mjs).
      if (lang === 'fr' && file === 'CTSWRRequired.html') frenchReaderLinks(root, fileSet);
      // A later language's reading-room digests, kept beside the page (tools/import-language-books.mjs).
      // a single-page course's exam is translated question by question (tools/static-exam-languages.mjs)
      const staticPage = fromDictionary(lang) && (addLanguageBlocks(root, file, lang), addStaticPairs(root, file, lang));
      root = parse(localizeMarkup(root.toString(), lang, sourceLang), { comment: true, parseNoneClosedTags: true });
      const b = root.querySelector('body'), h = root.querySelector('head');
      // Translated registration labels do not mean the course lesson is translated.
      // Interface text marked data-cts-chrome is translated with the frame; it
      // does not make the page's own content French.
      const content = (el) => !el.closest('[data-cts-chrome]');
      // A ministry-paper page (CTS<Course>Paper.html), and likewise an optional review exam
      // (CTS<Course>Final.html, Finals.json; its questions come from the final's file), is all interface: its text is
      // marked data-cts-chrome and its form speaks the language (cts-paper.js). In a
      // dictionary language with Papers.json it counts as translated when its pairs
      // were applied, and as complete when no English is left on it.
      const paperPage = !!root.querySelector('#tb-questions[data-pledge="paper"], script[src*="cts-final.js"]');
      const paperTranslated = paperPage && staticPage && fromDictionary(lang)
        && root.querySelectorAll(`.cts-reading[lang="${lang}"]:not([data-cts-fallback])`).some((el) => el.closest('main'));
      // A test page is interface plus questions its script writes, so nothing on it counts as content
      // above: ask the test itself (tools/test-page-language.mjs). It is translated when its questions are.
      const testCover = lang === sourceLang ? null : testPageLanguage(root, lang);
      const testTranslated = testCover === 'all' || testCover === 'some';
      const translated = lang === sourceLang || paperTranslated || testTranslated || (lesson
        ? lesson.blocks.some(block => !!block.text[lang])
        : root.querySelectorAll(`.cts-reading[lang="${lang}"]:not([data-cts-fallback])`).some(content));
      const complete = lang === sourceLang || (lesson
        ? lesson.blocks.filter(block => block.text[sourceLang]).every(block => !!block.text[lang])
        : !root.querySelectorAll('[data-cts-fallback]').some(content));
      root.querySelector('html').setAttribute('lang', lang);
      // Native CTS translations should stay in the language the student chose.
      // Browser auto-translation can otherwise translate French back to English
      // (including exam wording). Leave fallback pages translatable.
      if (complete) root.querySelector('html').setAttribute('translate', 'no');
      b.setAttribute('data-page-lang', lang); b.setAttribute('data-source-lang', sourceLang);
      b.setAttribute('data-language-page', file);
      b.setAttribute('data-lang', lang);
      b.setAttribute('class', (b.getAttribute('class') || '').replace(new RegExp(`\\b(?:lang-(?:en|es|both|${LANGUAGES.slice(1).join('|')})|show-(?:en|es)|spanish)\\b`, 'g'), '').trim() + ` lang-${lang}`);
      // Metadata is independent of localStorage and available before rendering.
      for (const script of root.querySelectorAll('script')) {
        script.set_content(script.innerHTML.replace(/localStorage\.(getItem|setItem|removeItem)\(location\.pathname/g, 'localStorage.$1(window.CTSLanguage.storagePath'));
        if (script.innerHTML.includes('window.CTS_UNIT =')) {
          script.set_content(script.innerHTML + `\nObject.assign(window.CTS_UNIT, ${JSON.stringify({ sourceLang, langs: LANGUAGES, pageLang: lang })});`);
        }
      }
      // Before the links are rewritten, so the dictionary's own links go to this language too.
      const certificatePage = fromDictionary(lang) && certificateText(root, file, lang);
      if (fromDictionary(lang)) applyDictionary(root, lang, file);
      rewriteLinks(root, file, lang, fileSet);
      if (lang === 'fr') { frenchInterface(root, file); frenchTitle(root, file, lesson, translated); }
      for (const node of h.querySelectorAll('link[rel="alternate"][hreflang], link[rel="canonical"]')) node.remove();
      h.insertAdjacentHTML('beforeend', LANGUAGES.map(l => `<link rel="alternate" hreflang="${l}" href="${SITE}${localeHref(file, l)}">`).join('') + `<link rel="alternate" hreflang="x-default" href="${SITE}${localeHref(file, 'en')}">` + `<link rel="canonical" href="${SITE}${localeHref(file, lang)}"><link rel="stylesheet" href="/assets/css/cts-languages.css">`);
      if (lang === 'fr' && (!translated || !complete || /^CTSWRLectura\d[A-Za-z]+-fr\.html$/.test(file))) h.insertAdjacentHTML('beforeend', '<meta name="robots" content="noindex,follow">');
      // A dictionary language (Swahili) is indexed so search engines can find it (Wayne, 3 Nov 2026): readers
      // find translation problems and tell us; the draft notice on each page invites them to.
      // Said in the reader's language. Where the page asks questions, a French
      // reader is told which language the answers are marked in.
      const asks = !!root.querySelector('#questionsContainer, #tb-questions, script[src*="cts-fill.js"], script[src*="cts-engine.js"]');
      // A dictionary language also says when only part of a lesson is translated.
      // A static page translated from src/data/interface/static/: counted after the dictionary has run, so a
      // page with nothing left in English is called a draft translation, not "partly translated" (the browser
      // assistant's Swahili check, 30 Oct 2026). Empty fallback markers say nothing to a reader. A single-page
      // course whose exam is not yet wholly translated (tools/static-exam-languages.mjs) stays "partly translated".
      const englishLeft = root.querySelectorAll('[data-cts-fallback]').some(el => content(el) && el.textContent.trim());
      const dictPending = (key) => `<aside class="cts-translation-pending" lang="${lang}">${dictNotice(lang, key)}</aside>`;
      const notice = lang === sourceLang ? ''
        : certificatePage ? dictPending(englishLeft ? 'partlyTranslated' : 'draftPage')
        : fromDictionary(lang) ? (!translated ? dictPending(asks ? 'untranslatedAnswers' : sourceLang === 'es' && dictHasNotice(lang, 'untranslatedSpanish') ? 'untranslatedSpanish' : 'untranslated')
          : paperTranslated || testTranslated ? dictPending(testCover === 'some' || root.querySelectorAll('[data-cts-fallback]').some((el) => el.textContent.trim() && !el.closest('[data-cts-legacy-control]')) ? 'partlyTranslated' : asks ? 'draftAnswers' : 'draftPage')
          : staticPage ? dictPending(englishLeft || (asks && !staticExam?.complete) ? 'partlyTranslated' : asks ? 'draftAnswers' : 'draftPage')
          : !complete ? dictPending('partlyTranslated') : '')
        : lang === 'fr' && frenchReader(file) !== file && fileSet.has(frenchReader(file)) ? `<aside class="cts-translation-pending" lang="fr">Cette page est en espagnol. Ce texte existe en français : <a href="/fr/${frenchReader(file)}">lire la traduction du STC</a>.</aside>`
        : !translated ? fallbackNotice(lang, sourceLang, asks) : '';
      const controls = control(file, lang, sourceLang, translated);
      const brandRow = root.querySelector('.topbar .wrap');
      const nav = root.querySelector('.cts-nav .wrap');
      if (brandRow) {
        brandRow.classList.add('cts-language-header');
        brandRow.insertAdjacentHTML('beforeend', controls);
      } else if (nav) nav.insertAdjacentHTML('beforeend', controls); else b.insertAdjacentHTML('afterbegin', controls);
      const draftFrench = lang === 'fr' && (file === 'CTS_WiseSpeak_Preaching.html' || staticDraft || frenchStatic || (testTranslated && !/^(?:test|reading-test)$/.test(b.getAttribute('data-textbook-page') || '')) || !!lesson?.blocks.some(block => block.tr?.fr?.status === 'machine'));
      const draftDictionary = fromDictionary(lang) && translated && !!lesson?.blocks.some(block => block.tr?.[lang]?.status === 'machine');
      if (draftDictionary) b.insertAdjacentHTML('afterbegin', `<aside class="cts-translation-pending" lang="${lang}">${dictNotice(lang, asks ? 'draftAnswers' : 'draft')}</aside>`);
      if (draftFrench) {
        if (!h.querySelector('meta[name="robots"]')) h.insertAdjacentHTML('beforeend', '<meta name="robots" content="noindex,follow">');
        b.insertAdjacentHTML('afterbegin', '<aside class="cts-translation-pending" lang="fr">Traduction provisoire préparée avec l’aide de l’IA et encore en cours de relecture. Si un terme vous semble peu clair, cochez « Afficher l’anglais » ou comparez avec l’espagnol, et écrivez-nous à <a href="mailto:info@chapalaseminary.org">info@chapalaseminary.org</a>.' + (asks ? ' Vos réponses sont acceptées en français ou en anglais.' : '') + '</aside>');
      }
      if (notice) { const main = root.querySelector('main'); if (main) main.insertAdjacentHTML('afterbegin', notice); else b.insertAdjacentHTML('afterbegin', notice); }
      // Language script must run before any legacy page initialization.
      for (const script of root.querySelectorAll('script[src]')) if (/\/cts-lang\.js(?:\?|$)|^cts-lang\.js(?:\?|$)/.test(script.getAttribute('src'))) script.remove();
      b.insertAdjacentHTML('afterbegin', '<script src="/cts-lang.js"></script>');
      // Before cts-lang.js and the engines: their messages look words up in it.
      if (fromDictionary(lang)) b.insertAdjacentHTML('afterbegin', `<script src="${uiScripts[lang]}"></script>`);
      // The degree pages list courses by completion code; give them French names.
      if (lang === 'fr' && root.querySelector('script[src*="cts-cert-names"]'))
        b.insertAdjacentHTML('afterbegin', `<script>window.CTS_COURSE_NAMES_FR=${JSON.stringify(frCompletionNames()).replace(/</g, '\\u003c')};</script>`);
      if (lang === 'fr') frenchTypography(root);
      addDisciplineGuidance(root, canonical, file, lang);
      addDraftReleaseNotice(root, file, lang);
      const target = path.join(dir, lang === 'en' ? '' : lang, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, root.toString());
    }
  }
  checkRoomDictionary();
  for (const l of DICTIONARY_LANGUAGES) {
    const n = reportMisses(l);
    if (!n) continue;
    console.log(`[cts-language-pages] ${l}: ${n} interface text(s) still English; see .astro/interface-missing-${l}.json`);
    // Listed in the log too, so a translator can read them from a CI run
    // without building locally (the full build needs more memory than a
    // small machine has).
    const missing = JSON.parse(fs.readFileSync(`.astro/interface-missing-${l}.json`, 'utf8'));
    for (const [text, files] of Object.entries(missing).slice(0, 60))
      console.log(`[cts-language-pages]   ${l} missing: ${JSON.stringify(text)} (${files[0]})`);
  }
  // Spanish aliases follow the existing inclusion policy. Untranslated and
  // draft French pages are not indexed; only the French home page is listed.
  const map = path.join(dir, 'sitemap.xml');
  if (fs.existsSync(map)) {
    let xml = fs.readFileSync(map, 'utf8');
    const additions = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(m => `<url>${m[1].replace(/<loc>https:\/\/chapalaseminary\.org\/([^<]*)<\/loc>/, (_m, page) => `<loc>${SITE}/es/${page || 'index.html'}</loc>`)}</url>`).join('\n');
    // The French home page is the one French page meant to be found: it is
    // indexable, and says which courses have a French draft.
    const french = `<url>\n    <loc>${SITE}/fr/index.html</loc>\n    <priority>0.9</priority>\n  </url>`;
    /* Portuguese (Dr. Cook, 5 Dec 2026: Brazilian students arrive, but no search engine
       found CTS in Portuguese). Every Portuguese page that is open to search engines is
       listed, beside the English page it translates; a page marked noindex stays out. */
    const SITEMAP_LANGUAGES = ['pt'];
    const extra = [];
    for (const l of SITEMAP_LANGUAGES) {
      for (const m of xml.matchAll(/<url>\s*<loc>https:\/\/chapalaseminary\.org\/([^<]*)<\/loc>\s*<priority>([0-9.]+)<\/priority>/g)) {
        const page = m[1] || 'index.html';
        if (page.includes('/')) continue;
        const file = path.join(dir, l, page);
        if (!fs.existsSync(file) || /<meta name="robots" content="noindex/i.test(fs.readFileSync(file, 'utf8'))) continue;
        extra.push(`<url>\n    <loc>${SITE}/${l}/${page}</loc>\n    <priority>${m[2]}</priority>\n  </url>`);
      }
    }
    xml = xml.replace('</urlset>', additions + '\n' + french + '\n' + extra.join('\n') + '\n</urlset>');
    fs.writeFileSync(map, xml);
  }
  return files.length;
}
export default function languagePagesIntegration() {
  return { name: 'cts-language-pages', hooks: { 'astro:build:done': ({ dir, logger }) => {
    const count = buildLanguagePages(dir instanceof URL ? dir.pathname : String(dir));
    logger.info(`${count} pages per language: ${LANGUAGES.join(', ')}`);
  } } };
}
