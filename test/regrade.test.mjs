/* The staff re-grade's rules (worker/grading/regrade-rules.js), with no server:
 * it may only raise a short answer to met and a failed test to passed.
 * The database side is in test/staff-grading.test.mjs. Everything here is made up.
 *
 *   node test/regrade.test.mjs
 */
import fs from 'node:fs';
import { isUpgrade, isPassUpgrade, recheckable, recordOf, essentialsAt, decideBug, decideRubric, decideOlder, isFillUpgrade, upgradeRecord, parseRequest, aiCalls, goesOn,
  REASONS, SEND_STUDENT_EMAIL, LIMITS, AI_BATCH, MAX_IDLE, REGRADE_BUDGET_MS } from '../worker/grading/regrade-rules.js';
import { aiRecord } from '../worker/grading/review.js';

let checks = 0;
const fails = [];
const ok = (c, label, detail) => { checks++; if (!c) fails.push(label + (detail !== undefined ? `\n        ${JSON.stringify(detail)}` : '')); };
const eq = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), label, { got: a, want: b });

/* ---- upgrade only -------------------------------------------------------------- */
ok(isUpgrade('sa', 'partly', 'met') && isUpgrade('sa', 'not_met', 'met'), 'partly or not met to met is an upgrade');
for (const [k, f, t] of [['sa', 'met', 'partly'], ['sa', 'met', 'not_met'], ['sa', 'partly', 'not_met'], ['sa', 'not_met', 'partly'], ['sa', 'met', 'met'],
  ['sa', 'pending', 'met'], ['sa', 'partly', 'pending'], ['fill', 'wrong', 'right'], ['fill', 'right', 'wrong'], ['mc', 'wrong', 'right'], ['sa', 'partly', 'right']])
  ok(!isUpgrade(k, f, t), `never ${k} ${f} -> ${t}`);
ok(isPassUpgrade('failed', 'passed'), 'failed -> passed');
for (const [w, n] of [['passed', 'failed'], ['failed', 'failed'], ['failed', 'pending'], ['pending', 'passed'], ['open', 'passed'], ['passed', 'passed']])
  ok(!isPassUpgrade(w, n), `never attempt ${w} -> ${n}`);
ok(recheckable({ status: 'failed', shadow: 0, scope: 'u:CTSJohn/3' }), 'a failed real unit attempt may be checked again');
for (const a of [{ status: 'passed', scope: 'u:X/1' }, { status: 'pending', scope: 'u:X/1' }, { status: 'open', scope: 'u:X/1' },
  { status: 'failed', shadow: 1, scope: 'u:X/1' }, { status: 'failed', scope: 'or:CTSJohn' }, { status: 'failed', scope: 'od:thm' }, null])
  ok(!recheckable(a), `not checked again: ${JSON.stringify(a)}`);
eq(SEND_STUDENT_EMAIL, false, 'a re-grade sends no student email');
ok(LIMITS.upgrades * 2 + LIMITS.passes * 40 < 5000, 'one Apply leaves room in a Worker request\'s 10,000 database calls');
ok(REGRADE_BUDGET_MS > 40000 && REGRADE_BUDGET_MS <= 80000, 'the AI has more time than a student\'s test, and ends before a proxy\'s 100 s');
{
  const it = (id, qid, lang = 'en') => ({ row: { id, qid, lang } });
  const last = new Map();
  const triesOf = (x) => ({ tries: last.has(x.row.id) ? 1 : 0, last: last.get(x.row.id) || 0 });
  const ids = (calls) => calls.map((c) => c.items.map((x) => x.row.id));
  const few = [it(1, 'q1'), it(2, 'q1'), it(3, 'q2'), it(4, 'q1', 'es'), it(5, 'q1')];
  const calls = aiCalls(few, triesOf);
  ok(calls.every((c) => new Set(c.items.map((x) => x.row.qid)).size === c.items.length && c.items.every((x) => x.row.lang === c.lang)), 'one AI call never holds two students\' answers to one question, nor two languages');
  eq(ids(calls).flat().sort(), [1, 2, 3, 4, 5], '...and every answer is in one of them');
  const many = Array.from({ length: 40 }, (_, i) => it(i + 1, `q${i + 1}`));
  eq(ids(aiCalls(many, triesOf)), [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10], [11, 12]], 'answers never asked: two to a call, six calls');
  many.forEach((x, i) => last.set(x.row.id, 100 - i));                    // all asked before; the last one longest ago
  eq(ids(aiCalls(many, triesOf)), [[40], [39], [38], [37], [36], [35]], 'answers asked before: one to a call, the least recently asked first');
  last.delete(1); last.delete(2); last.delete(3);
  eq(ids(aiCalls(many, triesOf)), [[1, 2], [3], [40], [39], [38], [37]], 'never asked before asked, and an answer asked before never shares a call');
  eq(AI_BATCH.calls, 6, 'no more calls at once than a Worker may have waiting');
}
{
  const rep = (o = {}) => ({ upgraded: [], aiKept: 0, attempts: [], left: { 'answers for the AI': 5 }, ...o });
  eq(goesOn(rep({ aiKept: 1 }), 2), { idle: 0, auto: true }, 'a batch that got something done goes on, and the count starts again');
  eq(goesOn(rep(), 0), { idle: 1, auto: true }, 'one batch with nothing done: goes on');
  eq(goesOn(rep(), MAX_IDLE - 1), { idle: MAX_IDLE, auto: false }, 'the third in a row: stops');
  eq(goesOn(rep({ aiKept: 1, left: {} }), 0).auto, false, 'nothing left: stops');
}

/* ---- (a) the 16 Dec grader bug --------------------------------------------------- */
const rubric = { version: 1, points: [{ id: 'a', essential: true }, { id: 'b', essential: true }, { id: 'c', essential: false }] };
const pts = (made) => ['a', 'b', 'c'].map((id) => ({ id, made: made.includes(id), quote: made.includes(id) ? 'x y z' : '' }));
const bugRow = (o = {}) => ({ kind: 'sa', verdict: 'partly', graded_by: 'ai', graded_at: '2026-12-01T10:00:00.000Z', rubric_version: 1,
  points_json: JSON.stringify({ points: pts(['a', 'c']), model_verdict: 'met', contradicts: false, repaired: ['c'], first_failed: [{ id: 'c', quote: 'q' }], ...o.pj }), ...o.row });
eq(decideBug(bugRow(), rubric).act, 'rule', '(a) an essential point lost though the repair was not asked about it: raised');
eq(decideBug(bugRow({ pj: { first_failed: [{ id: 'b', quote: 'q' }] } }), rubric).act, 'skip', '(a) the missing point\'s own quote failed: left');
eq(decideBug(bugRow({ pj: { model_verdict: 'partly' } }), rubric).act, 'skip', '(a) the model itself said partly: left');
eq(decideBug(bugRow({ pj: { repaired: undefined } }), rubric).act, 'skip', '(a) no repair: not this bug');
eq(decideBug(bugRow({ pj: { contradicts: true } }), rubric).act, 'skip', '(a) an answer that contradicts the teaching: left');
eq(decideBug(bugRow({ row: { graded_at: '2026-12-18T01:00:00.000Z' } }), rubric).act, 'skip', '(a) graded after the fix: left');
eq(decideBug(bugRow({ row: { graded_at: '2026-10-21T23:00:00.000Z' } }), rubric).act, 'skip', '(a) graded before 22 Oct: left');
eq(decideBug(bugRow({ row: { verdict: 'met' } }), rubric).act, 'skip', '(a) already met: left');
eq(decideBug(bugRow({ row: { graded_by: 'human' } }), rubric).act, 'skip', '(a) a person graded it: left');
eq(decideBug(bugRow({ row: { rubric_version: 0 } }), rubric).act, 'skip', '(a) graded on a rubric this cannot see: left');
const ch = { from: 1, to: 2, essentialBefore: ['a', 'b'], demoted: ['b'], promoted: [], reworded: ['a'] };
eq(essentialsAt(1, { version: 2, points: [{ id: 'a', essential: true }] }, ch), ['a', 'b'], 'a changed rubric: the essentials it was graded on');
eq(decideBug(bugRow(), { version: 2, points: [{ id: 'a', essential: true }] }, ch).act, 'rule', '(a) on an OT/NT question, judged on the rubric it was graded on');

/* ---- (b) the fairer rubrics -------------------------------------------------------- */
const newRub = { version: 2, points: [{ id: 'a', essential: true }, { id: 'b', essential: false }, { id: 'c', essential: false }] };
const rRow = (made, o = {}) => ({ kind: 'sa', verdict: 'partly', graded_by: 'ai', rubric_version: 1, points_json: JSON.stringify({ points: pts(made), model_verdict: 'partly' }), ...o });
const chNoReword = { ...ch, reworded: [] };
eq(decideRubric(rRow(['a']), newRub, chNoReword).act, 'rule', '(b) the only missing point is no longer essential: raised by rule');
eq(decideRubric(rRow(['b']), newRub, ch).act, 'ai', '(b) a missing essential point was reworded: the AI grades it again');
eq(decideRubric(rRow(['b']), newRub, chNoReword).act, 'skip', '(b) a required point, unchanged, is still missing: left');
eq(decideRubric(rRow(['a'], { rubric_version: 2 }), newRub, chNoReword).act, 'skip', '(b) graded on the new rubric already: left');
eq(decideRubric(rRow(['a']), { ...newRub, version: 1 }, chNoReword).act, 'skip', '(b) the new keys are not live yet: left');
eq(decideRubric(rRow(['a']), newRub, undefined).act, 'skip', '(b) a question whose rubric did not change: left');
eq(decideRubric(rRow(['a'], { verdict: 'met' }), newRub, chNoReword).act, 'skip', '(b) already met: left');
eq(decideRubric(rRow([], { verdict: 'not_met', points_json: JSON.stringify({ points: pts([]), contradicts: true }) }), newRub, ch).act, 'skip', '(b) contradicts: left');
eq(decideRubric(rRow(['a']), newRub, { ...chNoReword, promoted: ['c'] }).act, 'skip', '(b) a newly essential point not made: not raised by rule');
const changes = JSON.parse(fs.readFileSync(new URL('../worker/grading/regrade-changes.json', import.meta.url), 'utf8'))['rubric-fairness-21dec'];
ok(Object.keys(changes).length >= 20 && Object.keys(changes).every((q) => /^u:(CTS|CTSNT)\/\d+\/sa\/\d+$/.test(q)), 'the rubric changes are OT and NT Survey short answers');
ok(Object.values(changes).every((c) => Number.isInteger(c.from) && c.to > c.from && Array.isArray(c.essentialBefore) && c.demoted.every((d) => c.essentialBefore.includes(d))), 'each says its versions and only demotes points that were essential');
ok(Object.values(changes).every((c) => ['essentialBefore', 'demoted', 'promoted', 'reworded'].every((k) => c[k].every((id) => /^[A-Za-z0-9_-]{1,12}$/.test(id)))), 'point ids only, no rubric text');

/* ---- (c) any course graded on an older rubric ---------------------------------------- */
{
  const live = { version: 2, points: [{ id: 'a', essential: true }, { id: 'b', essential: true }, { id: 'c', essential: false }] };
  const hist = { to: 2, essential: ['a', 'b'], from: { 1: ['a', 'b'] } };
  const row = (made, o = {}) => rRow(made, { graded_at: '2026-12-01T00:00:00.000Z', ...o });
  const act = (made, h = hist, o = {}) => decideOlder(row(made, o), live, h).act;
  eq(act(['a', 'b']), 'rule', '(c) every point required now was credited, worded as it was: raised');
  eq(act(['a']), 'skip', '(c) a required point, worded as it was, is missing: left');
  eq(act(['a', 'b'], { ...hist, from: { 1: ['a'] } }), 'ai', '(c) a credited point was reworded: the AI decides');
  eq(act(['a'], { ...hist, from: { 1: ['a'] } }), 'ai', '(c) a missing point was reworded: the AI decides');
  eq(act(['a', 'b'], null), 'ai', '(c) no history: the AI decides');
  eq(act(['a', 'b'], { ...hist, to: 3 }), 'ai', '(c) a history of another version: the AI decides');
  eq(act(['a', 'b'], { ...hist, essential: ['a'] }), 'ai', '(c) a history with other essentials: the AI decides');
  eq(act(['a', 'b'], hist, { graded_at: '2026-10-22T00:00:00.000Z' }), 'ai', '(c) graded before the history begins: the AI decides');
  eq(act(['a', 'b'], hist, { rubric_version: 2 }), 'skip', '(c) graded on the live rubric: left');
  eq(act(['a', 'b'], hist, { rubric_version: 3 }), 'skip', '(c) graded on a newer rubric: left');
  eq(act(['a', 'b'], hist, { graded_by: 'human' }), 'skip', '(c) a person graded it: left');
  ok(isFillUpgrade('fill', 'wrong', 'right') && !isFillUpgrade('fill', 'right', 'wrong') && !isFillUpgrade('sa', 'wrong', 'right') && !isFillUpgrade('fill', 'pending', 'right'), 'a fill-in only goes from wrong to right');
  const all = Object.entries(JSON.parse(fs.readFileSync(new URL('../worker/grading/regrade-history.json', import.meta.url), 'utf8')));
  ok(all.every(([q, h]) => /^u:\w+\/\d+\/sa\/\d+$/.test(q) && Number.isInteger(h.to) && Object.keys(h).join() === 'to,essential,from'
    && [h.essential, ...Object.values(h.from)].flat().every((id) => /^[A-Za-z0-9_-]{1,12}$/.test(id))
    && Object.values(h.from).every((l) => l.every((id) => h.essential.includes(id)))), 'the history holds point ids only');
}

/* ---- the record keeps what the AI said --------------------------------------------- */
const row = bugRow();
const rec = JSON.parse(upgradeRecord(row, { reason: 'grader-bug-16dec', how: 'rule', by: 'wayne@example.test', at: '2026-12-22T00:00:00Z' }));
eq(rec.ai_verdict, 'partly', 'the AI\'s first verdict is kept');
eq(rec.ai_points, pts(['a', 'c']), 'and its points');
eq([rec.regrade.reason, rec.regrade.by, rec.regrade.from, rec.regrade.ai_record.model_verdict], ['grader-bug-16dec', 'wayne@example.test', 'partly', 'met'], 'with who, why, from what, and the model\'s own verdict');
eq(aiRecord({ graded_by: 'human', verdict: 'met', points_json: JSON.stringify(rec) }).verdict, 'partly', 'calibration still reads the AI\'s verdict');

/* ---- what may be asked --------------------------------------------------------------- */
ok(parseRequest({}).error, 'nothing asked: refused');
ok(parseRequest({ reasons: ['delete-everything'] }).error, 'an unknown reason: refused');
eq(parseRequest({ reasons: ['grader-bug-16dec'] }).apply, false, 'a dry run is the default');
ok(/tick the box/.test(parseRequest({ reasons: ['grader-bug-16dec'], apply: true }).error), 'Apply needs the box ticked');
eq(parseRequest({ reasons: ['grader-bug-16dec'], apply: true, confirm: true }).apply, true, '...and then applies');
ok(/never to not_met/.test(parseRequest({ upgrades: '12:not_met', listReason: 'x-test' }).error), 'a list can never lower an answer');
ok(/never to partly/.test(parseRequest({ upgrades: '12=partly', listReason: 'x-test' }).error), '...or set partly');
ok(/reason code/.test(parseRequest({ upgrades: '12' }).error), 'a list needs a reason code');
ok(/reason code/.test(parseRequest({ upgrades: '12', listReason: 'Bad Reason!' }).error), 'in lower case with dashes');
eq(parseRequest({ upgrades: '12, 13\n12:met', listReason: 'rubric-fairness-21dec' }).list, [{ gradeId: 12, to: 'met' }, { gradeId: 13, to: 'met' }], 'ids, deduplicated, all to met');
ok(parseRequest({ attempts: 'bad id;', listReason: 'x-test' }).error, 'attempt ids are checked');
eq(Object.keys(REASONS), ['grader-bug-16dec', 'rubric-fairness-21dec', 'fairer-rubrics-22dec', 'fill-forms-22dec', 'pass-rule-8of10'], 'the reasons');

console.log(`${checks} assertions on the staff re-grade rules`);
if (!fails.length) console.log('PASS — a re-grade can only raise a grade.');
else { console.log(`FAIL — ${fails.length}:`); fails.forEach((f) => console.log('  ' + f)); process.exitCode = 1; }
