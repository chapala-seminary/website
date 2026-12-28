/* Coordinator-led paper study: /coord (and /staff/groups for setting it up).
 *
 * Wayne Cook, 20 Oct 2026 (docs/offline-coordinator.md). Where a learner can
 * have an email, they register on the site as usual. Where they cannot, one
 * coordinator enrolls many learners. Each learner has their own code. The
 * coordinator's address stays on the group, not on every learner. Paper
 * sheets are letters, graded by the server before any credit. The record
 * keeps the score, the date, who entered it, and the coordinator's statement
 * that the learner did the work. Staff see that record and can enter a sheet
 * the same way. There is no cap on how many learners a group may have.
 *
 *   GET  /coord                          the group: enroll, members, units passed
 *   POST /coord/enroll                   a new learner (name, language)
 *   POST /coord/add                      a learner who already registered, by their student code
 *   GET  /coord/members/<id>/code        that member's student code, again
 *   GET  /coord/exam/<unit>?lang=xx      the printable exam for a unit, no answers
 *   GET  /coord/members/<id>/sheet       the form for one answer sheet
 *   POST /coord/members/<id>/sheet       grade it: unit + the letters, in order
 *   GET/POST /coord/members/<id>/score   the score of a paper version A-K, graded by the coordinator (offline-papers.js)
 *   GET  /coord/members/<id>/certificate that member's certificate, to print, once staff have issued it
 *
 *   GET  /staff/groups                   staff: groups, paper results, forms
 *   POST /staff/groups                   staff: create a group (name, country, coordinator email)
 *   POST /staff/groups/sheet             staff: enter one paper sheet, same rules as /coord
 *   POST /staff/groups/score             staff: enter a paper version A-K score, same rules as /coord
 *   POST /staff/groups/certificate       staff: issue a finished learner's certificate, for the coordinator to print
 *
 * WHO CAN SEE IT. A second Cloudflare Access application on /coord/*, whose
 * policy names the coordinators' emails. Its audience tag is COORD_ACCESS_AUD,
 * so a coordinator's sign-in opens /coord and nothing else, and the staff
 * pages never accept it (worker/staff.js accessUser). The Worker loads only the
 * group whose coordinator_email is the signed-in address. Not configured
 * (COORD_ACCESS_AUD unset), no page.
 *
 * WHAT A COORDINATOR CANNOT DO. See another group; see an email; mark a unit
 * passed; see an answer key, which item was wrong, or the right option;
 * change a sheet after it is entered; issue a certificate (staff do, and the
 * coordinator prints it: worker/group-certificates.js).
 *
 * GRADING. A sheet becomes an ordinary attempt for that student and is
 * settled by the same code as an online attempt (worker/grading/attempts.js
 * settle): the same keys, the same 18-of-20 rule on the Certificate track, the
 * same lock after a failure, the same credit. The questions are taken in bank
 * order and the options in stored order -- exactly as /coord/exam prints them,
 * which is why the sitting must use that printout. Each printout carries an
 * exam version; a sheet whose version is not the current one is refused
 * before anything is recorded. Only when the site grades
 * on the server (GRADING_MODE live): before that, sheets are refused.
 */
import catalog from './catalog.json';
import { accessUser } from './staff.js';
import { loadScope, loadKeys, loadStudent, trackOf, nowIso, settle } from './grading/attempts.js';
import { isLive } from './grading/mode.js';
import { canonicalCountry } from '../src/lib/countries.mjs';
import { OWN_WORK, LETTERS, LANGS, EXAM_WORDS, ALPHABET, esc, title, examVersion, examBody } from './exam-paper.js';
import { hasPapers, enterScore, recentScores, scoreFields, NEEDED } from './offline-papers.js';
import { groupCertificate, issueGroupCertificate, certificatePage } from './group-certificates.js';

export { OWN_WORK };

const NOSTORE = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' };
const STYLE = `body{font-family:system-ui,sans-serif;margin:0;padding:16px;max-width:900px;background:#faf8f9;color:#2b1d27;line-height:1.45}
h1{font-size:1.4rem;margin:.2rem 0 1rem}h2{font-size:1.1rem;margin:1.6rem 0 .5rem}
table{border-collapse:collapse;width:100%;font-size:.95rem}td,th{border-bottom:1px solid #e3dbe0;padding:6px 4px;text-align:left;vertical-align:top}
input,select,button{font-size:1rem;padding:6px 8px}button{background:#6b1f3a;color:#fff;border:0;border-radius:4px;cursor:pointer}
.note{background:#fff;border-left:4px solid #6b1f3a;padding:10px 12px;margin:12px 0}.code{font:700 1.4rem ui-monospace,monospace;letter-spacing:.06em}
.ok{color:#1d6b35;font-weight:600}.no{color:#8a1f1f;font-weight:600}.u{display:inline-block;min-width:1.6em;text-align:center}
@media print{.noprint{display:none}body{background:#fff}}`;
const page = (title, body, status = 200) => new Response(
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${STYLE}</style><body>${body}</body></html>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', ...NOSTORE } });
const back = '<p class="noprint"><a href="/coord">Back to the group</a></p>';

const part = () => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => ALPHABET[b % 32]).join('');
const studentCode = () => `CTS-${part()}-${part()}-${part()}`;

const cleanVersion = (v) => String(v || '').toUpperCase().replace(/[^0-9A-Z]/g, '');

function courseOf(group) {
  const c = catalog.courses[group.course];
  return c ? { slug: group.course, ...c } : null;
}
/* ---- the coordinator's pages ---------------------------------------------------- */

export async function handleCoord(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/coord';
  if (!env.ACCESS_TEAM || !env.COORD_ACCESS_AUD)
    return page('Not set up', '<p>The coordinator pages are not set up on this site yet.</p>', 503);
  const user = await accessUser(request, env, env.COORD_ACCESS_AUD);
  if (!user) return page('Sign in', '<p>Sign in through Cloudflare Access to see this page.</p>', 403);
  if (!env.DB) return page('Not set up', '<p>Student records are not configured.</p>', 503);
  const email = String(user).trim().toLowerCase();
  const group = await env.DB.prepare('SELECT * FROM study_groups WHERE coordinator_email = ? AND closed_at IS NULL').bind(email).first();
  if (!group) return page('No group', `<p>${esc(email)} is not the coordinator of a study group. Please write to the seminary.</p>`, 403);
  const course = courseOf(group);
  if (!course) return page('Not set up', '<p>This group\'s course is not on the site.</p>', 503);
  const method = request.method.toUpperCase();
  if (method === 'POST') {
    const from = request.headers.get('origin');
    if (from && from !== url.origin) return page('Refused', '<p>Refused: the request did not come from this site.</p>', 403);
  }

  let m;
  if (method === 'GET' && path === '/coord') return home(env, group, course, email);
  if (method === 'POST' && path === '/coord/enroll') return enroll(request, env, group, course, email);
  if (method === 'POST' && path === '/coord/add') return addExisting(request, env, group, email);
  if (method === 'GET' && (m = /^\/coord\/members\/(\d+)\/code$/.exec(path))) return showCode(env, group, +m[1]);
  if (method === 'GET' && (m = /^\/coord\/members\/(\d+)\/certificate$/.exec(path))) return showCertificate(env, group, course, +m[1], url.origin);
  if (method === 'GET' && (m = /^\/coord\/exam\/(\d{1,3})$/.exec(path))) return exam(env, course, +m[1], url.searchParams.get('lang'));
  if ((m = /^\/coord\/members\/(\d+)\/sheet$/.exec(path))) {
    if (method === 'GET') return sheetForm(env, group, course, +m[1], url.searchParams.get('unit'));
    if (method === 'POST') return sheetEntry(request, env, group, course, +m[1], email);
  }
  if ((m = /^\/coord\/members\/(\d+)\/score$/.exec(path))) {
    if (method === 'GET') return scoreForm(env, group, course, +m[1], url.searchParams.get('unit'));
    if (method === 'POST') return scoreEntry(request, env, group, course, +m[1], email);
  }
  return page('Not found', '<p>No such page.</p>' + back, 404);
}

async function memberOf(env, group, id) {
  return await env.DB.prepare(
    `SELECT m.id, m.student_id, s.name, s.lang, s.track FROM study_group_members m JOIN students s ON s.id = m.student_id
     WHERE m.id = ? AND m.group_id = ?`).bind(id, group.id).first();
}

/* Issued by staff, for a learner of this group with no confirmed email. */
async function showCertificate(env, group, course, id, origin) {
  const mb = await memberOf(env, group, id);
  const cert = mb && await groupCertificate(env, course, mb.student_id);
  if (!cert || cert.email_verified_at) return page('Not found', '<p>There is no certificate to print for this learner.</p>' + back, 404);
  return new Response(await certificatePage(env, { course, cert, origin }), { headers: { 'content-type': 'text/html; charset=utf-8', ...NOSTORE } });
}

async function home(env, group, course, email) {
  const members = (await env.DB.prepare(
    `SELECT m.id, m.student_id, s.name, s.lang FROM study_group_members m JOIN students s ON s.id = m.student_id
     WHERE m.group_id = ? ORDER BY s.name COLLATE NOCASE`).bind(group.id).all()).results ?? [];
  const passed = new Map();
  if (members.length) {
    const rows = (await env.DB.prepare(
      `SELECT u.student_id, u.unit, u.completed_at FROM unit_progress u JOIN study_group_members m ON m.student_id = u.student_id
       WHERE m.group_id = ? AND u.course = ?`).bind(group.id, course.slug).all()).results ?? [];
    for (const r of rows) {
      if (!passed.has(r.student_id)) passed.set(r.student_id, { units: new Set(), last: '' });
      const p = passed.get(r.student_id);
      p.units.add(r.unit);
      if (r.completed_at > p.last) p.last = r.completed_at;
    }
  }
  const issued = new Set(((await env.DB.prepare(
    `SELECT c.student_id FROM certificates c JOIN study_group_members m ON m.student_id = c.student_id JOIN students s ON s.id = c.student_id
     WHERE m.group_id = ? AND c.level = 'course' AND c.course = ? AND c.revoked_at IS NULL AND s.email_verified_at IS NULL`)
    .bind(group.id, course.slug).all()).results ?? []).map((r) => r.student_id));
  const units = course.units || [];
  const rows = members.map((mb) => {
    const p = passed.get(mb.student_id) || { units: new Set(), last: '' };
    const marks = units.map((u) => `<span class="u ${p.units.has(u) ? 'ok' : ''}" title="Unit ${u}">${p.units.has(u) ? '✓' : u}</span>`).join('');
    return `<tr><td>${esc(mb.name)}<br><small>${esc(LANGS[mb.lang] || 'English')}</small></td>
      <td>${marks}<br><small>${p.units.size} of ${units.length} passed${p.last ? ' · last ' + esc(p.last.slice(0, 10)) : ''}</small></td>
      <td><a href="/coord/members/${mb.id}/sheet">Enter a sheet</a><br>${hasPapers(course.slug) ? `<a href="/coord/members/${mb.id}/score">Enter a score (versions A–K)</a><br>` : ''}<a href="/coord/members/${mb.id}/code">Student code</a>${issued.has(mb.student_id) ? `<br><a href="/coord/members/${mb.id}/certificate">Print the certificate</a>` : ''}</td></tr>`;
  }).join('');
  const examLinks = units.map((u) => `<a href="/coord/exam/${u}">Unit ${u}</a>`).join(' · ');
  return page(group.name, `<h1>${esc(group.name)}</h1>
<p>Course: <b>${esc(title(course))}</b> · Certificate track · Signed in as ${esc(email)}</p>
<div class="note">Each learner needs their own record. Write each new code in your book and on the learner's paper,
and keep it private. A learner who passes a unit here has passed it on the seminary's own record.
There is no limit on how many learners this group may enroll.</div>
<h2>Learners (${members.length})</h2>
${members.length ? `<table><tr><th>Name</th><th>Units passed</th><th></th></tr>${rows}</table>` : '<p>No learners yet.</p>'}
<h2>Enroll a learner</h2>
<form method="post" action="/coord/enroll">
<p><label>Full name<br><input name="name" required maxlength="120" autocomplete="off"></label></p>
<p><label>Language<br><select name="lang">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></p>
<p><button>Enroll</button></p></form>
<h2>Add a learner who has already registered</h2>
<p>If a learner registered on the website themselves, add them with their student code instead of enrolling them again.</p>
<form method="post" action="/coord/add">
<p><label>Student code<br><input name="code" required maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false"
 style="font-family:ui-monospace,monospace"></label></p>
<p><button>Add to the group</button></p></form>
<h2>Exams to print</h2>
<p>Print the exam for the sitting from these links. The order of questions and of the choices A, B, C, D on these pages
is the order the answer sheet is graded in, so use these pages, not another copy. They have no answers on them.</p>
<p>${examLinks}</p>
${hasPapers(course.slug) ? `<h2>Paper versions A to K</h2>
<p>CTS sends these papers and their answer key separately. You grade them with the key and enter only the score.
They count toward the Certificate, not toward a master's degree or JTS: for those, the learner takes this course's exams on the website.
After a paper that did not pass, use a different version. Keep the answer sheets; CTS may ask to see some of them.</p>` : ''}`);
}

async function enroll(request, env, group, course, email) {
  const form = await request.formData().catch(() => null);
  const name = String(form?.get('name') || '').trim().replace(/\s+/g, ' ');
  const lang = LANGS[form?.get('lang')] ? String(form.get('lang')) : 'en';
  if (!name || name.length > 120) return page('Enroll', '<p class="no">A name is required (up to 120 characters).</p>' + back, 400);
  const t = nowIso();
  for (let i = 0; i < 5; i++) {
    const id = studentCode();
    const res = await env.DB.prepare(
      `INSERT INTO students (id, name, email, country, track, goal, heard, lang, created_at, updated_at)
       VALUES (?, ?, NULL, ?, 'cert', NULL, 'church', ?, ?, ?) ON CONFLICT(id) DO NOTHING`)
      .bind(id, name, canonicalCountry(group.country || null), lang, t, t).run();
    if (!res.meta?.changes) continue;
    const mem = await env.DB.prepare(
      'INSERT INTO study_group_members (group_id, student_id, enrolled_at, enrolled_by) VALUES (?, ?, ?, ?)')
      .bind(group.id, id, t, email).run();
    const memberId = mem.meta?.last_row_id;
    return page('Enrolled', `<h1>Enrolled</h1><p><b>${esc(name)}</b> is enrolled in ${esc(group.name)}.</p>
<div class="note"><p>Student code:</p><p class="code">${esc(id)}</p>
<p>Write it now in your book and on ${esc(name)}'s paper. Keep it private, like a password: it opens this learner's whole record.</p></div>
<p><a href="/coord/members/${memberId}/sheet">Enter a sheet for ${esc(name)}</a></p>${back}`, 201);
  }
  return page('Enroll', '<p class="no">Could not make a student code. Please try again.</p>' + back, 503);
}

/* A student code as typed: spaces, lower case, the wrong dashes, I/L/O/U for 1/1/0/V
   (the same reading as worker/api.js normaliseCode). */
function normaliseCode(raw) {
  const t = String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '')
    .replace(/I/g, '1').replace(/L/g, '1').replace(/O/g, '0').replace(/U/g, 'V');
  const m = /^CTS([0-9A-Z]{12})$/.exec(t);
  return m ? `CTS-${m[1].slice(0, 4)}-${m[1].slice(4, 8)}-${m[1].slice(8)}` : null;
}

/* Wayne Cook, 20 Oct 2026: Haiti's learners registered on the website under the
   coordinator's email before the group existed. The coordinator adds such a
   learner by code (holding the code already opens the whole record). A merged
   record is followed to the one it was merged into. */
async function addExisting(request, env, group, email) {
  const form = await request.formData().catch(() => null);
  const typed = normaliseCode(form?.get('code'));
  if (!typed) return page('Add', '<p class="no">That is not a student code (CTS-XXXX-XXXX-XXXX).</p>' + back, 400);
  let st = await env.DB.prepare('SELECT id, name, track, goal, merged_into FROM students WHERE id = ?').bind(typed).first();
  if (st?.merged_into) st = await env.DB.prepare('SELECT id, name, track, goal, merged_into FROM students WHERE id = ?').bind(st.merged_into).first();
  if (!st) return page('Add', '<p class="no">No student has that code.</p>' + back, 404);
  const have = await env.DB.prepare('SELECT group_id FROM study_group_members WHERE student_id = ?').bind(st.id).first();
  if (have) return page('Add', `<p class="no">${have.group_id === group.id ? `${esc(st.name)} is already in this group.` : 'That learner already belongs to another study group.'}</p>` + back, 409);
  await env.DB.prepare('INSERT INTO study_group_members (group_id, student_id, enrolled_at, enrolled_by) VALUES (?, ?, ?, ?)')
    .bind(group.id, st.id, nowIso(), email).run();
  const note = trackOf(st) === 'cert' ? '' : `<p>${esc(st.name)} is not on the Certificate track. For now, paper sheets count only on the Certificate track, so this learner takes the exams on the website.</p>`;
  return page('Added', `<h1>Added</h1><p><b>${esc(st.name)}</b> is now in ${esc(group.name)}.</p>${note}${back}`, 201);
}

async function showCode(env, group, id) {
  const mb = await memberOf(env, group, id);
  if (!mb) return page('Not found', '<p>No such learner in this group.</p>' + back, 404);
  return page('Student code', `<h1>${esc(mb.name)}</h1><div class="note"><p>Student code:</p><p class="code">${esc(mb.student_id)}</p>
<p>Keep it private, like a password.</p></div>${back}`);
}

/* The printable exam: bank order, stored option order, no answers. */
async function exam(env, course, unit, langRaw) {
  if (!(course.units || []).includes(unit)) return page('Not found', '<p>No such unit.</p>' + back, 404);
  const lang = LANGS[langRaw] ? langRaw : 'en';
  const scope = await loadScope(env, `u:${course.pages}/${unit}`);
  if (!scope || !scope.qids.mc.length) return page('Not ready', '<p>This unit\'s exam is not on the server yet.</p>' + back, 409);
  const keys = await loadKeys(env, scope.qids.mc);
  const langLinks = Object.entries(LANGS).map(([k, v]) => k === lang ? `<b>${v}</b>` : `<a href="?lang=${k}">${v}</a>`).join(' · ');
  const w = EXAM_WORDS[lang] || EXAM_WORDS.en;
  return page(`${title(course, lang)} — ${w.unit} ${unit}`, `<p class="noprint">${langLinks} · <a href="javascript:print()">Print</a></p>${back}
${await examBody(course, unit, lang, scope, keys)}`);
}

async function sheetForm(env, group, course, id, unitRaw, message = '') {
  const mb = await memberOf(env, group, id);
  if (!mb) return page('Not found', '<p>No such learner in this group.</p>' + back, 404);
  const done = new Set(((await env.DB.prepare('SELECT unit FROM unit_progress WHERE student_id = ? AND course = ?')
    .bind(mb.student_id, course.slug).all()).results ?? []).map((r) => r.unit));
  const open = (course.units || []).filter((u) => !done.has(u));
  const want = Number(unitRaw);
  const opts = open.map((u) => `<option value="${u}"${u === want ? ' selected' : ''}>Unit ${u}</option>`).join('');
  return page(`Sheet — ${mb.name}`, `<h1>Answer sheet: ${esc(mb.name)}</h1>${message}
${open.length ? `<form method="post">
<p><label>Unit<br><select name="unit">${opts}</select></label></p>
<p><label>Exam version (printed at the top of the exam)<br>
<input name="version" required autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12"
 style="font-family:ui-monospace,monospace;letter-spacing:.1em"></label></p>
<p><label>The letters on the sheet, in order (for example ABDCA...)<br>
<input name="letters" required autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text"
 maxlength="80" style="width:100%;font-family:ui-monospace,monospace;letter-spacing:.1em"></label></p>
<p><small>Type one letter per question, question 1 first. Spaces and commas are ignored. A question left blank on the paper
is wrong: type the letter X for it.</small></p>
<p><label><input type="checkbox" name="own_work" value="yes"> ${esc(OWN_WORK)}</label></p>
<p><button>Grade this sheet</button></p></form>` : '<p class="ok">Every unit of this course is passed.</p>'}${back}`);
}

/* Grade one sheet. Exported for the tests' sake of naming; the route is the only caller. */
export async function enterSheet(env, { group, course, member, unit, letters, version, ownWork, enteredBy, live }) {
  if (!live) return { error: 'Paper sheets open when the site grades exams on the server. Please try again later.', status: 409 };
  if (!(course.units || []).includes(unit)) return { error: 'No such unit.', status: 400 };
  const scope = await loadScope(env, `u:${course.pages}/${unit}`);
  if (!scope || !scope.qids.mc.length) return { error: 'This unit\'s exam is not on the server yet.', status: 409 };
  const student = await loadStudent(env, member.student_id);
  if (!student) return { error: 'No such learner.', status: 404 };
  // Paper sheets are the Certificate track (multiple choice only). On another
  // track a multiple-choice sheet could never pass, and would lock the unit.
  if (trackOf(student) !== 'cert')
    return { error: `${student.name} is not on the Certificate track. For now, paper sheets count only on the Certificate track; this learner takes the exams on the website.`, status: 409 };
  if (await env.DB.prepare('SELECT 1 FROM unit_progress WHERE student_id = ? AND course = ? AND unit = ?').bind(student.id, course.slug, unit).first())
    return { error: `Unit ${unit} is already passed.`, status: 409 };
  const recent = (await env.DB.prepare(
    'SELECT * FROM attempts WHERE student_id = ? AND scope = ? AND shadow = 0 ORDER BY started_at DESC, rowid DESC LIMIT 5')
    .bind(student.id, scope.scope).all()).results ?? [];
  if (recent.some((a) => a.status === 'open' || a.status === 'pending'))
    return { error: 'This learner has an exam for this unit open on the website. Finish or wait for it first.', status: 409 };
  const locked = recent.find((a) => a.locked_until && Date.parse(a.locked_until) > Date.now());
  if (locked) return { error: `This unit is locked after a sheet that did not pass, until ${locked.locked_until.slice(11, 16)} UTC. Enter the new sheet after that.`, status: 423 };

  const keys = await loadKeys(env, scope.qids.mc);
  if (scope.qids.mc.some((qid) => !keys.get(qid))) return { error: 'This unit\'s answer key is incomplete on the server.', status: 409 };
  const printed = cleanVersion(version);
  if (!printed) return { error: 'Enter the exam version printed at the top of the exam.', status: 400 };
  const current = await examVersion(scope, keys);
  if (printed !== current)
    return { error: `This paper was printed from exam version ${printed}, but the exam for Unit ${unit} is now version ${current}. `
      + 'Print the current exam and have the learner sit it again. Nothing was recorded, and the unit is not locked.', status: 409 };
  if (!ownWork)
    return { error: `${OWN_WORK} Nothing was recorded, and the unit is not locked.`, status: 400 };
  const clean = String(letters || '').toUpperCase().replace(/[^A-Z]/g, '');
  const n = scope.qids.mc.length;
  if (clean.length !== n) return { error: `The sheet has ${clean.length} letters; this unit has ${n} questions.`, status: 400 };
  const lang = LANGS[student.lang] ? student.lang : 'en';
  const choices = [];
  for (let i = 0; i < n; i++) {
    const k = keys.get(scope.qids.mc[i]);
    const count = ((k.key.options && (k.key.options[lang] ?? k.key.options.en)) || []).length;
    const ch = clean[i];
    if (ch === 'X') { choices.push(-1); continue; }
    const idx = LETTERS.indexOf(ch);
    if (idx < 0 || idx >= count) return { error: `Question ${i + 1}: "${ch}" is not one of its choices (A to ${LETTERS[count - 1]}).`, status: 400 };
    choices.push(idx);
  }

  const id = crypto.randomUUID();
  const t = nowIso();
  const stmts = [env.DB.prepare(
    `INSERT INTO attempts (id, student_id, scope, track, lang, shadow, status, started_at) VALUES (?, ?, ?, ?, ?, 0, 'open', ?)`)
    .bind(id, student.id, scope.scope, trackOf(student), lang, t)];
  scope.qids.mc.forEach((qid, i) => {
    const right = choices[i] >= 0 && choices[i] === keys.get(qid).key.answer;
    stmts.push(env.DB.prepare(
      `INSERT INTO answer_grades (attempt_id, student_id, qid, kind, lang, answer_text, verdict, graded_by, created_at, graded_at)
       VALUES (?, ?, ?, 'mc', ?, ?, ?, 'exact', ?, ?) ON CONFLICT(attempt_id, qid) DO NOTHING`)
      .bind(id, student.id, qid, lang, String(choices[i] >= 0 ? choices[i] : ''), right ? 'right' : 'wrong', t, t));
  });
  stmts.push(env.DB.prepare(
    'INSERT INTO paper_sheets (attempt_id, group_id, student_id, scope, letters, entered_by, entered_at, attestation) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, group.id, student.id, scope.scope, clean, enteredBy, t, OWN_WORK));
  await env.DB.batch(stmts);
  const r = await settle(env, id, { submitting: true });
  const a = r?.attempt || {};
  const right = choices.filter((c, i) => c >= 0 && c === keys.get(scope.qids.mc[i]).key.answer).length;
  return { status: r?.status, right, total: n, lockedUntil: a.locked_until || null, courseDone: !!r?.credit?.courseDone };
}

async function sheetEntry(request, env, group, course, id, email) {
  const mb = await memberOf(env, group, id);
  if (!mb) return page('Not found', '<p>No such learner in this group.</p>' + back, 404);
  const form = await request.formData().catch(() => null);
  const unit = Number(form?.get('unit'));
  const r = await enterSheet(env, { group, course, member: mb, unit, letters: form?.get('letters'), version: form?.get('version'), ownWork: form?.get('own_work') === 'yes', enteredBy: email, live: isLive(env, request) });
  if (r.error) return sheetForm(env, group, course, id, String(unit), `<p class="no">${esc(r.error)}</p>`);
  const verdict = r.status === 'passed'
    ? `<p class="ok">Passed: ${r.right} of ${r.total} right.</p>${r.courseDone ? `<p class="ok">${esc(mb.name)} has now completed ${esc(title(course))}.</p>` : ''}`
    : `<p class="no">Not passed: ${r.right} of ${r.total} right (${Math.ceil(r.total * 0.9)} needed).</p>
       <p>The learner may study the unit again and sit a new paper${r.lockedUntil ? ` after ${esc(r.lockedUntil.slice(11, 16))} UTC` : ''}.</p>`;
  return page('Graded', `<h1>Unit ${unit}: ${esc(mb.name)}</h1>${verdict}
<p><a href="/coord/members/${mb.id}/sheet">Enter another sheet for ${esc(mb.name)}</a></p>${back}`);
}

async function scoreForm(env, group, course, id, unitRaw, message = '') {
  const mb = await memberOf(env, group, id);
  if (!mb) return page('Not found', '<p>No such learner in this group.</p>' + back, 404);
  if (!hasPapers(course.slug)) return page('Not available', '<p>This course has no paper versions A to K yet.</p>' + back, 404);
  const done = new Set(((await env.DB.prepare('SELECT unit FROM unit_progress WHERE student_id = ? AND course = ?')
    .bind(mb.student_id, course.slug).all()).results ?? []).map((r) => r.unit));
  const open = (course.units || []).filter((u) => !done.has(u));
  return page(`Score — ${mb.name}`, `<h1>Paper version A to K: ${esc(mb.name)}</h1>${message}
${open.length ? `<form method="post">${scoreFields(esc, open, Number(unitRaw))}
<p><button>Record this score</button></p></form>` : '<p class="ok">Every unit of this course is passed.</p>'}${back}`);
}

const scoreInput = (form) => ({ unit: Number(form?.get('unit')), version: form?.get('version'), score: form?.get('score'),
  satOn: form?.get('sat_on'), vouched: form?.get('vouched') === 'yes' });

async function scoreEntry(request, env, group, course, id, email) {
  const mb = await memberOf(env, group, id);
  if (!mb) return page('Not found', '<p>No such learner in this group.</p>' + back, 404);
  const input = scoreInput(await request.formData().catch(() => null));
  const r = await enterScore(env, { group, course, member: mb, ...input, enteredBy: email });
  if (r.error) return scoreForm(env, group, course, id, String(input.unit), `<p class="no">${esc(r.error)}</p>`);
  return page('Recorded', `<h1>Unit ${input.unit}: ${esc(mb.name)}</h1>
${r.passed ? `<p class="ok">Passed: ${r.score} of ${r.total}.</p>${r.courseDone ? `<p class="ok">${esc(mb.name)} has now completed ${esc(title(course))}.</p>` : ''}`
    : `<p class="no">Not passed: ${r.score} of ${r.total} (${NEEDED} needed).</p><p>The learner may study the unit again and sit a different version.</p>`}
<p><a href="/coord/members/${mb.id}/score">Enter another score for ${esc(mb.name)}</a></p>${back}`);
}

/* Staff enter an A-K score with the same rules as the coordinator. */
async function staffScore(request, env, user, { e, html, S }) {
  const form = await request.formData().catch(() => null);
  const say = (text, status = 200) => html(`<style>${S}</style><p>${text}</p><p><a href="/staff/groups">Back to study groups</a></p>`, status);
  const row = await env.DB.prepare(
    `SELECT m.id, m.student_id, m.group_id, s.name, g.course, g.closed_at
     FROM study_group_members m JOIN students s ON s.id = m.student_id JOIN study_groups g ON g.id = m.group_id
     WHERE m.id = ?`).bind(Number(form?.get('member'))).first();
  if (!row || row.closed_at) return say('No such learner in an open group.', 404);
  const course = courseOf({ course: row.course });
  if (!course) return say('This group\'s course is not on the site.', 503);
  const r = await enterScore(env, { group: { id: row.group_id }, course, member: row, ...scoreInput(form), enteredBy: String(user).trim().toLowerCase() });
  if (r.error) return say(e(r.error), r.status);
  return say(`<b>${e(row.name)}</b>: ${r.passed ? 'passed' : 'not passed'}, ${r.score} of ${r.total}.${r.courseDone ? ' The course is complete.' : ''}`);
}

/* ---- staff: setting up a group ---------------------------------------------------- */

const unitLabel = (scope) => {
  const m = /\/(\d+)$/.exec(String(scope || ''));
  return m ? `Unit ${m[1]}` : String(scope || '');
};

/* Staff enter a sheet with the same rules as the coordinator. entered_by is
   the staff member. The own-work statement is still required. */
async function staffSheet(request, env, user, { e, html, S }) {
  const form = await request.formData().catch(() => null);
  const id = Number(form?.get('member'));
  const row = await env.DB.prepare(
    `SELECT m.id, m.student_id, m.group_id, s.name, g.course, g.name AS group_name, g.coordinator_email, g.closed_at
     FROM study_group_members m JOIN students s ON s.id = m.student_id JOIN study_groups g ON g.id = m.group_id
     WHERE m.id = ?`).bind(id).first();
  if (!row || row.closed_at)
    return html(`<style>${S}</style><p>No such learner in an open group.</p><p><a href="/staff/groups">Back</a></p>`, 404);
  const group = { id: row.group_id, course: row.course, name: row.group_name, coordinator_email: row.coordinator_email };
  const course = courseOf(group);
  if (!course)
    return html(`<style>${S}</style><p>This group's course is not on the site.</p><p><a href="/staff/groups">Back</a></p>`, 503);
  const r = await enterSheet(env, {
    group, course, member: row, unit: Number(form?.get('unit')), letters: form?.get('letters'),
    version: form?.get('version'), ownWork: form?.get('own_work') === 'yes',
    enteredBy: String(user).trim().toLowerCase(), live: isLive(env, request),
  });
  if (r.error) return html(`<style>${S}</style><p>${e(r.error)}</p><p><a href="/staff/groups">Back</a></p>`, r.status || 400);
  const verdict = r.status === 'passed'
    ? `Passed: ${r.right} of ${r.total} right.`
    : `Not passed: ${r.right} of ${r.total} right (${Math.ceil(r.total * 0.9)} needed).`;
  return html(`<style>${S}</style><h1>${e(row.name)}</h1><p>${e(verdict)}</p><p><a href="/staff/groups">Back to study groups</a></p>`);
}

/* Staff issue a finished learner's certificate; the coordinator is told. */
async function staffCertificate(request, env, url, { e, html, S }) {
  const form = await request.formData().catch(() => null);
  const say = (text, status = 200) => html(`<style>${S}</style><p>${text}</p><p><a href="/staff/groups">Back to study groups</a></p>`, status);
  const row = await env.DB.prepare(
    `SELECT m.id, m.student_id, m.group_id, g.course, g.name AS group_name, g.coordinator_email, g.closed_at
     FROM study_group_members m JOIN study_groups g ON g.id = m.group_id WHERE m.id = ?`).bind(Number(form?.get('member'))).first();
  if (!row || row.closed_at) return say('No such learner in an open group.', 404);
  const group = { id: row.group_id, name: row.group_name, coordinator_email: row.coordinator_email, course: row.course };
  const course = courseOf(group);
  if (!course) return say('This group\'s course is not on the site.', 503);
  const r = await issueGroupCertificate(env, { group, course, member: row, origin: url.origin });
  if (r.error) return say(e(r.error), r.status);
  return say(`<b>${e(r.name)}</b>: certificate registered, verification code <b>${e(r.code)}</b>. ${r.emailed
    ? `${e(group.coordinator_email)} has been told that it is ready to print.`
    : `The email to ${e(group.coordinator_email)} did not go out. Please press the button again later.`}`);
}

/* Learners in open groups whose record holds every unit of the group's course
   and who have no confirmed email. The full check is made when staff press it. */
async function finishedMembers(env) {
  const rows = (await env.DB.prepare(
    `SELECT m.id, s.name, g.name AS group_name, g.course, COUNT(DISTINCT u.unit) AS units,
            (SELECT verify_code FROM certificates c WHERE c.student_id = s.id AND c.level = 'course' AND c.course = g.course AND c.revoked_at IS NULL) AS code
     FROM study_group_members m JOIN students s ON s.id = m.student_id JOIN study_groups g ON g.id = m.group_id
     JOIN unit_progress u ON u.student_id = s.id AND u.course = g.course
     WHERE g.closed_at IS NULL AND s.email_verified_at IS NULL GROUP BY m.id ORDER BY g.name, s.name COLLATE NOCASE`).all()).results ?? [];
  return rows.filter((r) => { const c = catalog.courses[r.course]; return c && r.units >= (c.units || []).length; });
}

export async function handleStaffGroups(request, env, user, url, path, { esc: e, html, STYLE: S }) {
  const method = request.method.toUpperCase();
  if (method === 'POST' && path === '/staff/groups/certificate') return staffCertificate(request, env, url, { e, html, S });
  if (method === 'POST' && path === '/staff/groups/sheet') return staffSheet(request, env, user, { e, html, S });
  if (method === 'POST' && path === '/staff/groups/score') return staffScore(request, env, user, { e, html, S });
  if (method === 'POST' && path === '/staff/groups') {
    const form = await request.formData().catch(() => null);
    const name = String(form?.get('name') || '').trim();
    const email = String(form?.get('coordinator_email') || '').trim().toLowerCase();
    const country = String(form?.get('country') || '').trim();
    const course = String(form?.get('course') || 'ots').trim();
    if (!name || name.length > 120 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !catalog.courses[course])
      return html(`<style>${S}</style><p>A group needs a name, a coordinator email and a course on the site.</p><p><a href="/staff/groups">Back</a></p>`, 400);
    const res = await env.DB.prepare(
      `INSERT INTO study_groups (name, country, coordinator_email, course, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(coordinator_email) DO NOTHING`)
      .bind(name, canonicalCountry(country || null), email, course, nowIso(), String(user)).run();
    if (!res.meta?.changes)
      return html(`<style>${S}</style><p>That coordinator email already has a group.</p><p><a href="/staff/groups">Back</a></p>`, 409);
    return new Response(null, { status: 303, headers: { location: '/staff/groups', 'cache-control': 'no-store' } });
  }
  if (method !== 'GET') return null;
  const groups = (await env.DB.prepare(
    `SELECT g.*, (SELECT COUNT(*) FROM study_group_members m WHERE m.group_id = g.id) AS members,
            (SELECT COUNT(*) FROM paper_sheets p WHERE p.group_id = g.id) AS sheets
     FROM study_groups g ORDER BY g.created_at`).all()).results ?? [];
  const rows = groups.map((g) => `<tr><td>${e(g.name)}</td><td>${e(g.country || '')}</td><td>${e(g.coordinator_email)}</td>
    <td>${e(title(courseOf(g)))}</td><td>${g.members}</td><td>${g.sheets}</td><td>${g.closed_at ? 'closed' : 'open'}</td></tr>`).join('');
  const courses = Object.entries(catalog.courses).map(([slug, c]) => `<option value="${slug}"${slug === 'ots' ? ' selected' : ''}>${e(c.title?.en || slug)}</option>`).join('');
  const members = (await env.DB.prepare(
    `SELECT m.id, s.name, g.name AS group_name FROM study_group_members m
     JOIN students s ON s.id = m.student_id JOIN study_groups g ON g.id = m.group_id
     WHERE g.closed_at IS NULL ORDER BY g.name, s.name COLLATE NOCASE`).all()).results ?? [];
  const memberOpts = members.map((m) => `<option value="${m.id}">${e(m.group_name)} — ${e(m.name)}</option>`).join('');
  const sheets = (await env.DB.prepare(
    `SELECT s.name, g.name AS group_name, a.status, a.mc_right, a.mc_total, a.submitted_at,
            p.entered_by, p.entered_at, p.attestation, p.scope
     FROM paper_sheets p
     JOIN students s ON s.id = p.student_id
     JOIN study_groups g ON g.id = p.group_id
     JOIN attempts a ON a.id = p.attempt_id
     ORDER BY p.entered_at DESC LIMIT 100`).all()).results ?? [];
  const paperMembers = (await env.DB.prepare(
    `SELECT m.id, s.name, g.name AS group_name, g.course FROM study_group_members m
     JOIN students s ON s.id = m.student_id JOIN study_groups g ON g.id = m.group_id
     WHERE g.closed_at IS NULL ORDER BY g.name, s.name COLLATE NOCASE`).all()).results?.filter((m) => hasPapers(m.course)) ?? [];
  // beta gets its migrations by hand: without the table the rest of this page still works
  const scores = await recentScores(env).catch((err) => { console.error('offline_results not readable', err && err.message); return []; });
  const scoreRows = scores.map((s) => `<tr><td>${e(s.name)}</td><td>${e(s.group_name)}</td><td>${e(title(courseOf(s)))}</td><td>Unit ${s.unit}</td>
    <td>${e(s.version)}</td><td>${s.score} of ${s.total}</td><td>${s.passed ? 'Passed' : 'Not passed'}</td><td>${e(s.sat_on)}</td><td>${e(s.entered_by)}</td></tr>`).join('');
  const finished = await finishedMembers(env);
  const finishedRows = finished.map((f) => `<tr><td>${e(f.name)}</td><td>${e(f.group_name)}</td><td>${e(title(courseOf(f)))}</td><td>${e(f.code || '')}</td>
    <td><form method="post" action="/staff/groups/certificate"><input type="hidden" name="member" value="${f.id}"><button>${f.code ? 'Tell the coordinator again' : 'Issue the certificate'}</button></form></td></tr>`).join('');
  const sheetRows = sheets.map((s) => {
    const when = String(s.submitted_at || s.entered_at || '').slice(0, 16).replace('T', ' ');
    const score = s.mc_total ? `${s.mc_right} of ${s.mc_total}` : '';
    return `<tr><td>${e(s.name)}</td><td>${e(s.group_name)}</td><td>${e(unitLabel(s.scope))}</td>
      <td>${e(score)}</td><td>${s.status === 'passed' ? 'Passed' : 'Not passed'}</td>
      <td>${e(when)}</td><td>${e(s.entered_by)}</td><td>${s.attestation ? 'confirmed' : ''}</td></tr>`;
  }).join('');
  return html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Study groups</title><style>${S}</style>
<h1>Study groups</h1><p><a href="/staff/students">Students</a></p>
<p>Each group's coordinator signs in at <b>/coord</b>. Their email must also be added to the Cloudflare Access
application for /coord (docs/coordinator-setup.md); adding it here alone does not let them in.
There is no limit on how many learners a group may have.</p>
${groups.length ? `<table><tr><th>Group</th><th>Country</th><th>Coordinator</th><th>Course</th><th>Learners</th><th>Sheets</th><th></th></tr>${rows}</table>` : '<p>No groups yet.</p>'}
<h2>Paper results</h2>
<p>Credit is written only after the server grades the sheet. This list is the score, the date, and who entered it.
It does not show the answer key or which items were wrong.</p>
${sheets.length ? `<table><tr><th>Learner</th><th>Group</th><th>Unit</th><th>Score</th><th></th><th>Date</th><th>Entered by</th><th>Own work</th></tr>${sheetRows}</table>` : '<p>No paper sheets yet.</p>'}
${finished.length ? `<h2>Finished the course</h2>
<p>These learners have no confirmed email, so they cannot claim a certificate themselves. Issuing it here registers it in the
learner's name, with its own verification code, and emails the group's coordinator to print it and hand it over.</p>
<table><tr><th>Learner</th><th>Group</th><th>Course</th><th>Verification code</th><th></th></tr>${finishedRows}</table>` : ''}
${members.length ? `<h2>Enter a paper sheet</h2>
<p>The same rules as the coordinator's page. Use the exam printed from /coord, including its exam version.</p>
<form method="post" action="/staff/groups/sheet">
<p><label>Learner<br><select name="member">${memberOpts}</select></label></p>
<p><label>Unit<br><input name="unit" required inputmode="numeric" maxlength="3" style="width:4em"></label></p>
<p><label>Exam version<br><input name="version" required maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false"></label></p>
<p><label>Letters, in order<br><input name="letters" required maxlength="80" autocomplete="off" autocapitalize="characters" spellcheck="false" style="width:100%;font-family:ui-monospace,monospace"></label></p>
<p><label><input type="checkbox" name="own_work" value="yes"> ${e(OWN_WORK)}</label></p>
<p><button>Grade this sheet</button></p></form>` : ''}
${scores.length ? `<h2>Paper versions A to K (offline credit)</h2>
<p>Graded by the coordinator with the paper key. This credit counts toward the Certificate, never toward a master's degree or JTS.</p>
<table><tr><th>Learner</th><th>Group</th><th>Course</th><th>Unit</th><th>Version</th><th>Score</th><th></th><th>Exam day</th><th>Entered by</th></tr>${scoreRows}</table>` : ''}
${paperMembers.length ? `<h2>Enter a score (versions A to K)</h2>
<form method="post" action="/staff/groups/score">
<p><label>Learner<br><select name="member">${paperMembers.map((m) => `<option value="${m.id}">${e(m.group_name)} — ${e(m.name)}</option>`).join('')}</select></label></p>
${scoreFields(e, null)}
<p><button>Record this score</button></p></form>` : ''}
<h2>New group</h2>
<form method="post" action="/staff/groups">
<p><label>Name<br><input name="name" required maxlength="120"></label></p>
<p><label>Country (code or name)<br><input name="country" maxlength="60"></label></p>
<p><label>Coordinator email<br><input name="coordinator_email" type="email" required maxlength="200"></label></p>
<p><label>Course<br><select name="course">${courses}</select></label></p>
<p><button>Create the group</button></p></form>`);
}
