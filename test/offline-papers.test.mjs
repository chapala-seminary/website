// Paper versions A-K, graded by the coordinator (worker/offline-papers.js), against a real Worker and D1.
//
//   API_BASE=http://127.0.0.1:8798 STATE=.wrangler-local CONFIG=test/wrangler.local.jsonc \
//     node test/offline-papers.test.mjs
//
// The rule under test (Dr. Cook, 26 Dec 2026): the score counts fully toward the
// Certificate and never toward a master's degree or JTS. Every name is made up.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFileSync } from './lib/d1-exec.mjs';

const BASE = process.env.API_BASE || 'http://127.0.0.1:8798';
const STATE = process.env.STATE || '.wrangler-local';
const CONFIG = process.env.CONFIG || 'test/wrangler.local.jsonc';
let checks = 0;
const fails = [];
const ok = (c, label, detail) => { checks++; if (!c) fails.push(label + (detail !== undefined ? `\n        ${(typeof detail === 'string' ? detail : JSON.stringify(detail) ?? '').slice(0, 500)}` : '')); };
function db(command) {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'chapala-students', '--local', '--persist-to', STATE, '--config', CONFIG, '--json', '--command', command],
    { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).toString();
  return JSON.parse(out.slice(out.indexOf('['))).map((r) => r.results);
}
const { key: TEST_JWK } = JSON.parse(fs.readFileSync(new URL('./fixtures/access-test-key.json', import.meta.url), 'utf8'));
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
function token(email, aud) {
  const head = b64({ alg: 'RS256', kid: 'cts-test-1', typ: 'JWT' });
  const body = b64({ aud: [aud], iss: 'https://cts-test.cloudflareaccess.com', exp: Math.floor(Date.now() / 1000 + 600), iat: Math.floor(Date.now() / 1000), email, sub: 'x' });
  const key = crypto.createPrivateKey({ key: TEST_JWK, format: 'jwk' });
  return `${head}.${body}.${crypto.sign('sha256', Buffer.from(`${head}.${body}`), key).toString('base64url')}`;
}
const tag = Math.random().toString(36).slice(2, 7);
const COORD = `paper-${tag}@example.test`, OTHER = `paper2-${tag}@example.test`;
const asStaff = { 'cf-access-jwt-assertion': token('staff@example.test', 'cts-test-aud') };
const asCoord = (email = COORD) => ({ 'cf-access-jwt-assertion': token(email, 'cts-coord-test-aud') });
const form = (o) => ({ method: 'POST', body: new URLSearchParams(o).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
async function go(path, init = {}, who = {}) {
  for (let tries = 0; ; tries++) {
    try { return await fetch(BASE + path, { ...init, redirect: 'manual', headers: { connection: 'close', ...(init.headers || {}), ...who } }); }
    catch (e) { if (tries >= 3) throw e; await new Promise((r) => setTimeout(r, 400 * (tries + 1))); }
  }
}
const post = async (p, b) => { const r = await go(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const text = async (r) => (await r.text()).replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

ok((await go('/staff/groups', form({ name: `Papers ${tag}`, country: 'NG', coordinator_email: COORD, course: 'nt' }), asStaff)).status === 303, 'staff create a New Testament group');
ok((await go('/staff/groups', form({ name: `Other ${tag}`, country: 'TG', coordinator_email: OTHER, course: 'ots' }), asStaff)).status === 303, 'and an Old Testament group');
async function enrol(name, who) {
  const t = await text(await go('/coord/enroll', form({ name, lang: 'en' }), asCoord(who)));
  return { code: /CTS-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}/.exec(t)[0], id: Number(/\/coord\/members\/(\d+)\//.exec(t)[1]) };
}
const a = await enrol(`Paper Student ${tag}`), o = await enrol(`Other Student ${tag}`, OTHER);
const DAY = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const good = { unit: '1', version: 'B', score: '18', sat_on: DAY, vouched: 'yes' };
const score = async (id, over = {}, who = COORD) => { const r = await go(`/coord/members/${id}/score`, form({ ...good, ...over }), asCoord(who)); return { status: r.status, t: await text(r) }; };
const credit = (code, course = 'nt') => db(`SELECT unit, source FROM unit_progress WHERE student_id = '${code}' AND course = '${course}' ORDER BY unit`)[0];
const rows = (code) => db(`SELECT * FROM offline_results WHERE student_id = '${code}' ORDER BY entered_at`)[0];

/* ---- who, and what is refused ---- */
ok((await go(`/coord/members/${a.id}/score`)).status === 403, 'no sign-in, no page');
ok((await score(a.id, {}, OTHER)).status === 404, 'another group\'s coordinator cannot enter a score');
ok(/no paper versions/.test((await score(o.id, {}, OTHER)).t), 'a course with no checked A-K papers takes no scores');
ok((await text(await go('/coord', {}, asCoord()))).includes(`/coord/members/${a.id}/score`) && !(await text(await go('/coord', {}, asCoord(OTHER)))).includes('/score'), 'only a course with papers shows the link');
for (const [over, want, why] of [
  [{ version: 'L' }, /Choose the version/, 'a version that does not exist'],
  [{ version: 'AB' }, /Choose the version/, 'two letters are not a version'],
  [{ score: '21' }, /from 0 to 20/, 'more right than there are questions'],
  [{ score: '' }, /from 0 to 20/, 'an empty score (not read as zero)'],
  [{ score: '1e1' }, /from 0 to 20/, 'a score that is not plain digits'],
  [{ sat_on: '2026-02-31' }, /day of the exam/, 'a day that does not exist'],
  [{ sat_on: '2099-01-01' }, /day of the exam/, 'a day in the future'],
  [{ vouched: '' }, /statement must be confirmed/, 'no statement'],
  [{ unit: '99' }, /No such unit/, 'a unit the course does not have'],
]) { const r = await score(a.id, over); ok(want.test(r.t) && /Nothing was recorded/.test(r.t), `refused: ${why}`, r.t.slice(-600)); }
ok(rows(a.code).length === 0 && credit(a.code).length === 0, 'and nothing was written by any of them');

/* ---- pass, fail, another version ---- */
const f1 = await score(a.id, { score: '17' });
ok(/Not passed: 17 of 20 \(18 needed\)/.test(f1.t) && credit(a.code).length === 0 && rows(a.code).length === 1, '17 of 20 is kept as a result and gives no credit', f1.t.slice(-500));
ok(/already sat version B/.test((await score(a.id, { score: '20' })).t) && credit(a.code).length === 0, 'the same version cannot be entered again for that unit');
const p1 = await score(a.id, { version: 'c' });
ok(/Passed: 18 of 20/.test(p1.t), '18 of 20 on another version passes', p1.t.slice(-500));
ok(JSON.stringify(credit(a.code)) === JSON.stringify([{ unit: 1, source: 'offline' }]), 'the credit is marked offline', credit(a.code));
const last = rows(a.code).find((r) => r.passed);
ok(last && last.version === 'C' && last.score === 18 && last.entered_by === COORD && last.sat_on === DAY && /graded it with the answer key/.test(last.attestation), 'the record says which paper, the score, the day, who, and the statement', last);
ok(/already passed/.test((await score(a.id, { version: 'D' })).t), 'a passed unit takes no other score');
ok(db(`SELECT COUNT(*) AS n FROM attempts WHERE student_id = '${a.code}'`)[0][0].n === 0, 'no website attempt is made up for it');

/* ---- staff ---- */
const st = await go('/staff/groups/score', form({ member: String(a.id), ...good, unit: '2', version: 'A', score: '20' }), asStaff);
ok(st.status === 200 && /passed, 20 of 20/.test(await st.text()), 'staff enter a score under the same rules', st.status);
ok((await go('/staff/groups/score', form({ member: String(a.id), ...good, unit: '3' }), asCoord())).status === 403, 'a coordinator cannot use the staff page');
const sp = await text(await go('/staff/groups', {}, asStaff));
ok(sp.includes('offline credit') && sp.includes(`Paper Student ${tag}`) && !sp.includes(a.code), 'the staff page lists the scores, with no student code');

/* ---- no one grades themselves; other tracks ---- */
db(`UPDATE students SET email = '${COORD}' WHERE id = '${a.code}'`);
ok(/their own score/.test((await score(a.id, { unit: '3' })).t), 'a coordinator who is also a learner cannot enter their own score');
db(`UPDATE students SET email = NULL WHERE id = '${a.code}'`);
for (const track of ['assoc', 'mdiv', 'thm', 'jts']) {
  db(`UPDATE students SET track = '${track}' WHERE id = '${a.code}'`);
  ok(/not on the Certificate track/.test((await score(a.id, { unit: '3' })).t) && credit(a.code).length === 2, `refused on the ${track} track`);
}
db(`UPDATE students SET track = 'cert' WHERE id = '${a.code}'`);

/* ---- the whole course: a Certificate completion, marked offline ---- */
let end;
for (let u = 3; u <= 12; u++) end = await score(a.id, { unit: String(u), version: 'A' });
ok(/has now completed/.test(end.t), 'the last unit completes the course', end.t.slice(-500));
const comp = (code) => db(`SELECT track, source FROM course_completions WHERE student_id = '${code}' AND code = 'CTSNT'`)[0];
ok(JSON.stringify(comp(a.code)) === JSON.stringify([{ track: 'cert', source: 'offline' }]), 'recorded at Certificate level, source offline', comp(a.code));
const issued = await go('/staff/groups/certificate', form({ member: String(a.id) }), asStaff);
ok(issued.status === 200, 'and the Certificate-track certificate can be issued', issued.status);

/* ---- the two back doors ---- */
// 1. Units passed offline, then a change of track: the website exam asks everything.
const start = (code, unit) => post('/api/attempt', { code, scope: `u:CTSNT/${unit}`, lang: 'en' });
const b = await enrol(`Moves Up ${tag}`), old = await enrol(`Old Credit ${tag}`);
await score(b.id);
db(`INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES ('${old.code}', 'nt', 1, '2026-10-01T00:00:00Z', 'legacy');
    UPDATE students SET track = 'mdiv' WHERE id IN ('${b.code}', '${old.code}')`);
const up = await start(b.code, 1), keep = await start(old.code, 1);
ok(up.body?.items?.mc?.length === 20, 'offline credit banks nothing: the M.Div. attempt asks all 20 multiple-choice questions', { status: up.status, mc: up.body?.items?.mc?.length, banked: up.body?.banked });
ok(keep.status === up.status && (keep.body?.items?.mc?.length ?? 0) === 0, 'credit from before live grading still counts as it always has (9 Nov rule unchanged)', { status: keep.status, mc: keep.body?.items?.mc?.length });
// 2. Every unit offline and no completion yet, then the master's or JTS track: never a completion at that level.
const cat = JSON.parse(fs.readFileSync('worker/catalog.json', 'utf8')), catalogTests = cat.textbooks;
async function passTest(code, slug) {
  const at = (await post('/api/attempt', { code, scope: `tb:${slug}`, lang: 'en' })).body;
  const keys = new Map(db(`SELECT qid, data_json FROM grading_keys WHERE qid >= 'tb:${slug}/' AND qid < 'tb:${slug}0'`)[0].map((r) => [r.qid, JSON.parse(r.data_json)]));
  for (const m of at.items.mc || []) await post('/api/mc', { code, attemptId: at.attemptId, qid: m.qid, choice: keys.get(m.qid).answer });
  const fill = at.items.fill || [];
  for (let i = 0; i < fill.length; i += 10)
    await post('/api/grade', { code, attemptId: at.attemptId, items: fill.slice(i, i + 10).map((qid) => ({ qid, answer: keys.get(qid).answer.en })) });
  return (await post(`/api/attempt/${at.attemptId}/submit`, { code })).body?.status;
}
for (const track of ['mdiv', 'jts']) {
  const c = await enrol(`Door ${track} ${tag}`);
  const tests = Object.keys(catalogTests).filter((t) => catalogTests[t].code === 'CTSNT');
  const papers = Object.keys(cat.assessments).filter((t) => cat.assessments[t].code === 'CTSNT');
  db(`INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES ${Array.from({ length: 12 }, (_, i) => `('${c.code}', 'nt', ${i + 1}, '2026-12-26T00:00:00Z', 'offline')`).join(', ')};
      INSERT INTO textbook_results (student_id, textbook, passed_at, source) VALUES ${[...tests, ...papers].map((t) => `('${c.code}', '${t}', '2026-12-26T00:00:00Z', 'server')`).join(', ')};
      UPDATE students SET track = '${track}' WHERE id = '${c.code}'`);
  // a live pass of one of the course's tests is what makes the server look at the whole course
  const slug = tests.find((t) => catalogTests[t].kind !== 'reading');
  const passed = await passTest(c.code, slug);
  ok(passed === 'passed', `${track}: the textbook test itself passes`, passed);
  const got = comp(c.code);
  ok(!got.some((r) => r.track !== 'cert'), `all units offline, then ${track}: no completion above Certificate`, got);
}

/* ---- saved together, entered twice, entered at once (ChatGPT's review of #902) ---- */
{
  const c = await enrol(`Atomic ${tag}`);
  // the credit cannot be written: the result must not be kept either
  db(`CREATE TRIGGER offline_break BEFORE INSERT ON unit_progress WHEN NEW.student_id = '${c.code}' BEGIN SELECT RAISE(ABORT, 'test: credit refused'); END`);
  const broken = await go(`/coord/members/${c.id}/score`, form(good), asCoord());
  db('DROP TRIGGER offline_break');
  ok(broken.status >= 500 && rows(c.code).length === 0 && credit(c.code).length === 0, 'if the credit cannot be saved, neither is the result', { status: broken.status, rows: rows(c.code).length });
  ok(/Passed: 18 of 20/.test((await score(c.id)).t) && credit(c.code).length === 1, 'and the same version can then be entered again');
  const twice = await Promise.all([score(c.id, { unit: '2' }), score(c.id, { unit: '2' })]);
  ok(twice.filter((r) => /Passed: 18/.test(r.t)).length === 1 && rows(c.code).filter((r) => r.unit === 2).length === 1, 'the same score sent twice at once is recorded once', twice.map((r) => r.status));
  const two = await Promise.all(['A', 'B', 'C', 'D'].map((v) => score(c.id, { unit: '3', version: v })));
  ok(two.filter((r) => /Passed: 18/.test(r.t)).length === 1 && two.filter((r) => /already passed/.test(r.t)).length === 3
    && rows(c.code).filter((r) => r.unit === 3).length === 1 && credit(c.code).filter((r) => r.unit === 3).length === 1, 'four versions sent at once: one pass, one credit', two.map((r) => r.status));
  // stopped after the last credit, before the course was recorded
  db(`INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES ${[4, 5, 6, 7, 8, 9, 10, 11, 12].map((u) => `('${c.code}', 'nt', ${u}, '2026-12-26T00:00:00Z', 'offline')`).join(', ')}`);
  ok(comp(c.code).length === 0 && /already passed/.test((await score(c.id, { unit: '12' })).t) && comp(c.code)[0]?.track === 'cert', 'entering the last score again records a finished course that was left unrecorded', comp(c.code));
}

/* ---- finished on paper, then a higher program ---- */
const tests = Object.keys(catalogTests).filter((t) => catalogTests[t].code === 'CTSNT');
const papersNT = Object.keys(cat.assessments).filter((t) => cat.assessments[t].code === 'CTSNT');
const oneTest = tests.find((t) => catalogTests[t].kind !== 'reading');
const otherTests = (code) => db(`INSERT INTO textbook_results (student_id, textbook, passed_at, source) VALUES ${[...tests, ...papersNT].filter((t) => t !== oneTest).map((t) => `('${code}', '${t}', '2026-12-26T00:00:00Z', 'server')`).join(', ')}`);
const units = (code, list, source) => db(`INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES ${list.map((u) => `('${code}', 'nt', ${u}, '2026-12-26T00:00:00Z', '${source}')`).join(', ')} ON CONFLICT DO NOTHING`);
const live = (code, list, track) => db(`INSERT INTO attempts (id, student_id, scope, track, lang, shadow, status, started_at, submitted_at, graded_at) VALUES ${list.map((u) =>
  `('off-${code}-${track}-${u}', '${code}', 'u:CTSNT/${u}', '${track}', 'en', 0, 'passed', '2026-12-26T00:00:00Z', '2026-12-26T00:00:00Z', '2026-12-26T00:00:00Z')`).join(', ')}`);
const move = (code, track) => db(`UPDATE students SET track = '${track}', email = 'off-${code.toLowerCase()}@example.test', email_verified_at = '2026-12-26T00:00:00Z' WHERE id = '${code}'`);
const ALL = Array.from({ length: 12 }, (_, i) => i + 1);
async function paperCourse(name) {
  const c = await enrol(`${name} ${tag}`);
  units(c.code, ALL.slice(0, 11), 'offline');
  await score(c.id, { unit: '12' });
  return c;
}
for (const track of ['mdiv', 'jts']) {
  const c = await paperCourse(`Finished ${track}`);
  ok(comp(c.code)[0]?.source === 'offline', `finished on paper before moving to ${track}`, comp(c.code));
  move(c.code, track); otherTests(c.code);
  ok(await passTest(c.code, oneTest) === 'passed' && JSON.stringify(comp(c.code)) === JSON.stringify([{ track: 'cert', source: 'offline' }]), `then ${track} and every course test: still a Certificate completion`, comp(c.code));
  ok(!db(`SELECT jts_at FROM course_completions WHERE student_id = '${c.code}'`)[0][0]?.jts_at, `then ${track} and every course test: paper units give no JTS credit`);
  const sync = await post('/api/sync', { code: c.code, doneCodes: ['CTSNT'], completionTracks: { CTSNT: track }, progress: ALL.map((u) => ({ course: 'nt', unit: u, completedAt: '2001-01-01T00:00:00Z' })), textbooks: [] });
  ok(sync.status === 200 && comp(c.code)[0].track === 'cert' && credit(c.code).every((r) => r.source === 'offline'), `a browser claiming ${track} changes neither the level nor the offline mark`, comp(c.code));
  const award = await post('/api/certificate', { code: c.code, level: 'course', course: 'nt', title: 'Master of Divinity' });
  const t = db(`SELECT title FROM certificates WHERE student_id = '${c.code}' AND level = 'course'`)[0][0]?.title;
  ok(award.status === 201 && / — Certificate of Ministry$/.test(t || ''), `on ${track}, its course certificate still says Certificate of Ministry`, { status: award.status, t });
}
// Recording the finished course was cut short, then the student moved and asked for the certificate first
// (ChatGPT's second review of #902). No grading and no coordinator repairs the record before the request.
for (const track of ['assoc', 'mdiv', 'jts']) {
  for (const withTests of [true, false]) {
    const c = await enrol(`Cut short ${track} ${withTests} ${tag}`);
    units(c.code, ALL, 'offline');
    move(c.code, track); if (withTests) { otherTests(c.code); db(`INSERT INTO textbook_results (student_id, textbook, passed_at, source) VALUES ('${c.code}', '${oneTest}', '2026-12-26T00:00:00Z', 'server')`); }
    const before = comp(c.code).length;
    const award = await post('/api/certificate', { code: c.code, level: 'course', course: 'nt' });
    const t = db(`SELECT title FROM certificates WHERE student_id = '${c.code}' AND level = 'course'`)[0][0]?.title;
    ok(before === 0 && award.status === 201 && / — Certificate of Ministry$/.test(t || '') && JSON.stringify(comp(c.code)) === JSON.stringify([{ track: 'cert', source: 'offline' }]),
      `course unrecorded, now ${track}${withTests ? ' with every test passed' : ''}: the certificate says Certificate of Ministry`, { status: award.status, t, comp: comp(c.code) });
  }
}
{
  const c = await enrol(`Cut short part ${tag}`);
  units(c.code, ALL.slice(0, 11), 'offline'); move(c.code, 'cert');
  const award = await post('/api/certificate', { code: c.code, level: 'course', course: 'nt' });
  ok(award.status === 409 && comp(c.code).length === 0, 'eleven of twelve units on paper: no certificate and no completion', { status: award.status, comp: comp(c.code) });
}
{
  const c = await enrol(`Cut short retaken ${tag}`);
  units(c.code, ALL, 'offline'); live(c.code, ALL, 'mdiv'); move(c.code, 'mdiv'); otherTests(c.code);
  db(`INSERT INTO textbook_results (student_id, textbook, passed_at, source) VALUES ('${c.code}', '${oneTest}', '2026-12-26T00:00:00Z', 'server')`);
  const award = await post('/api/certificate', { code: c.code, level: 'course', course: 'nt' });
  ok(award.status === 201 && comp(c.code)[0]?.track === 'mdiv', 'unrecorded, but every unit retaken online at M.Div. level: an M.Div. course certificate', { status: award.status, comp: comp(c.code) });
}
{
  const c = await enrol(`Mixed ${tag}`);
  units(c.code, [1], 'offline'); units(c.code, ALL.slice(1), 'server'); live(c.code, ALL.slice(1), 'mdiv');
  move(c.code, 'mdiv'); otherTests(c.code);
  await passTest(c.code, oneTest);
  ok(comp(c.code)[0]?.track === 'cert', 'eleven units online at M.Div. level and one on paper: not an M.Div. completion', comp(c.code));
}
{
  const c = await paperCourse('Retakes online');
  move(c.code, 'mdiv'); otherTests(c.code); live(c.code, ALL, 'mdiv');
  await passTest(c.code, oneTest);
  ok(JSON.stringify(comp(c.code)) === JSON.stringify([{ track: 'mdiv', source: 'server' }]), 'every unit retaken online at M.Div. level: the course now counts toward the M.Div.', comp(c.code));
}
{
  // A 'jts' completion never replaces an existing row (2 Dec 2026); the course counts for both (27 Dec 2026).
  const c = await paperCourse('Retakes for JTS');
  move(c.code, 'jts'); otherTests(c.code); live(c.code, ALL, 'jts');
  await passTest(c.code, oneTest);
  const jts = db(`SELECT jts_at FROM course_completions WHERE student_id = '${c.code}'`)[0][0]?.jts_at;
  ok(comp(c.code)[0]?.track === 'cert' && comp(c.code)[0]?.source === 'offline' && !!jts, 'JTS: the paper Certificate completion is kept, and the course retaken online in full also counts for JTS', { comp: comp(c.code), jts });
}

db(`DELETE FROM students WHERE id IN ('${a.code}')`);
ok(rows(a.code).length === 0, 'deleting a student removes their offline results');
if (fails.length) { console.error(`offline papers: ${fails.length} of ${checks} checks failed`); for (const f of fails) console.error('  ✗ ' + f); process.exit(1); }
console.log(`offline papers: ${checks} checks passed`);
