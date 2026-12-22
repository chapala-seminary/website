// The staff re-grade against the real schema (every migration, in node:sqlite)
// with the fake AI: no Worker, no network. Every student here is made up.
//
//   node --test test/regrade-db.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(
  `export async function load(url, ctx, next) {
     if (url.endsWith('.json')) return next(url, { ...ctx, importAttributes: { ...ctx.importAttributes, type: 'json' } });
     return next(url, ctx);
   }`));
const { regrade, parseRequest } = await import('../worker/grading/regrade.js');
const { needSa } = await import('../worker/grading/rules.js');
const { LIMITS } = await import('../worker/grading/regrade-rules.js');
const CHANGES = JSON.parse(fs.readFileSync(new URL('../worker/grading/regrade-changes.json', import.meta.url), 'utf8'))['rubric-fairness-21dec'];

const BY = 'staff@example.test', WHEN = '2026-12-01T10:00:00.000Z';
function world() {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
  let calls = 0;
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => { calls++; return { results: db.prepare(sql).all(...args) }; },
    first: async () => { calls++; return db.prepare(sql).get(...args) ?? null; },
    run: async () => { calls++; const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  });
  const DB = { prepare: (sql) => stmt(sql), batch: async (l) => { const out = []; for (const s of l) out.push(await s.run()); return out; } };
  const x = (sql, ...a) => db.prepare(sql).run(...a);
  const q = (sql, ...a) => db.prepare(sql).all(...a);
  const key = (qid, kind, data, v = null) => x('INSERT OR REPLACE INTO grading_keys VALUES (?, ?, ?, ?, ?, ?, ?)', qid, kind, 'unit', JSON.stringify(data), v, 'h', WHEN);
  function unit(scope, rubricOf = () => ({ v: 1, points: [{ id: 'a', essential: true, en: 'A' }, { id: 'b', essential: true, en: 'B' }] })) {
    for (let i = 0; i < 20; i++) key(`${scope}/mc/${i}`, 'mc', { answer: 0 });
    for (let i = 0; i < 10; i++) key(`${scope}/fill/${i}`, 'fill', { answer: { en: 'x' } });
    for (let i = 0; i < 10; i++) { const r = rubricOf(i); key(`${scope}/sa/${i}`, 'sa', { prompt: { en: 'Q' }, model: { en: 'M' }, rubric: r }, r.v); }
  }
  const student = (id, track = 'thm') => x('INSERT INTO students (id, name, email, track, lang, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', id, id, `${id}@example.test`, track, 'en', WHEN, WHEN);
  // sa: ten verdicts; a "bug" is an answer the 16 Dec bug lowered; a missing entry was not asked (banked)
  function attempt(id, sid, scope, sa, { track = 'thm', status = 'failed', mc = 20, fill = 10, shadow = 0 } = {}) {
    x(`INSERT INTO attempts (id, student_id, scope, track, lang, shadow, status, mc_right, mc_total, fill_right, fill_total, sa_met, sa_total, lock_kind, started_at, submitted_at)
       VALUES (?, ?, ?, ?, 'en', ?, ?, ?, 20, ?, 10, ?, 10, ?, ?, ?)`, id, sid, scope, track, shadow, status, mc, fill, sa.filter((v) => v === 'met').length, mc >= 18 ? 'sa' : 'full', WHEN, WHEN);
    const g = (qid, kind, verdict, pj = null, text = 'words', v = 1) => Number(x(`INSERT INTO answer_grades (attempt_id, student_id, qid, kind, lang, answer_text, verdict, points_json, graded_by, model, rubric_version, created_at, graded_at)
      VALUES (?, ?, ?, ?, 'en', ?, ?, ?, 'ai', 'm', ?, ?, ?)`, id, sid, qid, kind, text, verdict, pj, v, WHEN, WHEN).lastInsertRowid);
    for (let i = 0; i < 20; i++) g(`${scope}/mc/${i}`, 'mc', i < mc ? 'right' : 'wrong');
    for (let i = 0; i < 10; i++) g(`${scope}/fill/${i}`, 'fill', i < fill ? 'right' : 'wrong');
    return sa.map((v, i) => v == null ? null : v === 'bug'
      ? g(`${scope}/sa/${i}`, 'sa', 'partly', JSON.stringify({ points: [{ id: 'a', made: true }, { id: 'b', made: false }], model_verdict: 'met', repaired: ['a'], first_failed: [{ id: 'a' }] }))
      : typeof v === 'object' ? g(`${scope}/sa/${i}`, 'sa', v.verdict, JSON.stringify({ points: v.points || [], model_verdict: v.verdict }), v.text, v.v) : g(`${scope}/sa/${i}`, 'sa', v));
  }
  const env = { DB, AI_FAKE: '1' };
  const run = (o) => regrade(env, parseRequest({ confirm: true, ...o }), { by: BY });
  const status = (id) => q('SELECT status FROM attempts WHERE id = ?', id)[0].status;
  const units = (sid) => q('SELECT course, unit, source FROM unit_progress WHERE student_id = ? ORDER BY unit', sid).map((r) => ({ ...r }));
  const dump = () => JSON.stringify([q('SELECT * FROM answer_grades'), q('SELECT * FROM attempts'), q('SELECT * FROM unit_progress'), q('SELECT * FROM regrade_log'), q('SELECT * FROM notifications')]);
  return { x, q, unit, student, attempt, run, status, units, dump, calls: () => { const c = calls; calls = 0; return c; } };
}
const sa = (met, rest = 'not_met', n = 10) => Array.from({ length: n }, (_, i) => (i < met ? 'met' : rest));

test('the pass-rule check uses the rule in rules.js: 8 of 10 passes, 7 does not, and the other parts still count', async () => {
  const w = world(); w.unit('u:CTSJohn/1');
  assert.equal(needSa(10), 8);
  for (const s of ['s7', 's8', 's9', 'mc', 'fill', 'mdiv', 'assoc', 'shadow', 'open']) w.student(s);
  w.attempt('att-s7', 's7', 'u:CTSJohn/1', sa(7));
  w.attempt('att-s8', 's8', 'u:CTSJohn/1', sa(8));
  w.attempt('att-mc', 'mc', 'u:CTSJohn/1', sa(10), { mc: 17 });
  w.attempt('att-fill', 'fill', 'u:CTSJohn/1', sa(10), { fill: 8 });
  w.attempt('att-mdiv', 'mdiv', 'u:CTSJohn/1', sa(8), { track: 'mdiv' });
  w.attempt('att-shadow', 'shadow', 'u:CTSJohn/1', sa(8), { shadow: 1 });
  w.attempt('att-open', 'open', 'u:CTSJohn/1', sa(8), { status: 'open' });
  const before = w.dump();
  const dry = await w.run({ reasons: ['pass-rule-8of10'] });
  assert.deepEqual(dry.attempts.map((a) => a.attemptId).sort(), ['att-mdiv', 'att-s8']);
  assert.equal(dry.saRule, 8);
  assert.equal(w.dump(), before, 'a dry run writes nothing');
  const done = await w.run({ reasons: ['pass-rule-8of10'], apply: true });
  assert.deepEqual(done.attempts.map((a) => a.attemptId).sort(), ['att-mdiv', 'att-s8']);
  assert.deepEqual(w.units('s8'), [{ course: 'john', unit: 1, source: 'server' }]);
  for (const [id, st] of [['att-s7', 'failed'], ['att-mc', 'failed'], ['att-fill', 'failed'], ['att-shadow', 'failed'], ['att-open', 'open']]) assert.equal(w.status(id), st, id);
  const after = w.dump();
  const again = await w.run({ reasons: ['pass-rule-8of10'], apply: true });
  assert.equal(again.attempts.length, 0);
  assert.equal(w.dump(), after, 'a second Apply changes nothing');
});

test('a raised answer counts in the later failed attempt at the same unit, which is the one that passes', async () => {
  const w = world(); w.unit('u:CTSJohn/1'); w.student('s');
  // first sitting: 5 met, one lost to the bug, and the multiple choice failed; second: the rest, 7 met in all
  w.attempt('att-one', 's', 'u:CTSJohn/1', ['met', 'met', 'met', 'met', 'met', 'bug', 'not_met', 'not_met', 'not_met', 'not_met'], { mc: 10 });
  w.attempt('att-two', 's', 'u:CTSJohn/1', [null, null, null, null, null, 'partly', 'met', 'met', 'not_met', 'not_met']);
  const dry = await w.run({ reasons: ['grader-bug-16dec'] });
  assert.deepEqual(dry.attempts.map((a) => [a.attemptId, a.newlyCredited]), [['att-two', true]]);
  const done = await w.run({ reasons: ['grader-bug-16dec'], apply: true });
  assert.deepEqual(done.attempts.map((a) => a.attemptId), ['att-two']);
  assert.equal(w.status('att-one'), 'failed');
  assert.deepEqual(w.units('s'), [{ course: 'john', unit: 1, source: 'server' }]);
  assert.equal(w.q('SELECT COUNT(*) AS n FROM regrade_log WHERE action = ?', 'upgraded')[0].n, 1);
  const after = w.dump();
  await w.run({ reasons: ['grader-bug-16dec', 'pass-rule-8of10'], apply: true });
  assert.equal(w.dump(), after, 'and a second Apply changes nothing');
});

test('the last unit completes the course at the attempt\'s level', async () => {
  const w = world(); w.student('s', 'cert');
  const catalog = JSON.parse(fs.readFileSync(new URL('../worker/catalog.json', import.meta.url), 'utf8'));
  const list = catalog.courses.john.units, last = list[list.length - 1];
  w.unit(`u:CTSJohn/${last}`);
  for (const u of list.slice(0, -1)) w.x(`INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES ('s', 'john', ?, ?, 'legacy')`, u, WHEN);
  w.attempt('att-last', 's', `u:CTSJohn/${last}`, sa(0), { track: 'cert', mc: 20 });
  const r = await w.run({ attempts: 'att-last att-none', listReason: 'list-test', apply: true });
  assert.deepEqual(r.attempts.map((a) => [a.attemptId, a.courseDone]), [['att-last', true]]);
  assert.deepEqual(r.refused.map((x) => x.attemptId), ['att-none']);
  assert.deepEqual(w.q('SELECT code, track, source FROM course_completions').map((x) => ({ ...x })), [{ code: catalog.courses.john.code, track: 'cert', source: 'server' }]);
});

test('answers with an open appeal, upheld on appeal, in an oral or in a trial attempt are left', async () => {
  const w = world(); w.unit('u:CTSJohn/1');
  for (const s of ['o', 'p', 'r', 't']) w.student(s);
  const [open] = w.attempt('att-o', 'o', 'u:CTSJohn/1', ['bug']);
  const [upheld] = w.attempt('att-p', 'p', 'u:CTSJohn/1', ['bug']);
  const [oral] = w.attempt('att-r', 'r', 'or:CTSJohn', ['bug']);
  const [trial] = w.attempt('att-t', 't', 'u:CTSJohn/1', ['bug'], { shadow: 1 });
  for (const [g, s, st] of [[open, 'o', 'open'], [upheld, 'p', 'upheld']]) w.x('INSERT INTO appeals (grade_id, student_id, status, created_at) VALUES (?, ?, ?, ?)', g, s, st, WHEN);
  const r = await w.run({ reasons: ['grader-bug-16dec'], apply: true });
  assert.deepEqual(r.upgraded, []);
  const l = await w.run({ upgrades: [open, oral, trial].join(' '), listReason: 'list-test', apply: true });
  assert.deepEqual(l.upgraded, []);
  assert.equal(l.refused.length, 3);
  assert.ok(w.q(`SELECT verdict FROM answer_grades WHERE kind = 'sa'`).every((x) => x.verdict === 'partly'));
});

test('the AI grades each student\'s own answer, even when several answered the same question', async () => {
  const w = world();
  const [qid, ch] = Object.entries(CHANGES).find(([, c]) => c.reworded.some((id) => c.essentialBefore.includes(id) && !c.demoted.includes(id)));
  const [, scope, n] = /^(.*)\/sa\/(\d+)$/.exec(qid);
  const ess = [...new Set([...ch.essentialBefore.filter((id) => !ch.demoted.includes(id)), ...ch.promoted])];
  w.unit(scope, () => ({ v: ch.to, points: ess.map((id) => ({ id, essential: true, en: `Point ${id}` })) }));
  const says = ['met', 'not_met', 'met', 'partly', 'not_met', 'pending'], ids = {};
  says.forEach((v, i) => {
    w.student(`s${i}`);
    const list = Array.from({ length: 10 }, () => null);
    list[+n] = { verdict: 'partly', v: ch.from, text: `[[${v}]] this is what student number ${i} wrote about the question in the unit` };
    ids[i] = w.attempt(`att-s${i}`, `s${i}`, scope, list)[+n];
  });
  const dry = await w.run({ reasons: ['rubric-fairness-21dec'] });
  assert.equal(dry.answers.ai, says.length);
  const r = await w.run({ reasons: ['rubric-fairness-21dec'], apply: true });
  assert.deepEqual(r.upgraded.sort(), [ids[0], ids[2]].sort(), 'only the answers the AI calls met, each its own student\'s');
  for (const i of [1, 3, 4, 5]) assert.equal(w.q('SELECT verdict FROM answer_grades WHERE id = ?', ids[i])[0].verdict, 'partly', 'never lowered');
  assert.equal(r.aiKept, 3);
  assert.equal(r.aiUnresolved, 1);
  const again = await w.run({ reasons: ['rubric-fairness-21dec'], apply: true });
  assert.deepEqual([again.upgraded, again.aiKept, again.aiUnresolved], [[], 0, 1], 'only the ungraded one is asked again');
});

test('hundreds of tests: the batches finish, nothing is lost, and each request stays inside its limits', async () => {
  const w = world(); w.unit('u:CTSJohn/1');
  const N = LIMITS.upgrades + 40;
  for (let i = 0; i < N; i++) { w.student(`s${i}`); w.attempt(`att-${i}`, `s${i}`, 'u:CTSJohn/1', [...sa(7, null, 7), 'bug', 'not_met', 'not_met']); }
  w.calls();
  const dry = await w.run({ reasons: ['grader-bug-16dec', 'pass-rule-8of10'] });
  assert.equal(dry.attempts.length, N);
  assert.ok(w.calls() < 10000);
  let presses = 0, r;
  do {
    r = await w.run({ reasons: ['grader-bug-16dec', 'pass-rule-8of10'], apply: true });
    const c = w.calls();
    assert.ok(c < 8000, `${c} database calls in one Apply`);
  } while (Object.keys(r.left).length && ++presses < 20);
  assert.equal(w.q(`SELECT COUNT(*) AS n FROM attempts WHERE status = 'passed'`)[0].n, N);
  assert.equal(w.q('SELECT COUNT(*) AS n FROM unit_progress')[0].n, N);
  assert.equal(w.q(`SELECT COUNT(*) AS n FROM regrade_log WHERE action = 'upgraded'`)[0].n, N);
});
