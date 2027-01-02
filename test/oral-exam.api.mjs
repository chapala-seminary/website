// The oral exam (Dr. Cook, 5 Dec 2026; worker/grading/oral.js) through the
// real Worker and a real D1, with the fake model (AI_FAKE): the "recording"
// sent to /api/oral/transcribe is the text itself, and [[met]] / [[not_met]]
// in it are the fake grader's verdicts.
//
//   API_BASE=http://127.0.0.1:8798 STATE=.wrangler-local node test/oral-exam.api.mjs
//
// Pins: a course oral open to every track (12 Dec 2026), the degree oral
// master's only; five questions from five different units; four
// must meet the standard; an answer must be the server's own transcript or be
// marked typed; three recordings a question; the 30-minute sitting; a pass
// written as oral-<pages>; a fail waits 24 hours; nothing banked; no browser
// claim; Delete My Record removes the transcripts. Needs the unit keys synced.
import { execFileSync } from './lib/d1-exec.mjs';

const BASE = process.env.API_BASE || 'http://127.0.0.1:8798';
const STATE = process.env.STATE || '.wrangler-local';
const CONFIG = process.env.CONFIG || 'test/wrangler.local.jsonc';
let checks = 0;
const fails = [];
const ok = (cond, label, detail) => { checks++; if (!cond) fails.push(label + (detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 800)}` : '')); };
const call = async (method, p, b, headers = {}) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: b === undefined ? undefined : JSON.stringify(b) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const post = (p, b, h) => call('POST', p, b, h);
const q = (command) => JSON.parse((s => s.slice(s.indexOf('[')))(execFileSync('npx',
  ['wrangler', 'd1', 'execute', 'chapala-students', '--local', '--persist-to', STATE, '--config', CONFIG, '--json', '--command', command],
  { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).toString()))[0].results;
const RUN = Date.now().toString(36);
let n = 0;
const student = async (track) => {
  const r = await post('/api/register', { name: `Oral Tester ${RUN} ${++n}`, email: `oral-${RUN}-${n}@example.test`, track });
  if (r.status !== 201) throw new Error(`register returned ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body.code;
};
const say = async (code, attemptId, qid, text, part = 'main', away = 0) => {
  const r = await fetch(`${BASE}/api/oral/transcribe?attempt=${encodeURIComponent(attemptId)}&qid=${encodeURIComponent(qid)}&part=${part}`,
    { method: 'POST', headers: { 'x-cts-code': code, 'content-type': 'audio/webm', 'x-cts-away': String(away), 'x-cts-wait': '5' }, body: new TextEncoder().encode(text) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const answer = (i, hint) => `In my own words, answer ${i}: the unit teaches that the Holy Spirit is a Person who teaches, guides and seals the believer, and I would explain this to my church with the verses we studied together in this course. [[${hint}]]`;

const keyed = q("SELECT COUNT(*) AS n FROM grading_keys WHERE kind = 'sa' AND qid >= 'u:CTSST/' AND qid < 'u:CTSST0'")[0].n;
if (!keyed) {
  console.log('SKIP — the Systematic Theology unit keys are not synced');
  process.exit(0);
}

// A course oral is open to every track: optional practice below the master's
// level (Dr. Cook, 12 Dec 2026). The degree oral stays master's-only (below).
const cert = await student('cert');
let a = await post('/api/attempt', { code: cert, scope: 'or:CTSST', lang: 'en' });
ok(a.status === 200 && (a.body?.items?.sa || []).length === 5, 'a Certificate student can open a course oral, as practice', a);
ok((await post('/api/attempt', { code: cert, scope: 'od:thm', lang: 'en' })).status === 403, 'but not the degree oral');
const assoc = await student('ad');
ok((await post('/api/attempt', { code: assoc, scope: 'or:CTSST', lang: 'en' })).status === 200, 'an Associate student can open a course oral too');
ok((await post('/api/attempt', { code: cert, scope: 'or:NoSuchCourse', lang: 'en' })).status === 400, 'an unknown course is not an oral exam');

// A pass
const follow = async (c, id, qid, hint, opts = {}) => {
  const f = await post('/api/oral/followup', { code: c, attemptId: id, qid });
  if (f.status !== 200) return { f };
  const said = `Because the unit showed it from Scripture, and I have seen it in my own church when people were taught well. [[${hint}]]`;
  const t = opts.typed ? null : await say(c, id, qid, said, 'followup', opts.away);
  const g = await post('/api/oral/followup/answer', { code: c, attemptId: id, qid, answer: opts.typed ? said : t.body?.transcript, ...(opts.typed ? { typed: true } : {}) });
  return { f, t, g };
};
const code = await student('mdiv');
a = await post('/api/attempt', { code, scope: 'or:CTSST', lang: 'en' });
const items = a.body?.items?.sa || [];
ok(a.status === 200 && items.length === 5 && a.body.items.mc.length === 0 && a.body.items.fill.length === 0, 'five spoken questions, nothing else', a.body);
ok(new Set(items.map((x) => x.split('/')[1])).size === 5, 'each from a different unit', items);
ok(a.body?.needs?.sa === 4, 'four must meet the standard', a.body?.needs);
ok(a.body?.prompts?.length === 5 && a.body.prompts.every((p) => p.prompt?.en && p.unit >= 1) && !JSON.stringify(a.body.prompts).includes('model'), 'the prompts and their units, and nothing of the keys', a.body?.prompts);
ok(a.body?.oral && Date.parse(a.body.oral.endsAt) - Date.now() > 119 * 60000 && a.body.oral.takes === 3 && a.body.oral.startSeconds === 60 && a.body.oral.typedAllowed === false,
  'two hours for the sitting, three takes, a minute to start, no typing unless excused', a.body?.oral);
const id = a.body.attemptId;

let g = await post('/api/grade', { code, attemptId: id, items: [{ qid: items[0], answer: answer(0, 'met') }] });
ok(g.status === 422 && g.body?.notSpoken === items[0], 'an answer the server never heard is refused', g);
g = await post('/api/grade', { code, attemptId: id, items: [{ qid: items[0], answer: answer(0, 'met'), typed: true }] });
ok(g.status === 422 && g.body?.notSpoken === items[0], 'and so is a typed one from a student CTS has not excused', g);
ok((await post('/api/oral/followup', { code, attemptId: id, qid: items[0] })).status === 409, 'no follow-up before the answer');
let t = await say(code, id, 'u:CTSST/1/sa/99', answer(0, 'met'));
ok(t.status === 400, 'a question not in the attempt cannot be recorded', t);
t = await say(code, id, items[0], '');
ok(t.status === 400, 'an empty recording is refused', t);
t = await say(code, id, items[0], answer(0, 'met'), 'main', 2);
ok(t.status === 200 && t.body.transcript === answer(0, 'met') && t.body.takesLeft === 2, 'a recording comes back as words, two takes left', t);
ok(q(`SELECT away FROM oral_takes WHERE attempt_id = '${id}' AND qid = '${items[0]}'`)[0]?.away === 2, 'leaving the page is noted with the take');
g = await post('/api/grade', { code, attemptId: id, items: [{ qid: items[0], answer: t.body.transcript }] });
ok(g.status === 200 && g.body.items[0].verdict === 'met', 'the transcript is graded: met', g);
ok((await say(code, id, items[0], answer(0, 'met'))).status === 409, 'an answered question cannot be recorded again');
let fw = await follow(code, id, items[0], 'met');
ok(fw.f.status === 200 && /Fake follow-up/.test(fw.f.body.question), 'the AI asks a follow-up on what was said', fw.f);
ok(fw.g?.status === 200 && fw.g.body.verdict === 'met', 'and grades the spoken answer to it', fw.g);
ok((await post('/api/oral/followup', { code, attemptId: id, qid: items[0] })).body?.done === true, 'a met follow-up finishes the question');
ok((await say(code, id, items[0], 'again [[met]] more words here for the length', 'followup')).status === 409, 'an answered follow-up cannot be recorded again');

for (const k of [1, 2]) ok((await say(code, id, items[1], answer(1, 'not_met'))).status === 200, `take ${k}`);
t = await say(code, id, items[1], answer(1, 'met'));
ok(t.status === 200 && t.body.takesLeft === 0, 'the third take is the last', t);
ok((await say(code, id, items[1], answer(1, 'met'))).status === 429, 'a fourth is refused');
g = await post('/api/grade', { code, attemptId: id, items: [{ qid: items[1], answer: answer(1, 'met') }] });
ok(g.status === 200 && g.body.items[0].verdict === 'met', 'an earlier take may be the one sent', g);
fw = await follow(code, id, items[1], 'not_met');
ok(fw.g?.body?.verdict === 'not_met', 'a follow-up that shows no understanding is not met', fw.g);

// an excused student may type
// (student 3: the M.Div. student above; 1 and 2 are the Certificate and Associate students)
const sidOf = (c) => q(`SELECT id FROM students WHERE email = 'oral-${RUN}-${c}@example.test'`)[0].id;
q(`INSERT INTO oral_exemptions (student_id, granted_by, note, granted_at) VALUES ('${sidOf(3)}', 'test', 'speech impairment', '${new Date().toISOString()}')`);
g = await post('/api/grade', { code, attemptId: id, items: [{ qid: items[2], answer: answer(2, 'met'), typed: true }] });
ok(g.status === 200 && g.body.items[0].verdict === 'met', 'once CTS excuses the student, a typed answer is graded', g);
ok(q(`SELECT mode FROM oral_takes WHERE attempt_id = '${id}' AND qid = '${items[2]}'`).map((r) => r.mode).join() === 'typed', 'and kept as typed');
fw = await follow(code, id, items[2], 'met', { typed: true });
ok(fw.g?.body?.verdict === 'met', 'and the follow-up too', fw.g);
q(`DELETE FROM oral_exemptions WHERE student_id = '${sidOf(3)}'`);

t = await say(code, id, items[3], 'Too short to grade.');
g = await post('/api/grade', { code, attemptId: id, items: [{ qid: items[3], answer: t.body?.transcript }] });
ok(g.status === 422 && g.body?.needsExpansion?.includes(items[3]), 'a short spoken answer is returned for a fuller one', g);
t = await say(code, id, items[3], answer(3, 'met') + ' [[fu-error]]');
g = await post('/api/grade', { code, attemptId: id, items: [{ qid: items[3], answer: t.body?.transcript }] });
fw = await follow(code, id, items[3], 'fu-error');
ok(fw.f.status === 200 && /in your own words/i.test(fw.f.body.question), 'a model that cannot ask: the fixed follow-up question', fw.f);
ok(fw.g?.body?.verdict === 'met', 'a model that cannot grade: the benefit of the doubt', fw.g);
ok(q(`SELECT graded_by FROM oral_followups WHERE attempt_id = '${id}' AND qid = '${items[3]}'`)[0]?.graded_by === 'ungraded', 'kept as ungraded, for staff to see');
t = await say(code, id, items[4], answer(4, 'met'));
g = await post('/api/grade', { code, attemptId: id, items: [{ qid: items[4], answer: t.body.transcript.replace('own words', 'very own words') }] });
ok(g.status === 422 && g.body?.notSpoken === items[4], 'an edited transcript is not a spoken answer', g);
g = await post('/api/grade', { code, attemptId: id, items: [{ qid: items[4], answer: t.body.transcript }] });
fw = await follow(code, id, items[4], 'met');
ok(g.status === 200 && fw.g?.body?.verdict === 'met', 'the fifth and its follow-up are met', fw.g);

let s = await post(`/api/attempt/${id}/submit`, { code });
ok(s.status === 200 && s.body.status === 'passed' && s.body.scores?.sa?.right === 4 && s.body.scores.sa.need === 4,
  'four of five pass (the one whose follow-up failed does not count)', s.body);
const st = (await call('GET', `/api/student/${code}`)).body;
ok(st?.textbooks?.some((x) => x.textbook === 'oral-ctsst'), 'a pass is in the record as oral-ctsst', st?.textbooks);
ok((await say(code, id, items[4], answer(4, 'met'))).status === 409, 'nothing is recorded after submitting');

// A fail waits a day, and nothing is banked
const c2 = await student('thm');
a = await post('/api/attempt', { code: c2, scope: 'or:CTSST', lang: 'es' });
const id2 = a.body.attemptId, items2 = a.body.items.sa;
for (const k of [0, 1, 2, 3]) {
  t = await say(c2, id2, items2[k], answer(k, 'met'));
  await post('/api/grade', { code: c2, attemptId: id2, items: [{ qid: items2[k], answer: t.body.transcript }] });
  if (k === 0) await follow(c2, id2, items2[k], 'met');
}
s = await post(`/api/attempt/${id2}/submit`, { code: c2 });
const wait = s.body?.lock ? Date.parse(s.body.lock.until) - Date.now() : 0;
ok(s.body?.status === 'failed' && s.body.scores?.sa?.right === 1, 'four answers met but three follow-ups never answered: one counts, a fail', s.body);
ok(wait > 23 * 3600000 && wait <= 24 * 3600000 + 60000, 'the next try waits 24 hours', s.body?.lock);
ok((await post('/api/attempt', { code: c2, scope: 'or:CTSST', lang: 'es' })).status === 423, 'locked');
q(`UPDATE attempts SET locked_until = '2000-01-01T00:00:00.000Z' WHERE id = '${id2}'`);
a = await post('/api/attempt', { code: c2, scope: 'or:CTSST', lang: 'es' });
ok(a.status === 200 && a.body.attemptId !== id2 && !(a.body.banked?.sa || []).length && a.body.items.sa.length === 5, 'after the wait: a new oral, nothing banked', a.body);

// The two hours
const id3 = a.body.attemptId, items3 = a.body.items.sa;
q(`UPDATE attempts SET started_at = '${new Date(Date.now() - 121 * 60000).toISOString()}' WHERE id = '${id3}'`);
t = await say(c2, id3, items3[0], answer(0, 'met'));
ok(t.status === 409 && t.body?.timeUp, 'after two hours nothing more is recorded', t);
g = await post('/api/grade', { code: c2, attemptId: id3, items: [{ qid: items3[0], answer: answer(0, 'met') }] });
ok(g.status === 409 && g.body?.timeUp, 'or graded', g);
s = await post(`/api/attempt/${id3}/submit`, { code: c2 });
ok(s.body?.status === 'failed', 'and Submit settles what was answered', s.body);

// The degree oral: before a Th.M. or M.Div. is awarded (Dr. Cook, 5 Dec 2026)
const confirm = async (c, tag) => {
  const st0 = await post('/api/email/start', { code: c, email: `${tag}-${RUN}@example.test` });
  await post('/api/email/confirm', { code: c, verification: st0.body?.devCode });
};
const THM = ['CTSOTS', 'CTSNT', 'CTSST', 'CTSEVANGELISM', 'CTSPM', 'CTSCH', 'WISESPEAK', 'CTSJOHN', 'CTSHS', 'CTSGALATIANS', 'CTSAPOL', 'CTSACTS', 'CTSBIBLE', 'CTSCG', 'CTSCE'];
const sidByCode = async (c) => (await call('GET', `/api/student/${c}`)).body?.student?.id;
const giveThm = (sid) => q(`INSERT INTO course_completions (student_id, code, track, completed_at) VALUES ${THM.map((k, i) => `('${sid}', '${k}', 'thm', '2026-11-${String(10 + (i % 15)).padStart(2, '0')}T12:00:00.000Z')`).join(', ')} ON CONFLICT DO NOTHING`);
const sitAll = async (c, id, its, fu) => {
  for (const [k, qid] of its.entries()) {
    const tt = await say(c, id, qid, answer(k, 'met'));
    await post('/api/grade', { code: c, attemptId: id, items: [{ qid, answer: tt.body?.transcript }] });
    for (const hint of fu) {
      const f = await post('/api/oral/followup', { code: c, attemptId: id, qid });
      if (!f.body?.question) break;
      const said = `Because the course showed it from Scripture, and I have seen it lived out in my church. [[${hint}]]`;
      const ft = await say(c, id, qid, said, 'followup');
      await post('/api/oral/followup/answer', { code: c, attemptId: id, qid, answer: ft.body?.transcript });
    }
  }
};
const dCode = await student('thm');
await confirm(dCode, 'degree');
const dSid = await sidByCode(dCode);
a = await post('/api/attempt', { code: dCode, scope: 'od:thm', lang: 'en' });
ok(a.status === 409 && a.body?.shortfall, 'the degree oral waits until the degree courses are done', a);
giveThm(dSid);
// A degree already on the register is handed back as it is: a rule added later is not asked of it (2 Jan 2027).
q(`INSERT INTO certificates (verify_code, student_id, student_name, level, course, title, issued_at) VALUES ('T${RUN.toUpperCase().slice(-8)}', '${dSid}', 'x', 'thm', NULL, 'Master of Theology', '2026-11-30T23:59:59.000Z')`);
let held = await post('/api/certificate', { code: dCode, level: 'thm', title: 'Master of Theology' });
ok(held.status === 200 && held.body?.reissued && held.body.issuedAt === '2026-11-30T23:59:59.000Z', 'a degree on the register stands without the degree oral', held);
q(`DELETE FROM certificates WHERE student_id = '${dSid}' AND level = 'thm'`);
let dcert = await post('/api/certificate', { code: dCode, level: 'thm', title: 'Master of Theology' });
ok(dcert.status === 409 && dcert.body?.needs === 'degree-oral', 'courses done, but no Th.M. without the degree oral', dcert);
a = await post('/api/attempt', { code: dCode, scope: 'od:thm', lang: 'en' });
const dItems = a.body?.items?.sa || [];
ok(a.status === 200 && dItems.length === 10 && new Set(dItems.map((x) => x.split('/')[0])).size === 10, 'ten questions, each from a different completed course', dItems);
ok(a.body?.needs?.sa === 8 && a.body.prompts?.every((p) => p.course?.en), 'eight to pass; each prompt names its course', a.body?.needs);
ok(!q(`SELECT 1 FROM oral_watch WHERE student_id = '${dSid}'`).length, 'an ordinary record is not watched');
const dId = a.body.attemptId;
// one question: the first follow-up falls short, the second chance is met
{
  const qid = dItems[0];
  const tt = await say(dCode, dId, qid, answer(0, 'met'));
  await post('/api/grade', { code: dCode, attemptId: dId, items: [{ qid, answer: tt.body.transcript }] });
  for (const [r, hint] of [[1, 'not_met'], [2, 'met']]) {
    const f = await post('/api/oral/followup', { code: dCode, attemptId: dId, qid });
    ok(f.body?.round === r, `follow-up round ${r} is asked`, f.body);
    const ft = await say(dCode, dId, qid, `Because the course showed it from Scripture, and I have seen it in my church. [[${hint}]]`, 'followup');
    await post('/api/oral/followup/answer', { code: dCode, attemptId: dId, qid, answer: ft.body?.transcript });
  }
  ok((await post('/api/oral/followup', { code: dCode, attemptId: dId, qid })).body?.done === true, 'then the question is finished');
}
await sitAll(dCode, dId, dItems.slice(1), ['met']);
let ds = await post(`/api/attempt/${dId}/submit`, { code: dCode });
ok(ds.body?.status === 'passed' && ds.body.scores?.sa?.right === 10, 'all ten met (one on its second chance): the degree oral passes', ds.body);
dcert = await post('/api/certificate', { code: dCode, level: 'thm', title: 'Master of Theology' });
ok(dcert.status === 201 && dcert.body?.verifyCode, 'and the Th.M. is issued', dcert);

// a watched record: the closer degree oral, and the diploma waits for a person
const wCode = await student('thm');
await confirm(wCode, 'watched');
const wSid = await sidByCode(wCode);
giveThm(wSid);
q(`INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((u) => `('${wSid}', 'st', ${u}, '2026-11-20T0${u % 10}:00:00.000Z', 'server')`).join(', ')}`);
a = await post('/api/attempt', { code: wCode, scope: 'od:thm', lang: 'en' });
const wItems = a.body?.items?.sa || [];
ok(a.status === 200 && wItems.length === 15 && a.body.needs?.sa === 12, 'a record with 12 units in one day gets fifteen questions, twelve to pass', { n: wItems.length, needs: a.body?.needs });
ok(/12 units recorded/.test(q(`SELECT reason FROM oral_watch WHERE student_id = '${wSid}'`)[0]?.reason || ''), 'and the rules record why');
// Question text can itself contain the word (a watchman, "watch and pray"), so check the reply without it.
// An oral's reply carries the drawn questions twice: their ids in `items` and their wording in `prompts`
// (attemptView). The draw is random, so leaving `prompts` in failed this check by chance (9 Dec 2026).
ok(!JSON.stringify({ ...a.body, items: undefined, prompts: undefined }).toLowerCase().includes('watch'), 'nothing in the reply says the student is watched');
const wId = a.body.attemptId;
await sitAll(wCode, wId, wItems.slice(0, 1), ['met']);
ok((await post('/api/oral/followup', { code: wCode, attemptId: wId, qid: wItems[0] })).body?.round === 2, 'a watched student always gets a second follow-up');
await post(`/api/attempt/${wId}/submit`, { code: wCode });
q(`UPDATE attempts SET locked_until = '2000-01-01T00:00:00.000Z' WHERE id = '${wId}'`);
a = await post('/api/attempt', { code: wCode, scope: 'od:thm', lang: 'en' });
const w2 = a.body.attemptId, w2Items = a.body.items.sa;
await sitAll(wCode, w2, w2Items, ['met', 'met']);
ds = await post(`/api/attempt/${w2}/submit`, { code: wCode });
ok(ds.body?.status === 'passed' && ds.body.scores?.sa?.right === 15, 'with both follow-ups met on all fifteen it passes', ds.body);
dcert = await post('/api/certificate', { code: wCode, level: 'thm', title: 'Master of Theology' });
ok(dcert.status === 409 && dcert.body?.needs === 'review', 'but the diploma waits for a person to read the transcripts', dcert);
q(`UPDATE oral_watch SET approved_at = '${new Date().toISOString()}', approved_by = 'test' WHERE student_id = '${wSid}'`);
dcert = await post('/api/certificate', { code: wCode, level: 'thm', title: 'Master of Theology' });
ok(dcert.status === 201, 'once released, it is issued', dcert);
// a certificate-track student cannot open one
ok((await post('/api/attempt', { code: await student('cert'), scope: 'od:thm', lang: 'en' })).status === 403, 'not open to the Certificate track');

// No claim from a browser
await post('/api/sync', { code: cert, textbooks: [{ slug: 'oral-ctsst', passedAt: new Date().toISOString() }, { slug: 'oralctsst', passedAt: new Date().toISOString() }] }, { 'x-test-grading-mode': 'shadow' });
const st3 = (await call('GET', `/api/student/${cert}`)).body;
ok(!st3?.textbooks?.some((x) => x.textbook === 'oral-ctsst'), 'a browser cannot claim an oral pass', st3?.textbooks);

// Delete My Record removes the transcripts
// Opened, left without an answer, and come back to days later (28 Dec 2026):
// a new oral with its full time, not a blank failure.
const late = await student('mdiv');
const old = await post('/api/attempt', { code: late, scope: 'or:CTSST', lang: 'pt' });
const daysAgo = (id) => q(`UPDATE attempts SET started_at = '${new Date(Date.now() - 12 * 86400000).toISOString()}' WHERE id = '${id}'`);
daysAgo(old.body.attemptId);
const back = await post('/api/attempt', { code: late, scope: 'or:CTSST', lang: 'pt' });
ok(back.status === 200 && back.body.status === 'open' && back.body.attemptId !== old.body.attemptId, 'an abandoned oral with no answers starts afresh', back);
ok(Date.parse(back.body?.oral?.endsAt) - Date.now() > 119 * 60000 && back.body.items.sa.length === 5, 'with its full time and five questions', back.body?.oral);
ok(q(`SELECT COUNT(*) AS n FROM attempts WHERE id = '${old.body.attemptId}'`)[0].n === 0, 'and the empty one is not left open');
const same = await post('/api/attempt', { code: late, scope: 'or:CTSST', lang: 'pt' });
ok(same.body?.attemptId === back.body.attemptId, 'an oral still within its time is resumed, not redrawn');
await say(late, back.body.attemptId, back.body.items.sa[0], answer(1, 'met'));
daysAgo(back.body.attemptId);
const kept = await post('/api/attempt', { code: late, scope: 'or:CTSST', lang: 'pt' });
ok(kept.body?.attemptId === back.body.attemptId && Date.parse(kept.body.oral.endsAt) < Date.now(), 'an oral with a recording keeps its questions and its clock', kept.body?.oral);

const before = q(`SELECT COUNT(*) AS n FROM oral_takes WHERE student_id = (SELECT id FROM students WHERE email = 'oral-${RUN}-3@example.test')`)[0].n;
ok(before >= 6, 'the transcripts are on the record', before);
const sid = q(`SELECT id FROM students WHERE email = 'oral-${RUN}-3@example.test'`)[0].id;
ok((await fetch(`${BASE}/api/student/${code}`, { method: 'DELETE' })).status === 200, 'Delete My Record');
ok(q(`SELECT COUNT(*) AS n FROM oral_takes WHERE student_id = '${sid}'`)[0].n === 0, 'removes every transcript');
ok(q(`SELECT COUNT(*) AS n FROM oral_followups WHERE student_id = '${sid}'`)[0].n === 0, 'and every follow-up');

if (fails.length) {
  console.error(`FAIL — ${fails.length} of ${checks} oral-exam checks:\n  ${fails.join('\n  ')}`);
  process.exit(1);
}
console.log(`PASS — ${checks} oral-exam checks: course oral open to every track, degree oral master's only, five units, follow-ups, four to pass, spoken (typed only if excused), three takes, two hours, flags, a day's wait, no claim, deleted with the record.`);
