// worker/catalog.json: what the Worker knows about the courses, so it can
// refuse a certificate the record does not support.
//
//   node tools/gen-worker-catalog.mjs          rewrite it from src/content/units
//   node tools/gen-worker-catalog.mjs --check  exit 1 if it is out of date
//
// The client grades; the server only sees which units it was told were passed.
// This file lets it at least insist on ALL of them. It is generated from the
// same unit files the pages are built from, so the two cannot disagree, and
// --check runs in the test suite so a new course cannot ship without it.
import fs from 'node:fs';
import path from 'node:path';
import { HELD, heldPrefixes } from './elective-held.mjs';

const UNITS = 'src/content/units';
const OUT = 'worker/catalog.json';

const courses = {};
for (const dir of fs.readdirSync(UNITS).sort()) {
  for (const f of fs.readdirSync(path.join(UNITS, dir))) {
    if (!/^\d+\.json$/.test(f)) continue;
    const j = JSON.parse(fs.readFileSync(path.join(UNITS, dir, f), 'utf8'));
    const slug = j.course;
    if (!slug || !Number.isInteger(j.totalUnits) || !Number.isInteger(j.unit)) {
      console.error(`${dir}/${f}: missing course/unit/totalUnits`); process.exit(2);
    }
    const c = courses[slug] ??= { pages: dir, totalUnits: j.totalUnits, units: [] };
    if (c.totalUnits !== j.totalUnits) { console.error(`${dir}/${f}: totalUnits ${j.totalUnits} != ${c.totalUnits}`); process.exit(2); }
    c.units.push(j.unit);
  }
}
for (const [slug, c] of Object.entries(courses)) {
  // Units are listed, not assumed to be 1..N: Counseling Situations starts at
  // a Unit 0, so "count >= totalUnits" would be the wrong test there.
  c.units.sort((a, b) => a - b);
  if (c.units.length !== c.totalUnits) {
    console.error(`${slug}: ${c.units.length} unit files but totalUnits ${c.totalUnits}`); process.exit(2);
  }
}

// The completion codes and the course names the certificate pages write into
// cts_done_codes / cts_degree_courses, derived exactly as cts-completion.js
// derives them (code from the certificate filename, name from data-course or
// the <title>), plus the pages that call CTSCurriculum.markComplete(code,
// name) directly. The Worker serves this so a device restored from a student
// code can rebuild the name roster the degree pages count, and so the student
// tracker can turn a code into a course name.
const completions = {};
const html = (f) => fs.readFileSync(path.join('public', f), 'utf8');
const unescape = (t) => t.replace(/&mdash;/g, '\u2014').replace(/&ndash;/g, '\u2013').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
for (const f of fs.readdirSync('public').sort()) {
  if (!f.endsWith('.html')) continue;
  const h = html(f);
  // cts-genesis-completion.js is Genesis's copy of cts-completion.js and
  // derives code and name the same way. Skipping it left CTSGENESIS -- an
  // M.Div. core course -- out of the catalog.
  if (/cts-(genesis-)?completion\.js/.test(h)) {
    const lower = f.toLowerCase();
    if (!/certificate\.html$/.test(lower)) continue;
    let code = lower.replace(/(thm|mth|mdiv)?certificate\.html$/, '').toUpperCase();
    if (code === 'ETHICS_') code = 'ETHICS';
    // A page may name its code outright (data-course-code on <body>), as the
    // single-page courses' certificate pages do; cts-completion.js and
    // cts-certify.js read the same attribute.
    const named = /<body[^>]*\sdata-course-code="([A-Za-z0-9_]+)"/.exec(h);
    if (named) code = named[1].toUpperCase();
    // degree pages load the same script but are not courses
    if (['CTSASSOCIATE', 'CTSCERTIFICATEOFMINISTRY', 'CTSMDIV', 'CTSTHM', 'CTSJTS'].includes(code)) continue;
    const explicit = /data-course="([^"]+)"/.exec(h);
    let name;
    if (explicit) name = unescape(explicit[1]).trim();
    else {
      let t = unescape((/<title>([^<]*)<\/title>/.exec(h) || [, ''])[1]).replace(/^\s*CTS\s+/i, '');
      // "CTS Romans | Certificate of Completion" and "Chapala Theological
      // Seminary — Counseling Situations · Certificate": the course is the part
      // before the separator, unless that part is the seminary's own name. The
      // old certificate pages cut only at a dash, which is how "Romans |"
      // reached the seminary's count (Dr. Cook's review, 29 Sept 2026). Courses
      // are matched by code everywhere, never by this name; it is for reading.
      // A hyphen inside a word is not a separator: "Thirty-Nine Articles"
      // was cut to "the Thirty" on the Anglican 2 honors record (21 Dec 2026).
      const parts = t.split(/[\u2014\u2013(|\u00b7]|(?<!\p{L})-|-(?!\p{L})/u).map((x) => x.trim()).filter(Boolean);
      t = /^chapala theological seminary$/i.test(parts[0] || '') && parts[1] ? parts[1] : (parts[0] || '');
      t = t.replace(/certificate.*$/i, '').trim();
      name = t || f.replace(/\.html$/, '');
    }
    const prev = completions[code];
    if (prev && prev.name !== name) { console.error(`${f}: code ${code} named "${name}" but ${prev.page} named it "${prev.name}"`); process.exit(2); }
    // The first certificate page wins (CTSOTSCertificate, not its M.Div.
    // variant) -- unless what is there came from a course page's
    // markComplete, which sorts earlier: the certificate page is the page.
    if (!prev || prev.fromCourse) completions[code] = { name, page: f };
  }
  for (const m of h.matchAll(/markComplete\(\s*'([A-Z0-9_]+)'\s*,\s*'([^']+)'/g)) {
    const [, code, name] = m;
    const prev = completions[code];
    if (prev && prev.name !== name) { console.error(`${f}: code ${code} named "${name}" but ${prev.page} named it "${prev.name}"`); process.exit(2); }
    if (!prev) completions[code] = { name, page: f, fromCourse: true };
  }
}
for (const c of Object.values(completions)) delete c.fromCourse;

// Every unit course is also known by the completion code its certificate page
// writes (the slug "ots" is CTSOTS, "1peter" is CTS1PETER). The Worker needs
// both: unit progress is keyed by slug, completions and degrees by code.
for (const [slug, c] of Object.entries(courses)) {
  const code = 'CTS' + slug.toUpperCase();
  if (!completions[code]) { console.error(`${slug}: no certificate page writes completion code ${code}`); process.exit(2); }
  c.code = code;
}
// A course that gained units (src/data/unit-legacy.json) keeps its old unit
// list for completions recorded before the change, so a student who finished
// the shorter course keeps the course (worker/awards.js courseShortfall).
{
  const legacy = JSON.parse(fs.readFileSync('src/data/unit-legacy.json', 'utf8'));
  for (const [slug, l] of Object.entries(legacy)) {
    if (slug.startsWith('_')) continue;
    if (!courses[slug]) { console.error(`src/data/unit-legacy.json: no course ${slug}`); process.exit(2); }
    if (!l.units.every((u) => courses[slug].units.includes(u)) || !/^\d{4}-\d\d-\d\dT/.test(l.before)) { console.error(`src/data/unit-legacy.json: ${slug} needs units the course has and an ISO "before"`); process.exit(2); }
    courses[slug].legacy = { units: l.units, before: l.before };
  }
}
// The course's title in each language, from the catalog the front page is
// built from (src/content/courses), matched by its first unit page. The
// notes the seminary sends students name the course they stopped in, and a
// French certificate email or /fr/verify names the award, in the student's
// language (worker/outreach.js, worker/award-names.js). A course with no
// French title would put an English name in a French sentence, so all three
// are required.
{
  const titles = {}, cards = {};
  for (const f of fs.readdirSync('src/content/courses')) {
    const j = JSON.parse(fs.readFileSync(path.join('src/content/courses', f), 'utf8'));
    if (j.entry && j.title) { titles[j.entry] = j.title; cards[j.entry] = j; }
  }
  const ptTitles = JSON.parse(fs.readFileSync('src/data/interface/pt.json', 'utf8'))['@course'];
  const ptAliases = { CTS_WiseSpeak_Preaching: 'CTSPreaching', CTS_Narrative_Preaching: 'CTSNarrative', ethics_unit01: 'CTSEthics' };
  const portuguese = prefix => {
    const title = ptTitles[ptAliases[prefix] || prefix];
    if (!title) throw new Error(`${prefix}: no Portuguese course title in interface/pt.json`);
    return title;
  };
  const both = (t, prefix) => ({ en: t.en, es: t.es, fr: t.fr, pt: portuguese(prefix) });
  for (const [slug, c] of Object.entries(courses)) {
    const t = titles[`${c.pages}Unit${c.units[0]}.html`];
    if (!t?.en || !t?.es || !t?.fr) { console.error(`${slug}: no English, Spanish and French title in src/content/courses for ${c.pages}Unit${c.units[0]}.html`); process.exit(2); }
    const card = cards[`${c.pages}Unit${c.units[0]}.html`];
    // a course written in fewer languages (card.languages) is named in English where it has no title
    c.title = card.languages && !card.languages.includes('pt') ? { en: t.en, es: t.es, fr: t.fr, pt: t.en } : both(t, c.pages);
    completions[c.code].title = c.title;
    // offered on one track only (card.track): the Worker opens its exams to that track alone and counts it
    // toward no other award, and no public list or count includes it
    if (card.track) { c.track = card.track; completions[c.code].track = card.track; }
  }
  // The single-page courses, by the code their certificate page names.
  const PAGES = { COUNSELING: 'CTSCounseling.html', STORYTEL: 'CTS_Narrative_Preaching.html', WISESPEAK: 'CTS_WiseSpeak_Preaching.html', ETHICS: 'ethics_unit01.html' };
  for (const [code, entry] of Object.entries(PAGES)) {
    const t = titles[entry];
    if (!completions[code] || !t?.en || !t?.es || !t?.fr) { console.error(`${code}: no completion code or no English, Spanish and French title for ${entry}`); process.exit(2); }
    completions[code].title = both(t, entry.replace(/\.html$/, ''));
  }
}
// And every course a degree requires must be one a page can actually record,
// or that degree can never be awarded. (Wayne's audit of the beta asked about
// WISESPEAK and COUNSELING; they are single-page courses, recorded by code.)
{
  const src = fs.readFileSync('worker/awards.js', 'utf8');
  const listed = new Set([...src.matchAll(/'([A-Z0-9_]+)'/g)].map(m => m[1]));
  const unknown = [...listed].filter(c => !completions[c]);
  if (unknown.length) { console.error(`worker/awards.js requires courses no page records: ${unknown.join(', ')}`); process.exit(2); }
}

// The Master's textbooks (src/content/textbooks), by the completion code of the
// course each belongs to: a unit course by its slug, the two single-page
// courses by the code their certificate page names. On the master's tracks the
// course is complete only when the textbook test is passed (worker/awards.js,
// public/assets/js/cts-record.js); the pages and the Worker read this one map.
// The single-page courses (no numbered unit records), by the completion code
// their certificate page writes.
const SINGLE = { CTSCounseling: 'COUNSELING', CTS_Narrative_Preaching: 'STORYTEL', CTS_WiseSpeak_Preaching: 'WISESPEAK', ethics_unit01: 'ETHICS' };
const textbooks = {};
{
  // Preaching (WiseSpeak) is here for its five-reading test (10 Oct 2026).
  // Christian Ethics (ethics_unit01..10, hand-written pages outside the unit
  // engine) is known by the code its certificate page writes, ETHICS, for its
  // textbook (Alexander, 12 Oct 2026).
  const dir = 'src/content/textbooks';
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : []) {
    const t = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const unitCourse = Object.entries(courses).find(([, c]) => c.pages === t.course);
    const code = unitCourse ? unitCourse[1].code : SINGLE[t.course];
    if (!code || !completions[code]) { console.error(`textbook ${t.slug}: its course ${t.course} has no completion code`); process.exit(2); }
    // A replaced textbook (countsAs) is not a requirement of its own: it is
    // left out of the course's tests, and its pass counts for the book named.
    if (unitCourse && !t.countsAs) (unitCourse[1].tests ??= []).push(t.slug);
    if (t.requiredFrom != null && Number.isNaN(Date.parse(t.requiredFrom))) { console.error(`textbook ${t.slug}: bad activation date`); process.exit(2); }
    textbooks[t.slug] = { code, page: t.page, title: t.title, kind: 'textbook',
      ...('requiredFrom' in t ? { requiredFrom: t.requiredFrom } : {}),
      ...(t.countsAs ? { countsAs: t.countsAs } : {}) };
  }
  // Either test counts (Dr. Cook, 17 Oct 2026): the new book lists, as
  // `accepts`, each earlier test whose pass is a pass on its own. One step
  // only -- the book named must be a current textbook of the same course.
  for (const [slug, t] of Object.entries(textbooks)) {
    if (!t.countsAs) continue;
    const target = textbooks[t.countsAs];
    if (!target || target.countsAs || target.kind !== 'textbook' || target.code !== t.code || t.countsAs === slug) { console.error(`textbook ${slug}: countsAs "${t.countsAs}" must name a current textbook of the same course`); process.exit(2); }
    (target.accepts ??= []).push(slug);
  }
  // The required-reading tests (src/content/readings, Dr. Cook's Add-ons, 4 Oct
  // 2026) sit in the same map with kind "reading": the Worker and the pages
  // apply one rule to both, and only the words differ.
  //
  // A course may have more than one required test (9 Oct 2026): the Master's
  // five-reading test comes beside a textbook's, and a master's completion
  // needs every one, each passed separately. `tests` lists them, the textbook
  // first. A reading test with a `requiredFrom` counts only from that moment,
  // and not for a master's completion recorded before it (worker/awards.js);
  // null means not yet activated.
  const rdir = 'src/content/readings';
  for (const f of fs.existsSync(rdir) ? fs.readdirSync(rdir).filter((f) => f.endsWith('.json')).sort() : []) {
    const t = JSON.parse(fs.readFileSync(path.join(rdir, f), 'utf8'));
    // A unit course by its slug; a single-page course (no numbered unit
    // record, e.g. Preaching) by the code its certificate page names, as for
    // the textbooks above.
    const unitCourse = Object.entries(courses).find(([, c]) => c.pages === t.course);
    const code = unitCourse ? unitCourse[1].code : SINGLE[t.course];
    if (!code || !completions[code]) { console.error(`required readings ${t.slug}: its course ${t.course} is neither a unit course nor a single-page course with a completion code`); process.exit(2); }
    if (Object.values(textbooks).some((x) => x.code === code && x.kind === 'reading')) { console.error(`required readings ${t.slug}: ${t.course} already has a required-reading test; a course has one`); process.exit(2); }
    if (unitCourse) (unitCourse[1].tests ??= []).push(t.slug);
    if (t.requiredFrom != null && Number.isNaN(Date.parse(t.requiredFrom))) { console.error(`required readings ${t.slug}: requiredFrom is not a date and time: ${t.requiredFrom}`); process.exit(2); }
    textbooks[t.slug] = { code, page: t.page, title: t.title, kind: 'reading',
      ...('requiredFrom' in t ? { requiredFrom: t.requiredFrom } : {}) };
  }
}

// The master's final synthesis exams (src/content/finals) and ministry papers
// (src/content/papers) (Dr. Cook, 2 Nov 2026). They sit in a map of their own,
// `assessments`, NOT in `textbooks`: everything that reads `textbooks` treats
// a test as a course requirement (worker/awards.js testsFor, the certificate
// pages' cts-required-tests.js, Unit.astro), and beta's activation default
// (worker/test-activation.js activatedTests) makes every textbook entry with
// requiredFrom null required at the beta cutoff. So nothing here changes any
// student's credential: a pass is recorded (textbook_results, under the slug)
// and that is all. Making one required is a later decision and a code change.
// One final and one paper per course; requiredFrom says null until Dr. Cook
// dates it with tools/activate-required.mjs (#318).
const assessments = {};
const REQUIRED_SCHEDULE = fs.existsSync('src/data/required-from.json') ? JSON.parse(fs.readFileSync('src/data/required-from.json', 'utf8')) : {};
// Dr. Cook, 12 Nov 2026: the paper only (no final), and a three-course pilot first.
const PAPER_PILOT = new Set(JSON.parse(fs.readFileSync('src/data/paper-pilot.json', 'utf8')).papers);
{
  const KEYED = ['answer', 'accept', 'model', 'keywords', 'rubric', 'tr'];
  for (const [rel, kind] of [['src/content/finals', 'final'], ['src/content/papers', 'paper']]) {
    for (const f of fs.existsSync(rel) ? fs.readdirSync(rel).filter((x) => x.endsWith('.json')).sort() : []) {
      const a = JSON.parse(fs.readFileSync(path.join(rel, f), 'utf8'));
      const where = `${rel}/${f}`;
      const unitCourse = Object.entries(courses).find(([, c]) => c.pages === a.course);
      // A single-page course (Counseling, Ethics, Narrative Preaching,
      // Preaching) is known by its catalog card and completion code (3 Nov 2026).
      const code = unitCourse ? unitCourse[1].code : SINGLE[a.course];
      if (!a.slug || a.slug !== f.replace(/\.json$/, '') || !/^[a-z0-9]{2,40}$/.test(a.slug)) { console.error(`${where}: slug must be the file name (a-z, 0-9)`); process.exit(2); }
      if (!code || !completions[code]) { console.error(`${where}: course ${a.course} is neither a unit course nor a single-page course with a completion code`); process.exit(2); }
      if (textbooks[a.slug] || assessments[a.slug]) { console.error(`${where}: slug ${a.slug} is already a test`); process.exit(2); }
      /* One current final and one paper per course. A final rewritten after its
         questions were published gets a new slug (stored grades are matched by
         question id); the old file says replacedBy: <new slug>, keeps its page
         and its grading rows, and is no longer linked (Dr. Cook's readings v2,
         11 Dec 2026). It does not count as the course's final. */
      if (a.replacedBy !== undefined && (kind !== 'final' || !/^[a-z0-9]{2,40}$/.test(a.replacedBy) || a.replacedBy === a.slug)) { console.error(`${where}: replacedBy names the slug of the final that replaced this one`); process.exit(2); }
      if (!a.replacedBy && Object.values(assessments).some((x) => x.code === code && x.kind === kind && !x.replacedBy)) { console.error(`${where}: ${a.course} already has a ${kind}; a course has one`); process.exit(2); }
      /* null: not a requirement. A date only on a pilot paper, and only as
         tools/activate-required.mjs records it in src/data/required-from.json
         (#318): a stray date would hold master's students for no reason. A
         final is never a requirement (Dr. Cook, 12 Nov 2026). */
      if (!('requiredFrom' in a)) { console.error(`${where}: requiredFrom must be present (null: not a requirement)`); process.exit(2); }
      if (a.requiredFrom !== null && kind === 'final') { console.error(`${where}: a final is not a course requirement; requiredFrom must be null`); process.exit(2); }
      if (a.requiredFrom !== null && !PAPER_PILOT.has(a.slug)) { console.error(`${where}: only the pilot papers in src/data/paper-pilot.json can be dated`); process.exit(2); }
      if (a.requiredFrom !== null && (Number.isNaN(Date.parse(a.requiredFrom)) || REQUIRED_SCHEDULE[a.slug] !== a.requiredFrom)) { console.error(`${where}: requiredFrom must be null, or the moment tools/activate-required.mjs recorded in src/data/required-from.json`); process.exit(2); }
      if (!/^[A-Za-z0-9_]+$/.test(a.page || '') || !a.title?.en || !a.title?.es) { console.error(`${where}: needs a page name and an English and Spanish title`); process.exit(2); }
      const entry = { code, course: unitCourse ? unitCourse[0] : a.course, page: a.page, title: a.title, kind, requiredFrom: a.requiredFrom };
      if (kind === 'final') {
        if (a.keys !== 'private') { console.error(`${where}: a final's keys are private: say keys: "private"`); process.exit(2); }
        for (const [part, list] of [['fill', a.fill], ['sa', a.sa]]) {
          if (!Array.isArray(list) || !list.length) { console.error(`${where}: no ${part} questions`); process.exit(2); }
          list.forEach((q, i) => {
            if (!q?.prompt?.en || !q?.prompt?.es) { console.error(`${where}: ${part}[${i}] needs an English and Spanish prompt`); process.exit(2); }
            if (part === 'fill' && Object.values(q.prompt).some((p) => p.split('____').length !== 2)) { console.error(`${where}: fill[${i}] must have exactly one blank (____)`); process.exit(2); }
            for (const k of KEYED) if (q[k] !== undefined) { console.error(`${where}: ${part}[${i}] carries "${k}"; it belongs only in assessment-keys/finals/${f}`); process.exit(2); }
          });
        }
        if (!(a.pass?.fill >= 1 && a.pass.fill <= a.fill.length && a.pass?.sa >= 1 && a.pass.sa <= a.sa.length)) { console.error(`${where}: pass must give fill and sa marks within the question counts`); process.exit(2); }
        entry.pass = a.pass; entry.maxChars = a.maxChars;
        if (a.replacedBy) entry.replacedBy = a.replacedBy;
      } else {
        const sum = (a.criteria || []).reduce((n, c) => n + c.points, 0);
        if (sum !== 100 || (a.criteria || []).some((c) => !/^[a-z]{2,20}$/.test(c.id) || !Number.isInteger(c.points) || !c.name?.en || !c.look?.en)) { console.error(`${where}: criteria need ids, whole points adding to 100, and English names`); process.exit(2); }
        if (!(Number.isInteger(a.pass) && a.pass > 0 && a.pass <= 100)) { console.error(`${where}: pass must be 1-100`); process.exit(2); }
        if (!(a.topics || []).length || a.topics.some((t) => !/^[a-z]{2,20}$/.test(t.id) || !t.en || !t.es)) { console.error(`${where}: topics need ids and English and Spanish text`); process.exit(2); }
        Object.assign(entry, { pass: a.pass, minWords: a.minWords, maxChars: a.maxChars, minNotesWords: a.minNotesWords, maxNotesChars: a.maxNotesChars,
          formats: a.formats, topics: a.topics.map((t) => ({ id: t.id, en: t.en })),
          criteria: a.criteria.map((c) => ({ id: c.id, points: c.points, en: `${c.name.en}: ${c.look.en}` })) });
      }
      assessments[a.slug] = entry;
    }
  }
  /* The course oral exam (worker/grading/oral.js; Dr. Cook, 12 Dec 2026): one
     per unit course whose units hold at least five short-answer questions
     (the oral draws five), slug oral-<pages lower-case>, the slug a pass is
     recorded under in textbook_results. On the master's tracks it holds a
     course's completion from its requiredFrom moment, exactly as a dated
     paper does; it must be the moment recorded in src/data/required-from.json,
     or null. The single-page courses have no course oral. */
  const ORAL_QUESTIONS = 5;
  for (const [slug, c] of Object.entries(courses)) {
    let sa = 0;
    for (const u of c.units) sa += (JSON.parse(fs.readFileSync(path.join(UNITS, c.pages, `${u}.json`), 'utf8')).sa || []).length;
    if (sa < ORAL_QUESTIONS) continue;
    const oral = `oral-${c.pages.toLowerCase()}`;
    if (textbooks[oral] || assessments[oral]) { console.error(`${slug}: slug ${oral} is already a test`); process.exit(2); }
    const at = REQUIRED_SCHEDULE[oral] ?? null;
    if (at !== null && Number.isNaN(Date.parse(at))) { console.error(`src/data/required-from.json: ${oral} is not a date and time`); process.exit(2); }
    assessments[oral] = { code: c.code, course: slug, page: 'CTSOralExam', kind: 'oral', requiredFrom: at };
  }
  // a replaced final names a current final of the same course
  for (const [slug, a] of Object.entries(assessments)) {
    if (!a.replacedBy) continue;
    const to = assessments[a.replacedBy];
    if (!to || to.kind !== 'final' || to.replacedBy || to.code !== a.code) { console.error(`src/content/finals/${slug}.json: replacedBy "${a.replacedBy}" must name a current final of the same course`); process.exit(2); }
  }
}

// The same requirements for the pages that are not built from the catalog --
// the certificate pages in public/ -- as a script they load before
// cts-textbook-gate.js: by completion code, every test the course requires.
const required = {};
for (const [slug, t] of Object.entries(textbooks)) {
  if (t.countsAs) continue;      // a replaced textbook: not required; its pass counts through `accepts`
  (required[t.code] ??= []).push({ slug, page: t.page, kind: t.kind, ...('requiredFrom' in t ? { requiredFrom: t.requiredFrom } : {}),
    ...(t.accepts ? { accepts: t.accepts } : {}) });
}
// A course's ministry paper, apart (#318): it holds a master's certificate
// only once a requiredFrom date is set, as worker/awards.js assessmentsFor.
// Finals are never listed: they are not a requirement (Dr. Cook, 12 Nov 2026).
// The course oral (kind "oral", from 1 Jan 2027) follows the paper, under the same rule.
const requiredAssessments = {};
const KIND_ORDER = { paper: 0, oral: 1 };
for (const [slug, t] of Object.entries(assessments).filter(([, t]) => t.kind in KIND_ORDER)
  .sort(([a, x], [b, y]) => (KIND_ORDER[x.kind] - KIND_ORDER[y.kind]) || (a < b ? -1 : 1)))
  (requiredAssessments[t.code] ??= []).push({ slug, page: t.page, kind: t.kind, requiredFrom: t.requiredFrom, ...(t.kind === 'oral' ? { course: t.course } : {}) });
const REQUIRED_OUT = 'public/assets/js/cts-required-tests.js';
const requiredText = '/* Generated by tools/gen-worker-catalog.mjs from worker/catalog.json -- do not edit.\n' +
  ' * The tests each course requires on the M.Div. and Th.M. tracks, by completion\n' +
  ' * code: a textbook test, a required-reading test, or both. A test with a\n' +
  ' * requiredFrom counts only from that moment (null: not yet activated); a\n' +
  ' * master\'s completion the student record held before it is not held by it.\n' +
  ' * Read by cts-textbook-gate.js and cts-record.js. */\n' +
  'window.CTS_REQUIRED_TESTS = ' + JSON.stringify(required, null, 1) + ';\n' +
  '/* Each course\'s ministry paper, then its oral exam (kind "oral", page\n' +
  ' * CTSOralExam.html?course=<course>): required on the M.Div. and Th.M. tracks\n' +
  ' * only once dated (requiredFrom null: not in force). Finals are never required. */\n' +
  'window.CTS_REQUIRED_ASSESSMENTS = ' + JSON.stringify(requiredAssessments, null, 1) + ';\n';
/* The certificate pages are hand-written HTML in public/, outside the build's
   fingerprinting (src/lib/version.ts), so a browser could keep last week's
   copy of this script -- one that says a test is not yet in force after it
   is. Each page that loads it names a fingerprint of its contents, written
   here and checked by --check. */
import crypto from 'node:crypto';
const requiredVersion = crypto.createHash('sha256').update(requiredText).digest('hex').slice(0, 10);
const REQUIRED_REF = /assets\/js\/cts-required-tests\.js(\?v=[0-9a-f]+)?/g;
const requiredPages = fs.readdirSync('public').filter((f) => f.endsWith('.html') && fs.readFileSync(path.join('public', f), 'utf8').includes('assets/js/cts-required-tests.js'));
const versioned = (h) => h.replace(REQUIRED_REF, `assets/js/cts-required-tests.js?v=${requiredVersion}`);

/* A held elective (src/data/elective-held.json) keeps its units and nothing
   else: no textbook, reading test, room or course-readings box. */
{
  const held = heldPrefixes(), found = [];
  for (const [slug, t] of Object.entries(textbooks)) {
    const c = Object.entries(courses).find(([, x]) => x.code === t.code)?.[1];
    if (c && held.has(c.pages)) found.push(`${t.kind} ${slug}`);
  }
  for (const p of held) {
    if (fs.existsSync(`src/body/rooms/${p}Readings.html`)) found.push(`room src/body/rooms/${p}Readings.html`);
    if (fs.existsSync('src/lib/partials.ts') && new RegExp(`\\n  ${p}: "`).test(fs.readFileSync('src/lib/partials.ts', 'utf8'))) found.push(`READING_ROOM.${p} in src/lib/partials.ts`);
  }
  if (found.length) { console.error(`held electives (${Object.keys(HELD).join(', ')}) must have no public footprint:\n  ${found.join('\n  ')}`); process.exit(2); }
}
const text = JSON.stringify({ generated: 'tools/gen-worker-catalog.mjs -- do not edit', courses, completions, textbooks, assessments }, null, 2) + '\n';
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (cur !== text) { console.error(`${OUT} is out of date: run node tools/gen-worker-catalog.mjs`); process.exit(1); }
  const curRequired = fs.existsSync(REQUIRED_OUT) ? fs.readFileSync(REQUIRED_OUT, 'utf8') : '';
  if (curRequired !== requiredText) { console.error(`${REQUIRED_OUT} is out of date: run node tools/gen-worker-catalog.mjs`); process.exit(1); }
  for (const f of requiredPages) {
    const h = fs.readFileSync(path.join('public', f), 'utf8');
    if (versioned(h) !== h) { console.error(`public/${f} loads an old cts-required-tests.js: run node tools/gen-worker-catalog.mjs`); process.exit(1); }
  }
  console.log(`${OUT}: current (${Object.keys(courses).length} courses, ${Object.keys(completions).length} completion codes)`);
} else {
  fs.writeFileSync(OUT, text);
  fs.writeFileSync(REQUIRED_OUT, requiredText);
  for (const f of requiredPages) {
    const h = fs.readFileSync(path.join('public', f), 'utf8');
    if (versioned(h) !== h) fs.writeFileSync(path.join('public', f), versioned(h));
  }
  console.log(`wrote ${OUT}: ${Object.keys(courses).length} courses, ${Object.keys(completions).length} completion codes`);
}
