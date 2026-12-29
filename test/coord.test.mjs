// Coordinator-led paper study (worker/coord.js), against a real Worker and D1.
//
//   API_BASE=http://127.0.0.1:8798 STATE=.wrangler-local CONFIG=test/wrangler.local.jsonc \
//     node test/coord.test.mjs
//
// Staff make a group; its coordinator signs in at /coord (a second Access
// application, test audience cts-coord-test-aud), enrolls a learner with no
// email, prints an exam and types in answer sheets. A sheet is graded by the
// same code as an online attempt: a pass is credit on the learner's record,
// a failure locks the unit, and nothing the coordinator sees gives the key away.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFileSync } from './lib/d1-exec.mjs';

const BASE = process.env.API_BASE || 'http://127.0.0.1:8798';
const STATE = process.env.STATE || '.wrangler-local';
const CONFIG = process.env.CONFIG || 'test/wrangler.local.jsonc';
let checks = 0;
const fails = [];
const ok = (c, label, detail) => { checks++; if (!c) fails.push(label + (detail ? `\n        ${String(detail).slice(0, 400)}` : '')); };

function db(command) {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'chapala-students', '--local', '--persist-to', STATE, '--config', CONFIG, '--json', '--command', command],
    { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).toString();
  return JSON.parse(out.slice(out.indexOf('['))).map((r) => r.results);
}

/* ---- signing in: the suite's own key stands in for Cloudflare Access ------------------ */
const { key: TEST_JWK } = JSON.parse(fs.readFileSync(new URL('./fixtures/access-test-key.json', import.meta.url), 'utf8'));
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
function token(email, aud) {
  const head = b64({ alg: 'RS256', kid: 'cts-test-1', typ: 'JWT' });
  const body = b64({ aud: [aud], iss: 'https://cts-test.cloudflareaccess.com', exp: Math.floor(Date.now() / 1000 + 600),
    iat: Math.floor(Date.now() / 1000), email, sub: 'x' });
  const key = crypto.createPrivateKey({ key: TEST_JWK, format: 'jwk' });
  return `${head}.${body}.${crypto.sign('sha256', Buffer.from(`${head}.${body}`), key).toString('base64url')}`;
}
const tag = Math.random().toString(36).slice(2, 7);
const COORD = `coord-${tag}@example.test`, COORD2 = `coord2-${tag}@example.test`;
const asStaff = { 'cf-access-jwt-assertion': token('staff@example.test', 'cts-test-aud') };
const asCoord = (email = COORD) => ({ 'cf-access-jwt-assertion': token(email, 'cts-coord-test-aud') });
const form = (o) => ({ method: 'POST', body: new URLSearchParams(o).toString(), redirect: 'manual',
  headers: { 'content-type': 'application/x-www-form-urlencoded' } });
/* A wrangler command (db() above) takes seconds and can restart the local server,
   closing the connection this process would reuse: a fresh connection per request,
   and another try when the request never reached the Worker (test/grading-api.test.mjs). */
async function go(path, init = {}, who = {}) {
  for (let tries = 0; ; tries++) {
    try { return await fetch(BASE + path, { ...init, redirect: 'manual', headers: { connection: 'close', ...(init.headers || {}), ...who } }); }
    catch (e) { if (tries >= 3) throw e; await new Promise((r) => setTimeout(r, 400 * (tries + 1))); }
  }
}

/* ---- who may open /coord ------------------------------------------------------------------ */
ok((await go('/coord')).status === 403, 'no sign-in: /coord is refused');
ok((await go('/coord', {}, asStaff)).status === 403, 'a staff sign-in does not open /coord (different Access application)');
ok((await go('/staff/students', {}, asCoord())).status === 403, 'a coordinator sign-in does not open the staff pages');
const nogroup = await go('/coord', {}, asCoord());
ok(nogroup.status === 403 && /not the coordinator/.test(await nogroup.text()), 'signed in but no group yet: refused, saying so');

/* ---- staff make the groups ---------------------------------------------------------------- */
const made = await go('/staff/groups', form({ name: `Kenya pilot ${tag}`, country: 'KE', coordinator_email: COORD.toUpperCase(), course: 'ots' }), asStaff);
ok(made.status === 303, 'staff create a group', made.status);
ok((await go('/staff/groups', form({ name: 'again', country: 'KE', coordinator_email: COORD, course: 'ots' }), asStaff)).status === 409,
  'one group per coordinator email (stored lower-case)');
ok((await go('/staff/groups', form({ name: 'bad', coordinator_email: 'not-an-email', course: 'ots' }), asStaff)).status === 400,
  'a group needs a real coordinator email');
ok((await go('/staff/groups', form({ name: `Liberia pilot ${tag}`, country: 'Liberia', coordinator_email: COORD2, course: 'ots' }), asStaff)).status === 303,
  'a second group, a second coordinator');
ok((await go('/staff/groups', form({ name: 'x', coordinator_email: 'x@example.test' }), asCoord())).status === 403,
  'a coordinator cannot make groups');

const home = await go('/coord', {}, asCoord());
const homeText = await home.text();
ok(home.status === 200 && homeText.includes(`Kenya pilot ${tag}`) && homeText.includes('Old Testament Survey'),
  'the coordinator sees their own group and its course', homeText.slice(0, 300));
ok(!homeText.includes(`Liberia pilot ${tag}`), 'and not the other group');

/* ---- enrolling a learner with no email ---------------------------------------------------- */
const NAME = `Paper Learner ${tag}`;
const enr = await go('/coord/enroll', form({ name: NAME, lang: 'en' }), asCoord());
const enrText = await enr.text();
const code = (/CTS-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}/.exec(enrText) || [])[0];
ok(enr.status === 201 && code, 'enrolling shows the new student code once', enrText.slice(0, 300));
const [stu] = db(`SELECT email, track, country, lang, heard FROM students WHERE id = '${code}'`)[0];
ok(stu && stu.email === null && stu.track === 'cert' && stu.country === 'KE' && stu.lang === 'en',
  'an ordinary student record: no email, Certificate track, the group\'s country', JSON.stringify(stu));
const memberId = Number((/\/coord\/members\/(\d+)\/sheet/.exec(enrText) || [])[1]);
ok(memberId > 0, 'the page links to the learner by member number, not code');
ok(!/\/coord\/[^"]*CTS-/.test(enrText), 'no link carries a student code');
ok((await go('/coord/enroll', form({ name: '   ', lang: 'en' }), asCoord())).status === 400, 'a name is required');

const shown = await (await go(`/coord/members/${memberId}/code`, {}, asCoord())).text();
ok(shown.includes(code), 'the coordinator can see a member\'s code again');
ok((await go(`/coord/members/${memberId}/code`, {}, asCoord(COORD2))).status === 404, 'another group\'s coordinator cannot');
ok((await go(`/coord/members/${memberId}/sheet`, form({ unit: '1', letters: 'A'.repeat(20) }), asCoord(COORD2))).status === 404,
  'nor enter a sheet for them');

/* ---- the printed exam --------------------------------------------------------------------- */
const unit1 = JSON.parse(fs.readFileSync('src/content/units/CTS/1.json', 'utf8'));
const unit2 = JSON.parse(fs.readFileSync('src/content/units/CTS/2.json', 'utf8'));
const L = 'ABCD';
const ex = await go('/coord/exam/1', {}, asCoord());
const exText = await ex.text();
const strip = (s) => String(s).replace(/<[^>]*>/g, '');
// The pages escape what they print (& < > " '); compare against the text a reader sees.
const unesc = (s) => String(s).replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
ok(ex.status === 200 && (exText.match(/<li style="margin-bottom:12px">/g) || []).length === unit1.mc.length,
  'the exam prints every multiple-choice question of the unit', exText.slice(0, 200));
ok(exText.indexOf(strip(unit1.mc[0].options.en[0]).slice(0, 30)) > -1 && exText.indexOf(strip(unit1.mc[1].stem.en).slice(0, 30)) > exText.indexOf(strip(unit1.mc[0].stem.en).slice(0, 30)),
  'in bank order, choices in stored order');
ok(!unit1.mc.some((q) => q.why && q.why.en && exText.includes(strip(q.why.en).slice(0, 40))), 'with no explanation (they name the answer)');
const exFr = unesc(await (await go('/coord/exam/1?lang=fr', {}, asCoord())).text());
ok(exFr.includes(strip(unit1.mc[0].stem.fr).slice(0, 25)), 'and in French when asked');
const exPt = unesc(await (await go('/coord/exam/1?lang=pt', {}, asCoord())).text());
ok(exPt.includes(strip(unit1.mc[0].stem.pt).slice(0, 25)) && exPt.includes(strip(unit1.mc[0].options.pt[0]).slice(0, 25)) && exPt.includes('Folha de respostas') && !exPt.includes('Answer sheet'),
  'and in Portuguese, with the words around it in Portuguese');
ok((/exam-version">([0-9A-Z]+)</.exec(exPt) || [])[1] === (/exam-version">([0-9A-Z]+)</.exec(exText) || [])[1], 'every language prints the same exam version');
ok(exText.includes('completed this exam as their own work'), 'the printout carries the statement the coordinator signs');

/* ---- answer sheets ------------------------------------------------------------------------ */
const allRight = unit1.mc.map((q) => L[q.answer]).join('');
// The exam version printed at the top of each unit's exam (worker/coord.js examVersion).
const versionOf = async (unit) => (/class="exam-version">([0-9A-Z]+)</.exec(await (await go(`/coord/exam/${unit}`, {}, asCoord())).text()) || [])[1];
const sheet = async (unit, letters, extra = {}, version, fields = {}) => go(`/coord/members/${memberId}/sheet`,
  { ...form({ unit: String(unit), letters, version: version ?? await versionOf(unit), own_work: 'yes', ...fields }), headers: { 'content-type': 'application/x-www-form-urlencoded', ...extra } }, asCoord());
const attemptsFor = (unit) => db(`SELECT COUNT(*) AS n FROM attempts WHERE student_id = '${code}' AND scope = 'u:CTS/${unit}'`)[0][0].n;

const v1 = await versionOf(1);
ok(/^[0-9A-Z]{6}$/.test(v1 || '') && exText.includes(`exam version ${v1}`), 'the printed exam and its answer sheet carry the exam version', v1);
ok(!/name="letters"[^>]*pattern=/.test(await (await go(`/coord/members/${memberId}/sheet`, {}, asCoord())).text()),
  'the letters box has no browser pattern (one that refused X or broke in newer browsers; the server checks)');
const noVersion = unesc(await (await sheet(1, allRight, {}, '')).text());
ok(/Enter the exam version/.test(noVersion), 'a sheet without the exam version is refused');

// ChatGPT's review of #148: a paper printed before a key changed must not be graded
// against the new key. Print, change one key, enter the old paper: refused, nothing written.
const [k0] = db("SELECT data_json FROM grading_keys WHERE qid = 'u:CTS/1/mc/0'")[0];
const changed = JSON.parse(k0.data_json); changed.answer = (changed.answer + 1) % changed.options.en.length;
db(`UPDATE grading_keys SET data_json = '${JSON.stringify(changed).replace(/'/g, "''")}' WHERE qid = 'u:CTS/1/mc/0'`);
const v1b = await versionOf(1);
ok(v1b && v1b !== v1, 'changing an answer key changes the exam version', `${v1} -> ${v1b}`);
const stale = unesc(await (await sheet(1, allRight, {}, v1)).text());
ok(/printed from exam version .* is now version .* Nothing was recorded, and the unit is not locked/.test(stale),
  'a sheet from the old printout is refused, saying to print the current exam', stale.slice(0, 300));
ok(attemptsFor(1) === 0, 'and no attempt was made from it (no failure, no lock)');
db(`UPDATE grading_keys SET data_json = '${k0.data_json.replace(/'/g, "''")}' WHERE qid = 'u:CTS/1/mc/0'`);
ok((await versionOf(1)) === v1, 'the key restored, the version is the printed one again');
// Only a choice's wording changes (answer and order the same): still a different exam.
const reworded = JSON.parse(k0.data_json); reworded.options.en[0] = reworded.options.en[0] + ' (revised)';
db(`UPDATE grading_keys SET data_json = '${JSON.stringify(reworded).replace(/'/g, "''")}' WHERE qid = 'u:CTS/1/mc/0'`);
ok((await versionOf(1)) !== v1, 'rewording one choice changes the exam version');
const staleWording = unesc(await (await sheet(1, allRight, {}, v1)).text());
ok(/Nothing was recorded, and the unit is not locked/.test(staleWording) && attemptsFor(1) === 0, 'and the old printout is refused with nothing written');
db(`UPDATE grading_keys SET data_json = '${k0.data_json.replace(/'/g, "''")}' WHERE qid = 'u:CTS/1/mc/0'`);
ok((await versionOf(1)) === v1, 'restored again, the printed version matches');
const noOwn = unesc(await (await sheet(1, allRight, {}, v1, { own_work: '' })).text());
ok(/completed this exam as their own work/.test(noOwn) && attemptsFor(1) === 0,
  'a sheet without the own-work statement is refused and nothing is written', noOwn.slice(0, 240));

const shadowTry = await sheet(1, allRight, { 'x-test-grading-mode': 'shadow' });
ok(/open when the site grades exams on the server/.test(await shadowTry.text()), 'before the site grades on the server, sheets are refused');

const short = await (await sheet(1, allRight.slice(0, 19))).text();
ok(/has 19 letters; this unit has 20/.test(short), 'a sheet with the wrong number of letters is refused');
const badLetter = unesc(await (await sheet(1, 'E' + allRight.slice(1))).text());
ok(/Question 1: "E" is not one of its choices/.test(badLetter), 'a letter that is not a choice is refused');

const pass = await (await sheet(1, allRight.split('').join(' '))).text();
ok(/Passed: 20 of 20 right/.test(pass), 'a correct sheet passes (spaces ignored)', pass.slice(0, 300));
ok(!/[Rr]ight answer|correct answer|answer was/.test(pass), 'the result names no right answer');
const [up] = db(`SELECT unit, source FROM unit_progress WHERE student_id = '${code}' AND course = 'ots'`)[0];
ok(up && up.unit === 1 && up.source === 'server', 'the pass is on the learner\'s record, written by the server', JSON.stringify(up));
const [att] = db(`SELECT a.status, a.mc_right, a.mc_total, a.track, p.entered_by, p.letters, p.attestation FROM attempts a JOIN paper_sheets p ON p.attempt_id = a.id WHERE a.student_id = '${code}' AND a.scope = 'u:CTS/1'`)[0];
ok(att && att.status === 'passed' && att.mc_right === 20 && att.mc_total === 20 && att.track === 'cert' && att.entered_by === COORD && att.letters === allRight && /own work/.test(att.attestation || ''),
  'an ordinary attempt, with who entered it, the letters, and the own-work statement', JSON.stringify(att));
ok(/already passed/.test(await (await sheet(1, allRight)).text()), 'a passed unit takes no second sheet');

// 17 of 20: below the 18 needed on the Certificate track.
const wrong = (q) => L[(q.answer + 1) % q.options.en.length];
const seventeen = unit2.mc.map((q, i) => (i < 3 ? wrong(q) : L[q.answer])).join('');
const fail = await (await sheet(2, seventeen)).text();
ok(/Not passed: 17 of 20 right \(18 needed\)/.test(fail), 'a sheet below 18 of 20 does not pass', fail.slice(0, 300));
ok(!/Question \d+/.test(fail), 'and does not say which questions were wrong');
ok(db(`SELECT COUNT(*) AS n FROM unit_progress WHERE student_id = '${code}' AND course = 'ots' AND unit = 2`)[0][0].n === 0, 'no credit for it');
const locked = await (await sheet(2, unit2.mc.map((q) => L[q.answer]).join(''))).text();
ok(/locked after a sheet that did not pass/.test(locked), 'the unit is locked after a failed sheet, as online');

const blank = unit2.mc.map(() => 'X').join('');
ok(/locked/.test(await (await sheet(2, blank)).text()), 'still locked for a blank sheet too');

// Blank answers (X) before any lock: wrong, nothing more. Two blanks and 18 right still pass.
const unit3 = JSON.parse(fs.readFileSync('src/content/units/CTS/3.json', 'utf8'));
const twoBlank = unit3.mc.map((q, i) => (i < 2 ? 'x' : L[q.answer])).join('');
const blanks = await (await sheet(3, twoBlank)).text();
ok(/Passed: 18 of 20 right/.test(blanks), 'a sheet with two blanks (x) and 18 right passes', blanks.slice(0, 300));
const [g3] = db(`SELECT SUM(verdict = 'wrong') AS wrong, SUM(answer_text = '') AS blank FROM answer_grades g JOIN paper_sheets p ON p.attempt_id = g.attempt_id WHERE p.student_id = '${code}' AND p.scope = 'u:CTS/3'`)[0];
ok(g3 && g3.wrong === 2 && g3.blank === 2, 'the blanks are recorded as blank, wrong answers', JSON.stringify(g3));

/* ---- what staff see ----------------------------------------------------------------------- */
const sg = await (await go('/staff/groups', {}, asStaff)).text();
const row = sg.split('<tr>').find((r) => r.includes(`Kenya pilot ${tag}`)) || '';
ok(/<td>1<\/td><td>3<\/td>/.test(row), 'the staff page counts the group\'s learners and sheets', row);
ok(sg.includes(NAME) && /20 of 20/.test(sg) && sg.includes('confirmed') && sg.includes(COORD),
  'staff see the score, the learner, and who entered the sheet');
ok(!sg.includes(code) && !sg.includes(allRight), 'the staff page shows no student code and not the answer letters');
const beforeStaff = await (await go('/coord', {}, asCoord())).text();
ok(beforeStaff.includes(NAME) && /2 of 13 passed/.test(beforeStaff), 'the coordinator\'s page shows the units passed');

const unit4 = JSON.parse(fs.readFileSync('src/content/units/CTS/4.json', 'utf8'));
const staffPass = await go('/staff/groups/sheet', form({
  member: String(memberId), unit: '4', letters: unit4.mc.map((q) => L[q.answer]).join(''),
  version: await versionOf(4), own_work: 'yes',
}), asStaff);
const staffText = await staffPass.text();
ok(staffPass.status === 200 && /Passed: 20 of 20 right/.test(staffText), 'staff enter a sheet under the same rules', staffText.slice(0, 240));
const [staffAtt] = db(`SELECT a.mc_right, p.entered_by, p.attestation FROM attempts a JOIN paper_sheets p ON p.attempt_id = a.id WHERE a.student_id = '${code}' AND a.scope = 'u:CTS/4'`)[0];
ok(staffAtt && staffAtt.mc_right === 20 && staffAtt.entered_by === 'staff@example.test' && /own work/.test(staffAtt.attestation || ''),
  'that entry records the score, the staff member, and the statement', JSON.stringify(staffAtt));
ok((await go('/staff/groups/sheet', form({ member: String(memberId), unit: '5', letters: 'AAAA', version: 'AAAAAA', own_work: 'yes' }), asCoord())).status === 403,
  'a coordinator cannot enter a sheet through the staff page');
const after = await (await go('/coord', {}, asCoord())).text();
ok(after.includes(NAME) && /3 of 13 passed/.test(after), 'the staff entry is a pass on the learner\'s record, and the coordinator sees it');

// Learners who registered on the website themselves (Haiti, 20 Oct 2026) are
// added by their code. A non-Certificate learner can be in a group, but their
// paper sheets are refused: multiple choice alone cannot pass a master's unit.
const reg = async (track) => (await (await fetch(`${BASE}/api/register`, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' },
  body: JSON.stringify({ name: `Online ${track} ${tag}`, email: `online-${track}-${tag}@example.test`, track, lang: 'fr' }) })).json()).code;
const certCode = await reg('cert'), mdivCode = await reg('mdiv');
ok(/^CTS-/.test(certCode || '') && /^CTS-/.test(mdivCode || ''), 'two learners registered online', `${certCode} ${mdivCode}`);
const typed = certCode.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o');
const added = await go('/coord/add', form({ code: typed }), asCoord());
ok(added.status === 201 && unesc(await added.text()).includes(`Online cert ${tag}`), 'a registered learner is added by code, as typed loosely', added.status);
ok(db(`SELECT COUNT(*) AS n FROM study_group_members WHERE student_id = '${certCode}'`)[0][0].n === 1, 'the member row is written');
ok((await go('/coord/add', form({ code: certCode }), asCoord())).status === 409, 'adding the same learner again is refused');
ok((await go('/coord/add', form({ code: certCode }), asCoord(COORD2))).status === 409, 'a learner in one group cannot be added to another');
ok((await go('/coord/add', form({ code: 'CTS-0000-0000-0000' }), asCoord())).status === 404, 'an unknown code is refused');
ok((await go('/coord/add', form({ code: 'hello' }), asCoord())).status === 400, 'something that is not a code is refused');
const addedM = await go('/coord/add', form({ code: mdivCode }), asCoord());
ok(addedM.status === 201 && /not on the Certificate track/.test(unesc(await addedM.text())), 'adding a master\'s learner warns that paper sheets do not count for them');
const mId = db(`SELECT id FROM study_group_members WHERE student_id = '${mdivCode}'`)[0][0].id;
const mSheet = await go(`/coord/members/${mId}/sheet`, form({ unit: '5', letters: 'A'.repeat(20), version: await versionOf(5), own_work: 'yes' }), asCoord());
ok(/not on the Certificate track/.test(unesc(await mSheet.text())), 'a master\'s learner\'s paper sheet is refused', mSheet.status);
ok(db(`SELECT COUNT(*) AS n FROM attempts WHERE student_id = '${mdivCode}'`)[0][0].n === 0, 'and no attempt is made for them');
const home2 = unesc(await (await go('/coord', {}, asCoord())).text());
ok(home2.includes('Add a learner who has already registered') && home2.includes(`Online cert ${tag}`), 'the home page has the add form and lists the added learner');

/* ---- a certificate for a learner with no email (worker/group-certificates.js) --------------- */
const issue = (id, who = asStaff) => go('/staff/groups/certificate', form({ member: String(id) }), who);
const certsOf = (c) => db(`SELECT verify_code, student_name, level, course, title FROM certificates WHERE student_id = '${c}'`)[0];
const certPage = (id, who = asCoord()) => go(`/coord/members/${id}/certificate`, {}, who);
const early = await issue(memberId);
ok(early.status === 409 && /units not recorded as passed: 2, 5/.test(await early.text()) && certsOf(code).length === 0, 'an unfinished course gets no certificate, and the units missing are named');
const finishedRow = (html) => unesc(html).split('<tr>').map((r) => r.split('</tr>')[0]).find((r) => r.includes(NAME) && r.includes('/staff/groups/certificate'));
ok(!finishedRow(await (await go('/staff/groups', {}, asStaff)).text()), 'nor is the learner listed as finished');
ok((await certPage(memberId)).status === 404, 'and there is nothing for the coordinator to print');
db(`UPDATE attempts SET locked_until = NULL WHERE student_id = '${code}'`);
db(`UPDATE students SET lang = 'pt' WHERE id = '${code}'`);
let last = '';
for (const n of [2, 5, 6, 7, 8, 9, 10, 11, 12, 13]) {
  const u = JSON.parse(fs.readFileSync(`src/content/units/CTS/${n}.json`, 'utf8'));
  last = await (await sheet(n, u.mc.map((q) => L[q.answer]).join(''))).text();
  if (n === 12) ok((await issue(memberId)).status === 409, 'twelve of thirteen units is still not enough');
}
ok(/has now completed/.test(last), 'the last sheet completes the course', last.slice(0, 300));
const ready = await (await go('/staff/groups', {}, asStaff)).text();
ok(/Issue the certificate/.test(finishedRow(ready) || '') && !ready.includes(code), 'staff now see the learner as finished, with no student code shown');
ok((await issue(memberId, asCoord())).status === 403 && certsOf(code).length === 0, 'a coordinator cannot issue it');
ok((await go('/staff/groups/certificate', { ...form({ member: String(memberId) }), headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://elsewhere.example' } }, asStaff)).status === 403, 'nor can another website through a staff member\'s browser');
const given = await issue(memberId);
const givenText = unesc(await given.text());
const [cert] = certsOf(code);
ok(given.status === 200 && cert && cert.student_name === NAME && cert.level === 'course' && cert.course === 'ots' && /Certificate of Ministry$/.test(cert.title),
  'staff issue it: on the register, in the learner\'s own name, at the Certificate level', JSON.stringify(cert) + givenText);
if (!cert) { console.error(fails.join('\n')); process.exit(1); }
ok(givenText.includes(cert.verify_code) && givenText.includes(`${COORD} has been told`), 'and the group\'s coordinator is told', givenText.slice(-300));
ok(db(`SELECT COUNT(*) AS n FROM students WHERE id = '${code}' AND email IS NULL AND email_verified_at IS NULL`)[0][0].n === 1, 'the learner still has no email: none is made up');
await issue(memberId);
ok(certsOf(code).length === 1 && certsOf(code)[0].verify_code === cert.verify_code, 'pressing the button again keeps the same certificate and code');
const printed = await certPage(memberId);
const printedText = unesc(await printed.text());
ok(printed.status === 200 && printedText.includes(NAME) && printedText.includes(cert.verify_code) && printedText.includes('Panorama do Antigo Testamento') && printedText.includes('Certificado de Conclusão'),
  'the coordinator prints it, in Portuguese for a Portuguese learner');
ok((printedText.match(/data:image\/png/g) || []).length === 2 && !printedText.includes(code), 'with both signatures and no student code');
ok((await certPage(memberId, asCoord(COORD2))).status === 404, 'another group\'s coordinator cannot open it');
ok((await (await go('/coord', {}, asCoord())).text()).includes(`/coord/members/${memberId}/certificate`), 'the group page links to it');
const checked = unesc(await (await go(`/pt/verify/${cert.verify_code}`)).text());
ok(checked.includes(NAME) && checked.includes('Certificado verificado'), 'the public verification page confirms it');
db(`UPDATE students SET email = 'own-${tag}@example.test', email_verified_at = '2026-12-25T00:00:00.000Z' WHERE id = '${code}'`);
ok((await issue(memberId)).status === 409 && (await certPage(memberId)).status === 404, 'a learner with a confirmed email claims their own; the coordinator no longer sees it');
db(`UPDATE students SET email = NULL, email_verified_at = NULL WHERE id = '${code}'`);
db(`UPDATE certificates SET revoked_at = '2026-12-25T00:00:00.000Z' WHERE student_id = '${code}'`);
ok((await certPage(memberId)).status === 404, 'a revoked certificate cannot be printed');

for (const c of [code, certCode, mdivCode]) if (c) await fetch(`${BASE}/api/student/${c}`, { method: 'DELETE', headers: { connection: 'close' } });

if (fails.length) { console.error(`coordinator pages: ${fails.length} of ${checks} checks failed`); for (const f of fails) console.error('  ✗ ' + f); process.exit(1); }
console.log(`coordinator pages: ${checks} checks passed`);
