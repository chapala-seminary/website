/* Staff re-grade: raise past grades, never lower them (Dr. Cook, 21 Dec 2026, #631).
 *
 * Built on the appeal-overturn path (worker/staff-grading.js appealAction): an
 * upgraded answer is recorded the same way an overturn is -- graded_by 'human',
 * the staff member's email, the time, and the AI's own verdict and points kept
 * in points_json (keepAiRecord) -- and the attempt is settled again by the same
 * settle() the overturn uses, which credits the unit and the course.
 *
 * What it may change, and nothing else:
 *   - a short answer from "partly" or "not met" to "met";
 *   - a fill-in from "wrong" to "right", when it matches the answers accepted now;
 *   - a submitted attempt from "failed" to "passed" (with the credit that follows).
 * It never lowers a verdict, never deletes, never re-opens or resets an attempt,
 * never settles an attempt that is open, pending, passed, shadow or oral. (An answer
 * in an open or pending attempt may be raised, as an overturn may; that attempt is
 * scored when its student submits it or its last answer is graded.)
 *
 * Reasons it knows how to find for itself (each is a reason code in the audit):
 *   grader-bug-16dec       answers the AI judged "met" but saved as "partly" after a
 *                          quote repair dropped points it had not been asked about
 *                          (fixed in d9558864); graded 22 Oct - 17 Dec 2026
 *   rubric-fairness-21dec  answers graded on an OT/NT Survey rubric that keys #269/#270
 *                          made fairer: met by rule when every point still missing is no
 *                          longer essential; asked of the AI again (normal grader) when a
 *                          missing essential point was reworded
 *   fairer-rubrics-22dec   any course: answers graded on an older rubric than the live one
 *                          (found from the row's rubric_version, no course list); met by
 *                          rule when every point required now was credited and is worded
 *                          as it was (regrade-history.json); otherwise asked of the AI again
 *   fill-forms-22dec       fill-ins marked wrong that the live key accepts exactly
 *   pass-rule-8of10        failed master's unit attempts that pass under the pass rules
 *                          as they are now (worker/grading/rules.js requirements())
 * A staff member may also give a list of answers to raise to "met", or attempts to
 * check again, under a reason code of their own.
 *
 * A dry run (the default) writes nothing and reports counts by course and reason.
 * Apply writes in bounded batches (a Worker request may make only so many database
 * calls), so it is run again until nothing is left; running it again changes nothing
 * that is done. Every decision is a row in regrade_log (migrations/0023).
 *
 * Student email: none. This run never sends the per-answer appeal email or the
 * "your test was graded" email; a separate one-time "fairer grading" notice is sent
 * by its own job (#799). Course completions still record their notice to the
 * seminary's own inbox (worker/notify.js), as every completion does.
 */
import { loadKeys, loadScope, standing, settle, nowIso } from './attempts.js';
import { rubricOf } from './prompt.js';
import { evaluate, isMasters, requirements } from './rules.js';
import { SEND_STUDENT_EMAIL, REASONS, LIMITS, REGRADE_BUDGET_MS, MAX_AI_TRIES, BUG_FROM, BUG_TO, isUpgrade, isFillUpgrade, raisedTo, isPassUpgrade, isOral, recheckable, decideBug, decideRubric, decideOlder, upgradeRecord, aiCalls, parseRequest } from './regrade-rules.js';
import { gradeBatch, aiAvailable, CAPACITY } from './model.js';
import CHANGES from './regrade-changes.json';
import HISTORY from './regrade-history.json';
import { exactFill, normAnswer } from './text.js';

export { SEND_STUDENT_EMAIL, REASONS, parseRequest };

/* ---- finding the answers ---------------------------------------------------------- */

const all = async (env, sql, ...b) => (await env.DB.prepare(sql).bind(...b).all()).results ?? [];
const COLS = `g.id, g.attempt_id, g.student_id, g.qid, g.kind, g.lang, g.answer_text, g.verdict, g.points_json, g.graded_by, g.graded_at, g.rubric_version,
  a.scope, a.shadow, a.status AS a_status, a.track, a.lang AS a_lang,
  EXISTS (SELECT 1 FROM appeals ap WHERE ap.grade_id = g.id AND ap.status = 'open') AS appeal_open,
  EXISTS (SELECT 1 FROM appeals ap WHERE ap.grade_id = g.id AND ap.status = 'upheld') AS appeal_upheld`;
const NOT_LOGGED = `NOT EXISTS (SELECT 1 FROM regrade_log l WHERE l.grade_id = g.id AND l.reason = ? AND l.action IN ('upgraded', 'kept'))`;

export const courseOf = (scope) => String(scope || '').replace(/^[a-z]{1,2}:/, '').split('/')[0];

async function bugRows(env) {
  return await all(env, `SELECT ${COLS} FROM answer_grades g JOIN attempts a ON a.id = g.attempt_id
    WHERE g.kind = 'sa' AND g.verdict = 'partly' AND g.graded_by = 'ai' AND a.shadow = 0
      AND g.graded_at >= ? AND g.graded_at < ? AND g.points_json LIKE '%"repaired"%' AND g.points_json LIKE '%"model_verdict":"met"%'
      AND ${NOT_LOGGED} ORDER BY g.id`, BUG_FROM, BUG_TO, 'grader-bug-16dec');
}
async function rubricRows(env) {
  const qids = Object.keys(CHANGES['rubric-fairness-21dec'] || {});
  const out = [];
  for (let i = 0; i < qids.length; i += 50) {
    const part = qids.slice(i, i + 50);
    out.push(...await all(env, `SELECT ${COLS} FROM answer_grades g JOIN attempts a ON a.id = g.attempt_id
      WHERE g.qid IN (${part.map(() => '?').join(',')}) AND g.kind = 'sa' AND g.verdict IN ('partly', 'not_met') AND g.graded_by = 'ai' AND a.shadow = 0
        AND ${NOT_LOGGED} ORDER BY g.id`, ...part, 'rubric-fairness-21dec'));
  }
  return out;
}

/* Any course: AI-graded answers whose rubric version is not the live one. */
async function olderRows(env) {
  return await all(env, `SELECT ${COLS} FROM answer_grades g JOIN attempts a ON a.id = g.attempt_id JOIN grading_keys k ON k.qid = g.qid
    WHERE g.kind = 'sa' AND g.verdict IN ('partly', 'not_met') AND g.graded_by = 'ai' AND a.shadow = 0 AND g.rubric_version IS NOT k.rubric_version
      AND ${NOT_LOGGED} ORDER BY g.id`, 'fairer-rubrics-22dec');
}
/* The student's exam accepts this answer today, by the same exact match (no AI). */
function decideFill(row, key, rejected) {
  if (rejected.has(`${row.qid}|${row.lang}|${normAnswer(row.answer_text)}`)) return { act: 'skip', why: 'a person ruled it wrong' };
  return exactFill(key, row.answer_text, row.lang) ? { act: 'rule', why: 'accepted now' } : { act: 'skip', why: 'still not an accepted answer' };
}
/* Wrong fill-ins no person has ruled on. */
async function fillRows(env) {
  return await all(env, `SELECT ${COLS} FROM answer_grades g JOIN attempts a ON a.id = g.attempt_id
    WHERE g.kind = 'fill' AND g.verdict = 'wrong' AND g.graded_by != 'human' AND a.shadow = 0 AND ${NOT_LOGGED} ORDER BY g.id`, 'fill-forms-22dec');
}

/** Every answer the chosen reasons would raise: [{ row, reason, how: 'rule'|'ai'|'list' }], and skips by why. */
async function plan(env, { reasons, list, listReason }) {
  const items = [], skipped = {}, refused = [];
  const seen = new Set();
  const skip = (reason, why) => { const k = `${reason}: ${why}`; skipped[k] = (skipped[k] || 0) + 1; };
  const candidates = [];
  if (reasons.includes('grader-bug-16dec')) for (const r of await bugRows(env)) candidates.push(['grader-bug-16dec', r]);
  if (reasons.includes('rubric-fairness-21dec')) for (const r of await rubricRows(env)) candidates.push(['rubric-fairness-21dec', r]);
  if (reasons.includes('fairer-rubrics-22dec')) for (const r of await olderRows(env)) {
    const ch = (CHANGES['rubric-fairness-21dec'] || {})[r.qid];
    if (!ch || ch.from !== r.rubric_version) candidates.push(['fairer-rubrics-22dec', r]);     // those are the reason above
  }
  const rejected = new Set();       // fill-ins a person ruled wrong for good (the Fill-in rulings tab)
  if (reasons.includes('fill-forms-22dec')) {
    for (const o of await all(env, `SELECT qid, lang, norm_answer FROM grade_overrides WHERE verdict = 'wrong'`)) rejected.add(`${o.qid}|${o.lang}|${o.norm_answer}`);
    for (const r of await fillRows(env)) candidates.push(['fill-forms-22dec', r]);
  }
  const keys = await loadKeys(env, [...new Set(candidates.map(([, r]) => r.qid))]);
  for (const [reason, row] of candidates) {
    if (seen.has(row.id)) continue;
    if (isOral(row.scope)) { skip(reason, 'an oral exam'); continue; }
    if (row.appeal_open) { skip(reason, 'an open appeal: decide it on the Appeals tab'); continue; }
    // a person already ruled on this very grade; the fairer rubric is new since then, the grader bug is not
    if (reason === 'grader-bug-16dec' && row.appeal_upheld) { skip(reason, 'a person upheld it on appeal'); continue; }
    const key = keys.get(row.qid)?.key;
    if (!key) { skip(reason, 'no key'); continue; }
    const change = (CHANGES['rubric-fairness-21dec'] || {})[row.qid];
    const d = reason === 'grader-bug-16dec' ? decideBug(row, rubricOf(key), change)
      : reason === 'fairer-rubrics-22dec' ? decideOlder(row, rubricOf(key), HISTORY[row.qid])
        : reason === 'fill-forms-22dec' ? decideFill(row, key, rejected)
          : decideRubric(row, rubricOf(key), change);
    if (d.act === 'skip') { skip(reason, d.why); continue; }
    seen.add(row.id);
    items.push({ row, reason, how: d.act, key });
  }
  if (list.length) {
    for (let i = 0; i < list.length; i += 50) {
      const part = list.slice(i, i + 50);
      const rows = await all(env, `SELECT ${COLS} FROM answer_grades g JOIN attempts a ON a.id = g.attempt_id WHERE g.id IN (${part.map(() => '?').join(',')})`, ...part.map((x) => x.gradeId));
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const x of part) {
        const row = byId.get(x.gradeId);
        if (!row) { refused.push({ gradeId: x.gradeId, why: 'no such answer' }); continue; }
        if (row.shadow || isOral(row.scope)) { refused.push({ gradeId: x.gradeId, why: row.shadow ? 'a trial attempt' : 'an oral exam' }); continue; }
        if (row.appeal_open) { refused.push({ gradeId: x.gradeId, why: 'it has an open appeal: decide it on the Appeals tab' }); continue; }
        if (row.kind === 'sa' && row.verdict === 'met') { skip(listReason, 'already met'); continue; }
        if (!isUpgrade(row.kind, row.verdict, x.to)) { refused.push({ gradeId: x.gradeId, why: `only a short answer from partly or not met to met (this is ${row.kind} ${row.verdict} to ${x.to})` }); continue; }
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        items.push({ row, reason: listReason, how: 'list' });
      }
    }
  }
  return { items, skipped, refused };
}

/* ---- attempts that may now pass ---------------------------------------------------- */

/** Failed master's unit attempts whose recorded score (plus `extra` short answers met) reaches today's pass rules. */
async function ruleCandidates(env, extraBy) {
  const rows = await all(env, `SELECT id, scope, track, mc_right, mc_total, fill_right, fill_total, sa_met, sa_total, lock_kind FROM attempts
    WHERE shadow = 0 AND status = 'failed' AND (scope LIKE 'u:%' OR scope LIKE 'sp:%') AND track IN ('thm', 'mdiv', 'jts') AND sa_total > 0
      AND NOT EXISTS (SELECT 1 FROM regrade_log l WHERE l.attempt_id = attempts.id AND l.grade_id IS NULL AND l.reason = 'pass-rule-8of10')
      ORDER BY rowid`);
  return rows.filter((a) => {
    if (!isMasters(a.track)) return false;
    const req = requirements(a.track, { mc: a.mc_total || 0, fill: a.fill_total || 0, sa: a.sa_total || 0 }, null);
    const mcOK = a.lock_kind === 'sa' || !a.mc_total || a.mc_right >= req.mc.need;
    const fillOK = !a.fill_total || a.fill_right >= req.fill.need;
    return mcOK && fillOK && (a.sa_met || 0) + (extraBy.get(a.id) || 0) >= req.sa.need;
  }).map((a) => a.id);
}

/** Where a failed attempt stands now, or would with these extra answers raised. */
async function wouldStand(env, attempt, scope, extraQids) {
  const st = await standing(env, attempt, scope);
  const met = new Set([...st.banked.sa, ...st.rows.filter((r) => r.kind === 'sa' && r.verdict === 'met').map((r) => r.qid), ...extraQids.filter((q) => !FILL.test(q))]);
  const right = new Set([...st.banked.fill, ...st.rows.filter((r) => r.kind === 'fill' && r.verdict === 'right').map((r) => r.qid), ...extraQids.filter((q) => FILL.test(q))]);
  const pending = st.rows.filter((r) => r.kind === 'sa' && r.verdict === 'pending' && !met.has(r.qid)).length;
  return evaluate(st.req, { ...st.state, saMet: met.size, saPending: pending, fillRight: right.size }).status;
}

const FILL = /\/fill\/\d+$/;

/** Run fn over items, a few at a time (a dry run looks at hundreds of attempts). */
async function pool(items, fn, n = 6) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(n, queue.length) }, async () => { while (queue.length) await fn(queue.shift()); }));
}

/** Look again at the attempts in `why` (attempt id -> reason) and at the same
 *  student's later failed attempts at the same unit, which carry over every short
 *  answer already met. `extra` (attempt id -> qids) is what a dry run would raise;
 *  an Apply has raised them by now. One student's attempts are taken in order: once
 *  one passes, the later ones have nothing left to earn and are left as they are.
 *  Returns { passing: [{ attempt, scope, reason, already }], failing: [{ attempt, reason, status }] }. */
async function review(env, why, extra) {
  const chunks = (l) => Array.from({ length: Math.ceil(l.length / 50) }, (_, i) => l.slice(i * 50, i * 50 + 50));
  const marks = (l) => l.map(() => '?').join(',');
  const students = new Set();
  for (const part of chunks([...why.keys()]))
    for (const r of await all(env, `SELECT DISTINCT student_id FROM attempts WHERE id IN (${marks(part)})`, ...part)) students.add(r.student_id);
  const byStudent = new Map();
  for (const part of chunks([...students]))
    for (const a of await all(env, `SELECT * FROM attempts WHERE shadow = 0 AND student_id IN (${marks(part)}) ORDER BY rowid`, ...part))
      (byStudent.get(a.student_id) || byStudent.set(a.student_id, []).get(a.student_id)).push(a);
  const scopes = new Map();       // a unit's questions, read once
  const scopeFor = (s) => scopes.get(s) || scopes.set(s, loadScope(env, s)).get(s);
  const passing = [], failing = [];
  await pool(byStudent.values(), async (attempts) => {
    const carried = new Map();    // scope -> { qids raised in earlier attempts, the reason, passed }
    for (const a of attempts) {
      const own = extra.get(a.id) || [];
      if (a.status === 'passed') { carried.delete(a.scope); continue; }       // nothing is carried past a pass
      const before = carried.get(a.scope);
      const reason = why.get(a.id) || (/^(u|sp):/.test(a.scope) ? before?.reason : null);
      if (!reason) continue;
      const here = { qids: [...(before?.qids || []), ...own], reason, passed: !!before?.passed };
      carried.set(a.scope, here);
      if (!recheckable(a)) continue;
      const scope = here.passed ? null : await scopeFor(a.scope);
      const status = here.passed ? 'failed' : scope ? await wouldStand(env, a, scope, here.qids) : a.status;
      if (!isPassUpgrade(a.status, status)) { failing.push({ attempt: a, reason, status }); continue; }
      here.passed = true;
      passing.push({ attempt: a, scope, reason, already: await credited(env, a, scope) });
    }
  });
  // a unit the student has not passed yet comes first
  passing.sort((x, y) => x.already - y.already || (x.attempt.id < y.attempt.id ? -1 : 1));
  return { passing, failing };
}

async function credited(env, attempt, scope) {
  if (scope.type === 'unit') return !!(await env.DB.prepare('SELECT 1 AS x FROM unit_progress WHERE student_id = ? AND course = ? AND unit = ?').bind(attempt.student_id, scope.slug, scope.unit).first());
  if (scope.type === 'sp' && scope.meta?.course && scope.meta.unit != null)
    return !!(await env.DB.prepare('SELECT 1 AS x FROM unit_progress WHERE student_id = ? AND course = ? AND unit = ?').bind(attempt.student_id, scope.meta.course, scope.meta.unit).first());
  if (scope.testSlug) return !!(await env.DB.prepare('SELECT 1 AS x FROM textbook_results WHERE student_id = ? AND textbook = ?').bind(attempt.student_id, scope.testSlug).first());
  return false;
}

/* ---- the run ------------------------------------------------------------------------ */

const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };

/** How often the AI has failed on each answer, from the log (one 'unresolved' row a try; a try
 *  the AI was too busy for, how 'ai-busy', counts as asked but not as failed). Returns item -> { tries, last }. */
async function aiTries(env, items) {
  const key = (reason, id) => `${reason}|${id}`;
  const rows = items.some((x) => x.how === 'ai')
    ? await all(env, `SELECT reason, grade_id, SUM(how = 'ai') AS tries, MAX(id) AS last FROM regrade_log WHERE action = 'unresolved' GROUP BY reason, grade_id`) : [];
  const by = new Map(rows.map((r) => [key(r.reason, r.grade_id), r]));
  return (x) => by.get(key(x.reason, x.row.id)) || { tries: 0, last: 0 };
}

/** Dry run (opts.apply false) or apply. Returns a report; writes only when applying. */
export async function regrade(env, opts, { by }) {
  if (!(await env.DB.prepare(`SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'regrade_log'`).first()))
    return { error: 'The regrade_log table is not in this database yet (migrations/0023_regrade_log.sql).' };
  const t = nowIso();
  const { items: found, skipped, refused } = await plan(env, opts);
  // An answer the AI has failed on MAX_AI_TRIES times is not offered again: it keeps its grade.
  const tries = await aiTries(env, found);
  const givenUp = (x) => x.how === 'ai' && tries(x).tries >= MAX_AI_TRIES;
  for (const x of found.filter(givenUp)) bump(skipped, `${x.reason}: the AI tried ${MAX_AI_TRIES} times and could not grade it`);
  const items = found.filter((x) => !givenUp(x));
  const rep = {
    mode: opts.apply ? 'apply' : 'dry-run', by, at: t, studentEmails: 0,
    saRule: requirements('thm', { mc: 20, fill: 10, sa: 10 }, null).sa.need,
    answers: { rule: 0, ai: 0, list: 0 }, byCourse: {}, byReason: {}, skipped, refused,
    upgraded: [], aiKept: 0, aiUnresolved: 0, aiGivenUp: found.length - items.length, attempts: [], left: {},
  };
  const course = (r) => (rep.byCourse[courseOf(r.scope)] ||= { answers: 0, needAI: 0, unitsPass: 0, recordOnly: 0 });
  for (const it of items) {
    bump(rep.answers, it.how);
    bump(rep.byReason, `${it.reason} (${it.how === 'ai' ? 'AI to grade again' : `raise to ${raisedTo(it.row.kind)}`})`);
    if (it.how === 'ai') course(it.row).needAI++; else course(it.row).answers++;
  }

  // Which attempts are to be checked, and with which answers raised.
  const sure = items.filter((x) => x.how !== 'ai');
  const extra = new Map();
  for (const x of sure) { const l = extra.get(x.row.attempt_id) || []; l.push(x.row.qid); extra.set(x.row.attempt_id, l); }
  const checkWhy = new Map();      // attempt id -> reason code
  for (const x of sure) if (x.row.a_status === 'failed') checkWhy.set(x.row.attempt_id, x.reason);
  if (opts.reasons.includes('pass-rule-8of10'))
    for (const id of await ruleCandidates(env, new Map([...extra].map(([k, v]) => [k, v.filter((q) => !FILL.test(q)).length])))) if (!checkWhy.has(id)) checkWhy.set(id, 'pass-rule-8of10');
  for (let i = 0; i < opts.attempts.length; i += 50) {
    const part = opts.attempts.slice(i, i + 50);
    const found = new Map((await all(env, `SELECT id, status, shadow, scope FROM attempts WHERE id IN (${part.map(() => '?').join(',')})`, ...part)).map((a) => [a.id, a]));
    for (const id of part) {
      if (!recheckable(found.get(id))) refused.push({ attemptId: id, why: found.has(id) ? 'not a failed test this page may check' : 'no such attempt' });
      else if (!checkWhy.has(id)) checkWhy.set(id, opts.listReason);
    }
  }
  // attempts with an answer raised in an earlier Apply and not checked since (Apply works in batches)
  for (const r of await all(env, `SELECT DISTINCT u.attempt_id, u.reason FROM regrade_log u JOIN attempts a ON a.id = u.attempt_id
      WHERE u.action = 'upgraded' AND a.status = 'failed' AND u.id > COALESCE((SELECT MAX(c.id) FROM regrade_log c WHERE c.attempt_id = u.attempt_id AND c.grade_id IS NULL), 0)`))
    if (!checkWhy.has(r.attempt_id)) checkWhy.set(r.attempt_id, r.reason);

  if (!opts.apply) {
    for (const { attempt, reason, already } of (await review(env, checkWhy, extra)).passing) {
      rep.attempts.push({ attemptId: attempt.id, course: courseOf(attempt.scope), reason, newlyCredited: !already });
      const c = course(attempt);
      if (already) c.recordOnly++; else c.unitsPass++;
    }
    // ids only, for the staff member and the tests; never names, codes or answer text
    rep.items = items.map((x) => ({ gradeId: x.row.id, attemptId: x.row.attempt_id, course: courseOf(x.row.scope), reason: x.reason, how: x.how }));
    return rep;
  }

  // ---- apply: answers by rule or list
  let n = 0;
  for (const x of sure) {
    if (n >= LIMITS.upgrades) { bump(rep.left, 'answers'); continue; }
    n++;
    if (await raise(env, x, { by, t, how: x.how, rubricVersion: ['rubric-fairness-21dec', 'fairer-rubrics-22dec'].includes(x.reason) && x.key ? rubricOf(x.key).version : null })) rep.upgraded.push(x.row.id);
  }
  // ---- answers the AI grades again (normal grader, today's rubric); only a "met" is used
  // Never asked first, then the least recently asked (aiCalls), so a few hard ones never block the rest.
  const asked = items.filter((x) => x.how === 'ai');
  const calls = aiCalls(asked, tries);
  let waiting = asked.length - calls.reduce((n, c) => n + c.items.length, 0);
  const deadline = Date.now() + REGRADE_BUDGET_MS;
  await Promise.all(calls.map(async ({ lang, items: xs }) => {
    let res;
    try { res = await gradeBatch(env, 'sa', lang, xs.map((x) => ({ qid: x.row.qid, key: x.key, answer: String(x.row.answer_text ?? '') })), { deadline }); }
    catch (e) { console.error('re-grade: the AI could not grade', e && e.message); res = { results: new Map() }; }
    // the AI was full or switched off: that says nothing about the answer, so it is not one of its tries
    const how = !aiAvailable(env) || CAPACITY.test(res.error || '') ? 'ai-busy' : 'ai';
    for (const x of xs) {
      const r = res.results.get(x.row.qid);
      if (!r || r.verdict === 'pending') {
        rep.aiUnresolved++;
        await logAnswer(env, x, 'unresolved', null, by, t, how).run();
        if (how === 'ai' && tries(x).tries + 1 >= MAX_AI_TRIES) rep.aiGivenUp++; else waiting++;
        continue;
      }
      if (isUpgrade('sa', x.row.verdict, r.verdict)) {
        if (await raise(env, x, { by, t, how: 'ai', ai: { verdict: r.verdict, points: r.points, model: r.model, version: r.version }, feedback: r.feedback, rubricVersion: rubricOf(x.key).version })) {
          rep.upgraded.push(x.row.id);
          if (x.row.a_status === 'failed' && !checkWhy.has(x.row.attempt_id)) checkWhy.set(x.row.attempt_id, x.reason);
        }
      } else {
        rep.aiKept++;
        await logAnswer(env, x, 'kept', r.verdict, by, t).run();
      }
    }
  }));
  if (waiting) rep.left['answers for the AI'] = waiting;
  // ---- attempts: settle again only a failed attempt that now passes
  const { passing, failing } = await review(env, checkWhy, new Map());
  if (passing.length > LIMITS.passes) rep.left['failed tests that now pass'] = passing.length - LIMITS.passes;
  for (const { attempt, reason, already } of passing.slice(0, LIMITS.passes)) {
    const r = await settle(env, attempt.id);         // the overturn's own path: credit, course completion
    if (r && r.status === 'passed') {
      await logAttempt(env, reason, attempt.id, 'passed', 'failed', 'passed', by, t).run();
      rep.attempts.push({ attemptId: attempt.id, course: courseOf(attempt.scope), reason, newlyCredited: !already, courseDone: !!r.credit?.courseDone });
      const c = course(attempt);
      if (already) c.recordOnly++; else c.unitsPass++;
    }
  }
  const notes = failing.map(({ attempt, reason, status }) => logAttempt(env, reason, attempt.id, 'checked', attempt.status, status, by, t));
  for (let i = 0; i < notes.length; i += 50) await env.DB.batch(notes.slice(i, i + 50));
  return rep;
}

/* Raise one answer (a short answer to met, a fill-in to right), as an overturn does. Guarded in SQL as well, so even a
   concurrent change can never be lowered by this. Returns whether it changed. */
async function raise(env, x, { by, t, how, ai = null, feedback = null, rubricVersion }) {
  const row = x.row;
  const to = raisedTo(row.kind);
  if (!isUpgrade(row.kind, row.verdict, to) && !(x.reason === 'fill-forms-22dec' && isFillUpgrade(row.kind, row.verdict, to))) return false;
  const record = upgradeRecord(row, { reason: x.reason, how, by, at: t, ...(ai ? { ai } : {}) });
  // the grade and its log row together: a raise is never left unlogged, nor logged when nothing changed
  const [r] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE answer_grades SET verdict = ?, feedback = ?, points_json = ?, graded_by = 'human', grader_email = ?, graded_at = ?,
         rubric_version = COALESCE(?, rubric_version)
       WHERE id = ? AND kind = ? AND verdict = ? AND graded_by = ?`)
      .bind(to, feedback || null, record, by, t, rubricVersion ?? null, row.id, row.kind, row.verdict, row.graded_by),
    env.DB.prepare(
      `INSERT INTO regrade_log (reason, grade_id, attempt_id, action, from_verdict, to_verdict, how, decided_by, decided_at)
       SELECT ?, id, attempt_id, 'upgraded', ?, ?, ?, ?, ? FROM answer_grades WHERE id = ? AND verdict = ? AND points_json = ?
         AND NOT EXISTS (SELECT 1 FROM regrade_log l WHERE l.grade_id = answer_grades.id AND l.action = 'upgraded' AND l.reason = ? AND l.decided_at = ?)`)
      .bind(x.reason, row.verdict, to, how, by, t, row.id, to, record, x.reason, t),
  ]);
  return !!r.meta?.changes;
}

const LOG = `INSERT INTO regrade_log (reason, grade_id, attempt_id, action, from_verdict, to_verdict, how, decided_by, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
const logAnswer = (env, x, action, to, by, t, how = 'ai') => env.DB.prepare(LOG).bind(x.reason, x.row.id, x.row.attempt_id, action, x.row.verdict, to, how, by, t);
const logAttempt = (env, reason, attemptId, action, from, to, by, t) => env.DB.prepare(LOG).bind(reason, null, attemptId, action, from, to, 'recheck', by, t);
