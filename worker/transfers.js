/* Courses done at another school that CTS accepts (Dr. Cook, 31 Dec 2026).
 * Staff only: /staff/students/<n>/transfers, behind handleStaff's Cloudflare
 * Access check. docs/transfer-credit.md.
 *
 * An approval writes two rows together: the reason (transfer_credits) and the
 * course (course_completions, source 'transfer'). The course counts toward the
 * program at the level given. It never earns a CTS course certificate, never
 * counts as a course finished at CTS, and gives way to the same course finished
 * here (worker/grading/attempts.js writeCompletion). */
import { DEGREES, FOUNDATION, onlyTrack, studentLevel } from './awards.js';
import catalog from './catalog.json';

const LEVEL_NAMES = { cert: 'Certificate of Ministry', assoc: 'Associate of Divinity', thm: 'Th.M.', mdiv: 'M.Div.' };
const PROGRAM = { cert: 'certificate', assoc: 'associate', thm: 'thm', mdiv: 'mdiv' };
/** At most half of a program's courses may be transfers (Dr. Cook, 31 Dec 2026),
 *  rounded down: 7 of the Th.M.'s 15, 15 of the M.Div.'s 30. */
export const transferLimit = (level) => (PROGRAM[level] ? Math.floor(DEGREES[PROGRAM[level]].courses / 2) : 0);
const activeTransfers = async (env, id) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM course_completions WHERE student_id = ? AND source = 'transfer'").bind(id).first())?.n ?? 0;
const MAX = { school: 200, coursework: 1000 };

/** The CTS courses a transfer may stand for: never one of the seven foundation
 *  courses, which every student completes at CTS, nor a course of one track only. */
export const transferable = (code) => Object.hasOwn(catalog.completions, code) && !FOUNDATION.includes(code) && !onlyTrack(code);

export async function handleTransfers(request, env, n, staff, { esc, html, STYLE }) {
  const student = await env.DB.prepare('SELECT id, name, track, goal, merged_into FROM students WHERE rowid = ?').bind(n).first();
  if (!student || student.merged_into) return html('<p>No active student at this address.</p>', 404);
  const level = studentLevel(student.track, student.goal);
  const here = new URL(request.url);
  const back = '<p><a href="">Return to the page</a></p>';

  if (request.method === 'POST') {
    if (request.headers.get('origin') !== here.origin) return html('<p>Request must come from this site.</p>', 403);
    const form = await request.formData().catch(() => null);
    if (!form || form.get('approved') !== 'yes') return html('<p>Tick the approval box first.</p>' + back, 400);
    const now = new Date().toISOString();
    if (form.get('action') === 'withdraw') {
      const row = await env.DB.prepare('SELECT id, code FROM transfer_credits WHERE id = ? AND student_id = ? AND withdrawn_at IS NULL')
        .bind(Number(form.get('id')) || 0, student.id).first();
      if (!row) return html('<p>That transfer is not active.</p>' + back, 409);
      await env.DB.batch([
        // The course goes only if this request is the one that closed the approval.
        env.DB.prepare('UPDATE transfer_credits SET withdrawn_at = ?, withdrawn_by = ? WHERE id = ? AND withdrawn_at IS NULL').bind(now, staff, row.id),
        env.DB.prepare("DELETE FROM course_completions WHERE changes() = 1 AND student_id = ? AND code = ? AND source = 'transfer'").bind(student.id, row.code),
      ]);
      return seeOther(here);
    }
    const code = String(form.get('code') || ''), school = String(form.get('school') || '').trim(), coursework = String(form.get('coursework') || '').trim();
    if (form.get('action') !== 'accept' || !transferable(code)) return html('<p>Choose a CTS course from the list. The seven foundation courses are always completed at CTS.</p>' + back, 400);
    if (!LEVEL_NAMES[level]) return html('<p>Transfers are not accepted on the JTS Transfer Associate.</p>' + back, 400);
    if (!school || !coursework || school.length > MAX.school || coursework.length > MAX.coursework)
      return html('<p>Give the school, and the courses or certificates accepted.</p>' + back, 400);
    const full = () => html(`<p>This student already has ${transferLimit(level)} transfer courses, the most allowed for the ${esc(LEVEL_NAMES[level])}: half of its courses.</p>` + back, 409);
    if (await activeTransfers(env, student.id) >= transferLimit(level)) return full();
    // The limit is checked again in the insert itself, for two approvals at once.
    // The approval is written only if the course row beside it is this one: a
    // course already on the record, from here or elsewhere, is left alone.
    const [added] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO course_completions (student_id, code, track, completed_at, source) SELECT ?1, ?2, ?3, ?4, 'transfer'
        WHERE (SELECT COUNT(*) FROM course_completions WHERE student_id = ?1 AND source = 'transfer') < ?5
        ON CONFLICT(student_id, code) DO NOTHING`).bind(student.id, code, level, now, transferLimit(level)),
      env.DB.prepare(`INSERT INTO transfer_credits (student_id, code, level, school, coursework, approved_at, approved_by)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE changes() = 1`).bind(student.id, code, level, school, coursework, now, staff),
    ]);
    if (!added.meta?.changes && await activeTransfers(env, student.id) >= transferLimit(level)) return full();
    if (!added.meta?.changes) return html('<p>That course is already on this student’s record.</p>' + back, 409);
    return seeOther(here);
  }

  const rows = (await env.DB.prepare('SELECT * FROM transfer_credits WHERE student_id = ? ORDER BY id').bind(student.id).all()).results ?? [];
  const done = (await env.DB.prepare('SELECT code, source FROM course_completions WHERE student_id = ?').bind(student.id).all()).results ?? [];
  const source = new Map(done.map((r) => [r.code, r.source]));
  const used = done.filter((r) => r.source === 'transfer').length, limit = transferLimit(level);
  const title = (code) => catalog.completions[code]?.name ?? code;
  const options = Object.keys(catalog.completions).filter((c) => transferable(c) && !source.has(c)).sort((a, b) => title(a).localeCompare(title(b)));
  const state = (r) => r.withdrawn_at ? `Withdrawn ${r.withdrawn_at.slice(0, 10)}`
    : source.get(r.code) !== 'transfer' ? 'Since finished at CTS'
    : `<form method="post"><input type="hidden" name="id" value="${r.id}"><label><input type="checkbox" name="approved" value="yes" required> Yes, withdraw</label> <button name="action" value="withdraw">Withdraw</button></form>`;
  return html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Transfer courses</title><style>${STYLE}
.card{background:#fff;border:1px solid #e7d8e4;border-radius:8px;padding:12px;margin:0 0 12px;max-width:640px}
.accept{max-width:640px;font-size:1.05rem}.accept label{display:block;margin:14px 0}.accept select,.accept input[type=text],.accept textarea{display:block;width:100%;box-sizing:border-box;font:inherit;padding:10px;margin-top:4px}
.accept button{font-size:1rem;padding:10px 18px}input[type=checkbox]{width:20px;height:20px;vertical-align:middle}</style></head><body>
<p><a href="/staff/students">← Students</a></p><h1>Transfer courses</h1>
<p><b>${esc(student.name)}</b>, ${esc(LEVEL_NAMES[level] || 'JTS Transfer Associate')}</p>
${rows.length ? rows.map((r) => `<div class="card"><b>${esc(title(r.code))}</b> (${esc(LEVEL_NAMES[r.level] || r.level)})<br>${esc(r.school)}: ${esc(r.coursework)}<br><small>Accepted ${esc(r.approved_at.slice(0, 10))} by ${esc(r.approved_by)}</small><br>${state(r)}</div>`).join('\n') : '<p>No transfer courses yet.</p>'}
${LEVEL_NAMES[level] ? `<p><b>${used} of ${limit}</b> transfer courses used. At most half of a program may be transferred.</p>` : ''}
${LEVEL_NAMES[level] && used < limit ? `<h2>Accept a course</h2><form method="post" class="accept">
<label>Counts as this CTS course<select name="code" required><option value="">Choose a course</option>${options.map((c) => `<option value="${esc(c)}">${esc(title(c))}</option>`).join('')}</select></label>
<label>School<input type="text" name="school" maxlength="${MAX.school}" required></label>
<label>Courses or certificates accepted<textarea name="coursework" rows="3" maxlength="${MAX.coursework}" required></textarea></label>
<label><input type="checkbox" name="approved" value="yes" required> CTS has approved this transfer.</label>
<button name="action" value="accept">Accept course</button></form>
<p><small>It counts toward the ${esc(LEVEL_NAMES[level])} right away. The seven foundation courses are not listed: every student completes them at CTS. No CTS course certificate is issued for a transfer, and no email is sent. If the student later moves to a higher program, withdraw the transfer and accept it again there.</small></p>` : LEVEL_NAMES[level] ? '' : '<p>Transfers are not accepted on the JTS Transfer Associate.</p>'}
</body></html>`);
}

const seeOther = (url) => new Response(null, { status: 303, headers: { location: url.pathname, 'cache-control': 'no-store' } });
