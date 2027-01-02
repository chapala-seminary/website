/* The unit exams of the single-page courses (Counseling, Narrative Preaching,
 * WiseSpeak, Pastoral & Christian Ethics) in the languages added after French:
 * Swahili, Portuguese, Tamil and Haitian Creole.
 *
 * Their questions are written by each page's own script in English and Spanish
 * (French has its own drafts, tools/french-static-courses.mjs). The lesson text
 * of these pages is translated through src/data/interface/static/<lang>/; the
 * questions are translated here, one file per unit and language:
 *
 *   src/data/static-exams/<lang>/<course>/<unit>.json
 *   { course, unit, lang, tr: { status, by, date },
 *     mc:   [{ stem, options: [..] }],     20, in page order
 *     fill: [{ prompt }],                  10
 *     sa:   [{ src, prompt }] }            10
 * and, in the private checkout, assessment-keys/singles/<course>/<unit>.json,
 *   languages.<lang>: { mc: [{ src, whySrc?, why? }], fill: [{ src, answer, accept: [..] }] }
 * (tools/private-singles.mjs joins the two).
 *
 * `src` is a short hash of the English item it translates (srcOf below). An
 * item whose English has changed since it was translated is not used: that
 * question stays English on the page and its translated answers are not
 * accepted, until the translation is brought up to date
 * (`node tools/static-exam-languages.mjs check`). So a change to the English
 * questions never breaks the build and never shows a stale translation.
 *
 * The live build (tools/single-pages.mjs) publishes the wording only; the
 * server grades against the private part (tools/single-pages-lib.mjs adds it to
 * the keys). The model answers of the short answers are in the same private
 * file, sa[i].model.<lang>.
 */
import path from 'node:path';
import crypto from 'node:crypto';
import { languageExam } from './private-singles.mjs';

export const EXAM_LANGUAGES = ['sw', 'pt', 'ta', 'ht', 'id'];
export const EXAM_DIR = 'src/data/static-exams';

const h = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 12);
/* The English an item's translation depends on. An explanation has its own hash,
   so a corrected explanation does not take the question itself back to English. */
export const srcOf = {
  mc: (q) => h([q.stem.en, q.options.en, q.answer]),
  why: (q) => h([q.why.en]),
  fill: (q) => h([q.prompt.en, q.answer.en]),
  sa: (q) => h([q.prompt.en]),
};

export const examFile = (root, lang, course, unit) => path.join(root, EXAM_DIR, lang, course, `${unit}.json`);

const cache = new Map();
function readUnit(root, lang, course, unit, keysRoot) {
  const f = `${examFile(root, lang, course, unit)} ${keysRoot ?? process.env.ASSESSMENT_KEYS ?? ''}`;
  if (!cache.has(f)) cache.set(f, languageExam(root, lang, course, unit, { keysRoot }));
  return cache.get(f);
}
const text = (s) => typeof s === 'string' && s.trim() !== '';

/** One unit's translation in one language, lined up with the English section
 *  (tools/single-pages-lib.mjs singleSections, English and Spanish):
 *  { mc: [{stem, options, why?} | null], fill: [{prompt, answer, accept} | null], sa: [{prompt} | null], stale: [..] }
 *  or null when the unit has no file. A null entry stays English. */
export function unitTranslation(section, lang, root = '.', { keysRoot } = {}) {
  const t = readUnit(root, lang, section.course, section.unit, keysRoot);
  if (!t) return null;
  const stale = [];
  const mc = section.mc.map((q, i) => {
    const x = t.mc?.[i];
    if (!x) { stale.push(`mc ${i + 1}: missing`); return null; }
    if (x.src !== srcOf.mc(q)) { stale.push(`mc ${i + 1}: English changed`); return null; }
    if (!text(x.stem) || !Array.isArray(x.options) || x.options.length !== q.options.en.length || !x.options.every(text)) { stale.push(`mc ${i + 1}: incomplete`); return null; }
    const out = { stem: x.stem, options: x.options };
    if (text(x.why) && x.whySrc === srcOf.why(q)) out.why = x.why;
    else if (text(x.why)) stale.push(`mc ${i + 1}: explanation's English changed`);
    return out;
  });
  const fill = section.fill.map((q, i) => {
    const x = t.fill?.[i];
    if (!x) { stale.push(`fill ${i + 1}: missing`); return null; }
    if (x.src !== srcOf.fill(q)) { stale.push(`fill ${i + 1}: English changed`); return null; }
    if (!text(x.prompt) || !x.prompt.includes('____') || !text(x.answer)) { stale.push(`fill ${i + 1}: incomplete`); return null; }
    return { prompt: x.prompt, answer: x.answer, accept: (x.accept || []).filter(text) };
  });
  const sa = section.sa.map((q, i) => {
    const x = t.sa?.[i];
    if (!x) { stale.push(`sa ${i + 1}: missing`); return null; }
    if (x.src !== srcOf.sa(q)) { stale.push(`sa ${i + 1}: English changed`); return null; }
    if (!text(x.prompt)) { stale.push(`sa ${i + 1}: incomplete`); return null; }
    return { prompt: x.prompt };
  });
  return { mc, fill, sa, stale };
}

/** Adds the translated wording and answers to a section's keys, in place:
 *  stem/options/why, fill prompt/answer/accept and short-answer prompt gain
 *  sw, pt, ta, ht wherever a current translation exists. */
export function addExamLanguages(section, root = '.', opts = {}) {
  for (const lang of EXAM_LANGUAGES) {
    const t = unitTranslation(section, lang, root, opts);
    if (!t) continue;
    section.mc.forEach((q, i) => {
      const x = t.mc[i]; if (!x) return;
      q.stem[lang] = x.stem; q.options[lang] = x.options; if (x.why) q.why[lang] = x.why;
    });
    section.fill.forEach((q, i) => {
      const x = t.fill[i]; if (!x) return;
      q.prompt = { ...q.prompt, [lang]: x.prompt }; q.answer = { ...q.answer, [lang]: x.answer };
      if (x.accept.length) q.accept = { ...(q.accept || {}), [lang]: x.accept };
    });
    section.sa.forEach((q, i) => { const x = t.sa[i]; if (x) q.prompt[lang] = x.prompt; });
  }
  return section;
}
