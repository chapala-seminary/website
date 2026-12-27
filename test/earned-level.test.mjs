/* A course completion's level is earned, not raised by a change of track and a
 * textbook test (ChatGPT's review of #125, 19 Oct 2026; worker/grading/attempts.js
 * earnedLevel). Through the real Worker and D1, in live grading mode.
 *
 *   API_BASE=http://127.0.0.1:8798 STATE=.wrangler-local node test/earned-level.test.mjs
 *
 * Its own file, run after test/staff-grading.test.mjs: the calibration sample
 * there is drawn from every AI-graded answer in the database, so answers added
 * before it change which twenty it is shown. Every name here is made up.
 */
import fs from 'node:fs';
import { execFileSync } from './lib/d1-exec.mjs';
import { singleSections } from '../tools/single-pages-lib.mjs';

const BASE = process.env.API_BASE || 'http://127.0.0.1:8798';
const STATE = process.env.STATE || '.wrangler-local';
const CONFIG = process.env.CONFIG || 'test/wrangler.local.jsonc';
let checks = 0;
const fails = [];
const ok = (cond, label, detail) => { checks++; if (!cond) fails.push(label + (detail !== undefined ? `\n        ${JSON.stringify(detail)}` : '')); };
const eq = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), label, `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
async function post(p, b) {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify(b) });
  return { status: r.status, body: await r.json().catch(() => null) };
}
function db(command) {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'chapala-students', '--local', '--persist-to', STATE, '--config', CONFIG, '--json', '--command', command],
    { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).toString();
  return JSON.parse(out.slice(out.indexOf('['))).map((r) => r.results);
}
const q1 = (command) => db(command)[0];
const idx = (qid) => Number(qid.slice(qid.lastIndexOf('/') + 1));
const RUN = Date.now().toString(36);
let n = 0;
async function student(track) {
  const r = await post('/api/register', { name: `Level Tester ${RUN} ${++n} ${track}`, email: `level-${RUN}-${n}-${track}@example.test`, track, country: 'MX' });
  if (r.status !== 201) throw new Error(`register returned ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body.code;
}
const start = (code, scope) => post('/api/attempt', { code, scope, lang: 'en' });
const submit = (code, a) => post(`/api/attempt/${a.attemptId}/submit`, { code });

{
  const { textbookQuestions } = await import('../tools/grading-keys-lib.mjs');
  const bank = textbookQuestions('.', 'cults').questions;
  const passTextbook = async (code) => {
    const a = (await start(code, 'tb:cults')).body;
    for (let i = 0; i < 20; i += 10)
      await post('/api/grade', { code, attemptId: a.attemptId, items: a.items.fill.slice(i, i + 10).map((qid) => ({ qid, answer: bank[idx(qid)].answer.en })) });
    return (await submit(code, a)).body;
  };
  // Cults units passed live at `track` (each a passed attempt and a server unit_progress row)
  const liveUnits = (code, track) => db(
    `INSERT INTO attempts (id, student_id, scope, track, lang, shadow, status, started_at, submitted_at, graded_at) VALUES ${Array.from({ length: 10 }, (_, i) =>
      `('lvl-${code}-${track}-${i + 1}', '${code}', 'u:CTSCults/${i + 1}', '${track}', 'en', 0, 'passed', '2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z')`).join(', ')};
     INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES ${Array.from({ length: 10 }, (_, i) =>
      `('${code}', 'cults', ${i + 1}, '2026-10-01T00:00:00Z', 'server')`).join(', ')}
     ON CONFLICT(student_id, course, unit) DO NOTHING`);
  const levelOf = (code) => q1(`SELECT track FROM course_completions WHERE student_id = '${code}' AND code = 'CTSCULTS'`)[0]?.track ?? null;

  // 1. Certificate work, completed; then a move to the Th.M. and only the textbook test
  const a = await student('cert');
  liveUnits(a, 'cert');
  db(`INSERT INTO course_completions (student_id, code, track, completed_at, source) VALUES ('${a}', 'CTSCULTS', 'cert', '2026-10-01T00:00:00Z', 'server')`);
  db(`UPDATE students SET track = 'thm' WHERE id = '${a}'`);
  const subA = await passTextbook(a);
  eq(subA.status, 'passed', 'Certificate -> Th.M.: the textbook test itself passes');
  eq(levelOf(a), 'cert', '...but the Certificate-level completion is NOT raised to master\'s without master\'s unit work');

  // 2. The same units with no completion yet, on the Th.M. now: written at the level the units earned
  const b = await student('cert');
  liveUnits(b, 'cert');
  db(`UPDATE students SET track = 'thm' WHERE id = '${b}'`);
  await passTextbook(b);
  eq(levelOf(b), 'cert', 'units passed at Certificate level complete the course at Certificate level, not master\'s');

  // 3. Units passed live at the master's level DO raise an earlier Certificate completion
  const c = await student('thm');
  liveUnits(c, 'thm');
  db(`INSERT INTO course_completions (student_id, code, track, completed_at, source) VALUES ('${c}', 'CTSCULTS', 'cert', '2026-09-01T00:00:00Z', 'server')`);
  await passTextbook(c);
  eq(levelOf(c), 'thm', 'master\'s-level unit passes and the textbook test raise the completion to master\'s');

  /* The JTS Transfer Associate (Dr. Cook, 2 Dec 2026): held to the master's
     standard, stored at level jts, and never written over an existing row. */
  // 4. JTS units passed live, no completion yet: written at jts
  const d = await student('jts');
  liveUnits(d, 'jts');
  eq((await passTextbook(d))?.status, 'passed', 'JTS: the textbook test passes on the JTS track');
  eq(levelOf(d), 'jts', 'JTS: units passed live on the JTS track and the textbook test complete the course at level jts');

  // 5. No other level counts toward JTS (Dr. Cook, 2 and 27 Dec 2026): Th.M. attempts are no evidence for it
  const e = await student('jts');
  liveUnits(e, 'thm');
  await passTextbook(e);
  eq(levelOf(e), 'assoc', 'JTS: units passed live on the Th.M. are kept as a course completion, but not a JTS one');

  // 6. An existing Certificate completion is never changed to jts
  const f = await student('jts');
  liveUnits(f, 'jts');
  db(`INSERT INTO course_completions (student_id, code, track, completed_at, source) VALUES ('${f}', 'CTSCULTS', 'cert', '2026-09-01T00:00:00Z', 'server')`);
  await passTextbook(f);
  eq(levelOf(f), 'cert', 'JTS: an existing Certificate completion stays Certificate (never changed to jts)');
  /* 6a-6g. ...and, with every unit and required test passed online on the JTS track,
     the course counts for both (Dr. Cook, 27 Dec 2026). */
  const jtsAt = (id) => db(`SELECT jts_at FROM course_completions WHERE student_id = '${id}' AND code = 'CTSCULTS'`)[0][0]?.jts_at ?? null;
  const hold = (id, lv) => db(`INSERT INTO course_completions (student_id, code, track, completed_at, source) VALUES ('${id}', 'CTSCULTS', '${lv}', '2026-09-01T00:00:00Z', 'server')`);
  eq(!!jtsAt(f), true, 'JTS: the same course also holds JTS credit');
  {
    const st = (await post('/api/sync', { code: f, doneCodes: [], progress: [] })).body;
    eq(JSON.stringify((st?.completions || []).filter((x) => x.code === 'CTSCULTS').map((x) => [x.track, x.jts])), '[["cert",true]]', 'JTS: the record tells the browser the course counts for both');
    // later master's work never adds a third use of the same course
    db(`UPDATE students SET track = 'mdiv' WHERE id = '${f}'`); liveUnits(f, 'mdiv');
    db(`DELETE FROM textbook_results WHERE student_id = '${f}'`); await passTextbook(f);
    eq(levelOf(f), 'cert', 'JTS: a course with JTS credit does not rise to a master\'s level');
  }
  const f2 = await student('jts'); liveUnits(f2, 'jts'); hold(f2, 'assoc'); await passTextbook(f2);
  eq(levelOf(f2) + ' ' + !!jtsAt(f2), 'assoc true', 'JTS: an Associate completion is kept and gains JTS credit');
  for (const lv of ['thm', 'mdiv']) {
    const m = await student('jts'); liveUnits(m, 'jts'); hold(m, lv); await passTextbook(m);
    eq(levelOf(m) + ' ' + !!jtsAt(m), lv + ' false', `JTS: a ${lv} completion never gains JTS credit (no course counts toward two of these degrees)`);
  }
  for (const lv of ['cert', 'assoc']) {
    const w = await student('jts'); liveUnits(w, lv); hold(w, 'cert'); await passTextbook(w);
    eq(!!jtsAt(w), false, `JTS: units passed only at the ${lv} level give no JTS credit, even with the course's test`);
  }
  {
    const p1 = await student('jts'); liveUnits(p1, 'jts'); hold(p1, 'cert');
    db(`DELETE FROM attempts WHERE student_id = '${p1}' AND scope LIKE 'u:%/1'`); await passTextbook(p1);
    eq(!!jtsAt(p1), false, 'JTS: one unit not passed again on the JTS track: no JTS credit');
  }

  // 7. An existing completion with no level stays without one
  const g = await student('jts');
  liveUnits(g, 'jts');
  db(`INSERT INTO course_completions (student_id, code, track, completed_at) VALUES ('${g}', 'CTSCULTS', NULL, '2026-09-01T00:00:00Z')`);
  await passTextbook(g);
  eq(levelOf(g), null, 'JTS: an existing completion with no level is not changed to jts');

  // 8. A jts completion never changes, even with master's work after a move to the Th.M.
  const h = await student('jts');
  liveUnits(h, 'thm');
  db(`INSERT INTO course_completions (student_id, code, track, completed_at, source) VALUES ('${h}', 'CTSCULTS', 'jts', '2026-09-01T00:00:00Z', 'server')`);
  db(`UPDATE students SET track = 'thm' WHERE id = '${h}'`);
  await passTextbook(h);
  eq(levelOf(h), 'jts', 'JTS: a jts completion is never changed, even by Th.M. work');

}


/* ---- the last two units settle at once (ChatGPT's review of #125): the completion is still master's ---- */
let salt = 0;
const essay = () => `${++salt}. Here is my own careful explanation of what the passage teaches and why it matters for the church today [[met]]`;
// Answer every question of a live attempt correctly. `keyOf(kind, qid)` gives the right answer.
async function answerAll(code, a, keyOf) {
  for (const m of a.items.mc) await post('/api/mc', { code, attemptId: a.attemptId, qid: m.qid, choice: keyOf('mc', m.qid) });
  for (let i = 0; i < a.items.fill.length; i += 10)
    await post('/api/grade', { code, attemptId: a.attemptId, items: a.items.fill.slice(i, i + 10).map((qid) => ({ qid, answer: keyOf('fill', qid) })) });
  for (let i = 0; i < a.items.sa.length; i += 10)
    await post('/api/grade', { code, attemptId: a.attemptId, items: a.items.sa.slice(i, i + 10).map((qid) => ({ qid, answer: essay() })) });
}
const seedLive = (code, rows) => db(
  `INSERT INTO attempts (id, student_id, scope, track, lang, shadow, status, started_at, submitted_at, graded_at) VALUES ${rows.map(([scope], i) =>
    `('seed-${code}-${i}', '${code}', '${scope}', 'thm', 'en', 0, 'passed', '2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z')`).join(', ')};
   INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES ${rows.map(([, course, unit]) =>
    `('${code}', '${course}', ${unit}, '2026-10-01T00:00:00Z', 'server')`).join(', ')}`);
{
  // Cults on the Th.M.: units 1-8 already passed live at master's level, the textbook test passed
  // through the API, then units 9 and 10 answered and both submitted at the same moment.
  const code = await student('thm');
  seedLive(code, Array.from({ length: 8 }, (_, i) => [`u:CTSCults/${i + 1}`, 'cults', i + 1]));
  const { textbookQuestions } = await import('../tools/grading-keys-lib.mjs');
  const bank = textbookQuestions('.', 'cults').questions;
  const tb = (await start(code, 'tb:cults')).body;
  for (let i = 0; i < 20; i += 10)
    await post('/api/grade', { code, attemptId: tb.attemptId, items: tb.items.fill.slice(i, i + 10).map((qid) => ({ qid, answer: bank[idx(qid)].answer.en })) });
  eq((await submit(code, tb)).body?.status, 'passed', 'concurrent: the Cults textbook test passes first');
  const unit = (n) => JSON.parse(fs.readFileSync(`src/content/units/CTSCults/${n}.json`, 'utf8'));
  const keyOf = (kind, qid) => { const u = unit(qid.split('/')[1]); return kind === 'mc' ? u.mc[idx(qid)].answer : u.fill[idx(qid)].answer.en; };
  const a9 = (await start(code, 'u:CTSCults/9')).body, a10 = (await start(code, 'u:CTSCults/10')).body;
  await answerAll(code, a9, keyOf); await answerAll(code, a10, keyOf);
  const [s9, s10] = await Promise.all([submit(code, a9), submit(code, a10)]);
  eq([s9.body?.status, s10.body?.status], ['passed', 'passed'], 'concurrent: both last units pass, submitted together');
  eq(q1(`SELECT track FROM course_completions WHERE student_id = '${code}' AND code = 'CTSCULTS'`)[0]?.track, 'thm',
    'concurrent: the stored completion is master\'s, not Certificate');
}
{
  // Ethics (a single-page course) on the Th.M.: units 1-8 passed live, then 9 and 10 together.
  const code = await student('thm');
  const secs = singleSections({ root: '.' }).filter((x) => x.course === 'ethics');
  const sec = (n) => secs.find((x) => x.unit === n);
  seedLive(code, Array.from({ length: 8 }, (_, i) => [sec(i + 1).scope, 'ethics', i + 1]));
  const keyFor = (n) => (kind, qid) => (kind === 'mc' ? sec(n).mc[idx(qid)].answer : sec(n).fill[idx(qid)].answer.en);
  const a9 = (await start(code, sec(9).scope)).body, a10 = (await start(code, sec(10).scope)).body;
  await answerAll(code, a9, keyFor(9)); await answerAll(code, a10, keyFor(10));
  const [s9, s10] = await Promise.all([submit(code, a9), submit(code, a10)]);
  eq([s9.body?.status, s10.body?.status], ['passed', 'passed'], 'single-page: both last Ethics units pass, submitted together');
  eq(q1(`SELECT track FROM course_completions WHERE student_id = '${code}' AND code = 'ETHICS'`)[0]?.track, 'thm',
    'single-page: the stored Ethics completion is master\'s');
  db(`UPDATE students SET email_verified_at = '2026-10-01T00:00:00Z' WHERE id = '${code}'`);
  const cert = await post('/api/certificate', { code, level: 'course', course: 'ETHICS', title: 'x' });
  ok(cert.status === 201 && / — Master of Theology$/.test(q1(`SELECT title FROM certificates WHERE verify_code = '${cert.body?.verifyCode}'`)[0]?.title || ''),
    'single-page: and its certificate is a Master of Theology award', cert);
}


/* ---- JTS credit beside a held course: the whole retake, on the JTS track (Dr. Cook, 27 Dec 2026;
   ChatGPT's review of #905). Real exams through the API, starting from real lower-level passes. ---- */
{
  const catalog = JSON.parse(fs.readFileSync('worker/catalog.json', 'utf8'));
  const { textbookQuestions } = await import('../tools/grading-keys-lib.mjs');
  const bank = textbookQuestions('.', 'cults').questions;
  const unit = (n) => JSON.parse(fs.readFileSync(`src/content/units/CTSCults/${n}.json`, 'utf8'));
  const keyOf = (kind, qid) => { const u = unit(qid.split('/')[1]); return kind === 'mc' ? u.mc[idx(qid)].answer : u.fill[idx(qid)].answer.en; };
  const at = '2026-10-01T00:00:00Z';
  // every test a master's completion of Cults may ask for; `now`: the ones this suite's Worker asks for
  const suite = JSON.parse(/"TEST_REQUIRED_FROM":\s*("(?:[^"\\]|\\.)*")/.exec(fs.readFileSync(process.env.CONFIG || 'test/wrangler.local.jsonc', 'utf8'))?.[1] ?? '"{}"');
  const dates = JSON.parse(suite);
  const needs = [...Object.entries(catalog.textbooks), ...Object.entries(catalog.assessments)].filter(([, t]) => t.code === 'CTSCULTS')
    .map(([slug, t]) => ({ slug, now: dates[slug] ? Date.parse(dates[slug]) <= Date.now() : !('requiredFrom' in t) || !!(t.requiredFrom && Date.parse(t.requiredFrom) <= Date.now()) }));
  const tests = (code, but) => { const l = needs.filter((t) => t.slug !== but); if (l.length) db(`INSERT INTO textbook_results (student_id, textbook, passed_at, source) VALUES ${l.map((t) => `('${code}', '${t.slug}', '${at}', 'server')`).join(', ')}`); };
  const passed = (code, units, track) => db(`INSERT INTO attempts (id, student_id, scope, track, lang, shadow, status, started_at, submitted_at, graded_at) VALUES ${units.map((u) => `('j-${code}-${track}-${u}', '${code}', 'u:CTSCults/${u}', '${track}', 'en', 0, 'passed', '${at}', '${at}', '${at}')`).join(', ')}`);
  const credit = (code, units, source = 'server') => db(`INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES ${units.map((u) => `('${code}', 'cults', ${u}, '${at}', '${source}')`).join(', ')} ON CONFLICT DO NOTHING`);
  const hold = (code, lv) => db(`INSERT INTO course_completions (student_id, code, track, completed_at, source) VALUES ('${code}', 'CTSCULTS', '${lv}', '${at}', 'server') ON CONFLICT(student_id, code) DO UPDATE SET track = excluded.track`);
  const row = (code) => { const r = q1(`SELECT track, jts_at FROM course_completions WHERE student_id = '${code}' AND code = 'CTSCULTS'`)[0]; return [r?.track ?? null, !!r?.jts_at]; };
  const toJts = (code) => db(`UPDATE students SET track = 'jts', goal = NULL WHERE id = '${code}'`);
  const NINE = [1, 2, 3, 4, 5, 6, 7, 8, 9];

  for (const from of ['cert', 'associate', 'legacy']) {
    const code = await student(from === 'legacy' ? 'cert' : from);
    if (from === 'legacy') credit(code, [10], 'legacy');
    else {
      const a = (await start(code, 'u:CTSCults/10')).body;
      await answerAll(code, a, keyOf);
      eq((await submit(code, a)).body?.status, 'passed', `JTS retake (${from}): unit 10 really passed at the lower level first`);
    }
    credit(code, NINE); passed(code, NINE, 'jts'); hold(code, from === 'associate' ? 'assoc' : 'cert'); tests(code);
    toJts(code);
    const j = (await start(code, 'u:CTSCults/10')).body;
    eq([j.banked?.mc, j.banked?.fill?.length, j.banked?.sa?.length, j.items?.mc?.length, j.items?.fill?.length, j.items?.sa?.length], [false, 0, 0, 20, 10, 10],
      `JTS retake (${from}): the whole exam is asked, and nothing is carried over`);
    // only the additional written work
    await answerAll(code, { ...j, items: { mc: [], fill: from === 'associate' ? [] : j.items.fill, sa: j.items.sa } }, keyOf);
    const part = await submit(code, j);
    eq([part.body?.status === 'passed', row(code)[1]], [false, false], `JTS retake (${from}): the additional work alone neither passes nor gives JTS credit`);
    // then the whole exam
    db(`DELETE FROM answer_grades WHERE attempt_id = '${j.attemptId}'; DELETE FROM attempts WHERE id = '${j.attemptId}'`);
    const k = (await start(code, 'u:CTSCults/10')).body;
    await answerAll(code, k, keyOf);
    eq([(await submit(code, k)).body?.status, ...row(code)], ['passed', from === 'associate' ? 'assoc' : 'cert', true], `JTS retake (${from}): the whole exam passed gives JTS credit beside the course already held`);
  }

  // Th.M. or M.Div. unit passes are not the JTS retake
  for (const held of ['cert', 'assoc']) for (const by of ['thm', 'mdiv']) for (const some of [10, 1]) {
    const code = await student('jts');
    credit(code, [...NINE, 10]); hold(code, held); tests(code, 'cults');
    passed(code, [...NINE, 10].slice(0, some), by); if (some < 10) passed(code, [...NINE, 10].slice(some), 'jts');
    const tb = (await start(code, 'tb:cults')).body;
    for (let i = 0; i < 20; i += 10) await post('/api/grade', { code, attemptId: tb.attemptId, items: tb.items.fill.slice(i, i + 10).map((qid) => ({ qid, answer: bank[idx(qid)].answer.en })) });
    eq([(await submit(code, tb)).body?.status, row(code)[1]], ['passed', false], `JTS: ${some} of 10 units passed only on the ${by} track, ${held} held: no JTS credit`);
  }

  // first completion, no row held: one unit from before live grading, or on the Th.M., is not JTS work
  for (const odd of ['legacy', 'thm']) {
    const code = await student('jts');
    credit(code, [10], odd === 'legacy' ? 'legacy' : 'server'); credit(code, NINE); passed(code, NINE, 'jts'); if (odd === 'thm') passed(code, [10], 'thm');
    tests(code, 'cults');
    db(`UPDATE students SET email_verified_at = '${at}' WHERE id = '${code}'`);
    const early = await post('/api/certificate', { code, level: 'course', course: 'CTSCULTS', title: 'x' });
    const title = () => q1(`SELECT title FROM certificates WHERE student_id = '${code}' AND level = 'course'`)[0]?.title || '';
    ok(!/JTS|Transfer/i.test(title()), `JTS first completion (${odd} unit): no certificate names JTS before the course is earned for it`, { early, title: title() });
    const tb = (await start(code, 'tb:cults')).body;
    for (let i = 0; i < 20; i += 10) await post('/api/grade', { code, attemptId: tb.attemptId, items: tb.items.fill.slice(i, i + 10).map((qid) => ({ qid, answer: bank[idx(qid)].answer.en })) });
    const done = (await submit(code, tb)).body?.status;
    ok(done === 'passed' && row(code)[0] !== 'jts' && !row(code)[1], `JTS first completion (${odd} unit): the final test passed, and still no JTS credit`, { done, row: row(code) });
    const j = (await start(code, 'u:CTSCults/10')).body;
    eq([j.banked?.mc, j.items?.mc?.length], [false, 20], `JTS first completion (${odd} unit): that unit is asked whole`);
    await answerAll(code, j, keyOf);
    eq([(await submit(code, j)).body?.status, row(code)[0] === 'jts' || row(code)[1]], ['passed', true], `JTS first completion (${odd} unit): passed on the JTS track, the course counts for JTS`);
  }

  // a required test a browser reported before live grading is kept, but is no JTS evidence until passed here
  for (const held of ['cert', null]) {
    const code = await student('jts');
    credit(code, [...NINE, 10]); if (held) hold(code, held); passed(code, NINE, 'jts'); tests(code);
    db(`UPDATE textbook_results SET source = 'legacy' WHERE student_id = '${code}' AND textbook = 'cults'`);
    const j = (await start(code, 'u:CTSCults/10')).body;
    await answerAll(code, j, keyOf);
    const u = (await submit(code, j)).body?.status;
    ok(u === 'passed' && row(code)[0] !== 'jts' && !row(code)[1], `JTS (${held || 'nothing'} held): a browser-reported textbook test gives no JTS credit`, { u, row: row(code) });
    eq(q1(`SELECT COUNT(*) n FROM textbook_results WHERE student_id = '${code}' AND textbook = 'cults'`)[0].n, 1, 'and the earlier result is kept');
    const tb = (await start(code, 'tb:cults')).body;
    for (let i = 0; i < 20; i += 10) await post('/api/grade', { code, attemptId: tb.attemptId, items: tb.items.fill.slice(i, i + 10).map((qid) => ({ qid, answer: bank[idx(qid)].answer.en })) });
    eq([(await submit(code, tb)).body?.status, row(code)[0] === 'jts' || row(code)[1]], ['passed', true], `JTS (${held || 'nothing'} held): the test passed online gives it`);
  }

  // each required test on its own: without it, no JTS credit; it is what completes the course
  for (const t of needs.filter((x) => x.now)) {
    const code = await student('jts');
    credit(code, [...NINE, 10]); hold(code, 'cert'); tests(code, t.slug); passed(code, NINE, 'jts');
    const j = (await start(code, 'u:CTSCults/10')).body;
    await answerAll(code, j, keyOf);
    eq([(await submit(code, j)).body?.status, row(code)[1]], ['passed', false], `JTS: every unit passed on the JTS track but not ${t.slug}: no JTS credit`);
  }
  ok(needs.some((x) => x.now), 'at least one required test was checked on its own', needs);
  /* The suite's Worker does not yet ask for the readings, papers and orals, so the rule that
     decides them (worker/awards.js, called before any completion or jts_at is written) is
     checked here for every JTS course: with one missing, at level jts, the course is held. */
  const src = fs.readFileSync('worker/awards.js', 'utf8').replace(/import catalog from '\.\/catalog\.json';/, `const catalog = ${fs.readFileSync('worker/catalog.json', 'utf8')};`);
  const { textbookShortfall, JTS_REQUIRED } = await import('data:text/javascript,' + encodeURIComponent(src));
  let kinds = new Set(), let_by = [];
  for (const c of JTS_REQUIRED) {
    const all = [...Object.entries(catalog.textbooks), ...Object.entries(catalog.assessments)].filter(([, t]) => t.code === c);
    const ctx = { completions: [{ code: c, track: 'cert', completed_at: '2020-01-01T00:00:00Z' }], now: '2030-01-01T00:00:00Z',
      requiredFrom: Object.fromEntries(all.map(([slug]) => [slug, '2001-01-01T00:00:00Z'])) };
    const slugs = all.map(([slug]) => slug);
    if (textbookShortfall(c, 'jts', slugs, ctx)) let_by.push(`${c}: held with every test passed`);
    for (const [slug, t] of all) {
      const why = textbookShortfall(c, 'jts', slugs.filter((x) => x !== slug), ctx);
      if (why) kinds.add(t.kind || 'textbook'); else let_by.push(`${c}: complete without ${slug} (${t.kind || 'textbook'})`);
    }
  }
  // Finals are optional (Dr. Cook, 24 Nov 2026), and Christian Education takes either of its two textbooks.
  const allowed = (x) => /\(final\)$/.test(x) || /^CTSCE: complete without (curriculumjones|teaching) \(textbook\)$/.test(x);
  eq(let_by.filter((x) => !allowed(x)), [], 'every required test, in every JTS course, holds the course when it is missing');
  ok(['reading', 'paper', 'oral'].every((k) => kinds.has(k)), 'a missing reading test, ministry paper or oral exam each holds a JTS course', [...kinds]);
}

/* ---- An Associate-earned Hermeneutics course never becomes an M.Div. award
 * by changing enrollment, even if a legacy certificate page supplies the
 * misleading M.Div. title. Synthetic local D1 rows, never real student data.
 * This isolates the server credential boundary; separate frontend test
 * checks that the printed HTML no longer mislabels current enrollment.
 */
{
  const code = await student('cert');
  db("UPDATE students SET track = 'mdiv', email_verified_at = '2026-10-01T00:00:00Z' WHERE id = '" + code + "'");
  db("INSERT INTO course_completions (student_id, code, track, completed_at, source) VALUES ('"
    + code + "', 'CTSHERMENEUTICS', 'assoc', '2026-10-01T00:00:00Z', 'server')");
  db("INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES "
    + Array.from({ length: 11 }, (_, i) => "('"
      + code + "', 'hermeneutics', " + (i + 1) + ", '2026-10-01T00:00:00Z', 'server')").join(", "));
  const req = { code, level: 'course', course: 'CTSHERMENEUTICS',
    title: 'Hermeneutics — Master of Divinity' };
  const first = await post('/api/certificate', req);
  eq(first.status, 201, 'Associate-earned Hermeneutics is eligible for its actual course certificate');
  ok(!!first.body?.verifyCode, 'Associate course certificate has server verification code', first);
  if (first.body?.verifyCode) {
    const records = q1("SELECT title, level, course FROM certificates WHERE verify_code = '"
      + first.body.verifyCode + "'");
    eq(records.length, 1, 'one verified Hermeneutics certificate exists');
    eq(records[0]?.title, 'Hermeneutics — Associate of Divinity',
      'the server records earned Associate level, ignoring the misleading M.Div page title');
    eq(records[0]?.level, 'course', 'a course certificate is not an M.Div. degree');
    const second = await post('/api/certificate', req);
    eq([second.status, second.body?.verifyCode, second.body?.reissued],
      [200, first.body.verifyCode, true],
      'repeated claim reissues the same verified certificate rather than duplicating');
    eq(q1("SELECT COUNT(*) AS n FROM certificates WHERE student_id = '" + code
      + "' AND course = 'hermeneutics'")[0]?.n, 1,
      'only one durable Hermeneutics certificate row');
  }
  eq(q1("SELECT track FROM course_completions WHERE student_id = '" + code
    + "' AND code = 'CTSHERMENEUTICS'")[0]?.track, 'assoc',
    'the course remains Associate-earned after M.Div. enrollment and certificate claim');

  const degree = q1("SELECT courses_done, masters_done, mdiv_core_done FROM degree_progress WHERE student_id = '"
    + code + "'")[0];
  eq([degree?.courses_done, degree?.masters_done, degree?.mdiv_core_done], [1, 0, 0],
    'an Associate Hermeneutics completion is retained but NOT counted toward M.Div degree progress');

}

console.log(`${checks} earned-level assertions against a live Worker and D1`);
if (fails.length) { console.log(`FAIL — ${fails.length}:`); for (const f of fails) console.log('  ✗ ' + f); process.exit(1); }
console.log('PASS — a completion is written only at the level its units were passed at; a track change and a textbook test do not raise it.');
