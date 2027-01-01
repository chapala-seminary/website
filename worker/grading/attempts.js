/* Attempts: the lifecycle of one sitting of one test, the grades written to
 * D1, and the credit that follows (docs/ai-grading.md, sections 5-7).
 *
 * The server is the grader of record. Nothing a browser says about its own
 * result is read here: the track comes from the stored student record, the
 * keys from grading_keys, and credit (unit_progress, textbook_results,
 * course_completions, all source = 'server') is written only by settle().
 */
import catalog from '../catalog.json';
import { courseShortfall, textbookShortfall, resolveCourse, studentLevel, withJts } from '../awards.js';
import { testContext } from '../test-context.js';
import { notifyBatch } from '../notify.js';
import { exactFill, normAnswer, wordCount, copiedOnly } from './text.js';
import { SITE_LANGUAGES } from '../../src/lib/languages.mjs';
import { counts, requirements, evaluate, lockKind, lockMinutes, need, looksLikeInstruction,
  MIN_SA_WORDS, MASTERS_EXTRA_SA_WORDS, isMasters, MAX_FILL_CHARS, MAX_SA_CHARS, HOURLY_CAP } from './rules.js';
import { gradeBatch, modelsOf, GRADING_BUDGET_MS, CHUNK } from './model.js';
import { SINGLES } from './singles.js';

export const nowIso = () => new Date().toISOString();
import { pickText } from './prompt.js';
import { ORAL, DEGREE_ORAL, DEGREES_WITH_ORAL, drawOral, oralSlug, degreeOralSlug, oralDeadline, followupsOf, oralCounts, gradeFollowup, isExempt, isOralScope, watchedAttempt } from './oral.js';
const pick = (obj, lang) => pickText(obj, lang).text;
const slugOfPages = new Map(Object.entries(catalog.courses).map(([slug, c]) => [c.pages, slug]));

/* ---- scopes and keys ------------------------------------------------------ */

/** What a scope string names, or null. */
export function parseScope(scope) {
  let m;
  if ((m = /^u:([A-Za-z0-9_]{1,40})\/(\d{1,3})$/.exec(scope))) {
    const slug = slugOfPages.get(m[1]);
    return slug ? { type: 'unit', prefix: `u:${m[1]}/${m[2]}/`, pages: m[1], unit: Number(m[2]), slug } : null;
  }
  if ((m = /^(tb|rd):([a-z0-9]{2,60})(?:@([a-z0-9][a-z0-9-]{0,63}))?$/.exec(scope))) {
    if (m[3] && m[1] !== 'rd') return null;
    const t = catalog.textbooks[m[2]];
    return t && (m[1] === 'rd') === (t.kind === 'reading') ? { type: m[1], prefix: `${scope}/`, canonicalScope: `${m[1]}:${m[2]}`, revision: m[3] || null, testSlug: m[2], code: t.code } : null;
  }
  // the oral exam at the end of a course (worker/grading/oral.js): short answers drawn from every unit
  if ((m = /^or:([A-Za-z0-9_]{1,40})$/.exec(scope))) {
    const slug = slugOfPages.get(m[1]);
    const course = slug ? catalog.courses[slug] : null;
    return course && course.units && course.units.length
      ? { type: 'or', prefix: `u:${m[1]}/`, pages: m[1], slug, testSlug: oralSlug(m[1]), code: course.code } : null;
  }
  // the degree oral (worker/grading/oral.js): questions from the student's own completed courses, kept on the attempt
  if ((m = /^od:([a-z]{2,8})$/.exec(scope)))
    return DEGREES_WITH_ORAL.includes(m[1]) ? { type: 'od', degree: m[1], prefix: null, testSlug: degreeOralSlug(m[1]), code: null } : null;
  if ((m = /^sp:([A-Za-z0-9_-]{1,60})$/.exec(scope))) return { type: 'sp', prefix: `sp:${m[1]}/`, page: m[1] };
  // a final synthesis exam (Dr. Cook, 2 Nov 2026): every fill-in and every essay, in its catalog map of its own
  if ((m = /^fn:([a-z0-9]{2,40})$/.exec(scope))) {
    const t = catalog.assessments?.[m[1]];
    return t && t.kind === 'final' ? { type: 'fn', prefix: `fn:${m[1]}/`, testSlug: m[1], code: t.code } : null;
  }
  return null;
}

/* The upper bound of every qid beginning with `prefix` (which ends in "/"):
   the "/" becomes the next character. A range, not LIKE, since "_" is a
   wildcard in LIKE and appears in qids. */
const upper = (prefix) => prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1);
const indexOf = (qid) => Number(qid.slice(qid.lastIndexOf('/') + 1));

/** The questions a scope holds: { qids: {mc, fill, sa}, meta }. Null when the
 *  keys have not been synced (tools/sync-grading-keys.mjs). */
export async function loadScope(env, scope) {
  const info = parseScope(scope);
  if (!info) return null;
  if (info.type === 'od') return { ...info, scope, qids: { mc: [], fill: [], sa: [] }, meta: null, groups: {} };
  // Only the test's meta row and a textbook's fill rows (for their group) need their JSON read here;
  // a unit's 40 keys are most of its weight and are fetched one at a time when a question is answered.
  const rows = (await env.DB.prepare(info.type === 'or'
    ? `SELECT qid, kind, NULL AS data_json FROM grading_keys WHERE qid >= ? AND qid < ? AND kind = 'sa'`
    : `SELECT qid, kind, CASE WHEN kind = 'meta' OR (kind = 'fill' AND source != 'unit') THEN data_json END AS data_json
     FROM grading_keys WHERE qid >= ? AND qid < ?`).bind(info.prefix, upper(info.prefix)).all()).results ?? [];
  const qids = { mc: [], fill: [], sa: [] };
  let meta = null;
  const groups = {};
  for (const r of rows) {
    if (r.kind === 'meta') { meta = JSON.parse(r.data_json); continue; }
    if (qids[r.kind]) {
      qids[r.kind].push(r.qid);
      if (r.kind === 'fill' && r.data_json) groups[r.qid] = JSON.parse(r.data_json).group ?? null;
    }
  }
  const unitNo = (q) => Number((/^u:[^/]+\/(\d+)\//.exec(q) || [0, 0])[1]);
  for (const k of Object.keys(qids)) qids[k].sort((a, b) => unitNo(a) - unitNo(b) || indexOf(a) - indexOf(b));
  if (!qids.mc.length && !qids.fill.length && !qids.sa.length) return null;
  if (info.revision && meta?.keyRevision !== info.revision) return null;
  if (info.revision && (!Number.isInteger(meta.n) || meta.n < 1 || qids.mc.length || qids.sa.length ||
      qids.fill.length !== meta.n || qids.fill.some((qid,i)=>qid!==`${info.prefix}fill/${i}`))) return null;
  return { ...info, scope, qids, meta, groups };
}

export async function loadKeys(env, qids) {
  const out = new Map();
  for (let i = 0; i < qids.length; i += 50) {
    const part = qids.slice(i, i + 50);
    const rows = (await env.DB.prepare(`SELECT qid, kind, data_json, rubric_version FROM grading_keys WHERE qid IN (${part.map(() => '?').join(',')})`)
      .bind(...part).all()).results ?? [];
    for (const r of rows) out.set(r.qid, { qid: r.qid, kind: r.kind, key: JSON.parse(r.data_json), rubricVersion: r.rubric_version });
  }
  return out;
}

/* ---- the draw of a textbook or reading test --------------------------------
   Twenty from forty, the same way the page used to draw them
   (public/assets/js/cts-textbook.js newDraw): by group when the bank says
   how many to take from each reading or chapter. Seeded by the attempt id, so
   the draw is a function of the attempt and needs no column of its own. */
function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled(list, rnd) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export function drawFor(scope, attemptId) {
  const all = scope.qids.fill;
  const meta = scope.meta;
  if (!meta || !meta.draw) return all;
  const rnd = seeded(`${attemptId}|${scope.scope}`);
  const per = meta.perReading || meta.perChapter;
  const take = Math.min(meta.draw, all.length);
  if (per) {
    const groups = new Map();
    for (const q of all) { const g = scope.groups[q]; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(q); }
    let picked = [];
    for (const g of [...groups.keys()].sort((a, b) => a - b)) picked = picked.concat(shuffled(groups.get(g), rnd).slice(0, per));
    return shuffled(picked, rnd).slice(0, take);
  }
  return shuffled(all, rnd).slice(0, take);
}

/* ---- the degree oral's draw ----------------------------------------------------
   Questions from the units of the courses the student completed at a master's
   level, one per course. A watched student (worker/grading/oral.js) gets more
   questions, from the courses finished fastest. */
export async function degreeDraw(env, studentId, attemptId, watched) {
  const done = (await env.DB.prepare("SELECT code FROM course_completions WHERE student_id = ? AND (track IN ('thm', 'mdiv', 'jts') OR jts_at IS NOT NULL) AND source <> 'transfer'").bind(studentId).all()).results ?? [];
  const codes = new Set(done.map((r) => String(r.code).toUpperCase()));
  const courses = Object.entries(catalog.courses).filter(([, c]) => codes.has(c.code) && c.units && c.units.length);
  let pick = courses;
  const n = watched ? Math.round(DEGREE_ORAL.questions * 1.5) : DEGREE_ORAL.questions;
  if (watched) {
    const speed = new Map(((await env.DB.prepare('SELECT course, COUNT(*) AS n, MIN(completed_at) AS a, MAX(completed_at) AS b FROM unit_progress WHERE student_id = ? GROUP BY course').bind(studentId).all()).results ?? [])
      .map((r) => [r.course, (Date.parse(r.b) - Date.parse(r.a)) / Math.max(1, r.n)]));
    // a course with no unit rows (imported, or never synced) sorts last, without a NaN comparison
    const pace = (slug) => (speed.has(slug) && Number.isFinite(speed.get(slug)) ? speed.get(slug) : Number.MAX_SAFE_INTEGER);
    pick = courses.slice().sort(([a], [b]) => pace(a) - pace(b) || (a < b ? -1 : a > b ? 1 : 0)).slice(0, n);
  }
  const qids = [];
  for (const [, c] of pick) {
    const prefix = `u:${c.pages}/`;
    const rows = (await env.DB.prepare("SELECT qid FROM grading_keys WHERE qid >= ? AND qid < ? AND kind = 'sa'").bind(prefix, upper(prefix)).all()).results ?? [];
    for (const r of rows) qids.push(r.qid);
  }
  return { qids: drawOral(qids, attemptId, 'od', n, (q) => (/^u:([^/]+)\//.exec(q) || [])[1]), watched: !!watched };
}

/* ---- students and attempts --------------------------------------------------- */

export async function loadStudent(env, id) {
  return await env.DB.prepare('SELECT id, name, email, email_verified_at, country, track, goal, lang FROM students WHERE id = ?').bind(id).first();
}
export const trackOf = (student) => studentLevel(student.track, student.goal);

export async function loadAttempt(env, id) {
  return await env.DB.prepare('SELECT * FROM attempts WHERE id = ?').bind(String(id || '')).first();
}

/** The questions an attempt shows, in the order the page renders them.
 *  `full` ignores what is banked (used for the totals the rules count against). */
export function itemsOf(scope, attempt, rows) {
  if (attempt.shadow && (scope.type === 'tb' || scope.type === 'rd'))
    return { mc: [], fill: [...new Set(rows.filter((r) => r.kind === 'fill').map((r) => r.qid))], sa: [] };
  if (scope.type === 'or') return { mc: [], fill: [], sa: drawOral(scope.qids.sa, attempt.id, scope.scope) };
  if (scope.type === 'od') { let d = null; try { d = JSON.parse(attempt.draw_json || 'null'); } catch { d = null; } return { mc: [], fill: [], sa: Array.isArray(d) ? d : (d && d.qids) || [] }; }
  // A final asks everything it holds: no draw.
  return { mc: scope.qids.mc, fill: scope.type === 'tb' || scope.type === 'rd' ? drawFor(scope, attempt.id) : scope.qids.fill, sa: scope.qids.sa };
}

async function gradesOf(env, attemptId) {
  return (await env.DB.prepare('SELECT * FROM answer_grades WHERE attempt_id = ? ORDER BY id').bind(attemptId).all()).results ?? [];
}

/** Earlier work that still counts: a multiple-choice pass, the short
 *  answers already met, and -- on a unit (u:, sp:) -- the fill-ins already
 *  answered right, so a retake after a short-answer failure asks only what is
 *  still missing (6 Nov 2026: a student who had all ten fill-ins right failed
 *  his retake for leaving them blank). Tests (tb:, rd:, fn:) draw new
 *  questions each attempt and bank no fill-ins. Real attempts only (the shadow trial banks nothing),
 *  and only attempts before this one and after the last pass: once a unit is
 *  passed, another attempt at it is practice and starts from nothing. */
const SLUG_BY_PAGES = new Map(Object.entries(catalog.courses || {}).map(([slug, c]) => [c.pages, slug]));
/** Whether a unit scope (u:<pages>/<n>) is credited in the record from before
 *  live grading: a unit_progress row whose source is not 'server'. */
export async function legacyUnitCredit(env, studentId, scope) {
  const m = /^u:([^/]+)\/(\d+)$/.exec(String(scope || ''));
  const slug = m && SLUG_BY_PAGES.get(m[1]);
  if (!slug) return false;
  const row = await env.DB.prepare('SELECT source FROM unit_progress WHERE student_id = ? AND course = ? AND unit = ?')
    .bind(studentId, slug, Number(m[2])).first();
  // 'offline' is a coordinator-graded paper (worker/offline-papers.js): it is
  // Certificate credit only and banks nothing toward a higher level.
  return !!row && row.source !== 'server' && row.source !== 'offline';
}

export async function bankedFor(env, studentId, scope, attemptId) {
  // An oral draws new questions and banks nothing: a retake is a new oral.
  if (/^o[rd]:/.test(scope)) return { mc: false, sa: [], saText: {}, fill: [], fillText: {} };
  let prior = (await env.DB.prepare(
    `SELECT id, status, track, mc_right, mc_total FROM attempts
     WHERE student_id = ? AND scope = ? AND shadow = 0 AND rowid < COALESCE((SELECT rowid FROM attempts WHERE id = ?), 9223372036854775807)
     ORDER BY rowid DESC`).bind(studentId, scope, attemptId || '').all()).results ?? [];
  const current = attemptId ? await env.DB.prepare('SELECT track FROM attempts WHERE id = ?').bind(attemptId).first() : null;
  const want = current ? (RANK[studentLevel(current.track)] ?? 0) : 0;
  /* On the JTS track nothing is carried over from another track, not multiple
     choice, not fill-ins, not a unit credited before live grading: the whole
     exam is taken at JTS level (Dr. Cook, 27 Dec 2026). A JTS student's own
     earlier JTS attempts at the unit still bank, as on every track. */
  const jts = !!current && studentLevel(current.track) === 'jts';
  if (jts) prior = prior.filter((a) => studentLevel(a.track) === 'jts');
  const ids = [];
  let mc = false, passedBefore = false;
  for (const a of prior) {
    if (a.status === 'passed') {
      passedBefore = true;
      /* A pass at a lower level than this attempt (Certificate or Associate,
         taken again for the Th.M. or M.Div.) keeps what that level graded:
         its multiple choice, and on the Associate its fill-ins. The student
         then writes only what the higher level adds (Dr. Cook, 8 Dec 2026,
         for students whose record wrongly said Associate). A pass at the same
         level or higher still makes this attempt practice, from nothing. */
      const at = RANK[studentLevel(a.track)] ?? 0;
      if (at < want) {
        if (a.mc_total > 0 && a.mc_right * 10 >= a.mc_total * 9) mc = true;
        if (at >= RANK.assoc) ids.push(a.id);
      }
      break;
    }
    ids.push(a.id);
    if (a.mc_total > 0 && a.mc_right * 10 >= a.mc_total * 9) mc = true;
  }
  /* A unit credited before live grading (unit_progress.source other than
     'server') was passed on its multiple choice in the browser, at the
     Certificate level, and has no attempt here to bank. Dr. Cook's rule (9 Nov
     2026): work done at Certificate level keeps its credit, and master's credit
     asks only the master's-level work still missing. So an attempt above the
     Certificate level on such a unit keeps its multiple choice too. */
  if (!mc && !passedBefore && want > RANK.cert && !jts) mc = await legacyUnitCredit(env, studentId, scope);
  if (!ids.length) return { mc, sa: [], saText: {}, fill: [], fillText: {} };
  const sa = (await env.DB.prepare(
    `SELECT qid, answer_text FROM answer_grades WHERE kind = 'sa' AND verdict = 'met' AND attempt_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`)
    .bind(...ids).all()).results ?? [];
  // the student's own words that met the standard (the latest, if more than one attempt got there)
  const saText = {};
  for (const r of sa) saText[r.qid] = r.answer_text;
  const fillText = {};
  if (/^(u|sp):/.test(scope)) {
    const fill = (await env.DB.prepare(
      `SELECT qid, answer_text FROM answer_grades WHERE kind = 'fill' AND verdict = 'right' AND attempt_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`)
      .bind(...ids).all()).results ?? [];
    for (const r of fill) fillText[r.qid] = r.answer_text;
  }
  return { mc, sa: Object.keys(saText), saText, fill: Object.keys(fillText), fillText };
}

/** Where the student stands on this attempt, by the rules for their track. */
export async function standing(env, attempt, scope) {
  const rows = await gradesOf(env, attempt.id);
  const items = itemsOf(scope, attempt, rows);
  const banked = attempt.shadow ? { mc: false, sa: [], saText: {}, fill: [], fillText: {} } : await bankedFor(env, attempt.student_id, attempt.scope, attempt.id);
  banked.fill = (banked.fill || []).filter((q) => items.fill.includes(q));
  const meta = scope.type === 'tb' || scope.type === 'rd' ? (scope.meta || { pass: items.fill.length })
    : scope.type === 'fn' ? { kind: 'final', pass: (scope.meta && scope.meta.pass) || { fill: items.fill.length, sa: items.sa.length } }
    : scope.type === 'or' ? { kind: 'final', pass: { fill: 0, sa: ORAL.pass } }
    : scope.type === 'od' ? { kind: 'final', pass: { fill: 0, sa: Math.ceil(items.sa.length * DEGREE_ORAL.pass / DEGREE_ORAL.questions) } } : null;
  const totals = { mc: isTest(scope) ? 0 : items.mc.length, fill: items.fill.length, sa: items.sa.length };
  const req = requirements(attempt.track, totals, meta);
  const mine = (kind, v) => rows.filter((r) => r.kind === kind && r.verdict === v).length;
  let saMetSet = new Set([...banked.sa, ...rows.filter((r) => r.kind === 'sa' && r.verdict === 'met').map((r) => r.qid)]);
  let saPending = rows.filter((r) => r.kind === 'sa' && r.verdict === 'pending' && !saMetSet.has(r.qid)).length;
  // An oral question counts only when the answer and its follow-up both meet the standard (worker/grading/oral.js).
  if (isOralScope(scope)) { const oc = oralCounts(items, rows, await followupsOf(env, attempt.id), watchedAttempt(attempt)); saMetSet = oc.metSet; saPending = oc.pending; }
  const state = {
    mcRight: mine('mc', 'right'), mcBanked: banked.mc, mcPending: 0,
    fillRight: new Set([...banked.fill, ...rows.filter((r) => r.kind === 'fill' && r.verdict === 'right').map((r) => r.qid)]).size,
    fillPending: rows.filter((r) => r.kind === 'fill' && r.verdict === 'pending' && !banked.fill.includes(r.qid)).length,
    saMet: saMetSet.size, saPending,
  };
  return { rows, items, banked, totals, req, state, verdict: evaluate(req, state) };
}

/* A test recorded in textbook_results under its own slug: a textbook test, a
   reading test, or a final. */
const isTest = (scope) => scope.type === 'tb' || scope.type === 'rd' || scope.type === 'fn' || scope.type === 'or';

/* ---- credit ------------------------------------------------------------------- */

/** The tests a completion at `level` may rest on. For JTS only one graded here
 *  (source 'server': an online test or oral, or a paper graded by the seminary):
 *  a result a browser reported before live grading is kept, but is no evidence. */
export async function testsPassed(env, studentId, level) {
  const rows = (await env.DB.prepare('SELECT textbook, source FROM textbook_results WHERE student_id = ?').bind(studentId).all()).results ?? [];
  return rows.filter((r) => studentLevel(level) !== 'jts' || r.source === 'server').map((r) => r.textbook);
}

/** Record the course as complete when the record now supports it: every unit,
 *  and on the master's tracks every test the course requires. Returns whether
 *  the course is complete and whether this call made it so. */
export async function completeCourseIfDone(env, student, code, level, current) {
  const c = resolveCourse(code);
  // A single-page course (Counseling, Narrative and WiseSpeak Preaching, Ethics) keeps its
  // units under its own name in unit_progress and has no entry in catalog.courses
  if (c && !c.units && SINGLES[c.code]) return await completeSingleIfDone(env, student, c.code, level, current);
  if (!c || !c.units) return { done: false, newly: false };
  const credit = (await env.DB.prepare('SELECT unit, source FROM unit_progress WHERE student_id = ? AND course = ?').bind(student.id, c.slug).all()).results ?? [];
  const units = credit.map((r) => r.unit);
  const tbs = await testsPassed(env, student.id, level);
  const held = withJts((await env.DB.prepare("SELECT code, track, completed_at, jts_at FROM course_completions WHERE student_id = ? AND source <> 'transfer'").bind(student.id).all()).results);
  if (courseShortfall(c.slug, units, level, tbs, testContext(env, held))) {
    return { done: held.some((r) => r.code === c.code), newly: false };
  }
  const at = await earnedLevel(env, student, c.code, level, held, unitEvidence(env, student.id, c.slug, `u:${catalog.courses[c.slug].pages}/`, (scope) => Number(scope.slice(scope.lastIndexOf('/') + 1)), false, current));
  const source = RANK[at] === 0 && credit.some((r) => r.source === 'offline') ? 'offline' : 'server';
  return at ? await writeCompletion(env, student, c.code, at, held, source) : { done: held.some((r) => r.code === c.code), newly: false };
}

/* The level a completion may be written at (ChatGPT's review of #125, 19 Oct
   2026). Units and the required tests are not enough to raise a completion: a
   student who finished a course on the Certificate track and moved to the
   Th.M. would otherwise become a master's completion by passing the reading
   tests alone. So an Associate or master's completion needs, for each unit, a
   passed live attempt at that level or above (attempts.track, the record's
   level when the attempt began).
   - A unit credited before live grading (unit_progress.source other than
     'server') still counts towards a FIRST completion, as it always has: that
     record holds no level, and earlier credit is kept.
   - A unit graded on paper by a coordinator (source 'offline', Dr. Cook, 26 Dec
     2026) is Certificate work and never evidence for a higher level.
   - Raising an existing completion (cert -> assoc, assoc -> master's) counts
     only live attempts: earlier credit never raises a level.
   Returns the level to write: the one asked, or, when that is not earned, the
   best level the units support; null when not even that may be written. */
// jts (the JTS Transfer Associate) is done to the master's standard, so a JTS
// attempt is evidence at any level; only a JTS attempt is evidence for JTS.
const RANK = { cert: 0, assoc: 1, thm: 2, mdiv: 2, jts: 2 };
async function earnedLevel(env, student, code, level, held, evidence) {
  const want = studentLevel(level);
  if (RANK[want] === 0) return want;
  const prior = held.find((r) => r.code === code);
  const { units, best, jts } = await evidence;     // best: unit -> highest live rank passed; units: unit -> source; jts: units passed live on the JTS track
  const upgrade = !!prior;
  const ok = (rank) => [...units.keys()].every((u) => (best.get(u) ?? -1) >= rank || (!upgrade && units.get(u) !== 'server' && units.get(u) !== 'offline'));
  // JTS: every unit passed on the JTS track itself, for a first completion and
  // beside one already held. No other level counts toward JTS (Dr. Cook, 2 Dec
  // 2026): not a Th.M. or M.Div. pass, not credit from before live grading.
  if (want === 'jts' ? [...units.keys()].every((u) => jts.has(u)) : ok(RANK[want])) return want;
  if (want !== 'assoc' && ok(RANK.assoc)) return 'assoc';
  return prior ? null : 'cert';
}

/* For one course: the source of each unit's credit, and the highest level of a
   passed live attempt on it. `prefix` is the attempts.scope prefix of its unit
   scopes; `unitOf` reads the unit from a scope (null to skip it). */
async function unitEvidence(env, studentId, course, prefix, unitOf, meta, current) {
  const units = new Map(((await env.DB.prepare('SELECT unit, source FROM unit_progress WHERE student_id = ? AND course = ?').bind(studentId, course).all()).results ?? [])
    .map((r) => [Number(r.unit), r.source]));
  const rows = meta
    ? ((await env.DB.prepare(
        `SELECT a.scope, a.track, k.data_json FROM attempts a JOIN grading_keys k ON k.qid = a.scope || '/meta/0'
         WHERE a.student_id = ? AND a.status = 'passed' AND a.shadow = 0 AND a.scope >= ? AND a.scope < ?`)
        .bind(studentId, prefix, upper(prefix)).all()).results ?? [])
    : ((await env.DB.prepare(
        `SELECT scope, track FROM attempts WHERE student_id = ? AND status = 'passed' AND shadow = 0 AND scope >= ? AND scope < ?`)
        .bind(studentId, prefix, upper(prefix)).all()).results ?? []);
  // The attempt being credited now is marked passed only after its credit is
  // written (creditPass), so it is counted here as the pass it is.
  if (current && current.scope >= prefix && current.scope < upper(prefix)) rows.push(current);
  const best = new Map(), jts = new Set();
  for (const r of rows) {
    const u = unitOf(r.scope, r.data_json);
    if (u == null || Number.isNaN(u)) continue;
    const rank = RANK[studentLevel(r.track)] ?? 0;
    if (studentLevel(r.track) === 'jts') jts.add(u);
    if (rank > (best.get(u) ?? -1)) best.set(u, rank);
  }
  return { units, best, jts };
}

/** The same check for a single-page course: every one of its units passed (unit_progress
 *  under the course's own name) and, on the master's tracks, its required tests. */
export async function completeSingleIfDone(env, student, code, level, current) {
  const s = SINGLES[code];
  const units = ((await env.DB.prepare('SELECT unit FROM unit_progress WHERE student_id = ? AND course = ?').bind(student.id, s.course).all()).results ?? []).map((r) => r.unit);
  const held = withJts((await env.DB.prepare("SELECT code, track, completed_at, jts_at FROM course_completions WHERE student_id = ? AND source <> 'transfer'").bind(student.id).all()).results);
  const have = new Set(units.map(Number));
  if (s.units.some((u) => !have.has(u))) return { done: held.some((r) => r.code === code), newly: false };
  const tbs = await testsPassed(env, student.id, level);
  if (textbookShortfall(code, level, tbs, testContext(env, held))) return { done: held.some((r) => r.code === code), newly: false };
  const at = await earnedLevel(env, student, code, level, held, unitEvidence(env, student.id, s.course, 'sp:', (scope, data) => {
    try { const m = JSON.parse(data || '{}'); return m.course === s.course && m.unit != null ? Number(m.unit) : null; } catch { return null; }
  }, true, current));
  return at ? await writeCompletion(env, student, code, at, held) : { done: held.some((r) => r.code === code), newly: false };
}

export async function writeCompletion(env, student, code, level, held, source = 'server') {
  held = held || withJts((await env.DB.prepare("SELECT code, track, completed_at, jts_at FROM course_completions WHERE student_id = ? AND source <> 'transfer'").bind(student.id).all()).results);
  const had = held.some((r) => r.code === code);
  // A course accepted from another school (source 'transfer', worker/transfers.js) gives way to the
  // same course finished here, unless that was at a lower level.
  // A completion's level only rises (the same rule as /api/sync). 'jts' never
  // replaces an existing row, and a 'jts' row is never changed (Dr. Cook, 2 Dec
  // 2026). Beside a Certificate or Associate completion it is recorded as
  // jts_at, so the course counts for both (27 Dec 2026); never beside a
  // master's one, and a course with JTS credit does not rise to a master's:
  // no course counts toward two of these degrees.
  if (level === 'jts' && had) {
    await env.DB.prepare(
      `UPDATE course_completions SET jts_at = ? WHERE student_id = ? AND code = ? AND jts_at IS NULL AND track IN ('cert', 'assoc')`)
      .bind(nowIso(), student.id, code).run();
    return { done: true, newly: false };
  }
  const wrote = await env.DB.prepare(
    `INSERT INTO course_completions (student_id, code, track, completed_at, source) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(student_id, code) DO UPDATE SET track = excluded.track, source = excluded.source,
       completed_at = CASE WHEN course_completions.source = 'transfer' THEN excluded.completed_at ELSE course_completions.completed_at END
     WHERE (course_completions.source = 'transfer' AND (excluded.track IN ('thm', 'mdiv', 'jts') OR course_completions.track = 'cert'
         OR (course_completions.track = 'assoc' AND excluded.track = 'assoc')))
       OR excluded.track IS NOT 'jts' AND (course_completions.jts_at IS NULL OR excluded.track = 'assoc') AND (
           (course_completions.track IS NULL AND excluded.track IS NOT NULL)
        OR (course_completions.track = 'cert' AND excluded.track IN ('assoc', 'thm', 'mdiv'))
        OR (course_completions.track = 'assoc' AND excluded.track IN ('thm', 'mdiv')))`)
    .bind(student.id, code, level, nowIso(), source).run();
  // Nothing written on a first completion: a transfer at a higher level stands, so no CTS completion is announced.
  if (!had && wrote?.meta?.changes === 0) return { done: false, newly: false };
  if (!had) await notifyBatch(env, student, [{ kind: 'course', code, track: level }]);
  return { done: true, newly: !had };
}

/* A pass is credit. Idempotent: an earlier pass (a legacy row, or the same
   attempt settled twice) keeps its own time and source. */
async function creditPass(env, attempt, scope) {
  const student = await loadStudent(env, attempt.student_id);
  if (!student) return { unitDone: false, courseDone: false };
  const t = nowIso();
  if (scope.type === 'unit') {
    await env.DB.prepare(
      `INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES (?, ?, ?, ?, 'server')
       ON CONFLICT(student_id, course, unit) DO NOTHING`).bind(student.id, scope.slug, scope.unit, t).run();
    const c = await completeCourseIfDone(env, student, scope.slug, attempt.track, { scope: attempt.scope, track: attempt.track });
    return { unitDone: true, courseDone: c.done, courseNew: c.newly };
  }
  if (scope.type === 'od') {
    // the degree oral: recorded for the degree check (worker/api.js); it completes no course
    await env.DB.prepare(
      `INSERT INTO textbook_results (student_id, textbook, passed_at, source) VALUES (?, ?, ?, 'server')
       ON CONFLICT(student_id, textbook) DO UPDATE SET source = 'server' WHERE textbook_results.source = 'legacy'`).bind(student.id, scope.testSlug, t).run();
    return { unitDone: false, courseDone: false };
  }
  if (isTest(scope)) {
    await env.DB.prepare(
      `INSERT INTO textbook_results (student_id, textbook, passed_at, source) VALUES (?, ?, ?, 'server')
       ON CONFLICT(student_id, textbook) DO UPDATE SET source = 'server' WHERE textbook_results.source = 'legacy'`).bind(student.id, scope.testSlug, t).run();
    const c = await completeCourseIfDone(env, student, scope.code, attempt.track);
    return { unitDone: true, courseDone: c.done, courseNew: c.newly };
  }
  if (scope.type === 'sp') {
    // A single-page course: each unit is a scope of its own. A pass is recorded in unit_progress
    // under the course's name, and the course completes when its last unit (and, on the master's
    // tracks, its required tests) is in. The meta row (sp:<page>/meta/0) names the code and unit.
    const m = scope.meta || {};
    if (m.course && m.unit != null) {
      await env.DB.prepare(
        `INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES (?, ?, ?, ?, 'server')
         ON CONFLICT(student_id, course, unit) DO NOTHING`).bind(student.id, m.course, m.unit, t).run();
    }
    if (!m.code) return { unitDone: true, courseDone: false };
    const c = SINGLES[m.code] ? await completeSingleIfDone(env, student, m.code, attempt.track, { scope: attempt.scope, track: attempt.track, data_json: JSON.stringify(m) }) : { done: false, newly: false };
    return { unitDone: true, courseDone: c.done, courseNew: c.newly };
  }
  return { unitDone: false, courseDone: false };
}

/* The completion check for the course an attempt belongs to, read from the
   record as it stands (this attempt already marked passed). */
async function reconcileCourse(env, attempt, scope) {
  const none = { done: false, newly: false };
  const student = await loadStudent(env, attempt.student_id);
  if (!student) return none;
  if (scope.type === 'unit') return await completeCourseIfDone(env, student, scope.slug, attempt.track);
  if (isTest(scope)) return await completeCourseIfDone(env, student, scope.code, attempt.track);
  if (scope.type === 'sp') {
    const code = scope.meta?.code || Object.keys(SINGLES).find((k) => SINGLES[k].course === scope.meta?.course);
    return code && SINGLES[code] ? await completeSingleIfDone(env, student, code, attempt.track) : none;
  }
  return none;
}

async function alreadyCredited(env, attempt, scope) {
  if (scope.type === 'od')
    return !!(await env.DB.prepare('SELECT 1 FROM textbook_results WHERE student_id = ? AND textbook = ?').bind(attempt.student_id, scope.testSlug).first());
  if (scope.type === 'unit')
    return !!(await env.DB.prepare('SELECT 1 FROM unit_progress WHERE student_id = ? AND course = ? AND unit = ?').bind(attempt.student_id, scope.slug, scope.unit).first());
  if (isTest(scope))
    return !!(await env.DB.prepare('SELECT 1 FROM textbook_results WHERE student_id = ? AND textbook = ?').bind(attempt.student_id, scope.testSlug).first());
  if (scope.type === 'sp' && scope.meta && scope.meta.course && scope.meta.unit != null)
    return !!(await env.DB.prepare('SELECT 1 FROM unit_progress WHERE student_id = ? AND course = ? AND unit = ?').bind(attempt.student_id, scope.meta.course, scope.meta.unit).first());
  if (scope.type === 'sp' && scope.meta && scope.meta.code)
    return !!(await env.DB.prepare("SELECT 1 FROM course_completions WHERE student_id = ? AND code = ? AND source <> 'transfer'").bind(attempt.student_id, scope.meta.code).first());
  return false;
}

/* ---- settling an attempt --------------------------------------------------------- */

/** Work out where an attempt stands and write what follows: credit on a pass,
 *  the lockout on a fail, nothing while an item is still pending. Used by
 *  Submit, by the queue when a pending item is graded, and by the faculty pages
 *  after a human grade or an appeal (which may turn a fail into a pass).
 *  Never takes credit away. A shadow attempt is only measured.
 *  Returns the reply the API gives for a submit. */
export async function settle(env, attemptId, { submitting = false, written = null } = {}) {
  const attempt = await loadAttempt(env, attemptId);
  if (!attempt) return null;
  const scope = await loadScope(env, attempt.scope);
  if (!scope) return null;
  const was = attempt.status;
  if (isOralScope(scope)) {
    // a follow-up answered but not graded (an interrupted request) is graded now
    for (const [qid, fus] of await followupsOf(env, attempt.id)) for (const fu of fus) {
      if (fu.answer == null || fu.verdict) continue;
      const main = await env.DB.prepare('SELECT answer_text FROM answer_grades WHERE attempt_id = ? AND qid = ?').bind(attempt.id, qid).first();
      await gradeFollowup(env, { loadKeys }, attempt, qid, fu, main?.answer_text || '');
    }
  }
  const st = await standing(env, attempt, scope);
  const t = nowIso();
  let status = st.verdict.status;
  if (was === 'passed') status = 'passed';          // a pass stays

  const s = st.state, tot = st.totals;
  const scores = {
    mc_right: st.banked.mc ? null : s.mcRight, mc_total: st.banked.mc || !tot.mc ? null : tot.mc,
    fill_right: s.fillRight, fill_total: tot.fill || null,
    sa_met: s.saMet, sa_total: tot.sa || null,
  };
  let lockedUntil = attempt.locked_until, lockK = attempt.lock_kind;
  let credit = { unitDone: false, courseDone: false };

  if (status === 'passed') {
    lockedUntil = null; lockK = null;
    if (!attempt.shadow && was !== 'passed') credit = await creditPass(env, attempt, scope);
  } else if (status === 'failed') {
    if (!attempt.shadow && was !== 'failed') {
      // Practising a test already passed never locks anyone out.
      if (!(await alreadyCredited(env, attempt, scope))) {
        const from = submitting ? Date.parse(t) : Date.parse(attempt.submitted_at || t);
        // a single-page course may set its own wait (Narrative and WiseSpeak Preaching: 15 minutes on every track)
        const wait = scope.type === 'sp' && scope.meta?.lockMinutes ? scope.meta.lockMinutes
          : isOralScope(scope) ? ORAL.lockHours * 60 : lockMinutes(attempt.track);
        lockedUntil = new Date(from + wait * 60000).toISOString();
        lockK = scope.type === 'unit' || scope.type === 'sp' ? lockKind(st.verdict.mcOK) : 'full';
      }
    }
  }
  await env.DB.prepare(
    `UPDATE attempts SET status = ?, mc_right = ?, mc_total = ?, fill_right = ?, fill_total = ?, sa_met = ?, sa_total = ?,
       locked_until = ?, lock_kind = ?, submitted_at = COALESCE(submitted_at, ?), graded_at = ? WHERE id = ?`)
    .bind(status, scores.mc_right, scores.mc_total, scores.fill_right, scores.fill_total, scores.sa_met, scores.sa_total,
      lockedUntil, lockK, t, status === 'pending' ? attempt.graded_at : (attempt.graded_at || t), attempt.id).run();

  // Reconcile the course once this pass is on record (ChatGPT's review of #125,
  // 19 Oct 2026). creditPass runs before the attempt is marked passed, so two
  // last units settling together could each see only its own pass and write
  // the completion below the level both earned. Checked again now, whichever
  // settles last sees every pass; and a pass whose reconcile was interrupted
  // is checked again the next time it is settled. Idempotent, and a level
  // only rises (writeCompletion).
  if (status === 'passed' && !attempt.shadow) {
    const again = await reconcileCourse(env, attempt, scope);
    if (again.done) credit = { ...credit, courseDone: true, courseNew: credit.courseNew || again.newly };
  }

  return {
    was, status, attempt: { ...attempt, status, locked_until: lockedUntil, lock_kind: lockK },
    result: await resultOf(env, { ...attempt, status, locked_until: lockedUntil, lock_kind: lockK }, scope, st, { written }),
    credit,
  };
}

/* ---- what the API says about an attempt ------------------------------------------- */

const lockOf = (a) => (a.locked_until && Date.parse(a.locked_until) > Date.now() ? { until: a.locked_until, kind: a.lock_kind } : null);

/* ---- what the student may see: the answer-disclosure policy ----------------------
   Wayne Cook, 18 Oct 2026 (it replaces showing the right answer at once):
   while an attempt is open -- and after it is submitted, unless it passed --
   the student is told right or wrong and nothing more: no right option, no
   explanation, no answer wanted, no model answer, no teaching passage, and no
   feedback the AI wrote about a wrong answer (it may name what was wanted).
   Once the attempt has PASSED, all of it may be shown for review.
   Every reply that says anything about an attempt asks this one function. */
export function disclosureOf(attempt) {
  return attempt && !attempt.shadow && attempt.status === 'passed' ? 'review' : 'verdict';
}
/* Feedback on a written answer that may be shown while only the verdict is
   disclosed: ONLY the seminary's own fixed sentences (CANNED: a blank, too
   short, a copied question, held for a person, waiting), matched exactly,
   whoever graded the item. Anything written in free form -- by the model, the
   grading cache or a faculty member, about a right, met, pending or wrong
   answer -- can name what was wanted, so it is held back until the attempt has
   passed (Wayne, 18 Oct 2026: right or wrong only before a pass; ChatGPT's
   review of #124 found AI feedback on a met answer and human feedback on a
   wrong one passing through). */
let FIXED;
export function feedbackFor(row, disclosure) {
  const fb = row.feedback || null;
  if (!fb || disclosure === 'review') return fb;
  FIXED ??= new Set(Object.values(CANNED).flatMap((byLang) => Object.values(byLang)));
  return FIXED.has(fb) ? fb : null;
}

/* What the student has done in an attempt, as the page reads it (docs/ai-grading.md section 12).
   Always: the multiple-choice choice and verdict, the student's own text, who
   graded it (`gradedBy`), feedback as feedbackFor allows, and a banked short
   answer (met, with the text that met it). Only with disclosure 'review' (a
   passed attempt): the right option and explanation of each multiple choice,
   and the answer wanted for a fill-in graded wrong. */
export async function answeredOf(env, rows, banked, lang, disclosure = 'verdict') {
  const review = disclosure === 'review';
  const need = review ? rows.filter((r) => r.kind === 'mc' || (r.kind === 'fill' && r.verdict === 'wrong')).map((r) => r.qid) : [];
  const keys = need.length ? await loadKeys(env, need) : new Map();
  const out = {};
  for (const q of banked.sa) out[q] = { verdict: 'met', feedback: null, banked: true, ...(banked.saText && banked.saText[q] ? { answerText: banked.saText[q] } : {}) };
  for (const q of banked.fill || []) out[q] = { verdict: 'right', feedback: null, banked: true, ...(banked.fillText && banked.fillText[q] != null ? { answerText: banked.fillText[q] } : {}) };
  for (const r of rows) {
    const a = { gradeId: r.id, verdict: r.verdict, feedback: feedbackFor(r, disclosure), gradedBy: r.graded_by };
    if (r.kind === 'mc') {
      a.choice = Number(r.answer_text);
      const k = review ? keys.get(r.qid)?.key : null;
      if (k) { a.answer = k.answer; a.why = pick(k.why, lang) || null; }
    } else {
      a.answerText = r.answer_text;
      if (review && r.kind === 'fill' && r.verdict === 'wrong') { const k = keys.get(r.qid)?.key; if (k) a.correctAnswer = pick(k.answer, lang) || undefined; }
    }
    out[r.qid] = a;
  }
  return out;
}

/* The model answers of the short answers, for review once the attempt has
   passed -- never while it is open and never after a failure, when they would
   be copied into the retake -- and, as before, only on a track where short
   answers are for reflection and not graded.

   And only for a question the student has answered in their own words, sent
   with the request that asks for the review (`written`: { qid: text }). On a
   reflection track the page grades nothing and stores nothing, so the server
   cannot see what was written unless the page sends it. Until 21 Dec 2026 a
   Certificate pass sent EVERY model answer, written or not, and the page hid
   the ones beside an empty box. Anyone can switch to the Certificate track:
   master's students passed a unit there with no short answers at all, then
   switched back and pasted the model answers into the graded sitting (#631).
   The text is checked, never kept: a real attempt as the page counts one
   (ten words and fifty characters, Dr. Cook, 2 Oct 2026; cts-engine.js
   attempted), and not the question pasted back. */
export const MODEL_MIN_WORDS = 10, MODEL_MIN_CHARS = 50;
export function writtenOwn(written, qid, key, lang) {
  if (!written || typeof written !== 'object' || Array.isArray(written)) return false;
  const text = written[qid];
  if (typeof text !== 'string' || text.length > MAX_SA_CHARS) return false;
  if (text.trim().replace(/\s+/g, ' ').length < MODEL_MIN_CHARS || wordCount(text) < MODEL_MIN_WORDS) return false;
  const prompt = key && key.prompt;
  if (prompt && (copiedOnly(pick(prompt, lang), text) || copiedOnly(pick(prompt, 'en'), text))) return false;
  return true;
}
async function modelAnswersOf(env, attempt, scope, st, written) {
  if (disclosureOf(attempt) !== 'review' || st.req.sa.need || !st.items.sa.length) return undefined;
  if (!written || typeof written !== 'object') return undefined;
  const asked = st.items.sa.filter((q) => typeof written[q] === 'string');
  if (!asked.length) return undefined;
  const keys = await loadKeys(env, asked);
  const out = {};
  for (const q of asked) {
    const key = keys.get(q)?.key, m = key?.model;
    if (m && typeof m === 'object' && writtenOwn(written, q, key, attempt.lang)) out[q] = m;
  }
  return Object.keys(out).length ? out : undefined;
}

/* The teaching passages for the questions of a textbook or reading test the
   student missed, once the attempt has passed (tools/exam-review.mjs). They are
   chosen because they contain the answer, so a live build does not put them on
   the page: they sit in the static assets as /assets/exam-review/<test>.<lang>.json,
   which worker/index.js refuses to serve, and only this reads them. */
async function reviewPassagesOf(env, attempt, scope, st) {
  if (disclosureOf(attempt) !== 'review' || (scope.type !== 'tb' && scope.type !== 'rd') || !env.ASSETS) return undefined;
  const right = new Set(st.rows.filter((r) => r.kind === 'fill' && r.verdict === 'right').map((r) => r.qid));
  const missed = st.items.fill.filter((q) => !right.has(q));
  if (!missed.length) return undefined;
  let bank = null;
  for (const lang of [attempt.lang, 'en']) {
    try {
      const res = await env.ASSETS.fetch(new Request(`https://assets.local/assets/exam-review/${scope.testSlug}${scope.revision ? '@' + scope.revision : ''}.${lang}.json`));
      if (res.ok) { bank = await res.json(); break; }
    } catch { /* no passages: the page links to the book instead */ }
  }
  if (!bank || bank.slug !== scope.testSlug || (bank.keyRevision || null) !== (scope.revision || null) || !Array.isArray(bank.questions)) return undefined;
  const out = {};
  for (const q of missed) { const p = bank.questions[indexOf(q)]; if (p) out[q] = p; }
  return Object.keys(out).length ? out : undefined;
}

/* The wording of the questions a textbook or reading attempt actually drew.
   The live page ships an empty bank, so this is the only prompt text it gets.
   Language strings only: never answer, accept, or any other key field. */
function promptLanguages(prompt) {
  if (!prompt || typeof prompt !== 'object' || Array.isArray(prompt)) return {};
  const out = {};
  for (const l of SITE_LANGUAGES) if (typeof prompt[l] === 'string' && prompt[l]) out[l] = prompt[l];
  return out;
}
export async function promptsFor(env, scope, qids) {
  if (!scope || (scope.type !== 'tb' && scope.type !== 'rd' && !isOralScope(scope)) || !qids?.length) return undefined;
  const keys = await loadKeys(env, qids);
  // an oral's questions come from the units: the page says which unit each is from
  return qids.map((qid) => ({ qid, prompt: promptLanguages(keys.get(qid)?.key?.prompt),
    ...(isOralScope(scope) ? { unit: Number((/^u:[^/]+\/(\d+)\//.exec(qid) || [0, 0])[1]) } : {}),
    ...(scope.type === 'od' ? { course: catalog.courses[slugOfPages.get((/^u:([^/]+)\//.exec(qid) || [])[1])]?.title || null } : {}) }));
}

export async function resultOf(env, attempt, scope, st, { written = null } = {}) {
  st = st || await standing(env, attempt, scope);
  const disclosure = disclosureOf(attempt);
  const part = (name, right) => ({ right, total: st.req[name].total, need: st.req[name].need });
  const unitDone = attempt.status === 'passed' || await alreadyCredited(env, attempt, scope);
  let courseDone = false;
  const code = scope.type === 'unit' ? resolveCourse(scope.slug)?.code : scope.type === 'sp' ? scope.meta?.code : scope.code;
  if (code) courseDone = !!(await env.DB.prepare("SELECT 1 FROM course_completions WHERE student_id = ? AND code = ? AND source <> 'transfer'").bind(attempt.student_id, code).first());
  const models = await modelAnswersOf(env, attempt, scope, st, written);
  const reviews = await reviewPassagesOf(env, attempt, scope, st);
  const prompts = await promptsFor(env, scope, isOralScope(scope) ? st.items.sa : st.items.fill);
  return {
    attemptId: attempt.id, scope: attempt.scope, status: attempt.status, disclosure,
    scores: { mc: { ...part('mc', st.state.mcRight), banked: st.banked.mc }, fill: part('fill', st.state.fillRight), sa: part('sa', st.state.saMet) },
    lock: lockOf(attempt), unitDone, courseDone,
    answered: await answeredOf(env, st.rows, st.banked, attempt.lang, disclosure),
    ...(prompts ? { prompts } : {}),
    ...(models ? { models } : {}),
    ...(reviews ? { reviews } : {}),
  };
}

/** The reply to POST /api/attempt. */
export async function attemptView(env, attempt, scope, keys) {
  const st = await standing(env, attempt, scope);
  const disclosure = disclosureOf(attempt);
  const answered = await answeredOf(env, st.rows, st.banked, attempt.lang, disclosure);
  const mcAsked = st.banked.mc ? [] : st.items.mc;
  const whys = new Map();
  for (const q of mcAsked) if (answered[q] && answered[q].why) whys.set(q, answered[q].why);
  // no model answers here: they need the student's own words (modelAnswersOf),
  // which come with a submit or POST /api/attempt/<id>/review
  const models = undefined;
  const prompts = await promptsFor(env, scope, isOralScope(scope) ? st.items.sa : st.items.fill);
  return {
    attemptId: attempt.id, scope: attempt.scope, status: attempt.status, track: attempt.track, lang: attempt.lang, disclosure,
    needs: { mc: st.req.mc.need, fill: st.req.fill.need, sa: st.req.sa.need },
    totals: { mc: st.req.mc.total, fill: st.req.fill.total, sa: st.req.sa.total },
    banked: { mc: st.banked.mc, fill: st.banked.fill, sa: st.banked.sa },
    answered,
    lock: lockOf(attempt),
    ...(prompts ? { prompts } : {}),
    ...(models ? { models } : {}),
    ...(isOralScope(scope) ? { oral: { endsAt: new Date(oralDeadline(attempt)).toISOString(), answerSeconds: ORAL.answerSeconds, startSeconds: ORAL.startSeconds,
      takes: ORAL.takes, pass: st.req.sa.need, typedAllowed: await isExempt(env, attempt.student_id), degree: scope.degree || null } } : {}),
    items: {
      mc: mcAsked.map((q) => (whys.get(q) ? { qid: q, why: whys.get(q) } : { qid: q })),
      fill: st.items.fill,
      sa: st.items.sa.filter((q) => !st.banked.sa.includes(q)),
    },
  };
}

/** A written answer the model could not grade yet: the one-minute run tries again (queue.js). */
export async function enqueue(env, gradeId, error) {
  const t = nowIso();
  await env.DB.prepare('INSERT OR REPLACE INTO grade_queue (grade_id, attempts, next_try_at, last_error, created_at) VALUES (?, 0, ?, ?, ?)')
    .bind(gradeId, t, String(error || '').slice(0, 300), t).run();
}

/* ---- grading written answers ---------------------------------------------------------- */

const CANNED = {
  short: {
    en: `Your answer is too short to evaluate. Please expand your response to explain your understanding of the question.`,
    es: `Su respuesta es demasiado corta para evaluarla. Amplíe su respuesta para explicar su comprensión de la pregunta.`,
    fr: `Votre réponse est trop courte pour être évaluée. Veuillez la développer pour expliquer votre compréhension de la question.`,
  },
  copied: {
    en: 'This answer mostly repeats the question. Explain the idea in your own words.',
    es: 'Esta respuesta repite en su mayor parte la pregunta. Explique la idea con sus propias palabras.',
    fr: 'Cette réponse reprend surtout la question. Expliquez l’idée avec vos propres mots.',
  },
  held: {
    en: 'This answer has been sent for review by CTS. You will see the result when it has been reviewed.',
    es: 'Esta respuesta se ha enviado al Seminario para su revisión. Verá el resultado cuando haya sido revisada.',
    fr: 'Cette réponse a été transmise au Séminaire pour examen. Vous verrez le résultat une fois qu’elle aura été examinée.',
  },
  blank: { en: 'No answer was given.', es: 'No se dio ninguna respuesta.', fr: 'Aucune réponse n’a été donnée.' },
  waiting: {
    en: 'Saved. It will be graded shortly.', es: 'Guardada. Se calificará en breve.', fr: 'Enregistrée. Elle sera corrigée sous peu.',
  },
};
export const canned = (name, lang) => CANNED[name][lang] || CANNED[name].en;

/** Written items graded in the count of the last hour, for the per-student cap. */
export async function gradedThisHour(env, studentId) {
  const since = new Date(Date.now() - 3600 * 1000).toISOString();
  return (await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM answer_grades WHERE student_id = ? AND kind IN ('fill','sa') AND created_at >= ?`).bind(studentId, since).first())?.n || 0;
}

async function lookupDecided(env, qid, lang, norm) {
  const o = await env.DB.prepare('SELECT verdict FROM grade_overrides WHERE qid = ? AND lang = ? AND norm_answer = ?').bind(qid, lang, norm).first();
  if (o) return { by: 'override', verdict: o.verdict, feedback: null };
  const c = await env.DB.prepare('SELECT verdict, feedback FROM grade_cache WHERE qid = ? AND lang = ? AND norm_answer = ?').bind(qid, lang, norm).first();
  if (c) {
    await env.DB.prepare('UPDATE grade_cache SET seen_count = seen_count + 1, last_seen = ? WHERE qid = ? AND lang = ? AND norm_answer = ?')
      .bind(nowIso(), qid, lang, norm).run();
    return { by: 'cache', verdict: c.verdict, feedback: c.feedback };
  }
  return null;
}

export async function cacheDecision(env, qid, lang, norm, verdict, feedback, model, version) {
  const t = nowIso();
  await env.DB.prepare(
    `INSERT INTO grade_cache (qid, lang, norm_answer, verdict, feedback, model, prompt_version, seen_count, first_seen, last_seen)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
     ON CONFLICT(qid, lang, norm_answer) DO UPDATE SET seen_count = seen_count + 1, last_seen = excluded.last_seen`)
    .bind(qid, lang, norm, verdict, feedback || null, model || null, version || null, t, t).run();
}

/** Grade written answers and write the rows. entries: [{ qid, kind, answer, key, rubricVersion, maxChars? }]
 *  (maxChars: a final's longer essays; otherwise MAX_SA_CHARS).
 *  The caller has checked ownership, lengths and that none is already graded.
 *  Returns one reply item per entry, in order. */
export async function gradeWritten(env, attempt, entries) {
  const deadline = Date.now() + GRADING_BUDGET_MS;
  const lang = attempt.lang;
  const { version } = modelsOf(env);
  const out = new Array(entries.length);
  const toModel = { fill: [], sa: [] };

  entries.forEach((e, i) => {
    const text = String(e.answer ?? '');
    if (e.kind === 'fill') {
      if (!normAnswer(text)) { out[i] = { verdict: 'wrong', by: 'rule', feedback: canned('blank', lang) }; return; }
      if (exactFill(e.key, text, lang)) { out[i] = { verdict: 'right', by: 'exact', feedback: null }; return; }
      toModel.fill.push(i);
      return;
    }
    if (!text.trim()) { out[i] = { verdict: 'not_met', by: 'rule', feedback: canned('blank', lang) }; return; }
    // short answer, in the order the contract sets: cheap rules, then injection, then the model
    const prompt = pick(e.key.prompt, lang);
    if (wordCount(text) < MIN_SA_WORDS + (env.MASTERS_PACE !== 'off' && isMasters(attempt.track) ? MASTERS_EXTRA_SA_WORDS : 0)) { out[i] = { verdict: 'needs_expansion', by: 'rule', feedback: canned('short', lang) }; return; }
    if (copiedOnly(prompt, text) || copiedOnly(pick(e.key.prompt, 'en'), text)) { out[i] = { verdict: 'not_met', by: 'rule', feedback: canned('copied', lang) }; return; }
    if (looksLikeInstruction(text)) { out[i] = { verdict: 'pending', by: 'rule', feedback: canned('held', lang), held: 'injection' }; return; }
    toModel.sa.push(i);
  });

  // Fill-ins an exact match did not settle: a faculty ruling, then a saved decision, then the model.
  const fillAsk = [];
  for (const i of toModel.fill) {
    const e = entries[i];
    const norm = normAnswer(e.answer);
    const known = await lookupDecided(env, e.qid, lang, norm);
    if (known) out[i] = { verdict: known.verdict, by: known.by, feedback: known.feedback };
    else fillAsk.push(i);
  }
  for (const [kind, idx] of [['fill', fillAsk], ['sa', toModel.sa]]) {
    if (!idx.length) continue;
    // Any failure here leaves the answers pending and queued, never lost: the
    // rows below are still written, so the student's words are kept.
    let batch;
    try {
      batch = await gradeBatch(env, kind, lang, idx.map((i) => ({ qid: entries[i].qid, key: entries[i].key, answer: String(entries[i].answer) })), { deadline, chunk: CHUNK[kind] });
    } catch (err) {
      console.error('grading failed; answers queued', err && err.message);
      batch = { results: new Map(), unresolved: [], error: String((err && err.message) || err).slice(0, 300) };
    }
    for (const i of idx) {
      const r = batch.results.get(entries[i].qid);
      if (!r) { out[i] = { verdict: 'pending', by: 'ai', feedback: canned('waiting', lang), queue: batch.error || 'unresolved' }; continue; }
      if (r.verdict === 'pending') { out[i] = { verdict: 'pending', by: 'ai', feedback: canned('held', lang), held: 'model', model: r.model, version: r.version }; continue; }
      out[i] = { verdict: r.verdict, by: 'ai', feedback: r.feedback, points: r.points, record: r.record, model: r.model, version: r.version };
      if (kind === 'fill') await cacheDecision(env, entries[i].qid, lang, normAnswer(entries[i].answer), r.verdict, r.feedback, r.model, r.version);
    }
  }

  const t = nowIso();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i], r = out[i];
    if (r.verdict === 'needs_expansion') continue; // revision request, never a grade
    const pending = r.verdict === 'pending';
    const res = await env.DB.prepare(
      `INSERT INTO answer_grades (attempt_id, student_id, qid, kind, lang, answer_text, verdict, feedback, points_json, graded_by,
         model, prompt_version, rubric_version, created_at, graded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(attempt_id, qid) DO NOTHING RETURNING id`)
      .bind(attempt.id, attempt.student_id, e.qid, e.kind, lang, String(e.answer ?? '').slice(0, e.maxChars || MAX_SA_CHARS), r.verdict, r.feedback || null,
        r.record ? JSON.stringify(r.record) : r.points ? JSON.stringify(r.points) : r.held ? JSON.stringify({ held: r.held }) : null, r.by,
        r.model || null, r.version || (r.by === 'ai' ? version : null), e.kind === 'sa' ? (e.rubricVersion ?? null) : null, t, pending ? null : t).first();
    if (!res) {
      // A simultaneous request wrote this answer first: its grade stands.
      const was = await env.DB.prepare('SELECT * FROM answer_grades WHERE attempt_id = ? AND qid = ?').bind(attempt.id, e.qid).first();
      out[i] = { verdict: was.verdict, feedback: was.feedback, gradeId: was.id, by: was.graded_by };
      continue;
    }
    r.gradeId = res.id;
    if (r.queue) await enqueue(env, res.id, r.queue);
  }
  // The attempt is open (the caller checked): the reply says only what disclosureOf allows for it.
  return out.map((r, i) => ({
    qid: entries[i].qid, gradeId: r.gradeId, verdict: r.verdict, feedback: feedbackFor(r, disclosureOf(attempt)), gradedBy: r.by || 'ai',
    // Rubric point ids can be words from the rubric; the page does not use
    // them, so they are sent only for review after a pass.
    ...(r.points && disclosureOf(attempt) === 'review' ? { points: r.points.map((p) => ({ id: p.id, made: p.made })) } : {}),
  }));
}

export { MAX_FILL_CHARS, MAX_SA_CHARS, HOURLY_CAP, counts, need };
