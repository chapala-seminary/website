// The student tracker's pages and the notes to students (worker/staff.js,
// worker/outreach.js), against a real Worker and D1.
//
//   node test/staff.test.mjs          (API_BASE defaults to http://127.0.0.1:8799)
//
// Time is moved with ?asOf= on the staff endpoints: a student registered a
// moment ago is "three weeks quiet" as of a date three weeks from now. The
// Cloudflare Access login is checked for real -- signature, audience, issuer,
// expiry -- against the suite's own signing key (test/fixtures/access-test-key.json).
import crypto from 'node:crypto';
import fs from 'node:fs';

const BASE = process.env.API_BASE || 'http://127.0.0.1:8799';
let checks = 0;
const fails = [];
const ok = (c, label, detail) => { checks++; if (!c) fails.push(label + (detail ? `\n        ${detail}` : '')); };

/* ---- signing in ------------------------------------------------------------ */
const { key: TEST_JWK } = JSON.parse(fs.readFileSync(new URL('./fixtures/access-test-key.json', import.meta.url), 'utf8'));
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
function token({ aud = 'cts-test-aud', iss = 'https://cts-test.cloudflareaccess.com', exp = Date.now() / 1000 + 600,
  email = 'staff@example.test', key = crypto.createPrivateKey({ key: TEST_JWK, format: 'jwk' }), kid = 'cts-test-1' } = {}) {
  const head = b64({ alg: 'RS256', kid, typ: 'JWT' });
  const body = b64({ aud: [aud], iss, exp: Math.floor(exp), iat: Math.floor(Date.now() / 1000), email, sub: 'x' });
  return `${head}.${body}.${crypto.sign('sha256', Buffer.from(`${head}.${body}`), key).toString('base64url')}`;
}
const STAFF = { 'cf-access-jwt-assertion': token() };
const staff = (p, init = {}) => fetch(BASE + p, { ...init, headers: { ...STAFF, ...(init.headers || {}) }, redirect: 'manual' });
const later = (days) => new Date(Date.now() + days * 86400000).toISOString();

const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
for (const [why, headers] of [
  ['no token', {}],
  ['a token signed by some other key', { 'cf-access-jwt-assertion': token({ key: other }) }],
  ['a token for another application', { 'cf-access-jwt-assertion': token({ aud: 'someone-else' }) }],
  ['a token from another team', { 'cf-access-jwt-assertion': token({ iss: 'https://evil.cloudflareaccess.com' }) }],
  ['an expired token', { 'cf-access-jwt-assertion': token({ exp: Date.now() / 1000 - 60 }) }],
  ['a token with its body altered', { 'cf-access-jwt-assertion': token().replace(/\.([^.]+)\./, (m, b) => `.${b64({ ...JSON.parse(Buffer.from(b, 'base64url')), email: 'x@y' })}.`) }],
  ['garbage', { 'cf-access-jwt-assertion': 'a.b.c' }],
]) {
  for (const p of ['/staff/students', '/staff/students.csv', '/staff/students.json', '/staff/notes']) {
    const r = await fetch(BASE + p, { headers });
    ok(r.status === 403, `${p} with ${why} is refused (got ${r.status})`);
  }
  const r = await fetch(BASE + '/staff/notes/run', { method: 'POST', headers });
  ok(r.status === 403, `running the notes with ${why} is refused (got ${r.status})`);
}

/* ---- students to find -------------------------------------------------------- */
const tag = Math.random().toString(36).slice(2, 7);
const reg = async (b) => (await (await fetch(BASE + '/api/register', { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-grading-mode': 'shadow' }, body: JSON.stringify({ email: `staff-fixture-${encodeURIComponent(b.name)}@example.test`, ...b }) })).json()).code;
const sync = (b) => fetch(BASE + '/api/sync', { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-grading-mode': 'shadow' }, body: JSON.stringify(b) }).then((r) => r.json());

const QUIET = `Quiet ${tag}`, FRESH = `Fresh ${tag}`, NOMAIL = 'Legacy No Email', DONE = `Done ${tag}`, SHOUT = `=HYPERLINK("x") ${tag}`;
const quietCode = await reg({ name: QUIET, email: `quiet-${tag}@example.test`, track: 'cert', country: 'MX', lang: 'es' });
await sync({ code: quietCode, progress: [{ course: 'acts', unit: 1 }, { course: 'acts', unit: 2 }], doneCodes: [], lang: 'es' });
await reg({ name: FRESH, email: `fresh-${tag}@example.test`, track: 'mdiv' });
// This pre-existing account is seeded directly in the local test database.
const legacy = await sync({ code: 'CTS-TEST-0000-0001', student: { email: '' }, progress: [{ course: 'acts', unit: 1 }] });
ok(legacy.student?.name === NOMAIL && !legacy.student.email && legacy.progress.length === 1,
  'an existing account without email still syncs and keeps access');
const doneCode = await reg({ name: DONE, email: `done-${tag}@example.test`, track: 'cert' });
await sync({ code: doneCode, progress: [{ course: 'acts', unit: 1 }],
  doneCodes: ['CTSOTS', 'CTSNT', 'CTSST', 'CTSEVANGELISM', 'CTSPM', 'CTSCH', 'WISESPEAK', 'CTSACTS', 'CTSGENESIS', 'CTSPSALMS', 'CTSMATT', 'CTSROMANS'] });
await reg({ name: 'Course Tester', email: 'tester@chapalaseminary.org', track: 'mdiv' });
await reg({ name: SHOUT, email: `shout-${tag}@example.test`, track: 'thm' });

/* ---- the roster ------------------------------------------------------------ */
{
  const r = await staff('/staff/students');
  const page = await r.text();
  ok(r.status === 200, `the roster opens for a signed-in person (${r.status})`);
  ok(r.headers.get('cache-control') === 'no-store' && /noindex/.test(r.headers.get('x-robots-tag') || ''), 'the roster is never cached or indexed');
  ok(page.includes(QUIET) && page.includes('Acts') && page.includes('Certificate of Ministry'), 'the roster shows a student, their program and last course');
  ok(!page.includes(quietCode) && !page.includes(doneCode), 'the roster never shows a student code');
  ok(!page.includes('Course Tester'), 'the tester placeholder is not on the roster');
  const rows = await (await staff('/staff/students.json')).json();
  const q = rows.find((x) => x.name === QUIET);
  ok(q && q.lang === 'es' && q.country === 'MX' && q.units_passed === 2 && q.status === 'active' && q.program_progress === '0/12',
    'the JSON has language, country, units, status and progress toward the program', JSON.stringify(q));
  const d = rows.find((x) => x.name === DONE);
  ok(d && d.program_progress === '12/12' && d.foundation === '7/7', 'a finished Certificate shows 12/12 and the foundation 7/7', JSON.stringify(d));
  ok(d && d.notices === 12, `and the 12 completion notices the seminary was sent (${d && d.notices})`);
  // confirming an email once wiped this record (worker/api.js, emailConfirm)
  const post = (p, b) => fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-grading-mode': 'shadow' }, body: JSON.stringify(b) }).then((r) => r.json());
  const ch = await post('/api/email/start', { code: doneCode, email: `done-${tag}@example.test` });
  await post('/api/email/confirm', { code: doneCode, verification: ch.devCode });
  const d2 = (await (await staff('/staff/students.json')).json()).find((x) => x.name === DONE);
  ok(d2 && d2.email_verified && d2.notices === 12, `confirming an email keeps the record of notices sent (${d2 && d2.notices})`);
  ok(!JSON.stringify(rows).includes(quietCode), 'the JSON never has a student code');
  // Nothing done is nothing toward the program, on every track (audit, 30 Sept:
  // an empty Associate record showed 1/25 -- migrations/0008_progress_counts.sql)
  const EMPTY = { assoc: `Empty Assoc ${tag}`, thm: `Empty ThM ${tag}`, mdiv: `Empty MDiv ${tag}`, jts: `Empty JTS ${tag}` };
  await reg({ name: EMPTY.assoc, track: 'cert', goal: 'assoc' });
  await reg({ name: EMPTY.thm, track: 'thm' });
  await reg({ name: EMPTY.mdiv, track: 'mdiv' });
  await reg({ name: EMPTY.jts, track: 'jts' });
  const er = await (await staff('/staff/students.json')).json();
  // the JTS Transfer Associate: 23 required courses (9 Dec 2026)
  for (const [k, want] of [['assoc', '0/25'], ['thm', '0/15'], ['mdiv', '0/30'], ['jts', '0/23']]) {
    const e = er.find((x) => x.name === EMPTY[k]);
    ok(e && e.program_progress === want && e.courses_done === 0, `a ${k} student with nothing done shows ${want}`, JSON.stringify(e && { p: e.program_progress, c: e.courses_done }));
  }
  {
    const j = er.find((x) => x.name === EMPTY.jts);
    ok(j && j.program === 'JTS Transfer Associate' && j.foundation === '0/23 required', 'a JTS student shows the program and its 23 required courses', JSON.stringify(j && { p: j.program, f: j.foundation }));
  }
  const csv = await (await staff('/staff/students.csv')).text();
  ok(/^Name,Email,Email confirmed,Country,Language,Program/.test(csv), 'the CSV has a header row');
  ok(csv.includes(`"'=HYPERLINK(""x"") ${tag}"`), 'a name a spreadsheet would run as a formula is defused in the CSV',
    csv.split('\n').find((l) => l.includes('HYPERLINK')));
  ok(!csv.includes(quietCode), 'the CSV never has a student code');

  // How students found the seminary, counted (website#95). The form sends an
  // em dash when the question is skipped; that and nothing at all are "not answered".
  const H = { ai: `Heard AI ${tag}`, search: `Heard Search ${tag}`, dash: `Heard Dash ${tag}` };
  await reg({ name: H.ai, track: 'cert', country: 'US', heard: 'ai' });
  await reg({ name: H.search, track: 'cert', country: 'MX', heard: 'search' });
  await reg({ name: H.dash, track: 'cert', country: 'US', heard: '\u2014' });
  const hj = await (await staff('/staff/heard.json')).json();
  const by = Object.fromEntries(hj.map((h) => [h.answer, h]));
  ok(by.ai?.us >= 1 && by.ai.label === 'AI assistant (ChatGPT, Gemini, etc.)', 'an AI answer from the U.S. is counted there', JSON.stringify(by.ai));
  ok(by.search?.elsewhere >= 1, 'a search answer from Mexico is counted as elsewhere', JSON.stringify(by.search));
  ok(by['not answered']?.students >= 1 && by['not answered'].us >= 1, 'a skipped question (em dash) is "not answered"', JSON.stringify(by['not answered']));
  ok(hj.every((h) => h.students >= 0 && h.us + h.elsewhere === h.students && h.share >= 0 && h.share <= 100), 'every row adds up');
  ok(!JSON.stringify(hj).includes(tag) && !JSON.stringify(hj).includes('@'), 'the counts carry no names or emails');
  const hp = await (await staff('/staff/students')).text();
  ok(hp.includes('How students found the seminary') && hp.includes('Google or other web search') && hp.includes('United States'),
    'the roster page shows the counts by answer, with a U.S. column');
  const hrow = (await (await staff('/staff/students.json')).json()).find((x) => x.name === H.ai);
  ok(hrow?.heard === 'ai', 'the JSON keeps the stored key', JSON.stringify(hrow?.heard));
}

/* ---- the overview page ------------------------------------------------------- */
{
  const r = await staff('/staff/overview');
  const page = await r.text();
  ok(r.status === 200 && r.headers.get('cache-control') === 'no-store', `the overview opens for a signed-in person (${r.status})`);
  ok((await fetch(BASE + '/staff/overview')).status === 403, 'the overview is refused without a sign-in');
  ok(/Mexico City time/.test(page) && /finished at least one unit/.test(page) && /Copy for church/.test(page) && /How students found CTS/.test(page), 'the overview has its sections');
  const big = (label) => { const m = new RegExp(`<b>(\\d+)%?</b><span>${label}`).exec(page); return m && +m[1]; };
  const roster = await (await staff('/staff/students.json')).json();
  ok(big('students') === roster.length, `the overview counts the same students as the roster (${big('students')} vs ${roster.length})`);
  ok(big('new in 24 hours') >= 1 && big('new in 7 days') >= big('new in 24 hours'), 'a student who just registered is counted as new');
  ok(big('countries') === new Set(roster.map((x) => x.country).filter((c) => c && c !== 'OT')).size, 'countries are distinct and leave out Other');
  const mt = /<h2[^>]*>Master's students<\/h2>[\s\S]*?<\/table>/.exec(page);
  ok(mt && page.indexOf("Master's students") < page.indexOf('class="hero"'), "the master's section comes first, above the course finishers");
  const mrow = (name) => { const m = new RegExp(`<tr[^>]*><td>${name}</td><td>(\\d+)</td><td>(\\d+)</td><td>(\\d+)</td>`).exec(mt && mt[0]); return m && [+m[1], +m[2], +m[3]]; };
  const wantTh = roster.filter((x) => x.program === 'Master of Theology (Th.M.)').length, wantMd = roster.filter((x) => x.program === 'Master of Divinity (M.Div.)').length;
  ok(mrow('Master of Theology \\(Th\\.M\\.\\)')?.[0] === wantTh && wantTh >= 1, `the master's table counts the Th.M. students (${mrow('Master of Theology \\(Th\\.M\\.\\)')} vs ${wantTh})`);
  ok(mrow('Master of Divinity \\(M\\.Div\\.\\)')?.[0] === wantMd && wantMd >= 1, `and the M.Div. students (${mrow('Master of Divinity \\(M\\.Div\\.\\)')} vs ${wantMd})`);
  const church = (/<pre id="church">([\s\S]*?)<\/pre>/.exec(page)?.[1] || '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  ok(/^Master's students: \d+/.test(church.split('\n')[1] || ''), "and the church text starts with a master's line", church.split('\n').slice(0, 2).join(' | '));
  const hero = /<div class="hero"><b>(\d+)<\/b><span>Students who have finished at least one course/.exec(page);
  ok(hero && page.indexOf('class="hero"') < page.indexOf('class="bigs"'), 'students who finished a course is the first, largest figure');
  ok(hero && +hero[1] === roster.filter((x) => x.courses_done > 0).length && +hero[1] >= 1, `and counts the seeded student who finished courses (${hero && hero[1]})`);
  ok(/\d+ completions in the last 7 days · \d+ in the last 30 days · \d+% of the \d+ students who started/.test(page) && /Students who have finished at least one course: \d+/.test(page), 'with recent completions, the share of starters, and the church text');
  ok(!page.includes('Course Tester') && !page.includes(QUIET) && !page.includes(quietCode) && !page.includes('@example.test'), 'the overview has no names, emails or codes');
  ok(/<td>MX<\/td><td>\d+<\/td><td>\d+<\/td>/.test(page), 'the countries table lists Mexico with its counts');

  // The same counts as plain text at a private address (GET /numbers/<key>).
  const n = await fetch(BASE + '/numbers/' + '0123456789abcdef'.repeat(2)), text = await n.text();
  ok(n.status === 200 && n.headers.get('cache-control') === 'no-store' && /noindex/.test(n.headers.get('x-robots-tag') || ''), `the numbers link opens with its key and is kept out of search (${n.status})`);
  ok(text.includes(`Registered: ${roster.length}\n`) && /Finished at least one unit: \d+ \(\d+% of all students\)/.test(text) && /How students found CTS/.test(text) && /- MX: \d+/.test(text), 'and gives the same student count as the roster', text.slice(0, 300));
  ok(!text.includes('@') && !text.includes('Course Tester') && !text.includes(QUIET) && !text.includes(quietCode), 'with no names, emails or codes');
  for (const p of ['/numbers/', '/numbers/' + 'f'.repeat(32), '/numbers/0123456789abcdef'])
    ok((await fetch(BASE + p)).status === 404, `${p} without the right key is not found`);
  ok((await fetch(BASE + '/numbers/' + '0123456789abcdef'.repeat(2), { method: 'POST' })).status === 404, 'and nothing can be sent to it');
}

/* ---- who gets a note, and when ------------------------------------------------ */
const run = async (days) => (await (await staff(`/staff/notes/run?asOf=${later(days)}`, { method: 'POST' })).json());
const mine = (res) => res.results.filter((x) => x.student.includes(tag) || x.student === NOMAIL);
{
  const none = mine(await run(1));
  ok(!none.length, `one day in, nobody is written to (${none.map((x) => x.student)})`);

  // The run sends at most DAILY_CAP (40) notes a day (worker/outreach.js), and the suites
  // before this one leave many eligible students in the database, so the fixtures may
  // fall past the cap. Run again on the same day until they are reached: each note
  // sent is recorded, so a second run moves on to the rest.
  const first = { results: [] };
  let got = {};
  for (let batch = 0; batch < 20; batch++) {
    const page = await run(22);
    first.results.push(...page.results);
    got = Object.fromEntries(mine(first).map((x) => [x.student, x]));
    if ((got[QUIET] && got[FRESH]) || !page.capped) break;
  }
  ok(got[QUIET] && got[FRESH], 'the fixtures are reached even when other students fill the daily cap');
  ok(got[QUIET]?.kind === 'quiet' && got[QUIET].status === 'sent', 'three weeks quiet: a note', JSON.stringify(got[QUIET]));
  ok(got[QUIET]?.lang === 'es' && /Estimado\/a Quiet/.test(got[QUIET]?.message?.text || '') && !/Dear /.test(got[QUIET]?.message?.text || ''),
    'in the student\'s language only');
  ok(/Hechos: Curso Intensivo, Unidad 2/.test(got[QUIET]?.message?.text || '') && /CTSActsUnit3\.html/.test(got[QUIET]?.message?.text || ''),
    'naming where they stopped, with a link to the next unit', (got[QUIET]?.message?.text || '').slice(0, 400));
  ok(got[FRESH]?.kind === 'not_started' && got[FRESH]?.lang === 'en' && /Dear Fresh/.test(got[FRESH]?.message?.text || '') && !/Estimado\/a Fresh/.test(got[FRESH]?.message?.text || ''),
    'registered and never started: a getting-started note, in English only when the language is not known');
  ok(!got[NOMAIL], 'no email: no note');
  ok(!got[DONE], 'program finished: no note');
  ok(!got[SHOUT] || got[SHOUT].kind === 'not_started', 'the formula-named student is just a student');
  ok(!first.results.some((x) => x.email === 'tester@chapalaseminary.org'), 'the tester placeholder is never written to');
  ok(/stop-notes\/[A-Za-z0-9_-]{16,}/.test(got[QUIET]?.message?.text || ''), 'every note says how to stop them');

  const again = mine(await run(23));
  ok(!again.some((x) => x.student === QUIET || x.student === FRESH), `one note per quiet spell, one getting-started note (${again.map((x) => x.student)})`);

  // progress again, then quiet again: a new spell, a new note
  await sync({ code: quietCode, progress: [{ course: 'acts', unit: 3, completedAt: later(30) }], doneCodes: [] });
  ok(!mine(await run(40)).some((x) => x.student === QUIET), 'back at work: no note');
  ok(mine(await run(52)).some((x) => x.student === QUIET && x.kind === 'quiet'), 'quiet three weeks again: a second note');

  // the student's own "stop" link: a page with a button, and only the button acts
  const stopUrl = (/stop-notes\/([A-Za-z0-9_-]+)/.exec(got[QUIET]?.message?.text || '') || [])[1];
  const view = await fetch(`${BASE}/stop-notes/${stopUrl}`);
  ok(view.status === 200 && /<form method="post">/.test(await view.text()), 'the stop link shows a button');
  let rows = await (await staff('/staff/students.json')).json();
  ok(rows.find((x) => x.name === QUIET)?.notes === 'on', 'opening the link alone stops nothing (mail scanners open links)');
  const done = await fetch(`${BASE}/stop-notes/${stopUrl}`, { method: 'POST' });
  ok(done.status === 200 && /Done/.test(await done.text()), 'pressing the button stops the notes');
  rows = await (await staff('/staff/students.json')).json();
  ok(rows.find((x) => x.name === QUIET)?.notes === 'stopped', 'and the roster shows it');
  await sync({ code: quietCode, progress: [{ course: 'acts', unit: 4, completedAt: later(60) }], doneCodes: [] });
  ok(!mine(await run(90)).some((x) => x.student === QUIET), 'a student who asked not to be written to is not');
  // deleting the record takes the notes and the stop link with it
  const gone = await fetch(`${BASE}/api/student/${quietCode}`, { method: 'DELETE' });
  ok(gone.status === 200, `the student can delete their record (${gone.status})`);
  const after = await fetch(`${BASE}/stop-notes/${stopUrl}`);
  ok(/not recognised/.test(await after.text()), 'and their stop link no longer finds anything');
  rows = await (await staff('/staff/students.json')).json();
  ok(!rows.some((x) => x.name === QUIET), 'and they are off the roster');
  const unknown = await fetch(`${BASE}/stop-notes/not-a-real-token-at-all`, { method: 'POST' });
  ok(/not recognised/.test(await unknown.text()), 'an unknown stop link says so and changes nothing');

  // staff can stop and resume notes for one student; not from another site
  const n = rows.find((x) => x.name === SHOUT).n;
  const cross = await staff(`/staff/students/${n}/notes`, { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/x-www-form-urlencoded' }, body: 'stop=1' });
  ok(cross.status === 403, `a stop posted from another site is refused (${cross.status})`);
  const stop = await staff(`/staff/students/${n}/notes`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'stop=1' });
  ok(stop.status === 303, `staff stop returns to the roster (${stop.status})`);
  rows = await (await staff('/staff/students.json')).json();
  ok(rows.find((x) => x.name === SHOUT)?.notes === 'stopped', 'staff stopped notes for one student');
  await staff(`/staff/students/${n}/notes`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'stop=0' });
  rows = await (await staff('/staff/students.json')).json();
  ok(rows.find((x) => x.name === SHOUT)?.notes === 'on', 'and resumed them');
}

/* ---- the weekly summary and the notes page ------------------------------------ */
{
  const d = await (await staff(`/staff/digest?asOf=${later(28)}`, { method: 'POST' })).json();
  ok(/NOTES SENT TO STUDENTS/.test(d.text) && d.text.includes(FRESH) && /not started after a week/.test(d.text), 'the weekly summary lists the notes sent', d.text.slice(0, 300));
  ok(!d.text.includes('Course Tester') && !d.text.includes(quietCode), 'and never the tester placeholder or a student code');
  const now = await (await staff('/staff/digest', { method: 'POST' })).json();
  ok(/NEW STUDENTS/.test(now.text) && now.text.includes(FRESH), 'it lists the week\'s new students');
  const p = await (await staff('/staff/notes')).text();
  ok(/Estimado\/a/.test(p) && /Dear /.test(p) && /Sending is ON/.test(p), 'the notes page shows both notes in both languages, and whether sending is on');
}

console.log(`${checks} assertions on the student tracker and the notes to students`);
if (!fails.length) console.log('PASS — the roster is for staff only, and students are written to when, and only when, they should be.');
else { console.log(`FAIL — ${fails.length}:`); fails.forEach((f) => console.log('  ' + f)); process.exitCode = 1; }
