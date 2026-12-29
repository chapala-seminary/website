/* The JTS Transfer Associate (Dr. Cook, 2 Dec 2026), through the real Worker and D1.
 *
 *   API_BASE=http://127.0.0.1:8798 STATE=.wrangler-local node test/jts-track.api.mjs
 *
 * jts is a track of its own: a student can register on it and change to it;
 * its completions are stored at level jts, never normalized; a jts completion
 * is written only for a course the record does not hold, and a jts row never
 * changes; JTS work counts only toward the JTS award, which is its 23 required
 * courses (worker/awards.js JTS_REQUIRED, 9 Dec 2026; no elective list); a
 * course certificate earned on it names the JTS Transfer Associate. Every name
 * here is made up; no student data.
 */
import fs from 'node:fs';
import { execFileSync } from './lib/d1-exec.mjs';

const BASE = process.env.API_BASE || 'http://127.0.0.1:8798';
const STATE = process.env.STATE || '.wrangler-local';
const CONFIG = process.env.CONFIG || 'test/wrangler.local.jsonc';
let checks = 0;
const fails = [];
const ok = (cond, label, detail) => { checks++; if (!cond) fails.push(label + (detail === undefined ? '' : `\n        ${JSON.stringify(detail).slice(0, 400)}`)); };
// The records API under the rules it had before AI grading, as test/api.test.mjs asks for them.
const post = async (p, b, extra = {}) => {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-grading-mode': 'shadow', connection: 'close', ...extra }, body: JSON.stringify(b) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
function db(command) {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'chapala-students', '--local', '--persist-to', STATE, '--config', CONFIG, '--json', '--command', command],
    { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).toString();
  return JSON.parse(out.slice(out.indexOf('['))).map((r) => r.results);
}

const catalog = JSON.parse(fs.readFileSync('worker/catalog.json', 'utf8'));
const awardsSrc = fs.readFileSync('worker/awards.js', 'utf8').replace(
  /import catalog from '\.\/catalog\.json';/, `const catalog = ${fs.readFileSync('worker/catalog.json', 'utf8')};`);
const { JTS_REQUIRED, JTS_ELECTIVE_POOL } = await import('data:text/javascript,' + encodeURIComponent(awardsSrc));
// A master's completion needs its textbook (and any dated reading) test: send them with the codes.
const testsOf = (code) => Object.entries(catalog.textbooks).filter(([, t]) => t.code === code).map(([slug]) => slug);
const passes = (codes) => codes.flatMap(testsOf).filter((s) => /^[a-z]{2,40}$/.test(s)).map((slug) => ({ slug, passedAt: '2026-11-01T00:00:00Z' }));
const level = (state, code) => (state.body?.completions || []).find((c) => c.code === code)?.track;
const RUN = Date.now().toString(36);
let n = 0;
async function register(track) {
  const r = await post('/api/register', { name: `JTS Tester ${RUN} ${++n}`, email: `jts-${RUN}-${n}@example.test`, track, country: 'JM' });
  return r;
}
const me = (i) => ({ name: `JTS Tester ${RUN} ${i}`, email: `jts-${RUN}-${i}@example.test` });

ok(JTS_ELECTIVE_POOL.length === 0 && JTS_REQUIRED.length === 23, 'the JTS track is 23 required courses with no elective list (9 Dec 2026)');

// 1. Registration and Change track
{
  const r = await register('jts');
  ok(r.status === 201 && r.body?.student?.track === 'jts', 'a student can register on the JTS Transfer Associate (stored as jts)', r);
  const other = await register('cert');
  const code = other.body.code, i = n;
  const s = await post('/api/sync', { code, student: { ...me(i), track: 'jts', trackChange: true } });
  ok(s.status === 200 && s.body?.student?.track === 'jts', 'Change track to the JTS Transfer Associate is saved', s.body?.student);
  const stale = await post('/api/sync', { code, student: { ...me(i), track: 'cert' } });
  ok(stale.body?.student?.track === 'jts', 'a routine save from an old device does not take a student off the JTS track', stale.body?.student);
}

// 2. Completions at level jts, never normalized; never over an existing row
{
  const r = await register('jts');
  const code = r.body.code;
  const [A, B, C] = JTS_REQUIRED;
  const D = 'CTSCULTS';           // its textbook test always counts (no activation date)
  // A: a new completion reported on the JTS list
  let st = await post('/api/sync', { code, progress: [], textbooks: passes([A]), doneCodes: [A], completionTracks: { [A]: 'jts' } });
  ok(level(st, A) === 'jts', 'a completion reported on the JTS track is stored at level jts', level(st, A));
  // B: an existing Certificate completion is not changed to jts
  st = await post('/api/sync', { code, progress: [], doneCodes: [B], completionTracks: {} });
  ok(level(st, B) === 'cert', 'a completion with no master\'s list entry is Certificate work', level(st, B));
  st = await post('/api/sync', { code, progress: [], textbooks: passes([B]), doneCodes: [B], completionTracks: { [B]: 'jts' } });
  ok(level(st, B) === 'cert', 'an existing Certificate completion is never changed to jts', level(st, B));
  // C: an existing completion with no level stays without one
  db(`INSERT INTO course_completions (student_id, code, track, completed_at) VALUES ('${code}', '${C}', NULL, '2026-09-01T00:00:00Z')`);
  st = await post('/api/sync', { code, progress: [], textbooks: passes([C]), doneCodes: [C], completionTracks: { [C]: 'jts' } });
  ok(level(st, C) === null, 'an existing completion with no level is never changed to jts', level(st, C));
  // A again: a jts row never changes, even when a device reports it at a master's level
  st = await post('/api/sync', { code, progress: [], textbooks: passes([A]), doneCodes: [A], completionTracks: { [A]: 'mdiv' } });
  ok(level(st, A) === 'jts', 'a jts completion is never changed (a later M.Div. report)', level(st, A));
  st = await post('/api/sync', { code, progress: [], doneCodes: [A], completionTracks: {} });
  ok(level(st, A) === 'jts', 'a jts completion is never changed (a later Certificate report)', level(st, A));
  // D: held to the master's standard -- no textbook pass, no jts completion
  const held = await post('/api/sync', { code, progress: [], doneCodes: [D], completionTracks: { [D]: 'jts' } });
  ok(level(held, D) === undefined, 'a JTS completion waits for the course\'s textbook test, as a master\'s one does', level(held, D));
}

// 3. JTS work counts only toward the JTS award, and the award cannot be earned yet
{
  const r = await register('jts');
  const code = r.body.code;
  const others = Object.keys(catalog.completions).filter((c) => !JTS_REQUIRED.includes(c));   // Systematic Theology II among them
  const all = [...JTS_REQUIRED, ...others];
  const tracks = Object.fromEntries(all.map((c) => [c, 'jts']));
  const st = await post('/api/sync', { code, progress: [], textbooks: passes(all), doneCodes: all, completionTracks: tracks });
  const jtsRows = (st.body?.completions || []).filter((c) => c.track === 'jts').length;
  ok(jtsRows === all.length, `every course reported on the JTS track is stored at jts (${jtsRows} of ${all.length})`);
  ok(st.body?.degrees && Object.entries(st.body.degrees).every(([k, v]) => v === (k === 'jts')),
    'every course at level jts earns the JTS award and nothing else: not the Certificate, Associate, Th.M. or M.Div.', st.body?.degrees);
  db(`UPDATE students SET email_verified_at = '2026-11-01T00:00:00Z' WHERE id = '${code}'`);
  // The JTS Transfer Associate waits for the degree oral, like the Th.M. and M.Div. (Dr. Cook, 21 Dec 2026).
  const held = await post('/api/certificate', { code, level: 'jts', title: 'JTS Transfer Associate' });
  ok(held.status === 409 && held.body?.needs === 'degree-oral' && held.body?.degree === 'jts', 'the JTS award waits for the degree oral', held);
  const award = await post('/api/certificate', { code, level: 'jts', title: 'JTS Transfer Associate' }, { 'x-test-degree-oral': 'off' });
  ok(award.status === 201 && award.body?.verifyCode, 'the JTS award is granted when all 23 required courses are done at level jts (degree oral skipped here)', award);
  const thm = await post('/api/certificate', { code, level: 'thm', title: 'Master of Theology' });
  ok(thm.status === 409, 'JTS-level courses do not make a Th.M.', thm);
}

/* 3a. Systematic Theology II: Contextual is for this track alone: its exams are refused to
   anyone else, a completion of it is kept on no other track, and a JTS student
   may open it. */
{
  const start = (code, scope) => post('/api/attempt', { code, scope, lang: 'en' }, { 'x-test-grading-mode': 'live' });
  const cert = (await register('cert')).body.code, jts = (await register('jts')).body.code;
  for (const scope of ['u:CTSST2C/1', 'tb:theologyincontext', 'rd:contextreadings', 'or:CTSST2C']) {
    const no = await start(cert, scope), yes = await start(jts, scope);
    ok(no.status === 403, `${scope}: refused to a Certificate student`, no);
    ok(yes.status !== 403 && yes.status !== 400, `${scope}: a JTS student is not refused for the track`, yes);
  }
  ok((await start(cert, 'u:CTSST2/1')).status < 300, 'Systematic Theology II is open to a Certificate student as before');
  const st = await post('/api/sync', { code: cert, progress: [], textbooks: passes(['CTSST2C']), doneCodes: ['CTSST2C'], completionTracks: { CTSST2C: 'thm' } });
  ok(level(st, 'CTSST2C') === undefined, 'a completion of it is not kept on another track', st.body?.completions);
}

// 4. A course certificate earned on the JTS track names it
{
  const r = await register('jts');
  const code = r.body.code;
  const slug = Object.keys(catalog.courses).find((s) => catalog.courses[s].code === JTS_REQUIRED[0]);
  const c = catalog.courses[slug];
  db(`UPDATE students SET email_verified_at = '2026-11-01T00:00:00Z' WHERE id = '${code}';
      INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES ${c.units.map((u) => `('${code}', '${slug}', ${u}, '2026-10-01T00:00:00Z', 'server')`).join(', ')};
      INSERT INTO course_completions (student_id, code, track, completed_at, source) VALUES ('${code}', '${c.code}', 'jts', '2026-10-01T00:00:00Z', 'server');
      INSERT INTO textbook_results (student_id, textbook, passed_at) VALUES ${testsOf(c.code).map((t) => `('${code}', '${t}', '2026-10-01T00:00:00Z')`).join(', ')}`);
  const cert = await post('/api/certificate', { code, level: 'course', course: c.code, title: 'x' });
  ok(cert.status === 201, 'a course completed on the JTS track earns its course certificate', cert);
  const title = db(`SELECT title FROM certificates WHERE verify_code = '${cert.body?.verifyCode}'`)[0][0]?.title || '';
  ok(/ — JTS Transfer Associate$/.test(title), 'and the certificate names the JTS Transfer Associate', title);
}

console.log(`jts-track: ${checks - fails.length}/${checks} checks passed`);
if (fails.length) { for (const f of fails) console.log('  FAIL ' + f); process.exit(1); }
console.log('PASS — the JTS Transfer Associate is its own track: stored at jts, never over another level, counted only toward its own award.');
