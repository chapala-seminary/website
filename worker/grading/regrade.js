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
 *   - a submitted attempt from "failed" to "passed" (with the credit that follows).
 * It never lowers a verdict, never deletes, never re-opens or resets an attempt,
 * never touches an attempt that is open, pending, passed, shadow or oral.
 *
 * Reasons it knows how to find for itself (each is a reason code in the audit):
 *   grader-bug-16dec       answers the AI judged "met" but saved as "partly" after a
 *                          quote repair dropped points it had not been asked about
 *                          (fixed in d9558864); graded 22 Oct - 17 Dec 2026
 *   rubric-fairness-21dec  answers graded on an OT/NT Survey rubric that keys #269/#270
 *                          made fairer: met by rule when every point still missing is no
 *                          longer essential; asked of the AI again (normal grader) when a
 *                          missing essential point was reworded
 *   pass-rule-8of10        failed master's unit attempts that pass under the pass rules
 *                          as they are now (worker/grading/rules.js needSa, PR #798)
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
import { loadKeys, loadAttempt, loadScope, standing, settle, nowIso } from './attempts.js';
import { rubricOf } from './prompt.js';
import { evaluate, isMasters, requirements, need } from './rules.js';
import { SEND_STUDENT_EMAIL, REASONS, LIMITS, BUG_FROM, BUG_TO, isUpgrade, isPassUpgrade, recheckable, decideBug, decideRubric, upgradeRecord, parseRequest } from './regrade-rules.js';
import { gradeBatch, CHUNK } from './model.js';
import CHANGES from './regrade-changes.json';

export { SEND_STUDENT_EMAIL, REASONS, parseRequest };

/* ---- finding the answers ---------------------------------------------------------- */

const all = async (env, sql, ...b) => (await env.DB.prepare(sql).bind(...b).all()).results ?? [];
const COLS = `g.id, g.attempt_id, g.student_id, g.qid, g.kind, g.lang, g.answer_text, g.verdict, g.points_json, g.graded_by, g.graded_at, g.rubric_version,
  a.scope, a.status AS a_status, a.track, a.lang AS a_lang`;
const NOT_LOGGED = `NOT EXISTS (SELECT 1 FROM regrade_log l WHERE l.grade_id = g.id AND l.reason = ?)
  AND NOT EXISTS (SELECT 1 FROM appeals ap WHERE ap.grade_id = g.id AND ap.status = 'open')`;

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

/** Every answer the chosen reasons would raise: [{ row, reason, how: 'rule'|'ai'|'list' }], and skips by why. */
async function plan(env, { reasons, list, listReason }) {
  const items = [], skipped = {}, refused = [];
  const seen = new Set();
  const skip = (reason, why) => { const k = `${reason}: ${why}`; skipped[k] = (skipped[k] || 0) + 1; };
  const candidates = [];
  if (reasons.includes('grader-bug-16dec')) for (const r of await bugRows(env)) candidates.push(['grader-bug-16dec', r]);
  if (reasons.includes('rubric-fairness-21dec')) for (const r of await rubricRows(env)) candidates.push(['rubric-fairness-21dec', r]);
  const keys = await loadKeys(env, [...new Set(candidates.map(([, r]) => r.qid))]);
  for (const [reason, row] of candidates) {
    if (seen.has(row.id)) continue;
    const key = keys.get(row.qid)?.key;
    if (!key) { skip(reason, 'no key'); continue; }
    const change = (CHANGES['rubric-fairness-21dec'] || {})[row.qid];
    const d = reason === 'grader-bug-16dec' ? decideBug(row, rubricOf(key), change) : decideRubric(row, rubricOf(key), change);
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
      AND NOT EXISTS (SELECT 1 FROM regrade_log l WHERE l.attempt_id = attempts.id AND l.grade_id IS NULL AND l.reason = 'pass-rule-8of10')`);
  return rows.filter((a) => {
    if (!isMasters(a.track)) return false;
    const req = requirements(a.track, { mc: a.mc_total || 0, fill: a.fill_total || 0, sa: a.sa_total || 0 }, null);
    const mcOK = a.lock_kind === 'sa' || !a.mc_total || a.mc_right >= need(a.mc_total);
    const fillOK = !a.fill_total || a.fill_right >= req.fill.need;
    return mcOK && fillOK && (a.sa_met || 0) + (extraBy.get(a.id) || 0) >= req.sa.need;
  }).map((a) => a.id);
}

/** Where an attempt would stand with these extra short answers met: { attempt, scope, status, credited }. */
async function wouldStand(env, attemptId, extraQids = []) {
  const attempt = await loadAttempt(env, attemptId);
  if (!recheckable(attempt)) return null;
  const scope = await loadScope(env, attempt.scope);
  if (!scope) return null;
  const st = await standing(env, attempt, scope);
  const met = new Set([...st.banked.sa, ...st.rows.filter((r) => r.kind === 'sa' && r.verdict === 'met').map((r) => r.qid), ...extraQids]);
  const pending = st.rows.filter((r) => r.kind === 'sa' && r.verdict === 'pending' && !met.has(r.qid)).length;
  const v = evaluate(st.req, { ...st.state, saMet: met.size, saPending: pending });
  return { attempt, scope, status: v.status };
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

/** Dry run (opts.apply false) or apply. Returns a report; writes only when applying. */
export async function regrade(env, opts, { by }) {
  if (!(await env.DB.prepare(`SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'regrade_log'`).first()))
    return { error: 'The regrade_log table is not in this database yet (migrations/0023_regrade_log.sql).' };
  const t = nowIso();
  const { items, skipped, refused } = await plan(env, opts);
  const rep = {
    mode: opts.apply ? 'apply' : 'dry-run', by, at: t, studentEmails: 0,
    saRule: requirements('thm', { mc: 20, fill: 10, sa: 10 }, null).sa.need,
    answers: { rule: 0, ai: 0, list: 0 }, byCourse: {}, byReason: {}, skipped, refused,
    upgraded: [], aiKept: 0, aiUnresolved: 0, attempts: [], left: {},
  };
  const course = (r) => (rep.byCourse[courseOf(r.scope)] ||= { answers: 0, needAI: 0, unitsPass: 0, recordOnly: 0 });
  for (const it of items) {
    bump(rep.answers, it.how);
    bump(rep.byReason, `${it.reason} (${it.how === 'ai' ? 'AI to grade again' : 'raise to met'})`);
    if (it.how === 'ai') course(it.row).needAI++; else course(it.row).answers++;
  }

  // Which attempts are to be checked, and with which answers raised.
  const sure = items.filter((x) => x.how !== 'ai');
  const extra = new Map();
  for (const x of sure) { const l = extra.get(x.row.attempt_id) || []; l.push(x.row.qid); extra.set(x.row.attempt_id, l); }
  const checkWhy = new Map();      // attempt id -> reason code
  for (const x of sure) if (x.row.a_status === 'failed') checkWhy.set(x.row.attempt_id, x.reason);
  if (opts.reasons.includes('pass-rule-8of10'))
    for (const id of await ruleCandidates(env, new Map([...extra].map(([k, v]) => [k, v.length])))) if (!checkWhy.has(id)) checkWhy.set(id, 'pass-rule-8of10');
  for (const id of opts.attempts) if (!checkWhy.has(id)) checkWhy.set(id, opts.listReason);
  // attempts raised in an earlier Apply and not checked since (Apply works in batches)
  for (const r of await all(env, `SELECT DISTINCT u.attempt_id, u.reason FROM regrade_log u JOIN attempts a ON a.id = u.attempt_id
      WHERE u.action = 'upgraded' AND a.status = 'failed' AND u.id > COALESCE((SELECT MAX(c.id) FROM regrade_log c WHERE c.attempt_id = u.attempt_id AND c.grade_id IS NULL), 0)`))
    if (!checkWhy.has(r.attempt_id)) checkWhy.set(r.attempt_id, r.reason);

  if (!opts.apply) {
    for (const [id, reason] of checkWhy) {
      const w = await wouldStand(env, id, extra.get(id) || []);
      if (!w || !isPassUpgrade(w.attempt.status, w.status)) continue;
      const already = await credited(env, w.attempt, w.scope);
      rep.attempts.push({ attemptId: id, course: courseOf(w.attempt.scope), reason, newlyCredited: !already });
      const c = (rep.byCourse[courseOf(w.attempt.scope)] ||= { answers: 0, needAI: 0, unitsPass: 0, recordOnly: 0 });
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
    if (await raise(env, x, { by, t, how: x.how, rubricVersion: x.reason === 'rubric-fairness-21dec' && x.key ? rubricOf(x.key).version : null })) rep.upgraded.push(x.row.id);
  }
  // ---- answers the AI grades again (normal grader, today's rubric); only a "met" is used
  const ask = items.filter((x) => x.how === 'ai');
  const now = ask.slice(0, LIMITS.ai);
  if (ask.length > now.length) rep.left.ai = ask.length - now.length;
  const byLang = new Map();
  for (const x of now) { const l = x.row.lang || x.row.a_lang || 'en'; (byLang.get(l) || byLang.set(l, []).get(l)).push(x); }
  for (const [lang, xs] of byLang) {
    let res;
    try { res = await gradeBatch(env, 'sa', lang, xs.map((x) => ({ qid: x.row.qid, key: x.key, answer: String(x.row.answer_text ?? '') })), { chunk: CHUNK.sa }); }
    catch (e) { console.error('re-grade: the AI could not grade', e && e.message); res = { results: new Map() }; }
    for (const x of xs) {
      const r = res.results.get(x.row.qid);
      if (!r || r.verdict === 'pending') { rep.aiUnresolved++; continue; }
      if (isUpgrade('sa', x.row.verdict, r.verdict)) {
        if (await raise(env, x, { by, t, how: 'ai', ai: { verdict: r.verdict, points: r.points, model: r.model, version: r.version }, feedback: r.feedback, rubricVersion: rubricOf(x.key).version })) {
          rep.upgraded.push(x.row.id);
          if (x.row.a_status === 'failed' && !checkWhy.has(x.row.attempt_id)) checkWhy.set(x.row.attempt_id, x.reason);
        }
      } else {
        rep.aiKept++;
        await env.DB.prepare(`INSERT OR IGNORE INTO regrade_log (reason, grade_id, attempt_id, action, from_verdict, to_verdict, how, decided_by, decided_at)
          VALUES (?, ?, ?, 'kept', ?, ?, 'ai', ?, ?)`).bind(x.reason, x.row.id, x.row.attempt_id, x.row.verdict, r.verdict, by, t).run();
      }
    }
  }
  // ---- attempts: settle again only a failed attempt that now passes
  let k = 0;
  for (const [id, reason] of checkWhy) {
    if (k >= LIMITS.checks) { bump(rep.left, 'attempts'); continue; }
    k++;
    const w = await wouldStand(env, id);
    if (!w) continue;
    if (!isPassUpgrade(w.attempt.status, w.status)) {
      await logAttempt(env, reason, id, 'checked', w.attempt.status, w.status, by, t);
      continue;
    }
    const already = await credited(env, w.attempt, w.scope);
    const r = await settle(env, id);                 // the overturn's own path: credit, course completion
    if (r && r.status === 'passed') {
      await logAttempt(env, reason, id, 'passed', 'failed', 'passed', by, t);
      rep.attempts.push({ attemptId: id, course: courseOf(w.attempt.scope), reason, newlyCredited: !already, courseDone: !!r.credit?.courseDone });
    }
  }
  return rep;
}

/* Raise one answer to met, as an overturn does. Guarded in SQL as well, so even a
   concurrent change can never be lowered by this. Returns whether it changed. */
async function raise(env, x, { by, t, how, ai = null, feedback = null, rubricVersion }) {
  const row = x.row;
  if (!isUpgrade(row.kind, row.verdict, 'met')) return false;
  const record = upgradeRecord(row, { reason: x.reason, how, by, at: t, ...(ai ? { ai } : {}) });
  const r = await env.DB.prepare(
    `UPDATE answer_grades SET verdict = 'met', feedback = ?, points_json = ?, graded_by = 'human', grader_email = ?, graded_at = ?,
       rubric_version = COALESCE(?, rubric_version)
     WHERE id = ? AND kind = 'sa' AND verdict = ?`)
    .bind(feedback || null, record, by, t, rubricVersion ?? null, row.id, row.verdict).run();
  if (!r.meta?.changes) return false;
  await env.DB.prepare(`INSERT OR IGNORE INTO regrade_log (reason, grade_id, attempt_id, action, from_verdict, to_verdict, how, decided_by, decided_at)
    VALUES (?, ?, ?, 'upgraded', ?, 'met', ?, ?, ?)`).bind(x.reason, row.id, row.attempt_id, row.verdict, how, by, t).run();
  return true;
}

async function logAttempt(env, reason, attemptId, action, from, to, by, t) {
  await env.DB.prepare(`INSERT INTO regrade_log (reason, grade_id, attempt_id, action, from_verdict, to_verdict, how, decided_by, decided_at)
    VALUES (?, NULL, ?, ?, ?, ?, 'recheck', ?, ?)`).bind(reason, attemptId, action, from, to, by, t).run();
}
