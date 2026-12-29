/* The re-grade's rules, as plain functions (worker/grading/regrade.js does the
 * database work). Nothing here touches the database, so test/regrade.test.mjs
 * pins every guard without a Worker: a re-grade only ever raises a grade. */
import { keepAiRecord } from './review.js';

export const SEND_STUDENT_EMAIL = false;            // see the header: tested in test/staff-grading.test.mjs

export const REASONS = {
  'grader-bug-16dec': 'The grader bug fixed on 16 Dec: the AI judged the answer "met", but a quote repair dropped good points and it was saved as "partly" (answers graded 22 Oct - 17 Dec).',
  'rubric-fairness-21dec': 'The fairer OT and NT Survey grading guides (keys #269, #270): the point the answer missed is no longer required, or was reworded and the AI grades the answer again.',
  'fairer-rubrics-22dec': 'Any other course: the answer was graded on an older grading guide than the one in use now. Raised when every point still required was already credited; otherwise the AI grades it again.',
  'fill-forms-22dec': 'Fill-ins marked wrong that match the answers accepted now.',
  'pass-rule-8of10': 'Failed master\'s unit tests checked again under today\'s pass rules (8 of 10 short answers).',
};
export const REASON_CODE = /^[a-z0-9][a-z0-9-]{2,39}$/;
export const BUG_FROM = '2026-10-22T00:00:00.000Z', BUG_TO = '2026-12-18T00:00:00.000Z';

/* What one Apply does: answers raised, failed tests passed (the AI's share is AI_BATCH).
   Settling a test is about 35 database calls, and a Worker request may make 10,000. */
export const LIMITS = { upgrades: 300, passes: 60 };

/* The AI's share of one Apply. A student waits on a graded test, so that has 40 s
   (model.js GRADING_BUDGET_MS); 24 answers in calls of three did not fit in it, and 321 of
   816 came back ungraded (23 Dec 2026). Nobody waits here but the page itself. A Worker's
   web request has no time limit of its own, but a proxy may give up at 100 s, so: 75 s for
   the AI, the rest for the database (the queue, with no browser waiting, has 90 s). Six
   calls, because a Worker may have six requests waiting for an answer at once. */
export const REGRADE_BUDGET_MS = 75000;
export const AI_BATCH = { calls: 6, perCall: 2 };
/* An answer the AI has failed on this often is not offered again: it keeps its grade. */
export const MAX_AI_TRIES = 3;
/* Batches in a row that got nothing done before the page stops going on by itself. */
export const MAX_IDLE = 3;

/* ---- the guards: upgrade only -------------------------------------------------- */

const RAISABLE = new Set(['partly', 'not_met']);
/** True only for a short answer going from partly / not met to met. */
export function isUpgrade(kind, from, to) {
  return kind === 'sa' && RAISABLE.has(from) && to === 'met';
}
/** True only for a fill-in going from wrong to right (reason fill-forms-22dec only, never a list). */
export function isFillUpgrade(kind, from, to) {
  return kind === 'fill' && from === 'wrong' && to === 'right';
}
/** What an answer of this kind is raised to. */
export const raisedTo = (kind) => (kind === 'fill' ? 'right' : 'met');
/** True only for a failed attempt that now passes. */
export function isPassUpgrade(was, now) {
  return was === 'failed' && now === 'passed';
}
export const isOral = (scope) => /^o[rd]:/.test(scope || '');
/** May this attempt be settled again by a re-grade? */
export function recheckable(a) {
  return !!a && !a.shadow && a.status === 'failed' && !isOral(a.scope);
}

/* ---- deciding one answer (pure: test/regrade.test.mjs) --------------------------- */

const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
/** The stored AI record of a short answer: points made, quotes that failed first, etc. */
export function recordOf(pointsJson) {
  const pj = parse(pointsJson);
  const points = Array.isArray(pj) ? pj : Array.isArray(pj?.points) ? pj.points : [];
  return {
    points, made: new Set(points.filter((p) => p && p.made).map((p) => p.id)),
    modelVerdict: pj && !Array.isArray(pj) ? pj.model_verdict ?? null : null,
    repaired: !!(pj && !Array.isArray(pj) && pj.repaired),
    firstFailed: new Set((pj && Array.isArray(pj.first_failed) ? pj.first_failed : []).map((f) => f && f.id)),
    contradicts: !!(pj && pj.contradicts === true),
  };
}

/** The essential points of the rubric the answer was graded on, or null when unknown. */
export function essentialsAt(gradedVersion, rubric, change) {
  if ((gradedVersion ?? null) === (rubric.version ?? null)) return rubric.points.filter((p) => p.essential).map((p) => p.id);
  if (change && change.from === gradedVersion) return change.essentialBefore.slice();
  return null;
}

/** (a) the 16 Dec grader bug. Returns { act: 'rule' | 'skip', why }. */
export function decideBug(row, rubric, change) {
  if (row.kind !== 'sa' || row.verdict !== 'partly' || row.graded_by !== 'ai') return { act: 'skip', why: 'not an AI "partly"' };
  if (!(row.graded_at >= BUG_FROM && row.graded_at < BUG_TO)) return { act: 'skip', why: 'outside 22 Oct - 17 Dec' };
  const rec = recordOf(row.points_json);
  if (rec.modelVerdict !== 'met' || !rec.repaired) return { act: 'skip', why: 'not the repair bug' };
  if (rec.contradicts) return { act: 'skip', why: 'contradicts' };
  const ess = essentialsAt(row.rubric_version, rubric, change);
  if (!ess) return { act: 'skip', why: 'rubric unknown' };
  const missing = ess.filter((id) => !rec.made.has(id));
  if (!missing.length) return { act: 'skip', why: 'no essential point missing' };
  // a point whose quote failed the check is a real loss; only points the repair was not asked about were lost by the bug
  if (missing.some((id) => rec.firstFailed.has(id))) return { act: 'skip', why: 'a quote really failed' };
  return { act: 'rule', why: 'points lost by the repair bug' };
}

/** (b) the fairer rubric. Returns { act: 'rule' | 'ai' | 'skip', why }. */
export function decideRubric(row, rubric, change) {
  if (!change) return { act: 'skip', why: 'rubric not changed' };
  if (row.kind !== 'sa' || !RAISABLE.has(row.verdict) || row.graded_by !== 'ai') return { act: 'skip', why: 'not an AI partly/not met' };
  if (row.rubric_version !== change.from) return { act: 'skip', why: 'graded on another rubric version' };
  if (rubric.version !== change.to) return { act: 'skip', why: 'the new rubric is not live yet' };
  const rec = recordOf(row.points_json);
  if (rec.contradicts) return { act: 'skip', why: 'contradicts' };
  const missing = change.essentialBefore.filter((id) => !rec.made.has(id) && !change.demoted.includes(id));
  missing.push(...change.promoted.filter((id) => !rec.made.has(id) && !missing.includes(id)));
  if (!missing.length) return { act: 'rule', why: 'the missing point is no longer required' };
  if (missing.some((id) => change.reworded.includes(id))) return { act: 'ai', why: 'a missing point was reworded' };
  return { act: 'skip', why: 'a required point is still missing' };
}

/** (c) any course: graded on an older rubric than the live one. `history` is the question's
 *  entry in regrade-history.json: which of today's essential points stood word for word in
 *  each older version. Without it, or when it does not match the live rubric, nothing is
 *  assumed and the AI grades the answer again. Returns { act: 'rule' | 'ai' | 'skip', why }. */
export const HISTORY_FROM = '2026-10-26T00:00:00.000Z';      // the rubrics' history begins 25 Oct; earlier grades go to the AI
export function decideOlder(row, rubric, history) {
  if (row.kind !== 'sa' || !RAISABLE.has(row.verdict) || row.graded_by !== 'ai') return { act: 'skip', why: 'not an AI partly/not met' };
  if (!Number.isInteger(rubric.version) || row.rubric_version === rubric.version) return { act: 'skip', why: 'graded on the rubric in use now' };
  if (row.rubric_version > rubric.version) return { act: 'skip', why: 'graded on a newer rubric than the live one' };
  const rec = recordOf(row.points_json);
  if (rec.contradicts) return { act: 'skip', why: 'contradicts' };
  const essential = rubric.points.filter((p) => p.essential).map((p) => p.id);
  const known = history && essential.length && history.to === rubric.version && row.graded_at >= HISTORY_FROM
    && history.essential.length === essential.length && essential.every((id) => history.essential.includes(id)) ? history.from[row.rubric_version] : null;
  if (!known) return { act: 'ai', why: 'graded on an older rubric' };
  const missing = essential.filter((id) => !rec.made.has(id));
  if (missing.some((id) => known.includes(id))) return { act: 'skip', why: 'a required point is still missing' };
  if (!missing.length && essential.every((id) => known.includes(id))) return { act: 'rule', why: 'every point still required was credited' };
  return { act: 'ai', why: 'a required point was reworded' };
}

/** The upgraded row's points_json: the AI's original verdict and points (as an overturn keeps them), and the re-grade. */
export function upgradeRecord(row, info) {
  const kept = JSON.parse(keepAiRecord(row));
  const orig = parse(row.points_json);
  const rest = orig && !Array.isArray(orig) ? Object.fromEntries(Object.entries(orig).filter(([k]) => k !== 'points')) : {};
  return JSON.stringify({ ...kept, regrade: { ...info, from: row.verdict, ai_record: rest } });
}

/** The next AI calls: [{ lang, items }], at most AI_BATCH.calls of them, all made side by side.
 *  `triesOf(item)` gives { tries, last }: how often the AI has failed on it, and the log id of
 *  the last time (0 = never asked). Answers never asked come first, two to a call; then those
 *  asked least recently, each in a call of its own. A call holds one language and no question
 *  twice: gradeBatch() names its results by question id, so two students' answers to the same
 *  question in one call would both get one student's result. */
export function aiCalls(items, triesOf) {
  const calls = [];
  const order = items.map((x) => ({ x, last: triesOf(x).last })).sort((a, b) => a.last - b.last);
  for (const { x, last } of order) {
    const lang = x.row.lang || x.row.a_lang || 'en';
    const room = last ? null : calls.find((c) => !c.retry && c.lang === lang && c.items.length < AI_BATCH.perCall && !c.items.some((y) => y.row.qid === x.row.qid));
    if (room) room.items.push(x);
    else if (calls.length < AI_BATCH.calls) calls.push({ lang, retry: !!last, items: [x] });
  }
  return calls;
}

/** After an Apply: does the page go on by itself? `idleBefore` is how many batches in a row
 *  had got nothing done before this one. */
export function goesOn(rep, idleBefore = 0) {
  const did = rep.upgraded.length + rep.aiKept + rep.attempts.length;
  const idle = did ? 0 : idleBefore + 1;
  return { idle, auto: Object.keys(rep.left).length > 0 && idle < MAX_IDLE };
}

/* ---- what the staff member asked for -------------------------------------------- */

/** Parse what the staff member asked for. Returns { error } or the options. */
export function parseRequest({ reasons = [], upgrades = '', attempts = '', listReason = '', apply = false, confirm = false }) {
  const rs = [...new Set(reasons)].filter((r) => REASONS[r]);
  if (reasons.some((r) => !REASONS[r])) return { error: 'Unknown reason.' };
  let list = [];
  const ids = (s) => String(s || '').split(/[\s,]+/).filter(Boolean);
  for (const tok of ids(upgrades)) {
    const m = /^(\d{1,12})(?:[:=](\w+))?$/.exec(tok);
    if (!m) return { error: `Not an answer id: ${tok.slice(0, 40)}` };
    list.push({ gradeId: Number(m[1]), to: m[2] || 'met' });
  }
  const bad = list.find((x) => x.to !== 'met');
  if (bad) return { error: `Answer ${bad.gradeId}: a re-grade can only raise an answer to met, never to ${bad.to}.` };
  const atts = ids(attempts);
  if (atts.some((a) => !/^[A-Za-z0-9_-]{6,64}$/.test(a))) return { error: 'Not an attempt id.' };
  if ((list.length || atts.length) && !REASON_CODE.test(listReason)) return { error: 'A list needs a reason code (lower case letters, digits and dashes).' };
  if (!rs.length && !list.length && !atts.length) return { error: 'Choose a reason, or give answers or attempts.' };
  if (list.length > 500 || atts.length > 500) return { error: 'At most 500 answers and 500 attempts at a time.' };
  if (apply && !confirm) return { error: 'To apply, tick the box that says you have read the dry run.' };
  list = [...new Map(list.map((x) => [x.gradeId, x])).values()];
  return { reasons: rs, list, attempts: [...new Set(atts)], listReason, apply: !!apply };
}

