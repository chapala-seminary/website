// Student-records API tests, run against a real Worker with a real D1.
//
//   wrangler dev --local --port 8799 --persist-to .wrangler-state
//   wrangler d1 execute chapala-students --local --persist-to .wrangler-state --file migrations/0001_init.sql
//   node test/api.test.mjs
//
// These assert behaviour a student depends on -- that progress can never go
// backwards, that a code typed with the wrong case or a letter O still finds
// the record -- and behaviour an attacker probes, like whether a wrong code is
// distinguishable from an unknown one.

const BASE = process.env.API_BASE || 'http://127.0.0.1:8799';

let checks = 0;
const fails = [];
function ok(cond, label, detail) {
  checks++;
  if (!cond) fails.push(label + (detail ? `\n        ${detail}` : ''));
}
const post = (p, b, init = {}) => fetch(BASE + p, {
  // This file tests the records API under the rules it had before AI grading;
  // the server grades in live mode (test/grading-api.test.mjs), the old rules are asked for.
  // The degree oral (worker/grading/oral.js) has its own test (test/oral-exam.api.mjs); here it is skipped.
  method: 'POST', headers: { 'content-type': 'application/json', 'x-test-grading-mode': 'shadow', 'x-test-degree-oral': 'off' }, body: JSON.stringify(b), ...init });
const get = p => fetch(BASE + p);

async function jget(p) { const r = await get(p); return { status: r.status, body: await r.json().catch(() => null) }; }
async function jpost(p, b) { const r = await post(p, b); return { status: r.status, body: await r.json().catch(() => null) }; }

/* ---- registration -------------------------------------------------------- */

for (const [payload, why] of [
  [{}, 'no name'],
  ...['—', 'not-an-address', 42, 'a@b', 'a@b.c'.repeat(40)].map(email =>
    [{ name: 'Email Required', track: 'cert', email }, `invalid email ${JSON.stringify(email)}`]),
  [{ name: 'A' }, 'no track'],
  [{ name: 'A', track: 'wizard' }, 'unknown track'],
  [{ name: 'x'.repeat(200), track: 'cert' }, 'name over the length cap'],
  [{ name: '   ', track: 'cert' }, 'whitespace-only name'],
]) {
  const r = await jpost('/api/register', payload);
  ok(r.status === 400, `register with ${why} should be rejected, got ${r.status}`);
}

const noMail = await jpost('/api/register', { name: 'No Email', track: 'cert' });
ok(noMail.status === 201 && noMail.body?.code && noMail.body?.student?.email == null, 'a registration with no email enrolls', JSON.stringify(noMail.body?.student));
const blankMail = await jpost('/api/register', { name: 'Blank Email', track: 'cert', email: '   ', separate: true });
// Whether the student holds a bachelor's degree (migrations/0022): asked, never required.
{
  const yes = await jpost('/api/register', { name: 'Has Bachelor', track: 'thm', bachelor: 'yes', separate: true });
  const odd = await jpost('/api/register', { name: 'Odd Bachelor', track: 'thm', bachelor: 'maybe', separate: true });
  ok(yes.status === 201 && (await jget(`/api/student/${yes.body.code}`)).body?.student?.bachelor === 'yes', 'the bachelor\'s answer is kept');
  ok(odd.status === 201 && (await jget(`/api/student/${odd.body.code}`)).body?.student?.bachelor == null, 'anything but yes or no is not stored');
  await jpost('/api/sync', { code: odd.body.code, student: { name: 'Odd Bachelor', bachelor: 'no' } });
  ok((await jget(`/api/student/${odd.body.code}`)).body?.student?.bachelor === 'no', 'and it can be given later');
}
ok(blankMail.status === 201 && blankMail.body?.student?.email == null, 'a blank email is stored as none', JSON.stringify(blankMail.body));
const againNoMail = await jpost('/api/register', { name: 'No Email', track: 'cert' });
ok(againNoMail.status === 201 && againNoMail.body?.code !== noMail.body?.code, 'the same name without an email is a new student, not a blocked duplicate');
const added = await jpost('/api/sync', { code: noMail.body?.code, student: { email: 'later@example.org' } });
ok(added.status === 200 && added.body?.student?.email === 'later@example.org', 'an email added later is kept');
const kept = await jpost('/api/sync', { code: noMail.body?.code, student: { email: '' } });
ok(kept.status === 200 && kept.body?.student?.email === 'later@example.org', 'a later blank email does not erase the address on the record');
for (const id of [noMail.body?.code, blankMail.body?.code, againNoMail.body?.code]) {
  if (id) await fetch(BASE + '/api/student/' + id, { method: 'DELETE' });
}

const reg = await jpost('/api/register', {
  name: 'María de la Cruz', email: 'maria@example.org', country: 'MX', track: 'mdiv', goal: 'pastoral ministry', heard: 'referral',
});
ok(!reg.body?.student?.email_verified_at, 'signup succeeds before email verification');
ok(reg.status === 201, `register returned ${reg.status}`);
const CODE = reg.body?.code;
ok(/^CTS-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/.test(CODE || ''),
  `student code has the documented shape`, `got ${CODE}`);
ok(reg.body?.student?.name === 'María de la Cruz', 'the name survives a round trip with its accents');
ok(reg.body?.student?.heard === 'referral' && reg.body?.student?.country === 'MX', 'country and how they heard of the seminary are kept');

for (const [typed, stored] of [['EEUU', 'US'], ['Estados Unidos', 'US'], ['México', 'MX'], ['Narnia', 'Narnia'], ['America', 'America']]) {
  const email = `country-alias-${checks}-${typed.length}@example.test`;
  const alias = await jpost('/api/register', { name: `Country Alias ${checks}`, email, country: typed, track: 'cert' });
  ok(alias.status === 201 && alias.body?.student?.country === stored, `${typed} is stored as ${stored}`, `got ${alias.body?.student?.country}`);
  if (alias.body?.code) await fetch(BASE + '/api/student/' + alias.body.code, { method: 'DELETE' });
}
const syncAlias = await jpost('/api/register', {
  name: 'Country Sync Alias', email: 'country-sync-alias@example.test', country: 'Narnia', track: 'cert',
});
const syncedCountry = await jpost('/api/sync', {
  code: syncAlias.body?.code,
  student: { name: 'Country Sync Alias', email: 'country-sync-alias@example.test', country: 'EEUU', track: 'cert' },
});
ok(syncedCountry.status === 200 && syncedCountry.body?.student?.country === 'US', 'a later sync maps EEUU to US', `got ${syncedCountry.body?.student?.country}`);
if (syncAlias.body?.code) await fetch(BASE + '/api/student/' + syncAlias.body.code, { method: 'DELETE' });

// The unit-page sign-up stores Associate as "ad"; the server must accept it and
// record "associate", on registration and on a later sync, or those students
// never reach the seminary record.
for (const [typed, stored] of [['ad', 'associate'], ['assoc', 'associate'], ['mth', 'thm']]) {
  const email = `track-alias-${typed}-${checks}@example.test`;
  const r = await jpost('/api/register', { name: `Track Alias ${typed}`, email, track: typed });
  ok(r.status === 201 && r.body?.student?.track === stored, `register with track ${typed} is stored as ${stored}`, `got ${r.status} ${r.body?.student?.track}`);
  const s = await jpost('/api/sync', { code: r.body?.code, student: { name: `Track Alias ${typed}`, email, track: typed } });
  ok(s.status === 200 && s.body?.student?.track === stored, `sync with track ${typed} is accepted as ${stored}`, `got ${s.status} ${s.body?.student?.track}`);
  if (r.body?.code) await fetch(BASE + '/api/student/' + r.body.code, { method: 'DELETE' });
}

const second = await jpost('/api/register', { name: 'Someone Else', email: 'someone-else@example.org', track: 'cert' });
ok(second.body?.code && second.body.code !== CODE, 'two registrations get different codes');

/* ---- sync and merge ------------------------------------------------------ */

ok((await jpost('/api/sync', { code: 'CTS-0000-0000-0000', progress: [] })).status === 404,
  'syncing an unknown code is refused');
ok((await jpost('/api/sync', { progress: [] })).status === 400, 'syncing with no code is refused');

const T_LATE = '2026-06-01T10:00:00.000Z';
const T_EARLY = '2026-01-15T08:30:00.000Z';

await jpost('/api/sync', {
  code: CODE,
  progress: [{ course: '1peter', unit: 1, completedAt: T_LATE }, { course: '1peter', unit: 2, completedAt: T_LATE }],
  doneCodes: ['CTSOTS'],
});

// The same unit, completed earlier on another device. The earlier time must win.
let s = await jpost('/api/sync', {
  code: CODE,
  progress: [{ course: '1peter', unit: 1, completedAt: T_EARLY }],
  doneCodes: ['CTSNT'],
});
const find = (st, course, unit) => st.progress.find(p => p.course === course && p.unit === unit);
ok(find(s.body, '1peter', 1)?.completed_at === T_EARLY, 'the earlier completion time wins');

/* ---- the seminary is told of each completion, once ----------------------- */
// The test Worker sends nothing; it reports what it would have sent.
const told = (st) => (st.notifications || []).map(n => `${n.kind}:${n.code}:${n.status}`).sort();
ok(told(s.body).join(',') === 'course:CTSNT:sent',
  `the sync that recorded New Testament told the seminary of it, and of nothing already recorded (${told(s.body)})`);
const repeat = await jpost('/api/sync', { code: CODE, progress: [], doneCodes: ['CTSOTS', 'CTSNT'] });
ok(told(repeat.body).length === 0, `re-reporting both courses from another device tells the seminary nothing (${told(repeat.body)})`);

/* Concurrent last-unit/completion reports must share one durable notification
 * claim. A unique D1 row is reserved before email, so no two requests receive
 * permission to send the same completion event. */
{
  const r = await jpost('/api/register', {
    name: 'Concurrent Completion Student',
    email: 'concurrent-completion@example.org',
    track: 'cert',
  });
  const replies = await Promise.all(Array.from({ length: 12 }, () =>
    jpost('/api/sync', { code: r.body.code, progress: [], doneCodes: ['CTSPM'] })));
  const notices = replies.flatMap((x) => x.body.notifications || [])
    .filter((x) => x.kind === 'course' && x.code === 'CTSPM');
  ok(notices.length === 1,
    `twelve concurrent reports reserve one notification before email (${JSON.stringify(notices)})`);
  const again = await jpost('/api/sync', { code: r.body.code, progress: [], doneCodes: ['CTSPM'] });
  ok(told(again.body).length === 0, 'the claimed completion is not announced again');
}

// A course's level only rises: Associate recorded, a stale device's
// Certificate report does not lower it, a master's report raises it, and the
// Associate is not awarded from Certificate-level work.
{
  const r = await jpost('/api/register', { name: 'Level Student', email: 'level-student@example.org', track: 'cert', goal: 'assoc' });
  const c = r.body.code;
  let st = await jpost('/api/sync', { code: c, progress: [], doneCodes: ['CTSACTS'], completionTracks: { CTSACTS: 'assoc' } });
  const lv = (s) => (s.body.completions.find((x) => x.code === 'CTSACTS') || {}).track;
  ok(lv(st) === 'assoc', `an Associate-level completion is recorded as such (${lv(st)})`);
  st = await jpost('/api/sync', { code: c, progress: [], doneCodes: ['CTSACTS'], completionTracks: {} });
  ok(lv(st) === 'assoc', `a device reporting it at Certificate level does not lower it (${lv(st)})`);
  st = await jpost('/api/sync', { code: c, progress: [], doneCodes: ['CTSACTS'], completionTracks: { CTSACTS: 'mdiv' } });
  ok(lv(st) === 'mdiv', `a master's-level report raises it (${lv(st)})`);
  const cert = await jpost('/api/register', { name: 'Cert Twentyfive', email: 'cert-twentyfive@example.org', track: 'cert' });
  // every course (66 since the electives of 24 Oct 2026; a fixed slice could miss a foundation course)
  const codes = Object.keys((await jget('/api/catalog')).body.completions);
  const all = await jpost('/api/sync', { code: cert.body.code, progress: [], doneCodes: codes, completionTracks: {} });
  ok(all.body.degrees.certificate === true && all.body.degrees.associate === false,
    `${codes.length} Certificate-level courses make a Certificate of Ministry, not an Associate (${JSON.stringify(all.body.degrees)})`);
}

// One course, one completion (Dr. Cook, 5 Oct 2026): a returning browser
// reports the old site's certificate-file codes beside today's, and the
// degree pages' own non-course codes. Each course is held once, under today's
// code, at the higher level; a code that is not a course is not held.
{
  const r = await jpost('/api/register', { name: 'Alias Student', email: 'alias-student@example.org', track: 'cert' });
  const st = await jpost('/api/sync', { code: r.body.code, progress: [],
    doneCodes: ['COUNSELING', 'CTSCOUNSELING', 'CTSPREACHING', 'OTS', 'CTSOTS', 'CTS', 'CTSASSOCIATE',
      'CTSBIBLECERTIFICATE', 'CTSPSALMS', 'CTSPSALMSMDIVCERTIFICATE', 'ETHICS_CERTIFICATE'],
    completionTracks: { CTSCOUNSELING: 'assoc' } });
  const got = st.body.completions.map((c) => `${c.code}:${c.track}`).sort().join(',');
  ok(got === 'COUNSELING:assoc,CTSBIBLE:cert,CTSOTS:cert,CTSPSALMS:mdiv,ETHICS:cert,WISESPEAK:cert',
    `old and current codes for one course are held once, non-course codes not at all (${got})`);
}

// A returning student's first visit brings everything from the old site at
// once: one email for all of it, not one per course -- but each course is
// still recorded as told, so none is announced again.
{
  const r = await jpost('/api/register', { name: 'Returning Student', email: 'returning-student@example.org', track: 'cert', lang: 'es' });
  const first = await jpost('/api/sync', { code: r.body.code, progress: [], doneCodes: ['CTSOTS', 'CTSNT', 'CTSST'], lang: 'es' });
  const n = first.body.notifications || [];
  ok(told(first.body).join(',') === 'course:CTSNT:sent,course:CTSOTS:sent,course:CTSST:sent',
    `three courses arriving together are each told once (${told(first.body)})`);
  ok(n.every((x) => x.batch === 3), `and told in one email, not three (${JSON.stringify(n.map((x) => x.batch))})`);
  const more = await jpost('/api/sync', { code: r.body.code, progress: [], doneCodes: ['CTSOTS', 'CTSNT', 'CTSST', 'CTSPM'] });
  ok(told(more.body).join(',') === 'course:CTSPM:sent' && !(more.body.notifications[0] || {}).batch,
    `a course finished afterwards is its own notice (${told(more.body)})`);
}
ok(!!find(s.body, '1peter', 2), 'a unit missing from this sync is NOT dropped');
ok(s.body.doneCodes.join(',') === 'CTSNT,CTSOTS', `done codes are the union, got ${s.body.doneCodes}`);

// A stale device that knows nothing must not be able to erase anything.
s = await jpost('/api/sync', { code: CODE, progress: [], doneCodes: [] });
ok(s.body.progress.length === 2 && s.body.doneCodes.length === 2,
  'an empty sync from a stale device takes nothing away');

// And a later time for an already-recorded unit must not move it forward.
s = await jpost('/api/sync', { code: CODE, progress: [{ course: '1peter', unit: 1, completedAt: T_LATE }] });
ok(find(s.body, '1peter', 1)?.completed_at === T_EARLY, 'a later completion time does not overwrite an earlier one');

// Identity is last-writer-wins; that is a deliberate difference from progress.
// A track change is deliberate (Change track sends trackChange; #298): a plain save no longer moves it.
s = await jpost('/api/sync', { code: CODE, student: { name: 'María Cruz', track: 'thm', trackChange: true } });
ok(s.body.student.name === 'María Cruz' && s.body.student.track === 'thm', 'the student can correct their own details');
ok(s.body.student.email === 'maria@example.org', 'fields the client omits are left alone, not blanked');

// Garbage in the progress array is skipped, not fatal, and not stored.
s = await jpost('/api/sync', {
  code: CODE,
  progress: [null, 'nope', { course: '', unit: 3 }, { course: 'ok', unit: -1 }, { course: 'ok', unit: 1.5 },
    { course: 'romans', unit: 4 }],
});
ok(s.status === 200 && find(s.body, 'romans', 4), 'a valid row is stored alongside invalid ones');
ok(!s.body.progress.some(p => p.course === 'ok'), 'invalid rows are not stored');

/* ---- how students actually type a code ----------------------------------- */

const bare = CODE.replace(/-/g, '');
for (const [typed, why] of [
  [CODE.toLowerCase(), 'lower case'],
  [bare, 'no dashes'],
  [CODE.replace(/-/g, ' '), 'spaces instead of dashes'],
  [` ${CODE} `, 'surrounding whitespace'],
]) {
  const r = await jget(`/api/student/${encodeURIComponent(typed)}`);
  ok(r.status === 200 && r.body?.student?.id === CODE, `a code typed with ${why} still finds the record`);
}

// The alphabet has no I, L, O or U precisely so these substitutions are safe.
const confused = CODE.replace(/0/g, 'O').replace(/1/g, 'I');
if (confused !== CODE) {
  const r = await jget(`/api/student/${encodeURIComponent(confused)}`);
  ok(r.status === 200, 'O typed for zero and I typed for one still find the record');
}

const unknown = await jget('/api/student/CTS-0000-0000-0001');
const malformed = await jget('/api/student/not-a-code');
ok(unknown.status === 404 && malformed.status === 404 &&
   JSON.stringify(unknown.body) === JSON.stringify(malformed.body),
  'a wrong code and a malformed code are indistinguishable');

/* ---- a verified email, required for any certificate ---------------------- */

// Registered with an email, but nobody has confirmed it: no certificate.
const unverified = await jpost('/api/certificate', { code: CODE, level: 'course', course: '1peter', title: '1 Peter Intensive' });
ok(unverified.status === 403 && unverified.body?.needs === 'email',
  `a certificate without a verified email is refused and says why (${unverified.status}: ${JSON.stringify(unverified.body)})`);

ok((await jpost('/api/email/start', { code: CODE, email: 'not-an-address' })).status === 400, 'a malformed email is refused');
const start = await jpost('/api/email/start', { code: CODE, email: 'Maria@Example.org' });
ok(start.status === 200 && /^\d{6}$/.test(start.body?.devCode || ''), `a code is issued (test mode hands it back) (${start.status})`);
const again0 = await jpost('/api/email/start', { code: CODE, email: 'maria@example.org' });
ok(again0.status === 429, `a second code within a minute is refused (${again0.status})`);
const wrongDigit = String((+start.body.devCode[0] + 1) % 10) + start.body.devCode.slice(1);
ok((await jpost('/api/email/confirm', { code: CODE, verification: wrongDigit })).status === 400, 'a wrong code is refused');
const conf = await jpost('/api/email/confirm', { code: CODE, verification: start.body.devCode });
ok(conf.status === 200 && conf.body?.verified === true && conf.body?.email === 'maria@example.org',
  `the right code verifies the address, lower-cased (${conf.status}: ${JSON.stringify(conf.body)})`);
ok((await jpost('/api/email/confirm', { code: CODE, verification: start.body.devCode })).status === 404,
  'a code works once');
let es = await jget(`/api/student/${CODE}`);
ok(!!es.body?.student?.email_verified_at, 'the record shows the address as verified');
// A stale device cannot swap a verified address for an unconfirmed one.
await jpost('/api/sync', { code: CODE, student: { email: 'someone-else@example.org' } });
es = await jget(`/api/student/${CODE}`);
ok(es.body?.student?.email === 'maria@example.org', `sync does not overwrite a verified email (got ${es.body?.student?.email})`);

/* ---- a course certificate without an email (Wayne Cook, 25 Dec 2026) ----- */
{
  const p = await jpost('/api/register', { name: 'Private Student', track: 'cert' });
  const pc = p.body?.code;
  const claim = (extra) => jpost('/api/certificate', { code: pc, level: 'course', course: '1peter', ...extra });
  ok((await claim({ withoutEmail: true })).status === 409, 'no email never means no coursework: an unfinished course is still refused');
  await jpost('/api/sync', { code: pc, progress: Array.from({ length: 12 }, (_, i) => ({ course: '1peter', unit: i + 1, completedAt: '2026-12-01T00:00:00.000Z' })) });
  const asked = await claim({});
  ok(asked.status === 403 && asked.body?.needs === 'email' && asked.body?.withoutEmail === true, 'nothing is registered until the student asks for it');
  const got = await claim({ withoutEmail: true });
  ok(got.status === 201 && got.body?.verifyCode && got.body.emailed === false, `the finished course registers without an email and sends none (${got.status}: ${JSON.stringify(got.body)})`);
  const rep = await claim({ withoutEmail: true });
  ok(rep.body?.verifyCode === got.body?.verifyCode && rep.body?.reissued === true, 'asking again returns the same code');
  for (const level of ['associate', 'thm', 'mdiv'])
    ok((await jpost('/api/certificate', { code: pc, level, withoutEmail: true })).status === 403, `the ${level} still needs a verified email`);
}

/* ---- certificates and public verification -------------------------------- */

// The record so far: 1 Peter units 1 and 2 of 12. No award is supported yet.
ok((await jpost('/api/certificate', { code: CODE, level: 'course', course: 'nosuchcourse', title: 'X' })).status === 400,
  'a certificate for a course the Worker does not know is refused');
ok((await jpost('/api/certificate', { code: CODE, level: 'sainthood', title: 'X' })).status === 400,
  'an unknown award level is refused');
const partial = await jpost('/api/certificate', { code: CODE, level: 'course', course: '1peter', title: '1 Peter Intensive' });
ok(partial.status === 409 && /units not recorded.*3, 4/.test(partial.body?.error || ''),
  `a course certificate with units missing is refused and says which (${partial.status}: ${partial.body?.error})`);
for (const level of ['certificate', 'associate', 'thm', 'mdiv'])
  ok((await jpost('/api/certificate', { code: CODE, level, title: 'X' })).status === 409,
    `a ${level} award with no completed courses is refused`);

// Pass the rest of 1 Peter and the certificate is supported.
await jpost('/api/sync', { code: CODE, progress: Array.from({ length: 12 }, (_, i) => ({ course: '1peter', unit: i + 1, completedAt: T_LATE })) });
// The browser's title is ignored: the server names the award (ChatGPT's final audit, item B).
const cert = await jpost('/api/certificate', { code: CODE, level: 'course', course: '1peter', title: 'Doctor of Divinity, honoris causa', page: 'CTS1PeterCertificate.html' });
ok(cert.status === 201, `issuing a certificate returned ${cert.status}`);
const VC = cert.body?.verifyCode;

/* ---- textbook tests (Dr. Cook, 4 Oct 2026) --------------------------------
 * María is on the Th.M. track. With every unit of Cults passed, the course is
 * not recorded, and its certificate is refused, until her pass on the Cults
 * textbook test is in the record; the Certificate track is not held. */
let tb = await jpost('/api/sync', { code: CODE, progress: Array.from({ length: 10 }, (_, i) => ({ course: 'cults', unit: i + 1, completedAt: T_LATE })),
  doneCodes: ['CTSCULTS'], completionTracks: { CTSCULTS: 'thm' } });
ok(!tb.body.completions.some((c) => c.code === 'CTSCULTS'), "a master's completion of a course with a textbook is not recorded before its textbook test");
const heldCert = await jpost('/api/certificate', { code: CODE, level: 'course', course: 'cults', title: 'Cults & World Religions' });
ok(heldCert.status === 409 && /textbook test/.test(heldCert.body?.error || ''),
  `its certificate is refused and says why (${heldCert.status}: ${heldCert.body?.error})`);
tb = await jpost('/api/sync', { code: CODE, textbooks: [{ slug: 'cults', passedAt: T_LATE }], doneCodes: ['CTSCULTS'], completionTracks: { CTSCULTS: 'thm' } });
ok(tb.body.textbooks.some((t) => t.textbook === 'cults' && t.passed_at === T_LATE), `the textbook pass is in the record (${JSON.stringify(tb.body.textbooks)})`);
ok(tb.body.completions.some((c) => c.code === 'CTSCULTS' && c.track === 'thm'), 'and the course is recorded, at the master\'s level, by the sync that brought it');
tb = await jpost('/api/sync', { code: CODE, textbooks: [{ slug: 'cults', passedAt: T_EARLY }] });
ok(tb.body.textbooks.find((t) => t.textbook === 'cults')?.passed_at === T_EARLY, 'the earliest pass time wins');
ok((await jpost('/api/certificate', { code: CODE, level: 'course', course: 'cults', title: 'Cults & World Religions' })).status === 201, 'and the certificate is issued');
{
  const r = await jpost('/api/register', { name: 'Cert Reader', email: 'cert-reader@example.org', track: 'cert' });
  const st = await jpost('/api/sync', { code: r.body.code, doneCodes: ['CTSCULTS'], completionTracks: {} });
  ok(st.body.completions.some((c) => c.code === 'CTSCULTS'), 'a Certificate-track completion of the course is recorded without the test');
}
ok(/^[0-9A-HJKMNP-TV-Z]{10}$/.test(VC || ''), `verification code has the documented shape, got ${VC}`);
ok(cert.body?.notification?.kind === 'certificate' && cert.body.notification.code === VC && cert.body.notification.status === 'sent',
  `issuing the certificate told the seminary (${JSON.stringify(cert.body?.notification)})`);
ok(cert.body?.emailed === true, `and emailed the student their copy (emailed: ${cert.body?.emailed})`);

const again = await jpost('/api/certificate', { code: CODE, level: 'course', course: '1peter', title: '1 Peter Intensive' });
ok(again.body?.verifyCode === VC && again.body?.reissued === true,
  'printing the same certificate twice does not mint a second verification code');
ok(!again.body?.notification, 'and does not tell the seminary twice');

// The same course by its completion code is the same award, not a second one.
const viaCode = await jpost('/api/certificate', { code: CODE, level: 'course', course: 'CTS1PETER', title: '1 Peter Intensive' });
ok(viaCode.body?.verifyCode === VC, `a course named by its code (CTS1PETER) is the same award as by its slug (${viaCode.status})`);

// Single-page courses keep no units; the completion code is their record.
// (WiseSpeak is a foundation course, so this path cannot be "unknown course".)
const ws0 = await jpost('/api/certificate', { code: CODE, level: 'course', course: 'WISESPEAK', title: 'Preaching' });
ok(ws0.status === 409, `a single-page course certificate with no completion recorded is refused (${ws0.status}: ${ws0.body?.error})`);
// Single-page Master's completions must wait for their textbook test, too.
for (const [course, slug] of [['COUNSELING', 'counseling'], ['STORYTEL', 'narrative']]) {
  const r = await jpost('/api/register', { name: `Synthetic ${course} Hold`, email: `synthetic-${course.toLowerCase()}-hold@example.test`, track: 'mdiv' });
  const payload = { code: r.body.code, doneCodes: [course], completionTracks: { [course]: 'mdiv' } };
  const held = await jpost('/api/sync', payload);
  ok(!held.body.completions.some(c => c.code === course), `${course}: no official Master's completion before textbook pass`);
  const released = await jpost('/api/sync', { ...payload, textbooks: [{ slug, passedAt: T_LATE }] });
  ok(released.body.completions.some(c => c.code === course && c.track === 'mdiv'), `${course}: textbook pass releases official Master's completion`);
}

await jpost('/api/sync', { code: CODE, doneCodes: ['WISESPEAK'] });
const ws1 = await jpost('/api/certificate', { code: CODE, level: 'course', course: 'WISESPEAK', title: 'Preaching' });
ok(ws1.status === 201, `a single-page course certificate is issued once its completion is recorded (${ws1.status}: ${ws1.body?.error})`);

const v = await jget(`/api/verify/${VC}`);
ok(v.status === 200 && v.body?.valid === true && v.body?.name === 'María Cruz',
  'the verification API confirms a real certificate under the current name');
ok(v.body?.title === '1 Peter Intensive — Master of Theology',
  `the certificate carries the server's title, not the one the browser sent (${v.body?.title})`);
const wsv = await jget(`/api/verify/${ws1.body?.verifyCode}`);
ok(wsv.body?.title && !/^Preaching$/.test(wsv.body.title) && /— Master of Theology$/.test(wsv.body.title),
  `a single-page course certificate is named by the server too (${wsv.body?.title})`);
const degreeTitle = await jpost('/api/certificate', { code: CODE, level: 'thm', title: '<b>Doctorate</b>' });
ok(degreeTitle.status !== 201 || (await jget(`/api/verify/${degreeTitle.body.verifyCode}`)).body?.title === 'Master of Theology',
  'a degree is named by the server, never by the browser');
ok((await jget('/api/verify/ZZZZZZZZZZ')).status === 404, 'an unknown verification code is not confirmed');

const page = await get(`/verify/${VC}`);
const lookupPage = await get('/verify');
const lookupHtml = await lookupPage.text();
ok(lookupPage.status === 200 && /text\/html/.test(lookupPage.headers.get('content-type') || ''), 'bare verification route is an HTML lookup page');
ok(lookupHtml.includes('name="code"') && lookupHtml.includes('method="get"') && !lookupHtml.includes('Not verified'), 'lookup requests a certificate code without claiming verification failed');
const lookupResult = await get('/verify?code=' + encodeURIComponent(VC));
ok(lookupResult.url.endsWith('/verify/' + encodeURIComponent(VC)) && lookupResult.status === 200, 'lookup form leads to the existing valid certificate page');
ok((await get('/verify?code=ZZZZZZZZZZ')).status === 404, 'lookup form does not confirm an unknown code');
const html = await page.text();
ok(page.status === 200 && /text\/html/.test(page.headers.get('content-type') || ''), 'the public page renders HTML');
ok(html.includes('María Cruz') && html.includes('1 Peter Intensive'), 'the page shows the award');
ok(!html.includes(CODE) && !html.includes('maria@example.org'),
  'the public page leaks neither the student code nor their email');

const missPage = await get('/verify/ZZZZZZZZZZ');
ok(missPage.status === 404, 'an unknown code returns 404, not a blank confirmation');
ok(/No certificate has been issued/.test(await missPage.text()), 'and says so in plain language');

// A code is echoed onto the page, so it is an injection surface.
const xss = await get('/verify/' + encodeURIComponent('<script>alert(1)</script>'));
ok(!(await xss.text()).includes('<script>alert(1)</script>'), 'a code containing markup is escaped, not executed');

/* ---- degree awards follow the certificate pages' rules -------------------- */

const FOUNDATION = ['CTSOTS', 'CTSNT', 'CTSST', 'CTSEVANGELISM', 'CTSPM', 'CTSCH', 'WISESPEAK'];
const MDIV_CORE = [...FOUNDATION, 'CTSHERMENEUTICS', 'CTSLA', 'CTSGENESIS', 'CTSPSALMS', 'CTSMATT', 'CTSROMANS',
  'CTSACTS', 'CTSAPOL', 'COUNSELING', 'CTSAL', 'CTSWORSHIP', 'CTSCE', 'CTSMISSIONS'];
// real electives with no textbook test (a made-up code is not a course, and is
// not counted: canonicalCode() in worker/awards.js)
const ELECTIVES = ['CTS1PETER', 'CTSBIBLE', 'CTSBIBLECHARACTERS', 'CTSBIBLECHARACTERS2', 'CTSCG', 'CTSEVANPREACH',
  'CTSGALATIANS', 'CTSHS', 'CTSJOSH', 'CTSLOC', 'CTSPT', 'CTSPARABLES', 'CTSPENT', 'CTSRE', 'CTSRADICAL', 'CTSREV', 'ETHICS', 'CTSJOHN'];
const filler = (n) => ELECTIVES.slice(0, n);

// 12 courses but not the foundation: no Certificate of Ministry. This
// student is mdiv and sends no track list, so every completion counts as
// earned on their track (the pre-0003 browser case).
await jpost('/api/sync', { code: CODE, doneCodes: filler(12) });
let d = await jpost('/api/certificate', { code: CODE, level: 'certificate', title: 'Certificate of Ministry' });
ok(d.status === 409 && /required courses/.test(d.body?.error || ''),
  `12 electives without the foundation do not earn the Certificate of Ministry (${d.status}: ${d.body?.error})`);

// foundation plus five: yes
await jpost('/api/sync', { code: CODE, doneCodes: FOUNDATION });
d = await jpost('/api/certificate', { code: CODE, level: 'certificate', title: 'Certificate of Ministry' });
ok(d.status === 201, `foundation + 5 electives earns the Certificate of Ministry (${d.status}: ${d.body?.error})`);
d = await jpost('/api/certificate', { code: CODE, level: 'associate', title: 'Associate of Divinity' });
ok(d.status === 409 && /of 25 Associate-level courses/.test(d.body?.error || ''), `19 courses do not earn the Associate (${d.status}: ${d.body?.error})`);

// Th.M.: 15 including the foundation, on a master's track (this student is
// mdiv and has 19: the foundation plus the 12 electives synced above)
d = await jpost('/api/certificate', { code: CODE, level: 'thm', title: 'Master of Theology' });
ok(d.status === 201, `an mdiv student with foundation + 12 earns the Th.M. (${d.status}: ${d.body?.error})`);

// M.Div.: 30 including the 20-course core. Three core courses have a Master's
// textbook and one (Genesis) required readings, so on this master's track
// their completions wait for the tests (4 Oct 2026): first without the
// passes -- held and refused -- then with them.
await jpost('/api/sync', { code: CODE, doneCodes: [...MDIV_CORE, ...filler(10)] });
d = await jpost('/api/certificate', { code: CODE, level: 'mdiv', title: 'Master of Divinity' });
ok(d.status === 409 && /CTSLA|COUNSELING|CTSWORSHIP|CTSGENESIS/.test(d.body?.error || ''),
  `without the textbook tests the core's textbook courses are held and the M.Div. refused (${d.status}: ${d.body?.error})`);
await jpost('/api/sync', { code: CODE, doneCodes: [...MDIV_CORE, ...filler(10)],
  textbooks: ['language', 'counseling', 'worship', 'genesisreadings'].map((slug) => ({ slug, passedAt: T_LATE })) });
d = await jpost('/api/certificate', { code: CODE, level: 'mdiv', title: 'Master of Divinity' });
ok(d.status === 201, `the 20-course core + 10 electives earns the M.Div. (${d.status}: ${d.body?.error})`);

// a certificate-track student with the same 30 courses does not get a
// master's award: the completions were earned on the certificate track
const certReg = await jpost('/api/register', { name: 'Cert Track', email: 'cert-track@example.org', track: 'cert' });
{
  const st0 = await jpost('/api/email/start', { code: certReg.body.code, email: 'cert@example.org' });
  await jpost('/api/email/confirm', { code: certReg.body.code, verification: st0.body?.devCode });
}
await jpost('/api/sync', { code: certReg.body.code, doneCodes: [...MDIV_CORE, ...filler(10)] });
d = await jpost('/api/certificate', { code: certReg.body.code, level: 'mdiv', title: 'Master of Divinity' });
ok(d.status === 409 && /0 of 30 master's-level/.test(d.body?.error || ''),
  `a certificate-track student is refused the M.Div. (${d.status}: ${d.body?.error})`);
// Nor the Associate: Certificate-level work does not count toward it (Dr.
// Cook's review, 29 Sept 2026). It does make a Certificate of Ministry.
d = await jpost('/api/certificate', { code: certReg.body.code, level: 'associate', title: 'Associate of Divinity' });
ok(d.status === 409 && /0 of 25 Associate-level/.test(d.body?.error || ''),
  `nor the Associate for the same 30 Certificate-level courses (${d.status}: ${d.body?.error})`);
d = await jpost('/api/certificate', { code: certReg.body.code, level: 'certificate', title: 'Certificate of Ministry' });
ok(d.status === 201, `but they earn the Certificate of Ministry (${d.status}: ${d.body?.error})`);

// ...and switching to the M.Div. afterwards does not turn certificate-track
// completions into master's ones: the track a completion was earned on is
// kept, and a completion sent with a master's track is counted there.
await jpost('/api/sync', { code: certReg.body.code, student: { track: 'mdiv', trackChange: true }, doneCodes: [...MDIV_CORE, ...filler(10), 'CTSJOHN'], completionTracks: { CTSJOHN: 'mdiv' } });
let st = await jget(`/api/student/${certReg.body.code}`);
const byCode = Object.fromEntries((st.body?.completions || []).map(c => [c.code, c]));
ok(byCode.CTSOTS?.track === 'cert' && byCode.CTSJOHN?.track === 'mdiv',
  `completions keep the track they were earned on (CTSOTS ${byCode.CTSOTS?.track}, CTSJOHN ${byCode.CTSJOHN?.track})`);
ok(byCode.CTSOTS?.name === 'Old Testament Survey', `a completion carries its course name, got ${byCode.CTSOTS?.name}`);
ok(st.body?.degrees?.certificate === true && st.body?.degrees?.associate === false && st.body?.degrees?.mdiv === false,
  `the state says which degrees the record supports, got ${JSON.stringify(st.body?.degrees)}`);
d = await jpost('/api/certificate', { code: certReg.body.code, level: 'mdiv', title: 'Master of Divinity' });
ok(d.status === 409 && /1 of 30 master's-level/.test(d.body?.error || ''),
  `after switching track, only the master's-track completion counts toward the M.Div. (${d.status}: ${d.body?.error})`);

/* ---- what the student tracker reads ---------------------------------------- */

const cat = await jget('/api/catalog');
ok(cat.status === 200 && cat.body?.completions?.CTSOTS?.name === 'Old Testament Survey' && cat.body?.courses?.['1peter']?.totalUnits === 12,
  'the catalog is public: completion codes with names, courses with their units');
ok(!JSON.stringify(cat.body).includes(CODE), 'and holds nothing about any student');

/* ---- malformed requests --------------------------------------------------- */

ok((await fetch(BASE + '/api/sync', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' })).status === 415,
  'a non-JSON content type is refused');
ok((await fetch(BASE + '/api/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' })).status === 400,
  'a malformed JSON body is refused');
ok((await get('/api/nothing')).status === 404, 'an unknown endpoint is a 404');
ok((await fetch(BASE + `/api/student/${CODE}`, { method: 'PUT' })).status === 405, 'an unsupported method is a 405');

/* ---- deletion ------------------------------------------------------------- */

/* Written answers (docs/ai-grading.md, section 10): a student who asks to be
   forgotten takes their attempts, answers, appeals, queue entries and the
   faculty's calibration marks on those answers with them. These need the
   database itself to look at, so they run when the suite hands it over. */
const STATE = process.env.STATE, CONFIG = process.env.CONFIG || 'test/wrangler.local.jsonc';
let rowsOf = null;
if (STATE) {
  const { execFileSync } = await import('./lib/d1-exec.mjs');
  const q = (command) => JSON.parse((s => s.slice(s.indexOf('[')))(execFileSync('npx',
    ['wrangler', 'd1', 'execute', 'chapala-students', '--local', '--persist-to', STATE, '--config', CONFIG, '--json', '--command', command],
    { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).toString()))[0].results;
  const count = (sql) => q(`SELECT COUNT(*) AS n FROM (${sql})`)[0].n;
  /* wrangler takes seconds and blocks this process; the connections the Worker closed meanwhile are
     noticed only once the event loop turns, so give it a moment before the next request. */
  rowsOf = async (id) => {
    const out = {
      attempts: count(`SELECT 1 FROM attempts WHERE student_id = '${id}'`),
      answer_grades: count(`SELECT 1 FROM answer_grades WHERE student_id = '${id}'`),
      appeals: count(`SELECT 1 FROM appeals WHERE student_id = '${id}'`),
      calibration: count(`SELECT 1 FROM calibration WHERE grade_id IN (SELECT id FROM answer_grades WHERE student_id = '${id}')`),
      grade_queue: count(`SELECT 1 FROM grade_queue WHERE grade_id IN (SELECT id FROM answer_grades WHERE student_id = '${id}')`),
      assignments: count(`SELECT 1 FROM assignments WHERE student_id = '${id}'`),
    };
    await new Promise((r) => setTimeout(r, 500));
    return out;
  };
  const live = (p, b) => fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
  const a = await live('/api/attempt', { code: CODE, scope: 'u:CTSJohn/1', lang: 'en' });
  ok(a.status === 200 && a.body?.attemptId, 'a student can open an attempt, for the deletion check', JSON.stringify(a));
  const words = 'here is my own careful explanation of what the passage teaches and why it matters for the church today';
  const g = await live('/api/grade', { code: CODE, attemptId: a.body?.attemptId, items: [
    { qid: a.body?.items?.sa?.[0], answer: `one ${words} [[not_met]]` },
    { qid: a.body?.items?.fill?.[0], answer: 'zzz nothing' }] });
  const g2 = await live('/api/grade', { code: CODE, attemptId: a.body?.attemptId, items: [{ qid: a.body?.items?.sa?.[1], answer: `two ${words} [[error]]` }] });
  ok(g.status === 200 && g.body?.items?.length === 2 && g2.status === 200, 'and have written answers graded, one of them waiting for the model', JSON.stringify([g, g2]));
  const gradeId = g.body?.items?.[0]?.gradeId;
  ok((await live('/api/appeal', { code: CODE, gradeId, note: 'please look again' })).status === 200, 'and ask for one to be reviewed');
  await new Promise((r) => setTimeout(r, 500));
  q(`INSERT INTO calibration (grade_id, marked_by, human_verdict, marked_at, week) VALUES (${Number(gradeId)}, 'deletion-test@example.test', 'met', '2026-01-01T00:00:00Z', '2026-W01')`);
  // A ministry paper (worker/assignments.js), the student's own text: Delete My Record removes it too.
  const paper = await live('/api/assignment', { code: CODE, slug: 'otspaper', format: 'study', topic: 'story', lang: 'en',
    body: 'In my own church the story of Ruth shows the loyal love of God and the line of David that leads to Christ. '.repeat(55) + ' [[paper-revise]]' });
  ok(paper.status === 201 && paper.body?.assignment?.status === 'revise', 'and submit a ministry paper', JSON.stringify(paper));
  await new Promise((r) => setTimeout(r, 500));
  const before = await rowsOf(CODE);
  ok(before.attempts >= 1 && before.answer_grades === 3 && before.appeals === 1 && before.calibration === 1 && before.grade_queue >= 1 && before.assignments === 1,
    'the record holds attempts, answers, an appeal, a calibration mark, a queued answer and a paper', JSON.stringify(before));
}

const del = await fetch(BASE + `/api/student/${CODE}`, { method: 'DELETE' });
ok(del.status === 200, `delete returned ${del.status}`);
ok((await jget(`/api/student/${CODE}`)).status === 404, 'the record is gone after deletion');
ok((await jget(`/api/verify/${VC}`)).status === 404, 'and so are the certificates issued from it');
ok((await fetch(BASE + `/api/student/${CODE}`, { method: 'DELETE' })).status === 404,
  'deleting twice is a 404, not an error');
if (rowsOf) {
  const after = await rowsOf(CODE);
  ok(Object.values(after).every((n) => n === 0), 'deleting the record deletes their attempts, written answers, appeals, calibration marks, queued answers and papers', JSON.stringify(after));
}

/* -------------------------------------------------------------------------- */

console.log(`${checks} assertions against a live Worker and D1`);
if (!fails.length) console.log('PASS — the student-records API behaves as specified.');
else { console.log(`FAIL — ${fails.length}:`); fails.forEach(f => console.log('  ' + f)); process.exitCode = 1; }
