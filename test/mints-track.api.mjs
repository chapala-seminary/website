/* The proposed MINTS Bachelor Transfer (15 Dec 2026), through the real Worker
 * and D1. Adapted from test/jts-track.api.mjs: the same rules.
 *
 *   API_BASE=http://127.0.0.1:8798 STATE=.wrangler-local node test/mints-track.api.mjs
 *
 * mints is a track of its own: a student can register on it and change to it
 * where MINTS_TRACK is "open" (the local test server and beta; production has
 * none, test/partner-gate.test.mjs); its completions are stored at level
 * mints, never normalized; a mints completion is written only for a course the
 * record does not hold, and a mints row never changes; MINTS work counts only
 * toward the MINTS award, which is every course on its list (worker/awards.js
 * MINTS_REQUIRED, which may grow from 20 to 30); a course certificate earned on
 * it names the MINTS Bachelor Transfer. Every name here is made up; no student data.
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
const post = async (p, b) => {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-grading-mode': 'shadow', connection: 'close' }, body: JSON.stringify(b) });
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
const { MINTS_REQUIRED } = await import('data:text/javascript,' + encodeURIComponent(awardsSrc));
// A master's completion needs its textbook (and any dated reading) test: send them with the codes.
const testsOf = (code) => Object.entries(catalog.textbooks).filter(([, t]) => t.code === code).map(([slug]) => slug);
const passes = (codes) => codes.flatMap(testsOf).filter((s) => /^[a-z]{2,40}$/.test(s)).map((slug) => ({ slug, passedAt: '2026-11-01T00:00:00Z' }));
const level = (state, code) => (state.body?.completions || []).find((c) => c.code === code)?.track;
const RUN = Date.now().toString(36);
let n = 0;
async function register(track) {
  const r = await post('/api/register', { name: `MINTS Tester ${RUN} ${++n}`, email: `mints-${RUN}-${n}@example.test`, track, country: 'MX' });
  return r;
}
const me = (i) => ({ name: `MINTS Tester ${RUN} ${i}`, email: `mints-${RUN}-${i}@example.test` });

ok(MINTS_REQUIRED.length >= 20 && MINTS_REQUIRED.length <= 30, `the MINTS track is its list of 20 to 30 courses (${MINTS_REQUIRED.length})`);

// 1. Registration and Change track
{
  const r = await register('mints');
  ok(r.status === 201 && r.body?.student?.track === 'mints', 'a student can register on the MINTS Transfer Associate (stored as mints)', r);
  const other = await register('cert');
  const code = other.body.code, i = n;
  const s = await post('/api/sync', { code, student: { ...me(i), track: 'mints', trackChange: true } });
  ok(s.status === 200 && s.body?.student?.track === 'mints', 'Change track to the MINTS Transfer Associate is saved', s.body?.student);
  const stale = await post('/api/sync', { code, student: { ...me(i), track: 'cert' } });
  ok(stale.body?.student?.track === 'mints', 'a routine save from an old device does not take a student off the MINTS track', stale.body?.student);
}

// 2. Completions at level mints, never normalized; never over an existing row
{
  const r = await register('mints');
  const code = r.body.code;
  const [A, B, C] = MINTS_REQUIRED;
  const D = 'CTSCULTS';           // its textbook test always counts (no activation date)
  // A: a new completion reported on the MINTS list
  let st = await post('/api/sync', { code, progress: [], textbooks: passes([A]), doneCodes: [A], completionTracks: { [A]: 'mints' } });
  ok(level(st, A) === 'mints', 'a completion reported on the MINTS track is stored at level mints', level(st, A));
  // B: an existing Certificate completion is not changed to mints
  st = await post('/api/sync', { code, progress: [], doneCodes: [B], completionTracks: {} });
  ok(level(st, B) === 'cert', 'a completion with no master\'s list entry is Certificate work', level(st, B));
  st = await post('/api/sync', { code, progress: [], textbooks: passes([B]), doneCodes: [B], completionTracks: { [B]: 'mints' } });
  ok(level(st, B) === 'cert', 'an existing Certificate completion is never changed to mints', level(st, B));
  // C: an existing completion with no level stays without one
  db(`INSERT INTO course_completions (student_id, code, track, completed_at) VALUES ('${code}', '${C}', NULL, '2026-09-01T00:00:00Z')`);
  st = await post('/api/sync', { code, progress: [], textbooks: passes([C]), doneCodes: [C], completionTracks: { [C]: 'mints' } });
  ok(level(st, C) === null, 'an existing completion with no level is never changed to mints', level(st, C));
  // A again: a mints row never changes, even when a device reports it at a master's level
  st = await post('/api/sync', { code, progress: [], textbooks: passes([A]), doneCodes: [A], completionTracks: { [A]: 'mdiv' } });
  ok(level(st, A) === 'mints', 'a mints completion is never changed (a later M.Div. report)', level(st, A));
  st = await post('/api/sync', { code, progress: [], doneCodes: [A], completionTracks: {} });
  ok(level(st, A) === 'mints', 'a mints completion is never changed (a later Certificate report)', level(st, A));
  // D: held to the master's standard -- no textbook pass, no mints completion
  const held = await post('/api/sync', { code, progress: [], doneCodes: [D], completionTracks: { [D]: 'mints' } });
  ok(level(held, D) === undefined, 'a MINTS completion waits for the course\'s textbook test, as a master\'s one does', level(held, D));
}

// 3. MINTS work counts only toward the MINTS award, and the award cannot be earned yet
{
  const r = await register('mints');
  const code = r.body.code;
  const others = Object.keys(catalog.completions).filter((c) => !MINTS_REQUIRED.includes(c));
  const all = [...MINTS_REQUIRED, ...others];
  const tracks = Object.fromEntries(all.map((c) => [c, 'mints']));
  const st = await post('/api/sync', { code, progress: [], textbooks: passes(all), doneCodes: all, completionTracks: tracks });
  const mintsRows = (st.body?.completions || []).filter((c) => c.track === 'mints').length;
  ok(mintsRows === all.length, `every course reported on the MINTS track is stored at mints (${mintsRows} of ${all.length})`);
  ok(st.body?.degrees && Object.entries(st.body.degrees).every(([k, v]) => v === (k === 'mints')),
    'every course at level mints earns the MINTS award and nothing else: not the Certificate, Associate, Th.M. or M.Div.', st.body?.degrees);
  db(`UPDATE students SET email_verified_at = '2026-11-01T00:00:00Z' WHERE id = '${code}'`);
  const award = await post('/api/certificate', { code, level: 'mints', title: 'MINTS Bachelor Transfer' });
  ok(award.status === 201 && award.body?.verifyCode, 'the MINTS award is granted when every listed course is done at level mints', award);
  const thm = await post('/api/certificate', { code, level: 'thm', title: 'Master of Theology' });
  ok(thm.status === 409, 'MINTS-level courses do not make a Th.M.', thm);
}

// 4. A course certificate earned on the MINTS track names it
{
  const r = await register('mints');
  const code = r.body.code;
  const slug = Object.keys(catalog.courses).find((s) => catalog.courses[s].code === MINTS_REQUIRED[0]);
  const c = catalog.courses[slug];
  db(`UPDATE students SET email_verified_at = '2026-11-01T00:00:00Z' WHERE id = '${code}';
      INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES ${c.units.map((u) => `('${code}', '${slug}', ${u}, '2026-10-01T00:00:00Z', 'server')`).join(', ')};
      INSERT INTO course_completions (student_id, code, track, completed_at, source) VALUES ('${code}', '${c.code}', 'mints', '2026-10-01T00:00:00Z', 'server');
      INSERT INTO textbook_results (student_id, textbook, passed_at) VALUES ${testsOf(c.code).map((t) => `('${code}', '${t}', '2026-10-01T00:00:00Z')`).join(', ')}`);
  const cert = await post('/api/certificate', { code, level: 'course', course: c.code, title: 'x' });
  ok(cert.status === 201, 'a course completed on the MINTS track earns its course certificate', cert);
  const title = db(`SELECT title FROM certificates WHERE verify_code = '${cert.body?.verifyCode}'`)[0][0]?.title || '';
  ok(/ — MINTS Bachelor Transfer$/.test(title), 'and the certificate names the MINTS Bachelor Transfer', title);
}

console.log(`mints-track: ${checks - fails.length}/${checks} checks passed`);
if (fails.length) { for (const f of fails) console.log('  FAIL ' + f); process.exit(1); }
console.log('PASS — the MINTS Bachelor Transfer is its own track: stored at mints, never over another level, counted only toward its own award.');
