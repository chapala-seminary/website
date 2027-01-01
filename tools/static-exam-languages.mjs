#!/usr/bin/env node
/* The unit exams of the single-page courses in Swahili, Portuguese, Tamil and
 * Haitian Creole: the page build, and the translators' tool. Data and rules:
 * tools/static-exams-lib.mjs.
 *
 * Build (tools/language-pages.mjs, for /sw/, /pt/, /ta/, /ht/ only):
 * examLanguagePage(root, file, lang) gives the page script the translated
 * questions, as the French build does (tools/french-static-courses.mjs). Each
 * question is shown in the reader's language with its English source, through
 * window.CTSLanguage.bi; an untranslated one stays English. Option order,
 * answer indexes, storage keys and the English/Spanish/French pages are
 * unchanged. English fill-in answers stay accepted beside the translated ones.
 *
 * Translators:
 *   node tools/static-exam-languages.mjs extract --lang sw [--course counseling] --out <dir>
 *       writes <dir>/<course>-<unit>.src.json: the English (and Spanish
 *       reference) of every question still to translate, each with its `src`.
 *       Fill in the same shape and give it to `apply`, which writes the wording to
 *       src/data/static-exams/<lang>/<course>/<unit>.json and its answers to the
 *       private checkout. The packets hold answers: keep them out of this repository.
 *   node tools/static-exam-languages.mjs check [--lang sw] [--strict]
 *       what is translated, what is missing and what is stale (English changed);
 *       --strict fails on a malformed file (a fill-in without ____, options count).
 */
import fs from 'node:fs';
import path from 'node:path';
import { COURSES, singleSections } from './single-pages-lib.mjs';
import { EXAM_LANGUAGES, EXAM_DIR, srcOf, unitTranslation, examFile } from './static-exams-lib.mjs';
import { writeLanguage } from './private-singles.mjs';

const SCENARIO = { sw: 'Hali', pt: 'Cenário', ta: 'சூழ்நிலை', ht: 'Senaryo', id: 'Situasi' };

/* English sections, read once per course (no translations merged: these are the source). */
const english = new Map();
function sectionsOf(key) {
  if (!english.has(key)) english.set(key, singleSections({ only: key }).map((s) => JSON.parse(JSON.stringify(s, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) && 'en' in v ? { en: v.en, es: v.es } : v)))));
  return english.get(key);
}
const replaceOnce = (code, from, to, label) => {
  if (!code.includes(from)) throw new Error(`${label}: expected code not found ${from.slice(0, 80)}`);
  return code.replace(from, () => to);
};
const pair = (en, es) => `<span class="lang-en">${en}</span><span class="lang-es">${es}</span>`;
const helper = (lang) => `function stBi(en,es,t){const o={en,es};if(t)o[${JSON.stringify(lang)}]=t;return window.CTSLanguage?window.CTSLanguage.bi(o):en;}`;
/* What the page carries: per unit, the translated items (null = stays English). */
function pageData(key, lang, units) {
  const out = {};
  let complete = true;
  for (const sec of sectionsOf(key)) {
    if (units && !units.includes(sec.unit)) continue;
    const t = unitTranslation(sec, lang);
    const items = t ? [...t.mc, ...t.fill, ...t.sa] : [null];
    if (!items.every(Boolean)) complete = false;
    if (!items.some(Boolean)) continue;
    out[sec.unit] = { mc: t.mc, fill: t.fill, sa: t.sa };
  }
  Object.defineProperty(out, 'complete', { value: complete });
  return out;
}
const fillPatch = (key, lang) => `const qs=window.CTS_FILL_DATA?.${key}?.[n];if(qs)qs.forEach((q,i)=>{const t=f.fill[i];if(!t||!q.prompt)return;q.prompt[${JSON.stringify(lang)}]=t.prompt;if(t.answer!=null&&q.answer){q.answer[${JSON.stringify(lang)}]=t.answer;q.accept??={};q.accept[${JSON.stringify(lang)}]=t.accept||[];}});`;

function unitsPage(root, key, lang, label) {
  const data = pageData(key, lang);
  const script = root.querySelectorAll('script').find((s) => s.innerHTML.includes('const UNITS = {}'));
  if (!script) throw new Error(`${label}: no question script`);
  let code = script.innerHTML;
  // The Scenario label is wanted even where no unit is translated yet.
  code = code.replaceAll(pair('Scenario ${i+1}: ${e.promptEn}', 'Escenario ${i+1}: ${e.promptEs}'),
    `\${stBi("Scenario "+(i+1)+": "+e.promptEn,"Escenario "+(i+1)+": "+e.promptEs,e.promptL&&(${JSON.stringify(SCENARIO[lang] + ' ')}+(i+1)+": "+e.promptL))}`);
  const sa = key === 'counseling' ? 'shortAnswer' : 'essays', saField = key === 'counseling' ? 'textL' : 'promptL';
  const patch = `\nconst LANG_EXAMS=${JSON.stringify(data)};\nfor(const [n,f] of Object.entries(LANG_EXAMS)){const u=UNITS[n];if(!u)continue;\n u.mcq.forEach((q,i)=>{const t=f.mc[i];if(!t)return;q.textL=t.stem;if(t.why)q.explainL=t.why;q.options.forEach((o,j)=>o.l=t.options[j]);});\n (u.${sa}||[]).forEach((q,i)=>{const t=f.sa[i];if(t)q.${saField}=t.prompt;});\n ${fillPatch(COURSES[key].fill, lang)}\n}\n${helper(lang)}\n`;
  code = replaceOnce(code, '// ============= STATE =============', patch + '\n// ============= STATE =============', label);
  const pairs = [
    [pair('${i+1}. ${q.textEn}', '${i+1}. ${q.textEs}'), '${stBi((i+1)+". "+q.textEn,(i+1)+". "+q.textEs,q.textL&&((i+1)+". "+q.textL))}'],
    [pair('${String.fromCharCode(65+j)}. ${opt.en}', '${String.fromCharCode(65+j)}. ${opt.es}'), '${stBi(String.fromCharCode(65+j)+". "+opt.en,String.fromCharCode(65+j)+". "+opt.es,opt.l&&(String.fromCharCode(65+j)+". "+opt.l))}'],
    [pair('${q.explainEn}', '${q.explainEs}'), '${stBi(q.explainEn,q.explainEs,q.explainL)}'],
  ];
  for (const [from, to] of pairs) {
    if (!code.includes(from)) throw new Error(`${label}: question template not found ${from.slice(0, 60)}`);
    code = code.replaceAll(from, to);
  }
  script.set_content(code);
  return { complete: data.complete };
}
function ethicsPage(root, file, lang, label) {
  const unit = COURSES.ethics.files.indexOf(file) + 1;
  const all = pageData('ethics', lang, [unit]), data = all[unit] || null;
  const script = root.querySelectorAll('script').find((s) => s.innerHTML.includes('const mcQuestions'));
  if (!script) throw new Error(`${label}: no question script`);
  let code = script.innerHTML;
  // This page is in neither English nor Spanish: run the English branch of the
  // page script (it chose Spanish for any body class but lang-en), carrying the translation.
  code = replaceOnce(code, "currentLang = document.body.classList.contains('lang-en') ? 'en' : 'es';", "currentLang = 'en';", label);
  if (data) {
    const patch = `\n${helper(lang)}\nconst LANG_EXAMS=${JSON.stringify({ [unit]: data })};\n{const n=${unit},f=LANG_EXAMS[n];\nmcQuestions.forEach((q,i)=>{const t=f.mc[i];if(!t)return;const es=q.optionsEs||[];q.textEn=stBi(q.textEn,q.textEs,t.stem);q.optionsEn=q.optionsEn.map((o,j)=>stBi(o,es[j],t.options[j]));if(t.why&&q.explanationEn)q.explanationEn=stBi(q.explanationEn,q.explanationEs,t.why);});\nkwQuestions.forEach((q,i)=>{const t=f.sa[i];if(t)q.textEn=stBi(q.textEn,q.textEs,t.prompt);});\n${fillPatch('ethics', lang)}}\n`;
    code = replaceOnce(code, '\nlet currentLang = ', patch + '\nlet currentLang = ', label);
  }
  script.set_content(code);
  return { complete: all.complete };
}

/** Called by the language-page build for each page of a later language.
 *  Returns false for any other page, else { complete }: every question of the page translated. */
export function examLanguagePage(root, file, lang) {
  if (!EXAM_LANGUAGES.includes(lang)) return false;
  const c = Object.values(COURSES).find((x) => (x.family === 'ethics' ? x.files : [x.file]).includes(file));
  if (!c) return false;
  const label = `${c.folder} ${lang}/${file}`;
  return c.family === 'ethics' ? ethicsPage(root, file, lang, label) : unitsPage(root, c.key, lang, label);
}

/* ---------- CLI ---------- */
if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...argv] = process.argv.slice(2);
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const langs = opt('--lang') ? [opt('--lang')] : EXAM_LANGUAGES;
  const keys = opt('--course') ? [opt('--course')] : Object.keys(COURSES);
  if (cmd === 'extract') {
    const out = opt('--out'); if (!out || !opt('--lang')) { console.error('usage: extract --lang <l> [--course <key>] --out <dir>'); process.exit(2); }
    fs.mkdirSync(out, { recursive: true });
    for (const key of keys) for (const sec of sectionsOf(key)) {
      const t = unitTranslation(sec, langs[0]);
      const todo = (kind, i) => !t || !t[kind][i] || (kind === 'mc' && sec.mc[i].why.en && !t.mc[i].why);
      const packet = {
        course: key, unit: sec.unit, lang: langs[0], target: path.join(EXAM_DIR, langs[0], key, `${sec.unit}.json`),
        mc: sec.mc.map((q, i) => ({ src: srcOf.mc(q), whySrc: srcOf.why(q), todo: todo('mc', i), stem: q.stem.en, options: q.options.en, why: q.why.en, es_reference: { stem: q.stem.es, options: q.options.es } })),
        fill: sec.fill.map((q, i) => ({ src: srcOf.fill(q), todo: todo('fill', i), prompt: q.prompt.en, answer: q.answer.en, accept: q.accept?.en || [] })),
        sa: sec.sa.map((q, i) => ({ src: srcOf.sa(q), todo: todo('sa', i), prompt: q.prompt.en })),
      };
      fs.writeFileSync(path.join(out, `${key}-${sec.unit}.src.json`), JSON.stringify(packet, null, 1) + '\n');
    }
    console.log(`wrote packets to ${out}`);
  } else if (cmd === 'apply') {
    // apply --packet <dir>/<course>-<unit>.src.json --from <translation.json> [--lang pt]
    // The translation is { mc: [{stem, options, why}], fill: [{prompt, answer, accept}], sa: [{prompt}] }
    // in the packet's order; each item is stamped with the packet's src (the English it was made from).
    const packet = JSON.parse(fs.readFileSync(opt('--packet'), 'utf8')), t = JSON.parse(fs.readFileSync(opt('--from'), 'utf8'));
    if (opt('--lang')) packet.lang = opt('--lang');   // one packet serves every language
    const n = (k) => packet[k].length;
    for (const k of ['mc', 'fill', 'sa']) if ((t[k] || []).length !== n(k)) { console.error(`${k}: ${(t[k] || []).length} items, the packet has ${n(k)}`); process.exit(1); }
    const out = {
      course: packet.course, unit: packet.unit, lang: packet.lang,
      tr: { status: 'machine', by: t.by || 'Claude Opus 5.5 machine draft, not yet reviewed', date: t.date || new Date().toISOString().slice(0, 10) },
      mc: t.mc.map((q, i) => {
        if (q.options.length !== packet.mc[i].options.length) { console.error(`mc ${i + 1}: option count`); process.exit(1); }
        return { src: packet.mc[i].src, stem: q.stem, options: q.options, ...(q.why ? { whySrc: packet.mc[i].whySrc, why: q.why } : {}) };
      }),
      fill: t.fill.map((q, i) => {
        if (!q.prompt.includes('____')) { console.error(`fill ${i + 1}: the prompt has no ____`); process.exit(1); }
        return { src: packet.fill[i].src, prompt: q.prompt, answer: q.answer, accept: q.accept || [] };
      }),
      sa: t.sa.map((q, i) => ({ src: packet.sa[i].src, prompt: typeof q === 'string' ? q : q.prompt })),
    };
    // the wording goes here, its answers to assessment-keys/singles
    const file = writeLanguage('.', packet.lang, packet.course, packet.unit, out);
    console.log(`wrote ${file}`);
  } else if (cmd === 'check') {
    let bad = 0;
    for (const lang of langs) for (const key of keys) {
      let done = 0, total = 0; const notes = [];
      for (const sec of sectionsOf(key)) {
        total += sec.mc.length + sec.fill.length + sec.sa.length;
        const t = unitTranslation(sec, lang);
        if (!t) continue;
        done += [...t.mc, ...t.fill, ...t.sa].filter(Boolean).length;
        if (t.stale.length) notes.push(`  unit ${sec.unit}: ${t.stale.join('; ')}`);
        if (argv.includes('--strict') && t.stale.some((s) => /incomplete/.test(s))) bad++;
      }
      const extra = fs.existsSync(path.join(EXAM_DIR, lang, key)) ? fs.readdirSync(path.join(EXAM_DIR, lang, key)).filter((f) => !COURSES[key].units.includes(Number(f.replace('.json', '')))) : [];
      if (extra.length) { notes.push(`  files for no unit: ${extra.join(', ')}`); bad++; }
      console.log(`${lang} ${key}: ${done}/${total} questions translated`);
      if (notes.length) console.log(notes.join('\n'));
    }
    process.exit(bad ? 1 : 0);
  } else { console.error('usage: node tools/static-exam-languages.mjs extract|check ...'); process.exit(2); }
}
export { examFile };
