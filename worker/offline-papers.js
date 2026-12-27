/* Paper versions A to K, graded by the coordinator (Dr. Cook, 26 Dec 2026).
 *
 * Two kinds of paper exam exist, and they must not be confused:
 *   - /coord/exam prints the WEBSITE's questions. The site grades the letters
 *     and no key ever leaves CTS (worker/coord.js enterSheet).
 *   - Versions A-K have their OWN questions. The coordinator holds their key,
 *     grades them, and enters only the score, here.
 *
 * An A-K pass is written as unit credit with source 'offline'. It counts fully
 * toward the Certificate. It never counts toward a master's degree or JTS:
 * worker/grading/attempts.js reads 'offline' as no evidence above the
 * Certificate and banks nothing from it, so that student sits the website exam.
 *
 * Associate learners also need fill-ins on paper; no such papers exist yet, so
 * only Certificate learners are accepted.
 */
import { loadStudent, trackOf, nowIso, completeCourseIfDone } from './grading/attempts.js';

/** Courses whose A-K papers have been written and checked. Add a course here
 *  only when its papers and keys exist. */
export const PAPERS = { nt: 'ABCDEFGHIJK' };
export const TOTAL = 20, NEEDED = 18;
export const OFFLINE_STATEMENT = 'I supervised this exam. The learner worked alone, and I graded it with the answer key for this version.';

export const hasPapers = (slug) => Object.prototype.hasOwnProperty.call(PAPERS, slug);

/** Record one score. Returns { passed, score, courseDone } or { error, status }. */
export async function enterScore(env, { group, course, member, unit, version, score, satOn, vouched, enteredBy, today = nowIso().slice(0, 10) }) {
  const no = (error, status = 400) => ({ error: `${error} Nothing was recorded.`, status });
  if (!hasPapers(course.slug)) return no('This course has no paper versions A to K yet.', 409);
  if (!(course.units || []).includes(unit)) return no('No such unit.');
  const v = String(version || '').trim().toUpperCase();
  if (v.length !== 1 || !PAPERS[course.slug].includes(v)) return no('Choose the version printed on the paper, A to K.');
  const text = String(score ?? '').trim();
  const n = Number(text);
  if (!/^\d{1,2}$/.test(text) || n > TOTAL) return no(`The score is the number right, from 0 to ${TOTAL}.`);
  const day = String(satOn || '').trim();
  const real = /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
  // a day ahead of UTC is still today somewhere
  const latest = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
  if (!real || day > latest || day < '2026-01-01') return no('Enter the day of the exam.');
  if (!vouched) return no('The coordinator\'s statement must be confirmed.');
  const student = await loadStudent(env, member.student_id);
  if (!student) return no('No such learner.', 404);
  if (student.email && student.email.trim().toLowerCase() === String(enteredBy).trim().toLowerCase())
    return no('No one may enter their own score. Ask CTS to enter it.', 403);
  if (trackOf(student) !== 'cert')
    return no(`${student.name} is not on the Certificate track. Paper versions A to K count only on the Certificate track for now; this learner takes the exams on the website.`, 409);
  const credited = () => env.DB.prepare('SELECT source FROM unit_progress WHERE student_id = ? AND course = ? AND unit = ?')
    .bind(student.id, course.slug, unit).first();
  /* The unit already counts. If it counts from a paper, look at the course once
     more: a first request that stopped after its credit was saved may have left
     the finished course unrecorded, and entering the score again repairs it. */
  const alreadyPassed = async (credit) => {
    if (credit.source === 'offline') await completeCourseIfDone(env, student, course.slug, 'cert');
    return no(`Unit ${unit} is already passed.`, 409);
  };
  const before = await credited();
  if (before) return alreadyPassed(before);

  const t = nowIso(), id = crypto.randomUUID();
  const passed = n >= NEEDED;
  /* One transaction (D1 batch): the result and its credit are saved together or
     not at all. The first statement writes nothing when the unit is already
     credited, so of two scores entered at once only one can give the credit; the
     second takes the credit from the row just written, never from the request. */
  const [saved] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO offline_results (id, group_id, student_id, course, unit, version, score, total, passed, sat_on, attestation, entered_by, entered_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13
       WHERE NOT EXISTS (SELECT 1 FROM unit_progress WHERE student_id = ?3 AND course = ?4 AND unit = ?5)
       ON CONFLICT(student_id, course, unit, version) DO NOTHING`)
      .bind(id, group.id, student.id, course.slug, unit, v, n, TOTAL, passed ? 1 : 0, day, OFFLINE_STATEMENT, enteredBy, t),
    env.DB.prepare(
      `INSERT INTO unit_progress (student_id, course, unit, completed_at, source)
       SELECT student_id, course, unit, entered_at, 'offline' FROM offline_results WHERE id = ? AND passed = 1
       ON CONFLICT(student_id, course, unit) DO NOTHING`).bind(id),
  ]);
  if (!saved.meta?.changes) {
    const now = await credited();
    if (now) return alreadyPassed(now);
    return no(`${student.name} has already sat version ${v} of Unit ${unit}. Use a different version.`, 409);
  }
  if (!passed) return { passed, score: n, total: TOTAL, courseDone: false };
  const c = await completeCourseIfDone(env, student, course.slug, 'cert');
  return { passed, score: n, total: TOTAL, courseDone: c.done };
}

/** The latest scores, for the staff page. */
export async function recentScores(env, limit = 100) {
  return (await env.DB.prepare(
    `SELECT s.name, g.name AS group_name, o.course, o.unit, o.version, o.score, o.total, o.passed, o.sat_on, o.entered_by
     FROM offline_results o JOIN students s ON s.id = o.student_id JOIN study_groups g ON g.id = o.group_id
     ORDER BY o.entered_at DESC, o.rowid DESC LIMIT ?`).bind(limit).all()).results ?? [];
}

/** The fields both forms share. `e` escapes; `units` is a list of numbers, or null for a typed box. */
export function scoreFields(e, units, picked) {
  const unit = units
    ? `<select name="unit">${units.map((u) => `<option value="${u}"${u === picked ? ' selected' : ''}>Unit ${u}</option>`).join('')}</select>`
    : '<input name="unit" required inputmode="numeric" maxlength="3" style="width:4em">';
  return `<p><label>Unit<br>${unit}</label></p>
<p><label>Version on the paper<br><select name="version" required><option value="">Choose</option>${[...'ABCDEFGHIJK'].map((v) => `<option>${v}</option>`).join('')}</select></label></p>
<p><label>Number right, out of ${TOTAL}<br><input name="score" required inputmode="numeric" maxlength="2" autocomplete="off" style="width:4em"></label></p>
<p><label>Day of the exam<br><input name="sat_on" type="date" required></label></p>
<p><label><input type="checkbox" name="vouched" value="yes"> ${e(OFFLINE_STATEMENT)}</label></p>`;
}
