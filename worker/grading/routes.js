/* The grading routes (docs/ai-grading.md, section 7).
 *
 *   POST /api/attempt             start or resume the attempt for a test
 *   POST /api/mc                  one multiple-choice click
 *   POST /api/grade               written answers, 1 to 10 at a time
 *   POST /api/attempt/<id>/submit settle the attempt: credit, or the lockout
 *   GET  /api/attempt/<id>        where the attempt stands (collect pending results);
 *                                 the code in the x-cts-code header, or ?code= from an older page
 *   POST /api/attempt/<id>/review the same, with the student's own reflections
 *                                 (`written`), for the model answers they earned
 *   POST /api/appeal              ask a person to look at a result again
 *   POST /api/shadow              the production trial: grade and record, change nothing
 *
 * Called from worker/api.js handle() with the helpers that file already has
 * (`h`), so the student code, the failed-lookup throttle and the error shapes
 * are the ones every other route uses.
 */
import { parseScope, loadScope, loadKeys, loadStudent, loadAttempt, trackOf, nowIso, itemsOf, standing, bankedFor,
  attemptView, resultOf, settle, gradeWritten, gradedThisHour, canned, disclosureOf, feedbackFor } from './attempts.js';
import { MAX_FILL_CHARS, MAX_SA_CHARS, MAX_ESSAY_CHARS, HOURLY_CAP, OPEN_APPEALS_MAX, MIN_SA_WORDS, MASTERS_EXTRA_SA_WORDS, MASTERS_MIN_TEST_MIN, MASTERS_OPEN_WINDOW_MIN, earliestSubmit, isMasters } from './rules.js';

import { wordCount } from './text.js';
import { oralAllowed, oralTimeUp, transcribeRoute, takesOf, modeOf, recordTyped, isExempt, followupRoute, followupAnswerRoute, isOralScope, watchStatus } from './oral.js';
import { degreeDraw } from './attempts.js';
import { degreeShortfall, onlyTrack, withJts } from '../awards.js';
import { jtsOpen } from '../jts-gate.js';
import catalog from '../catalog.json';
import { loadThmStudyPlan } from '../study-plans.js';
import { SITE_LANGUAGES } from '../../src/lib/languages.mjs';

const LANGS = SITE_LANGUAGES;
const pick = (obj, lang) => (obj && (obj[lang] ?? obj.en ?? Object.values(obj)[0])) ?? '';
const MAX_ITEMS = 10;
const MAX_SHADOW = 80;

export async function gradingRoute(path, method, request, env, ctx, h) {
  let m;
  const guard = (fn) => h.guarded(request, env, 'student', fn);
  if (path === '/api/attempt' && method === 'POST') return await guard(() => startAttempt(request, env, h));
  if (path === '/api/mc' && method === 'POST') return await guard(() => answerMC(request, env, h));
  if (path === '/api/grade' && method === 'POST') return await guard(() => gradeAnswers(request, env, h));
  if (path === '/api/appeal' && method === 'POST') return await guard(() => appeal(request, env, h));
  if (path === '/api/shadow' && method === 'POST') return await guard(() => shadow(request, env, ctx, h));
  if (path === '/api/oral/transcribe' && method === 'POST')
    return await guard(() => transcribeRoute(request, env, h, { loadStudent, loadAttempt, loadScope, itemsOf }));
  if (path === '/api/oral/followup' && method === 'POST')
    return await guard(() => followupRoute(request, env, h, { loadStudent, loadAttempt, loadScope, itemsOf, loadKeys }));
  if (path === '/api/oral/followup/answer' && method === 'POST')
    return await guard(() => followupAnswerRoute(request, env, h, { loadStudent, loadAttempt, loadScope, itemsOf, loadKeys }));
  if ((m = /^\/api\/attempt\/([A-Za-z0-9-]{8,64})\/submit$/.exec(path)) && method === 'POST')
    return await guard(() => submit(request, env, h, m[1]));
  if ((m = /^\/api\/attempt\/([A-Za-z0-9-]{8,64})\/review$/.exec(path)) && method === 'POST')
    return await guard(() => review(request, env, h, m[1]));
  if ((m = /^\/api\/attempt\/([A-Za-z0-9-]{8,64})$/.exec(path)) && method === 'GET')
    return await guard(() => collect(request, env, h, m[1]));
  return null;
}

/* The student a request is for, from the code in `raw`. */
async function studentFor(env, h, raw) {
  const id = await h.resolveCode(env, raw);
  if (!id) throw new h.HttpError(400, 'a student code is required');
  const student = await loadStudent(env, id);
  return student || null;
}
const noStudent = (h) => h.fail(404, 'no record for that student code');

/* An attempt the student owns. A missing one and somebody else's look alike. */
/* A page holding an attempt that is gone or already submitted (another tab or
   device) must reload, not resend: the flags tell the page so (#289). */
const attemptGone = (h) => h.json({ error: 'no such attempt', gone: true }, 404);
const attemptClosed = (h) => h.json({ error: 'this attempt is already submitted', closed: true }, 409);

async function ownAttempt(env, h, student, attemptId) {
  const a = await loadAttempt(env, attemptId);
  return a && a.student_id === student.id ? a : null;
}

// Only active student writes are held across reading versions. History and
// already-submitted queue work remain readable/gradable with their own keys.
async function readingFamilyLock(env, studentId, scope) {
  if (scope?.type !== 'rd') return null;
  const canonical=scope.canonicalScope;
  return await env.DB.prepare(
    `SELECT scope, locked_until, lock_kind, track FROM attempts
     WHERE student_id = ? AND shadow = 0 AND scope != ?
       AND (scope = ? OR (scope >= ? AND scope < ?)) AND locked_until > ?
     ORDER BY locked_until DESC LIMIT 1`)
    .bind(studentId,scope.scope,canonical,canonical+'@',canonical+'A',nowIso()).first();
}
const familyLockReply=(h,lock)=>h.json({error:'locked after a failed attempt',
  lock:{until:lock.locked_until,kind:lock.lock_kind},track:lock.track},423);

/* An oral that was opened, left without a single answer, and is now past its
   time. The clock runs from started_at, so the page used to submit it, blank and
   failed, the moment the student came back (28 Dec 2026). Coming back starts a
   new oral instead: a new id, so new questions, and a new clock. An oral with
   any recording or answer keeps its clock and its questions. */
async function freshOral(env, attempt, scope) {
  if (!oralTimeUp(attempt)) return attempt;
  const id = crypto.randomUUID();
  const draw = scope.type === 'od' ? await degreeDraw(env, attempt.student_id, id, (await watchStatus(env, attempt.student_id)).watched) : null;
  if (draw && !draw.qids.length) return attempt;
  await env.DB.prepare(
    `UPDATE attempts SET id = ?, started_at = ?, draw_json = ? WHERE id = ? AND status = 'open'
       AND NOT EXISTS (SELECT 1 FROM oral_takes WHERE attempt_id = attempts.id)
       AND NOT EXISTS (SELECT 1 FROM oral_followups WHERE attempt_id = attempts.id)
       AND NOT EXISTS (SELECT 1 FROM answer_grades WHERE attempt_id = attempts.id)`)
    .bind(id, nowIso(), draw ? JSON.stringify(draw) : null, attempt.id).run();
  // not changed: it holds an answer, or another tab got here first
  return (await loadAttempt(env, id)) || (await loadAttempt(env, attempt.id)) || attempt;
}

async function startAttempt(request, env, h) {
  const b = await h.body(request);
  const student = await studentFor(env, h, b.code);
  if (!student) return noStudent(h);
  const scope = await loadScope(env, String(b.scope || ''));
  if (!scope) throw new h.HttpError(400, 'unknown test: its answer keys may not be on the server yet');
  const lang = LANGS.includes(b.lang) ? b.lang : LANGS.includes(student.lang) ? student.lang : 'en';
  // The degree oral is for the master's tracks (and the JTS track); a course oral
  // is open to every track, as optional practice below the master's level
  // (Dr. Cook, 12 Dec 2026): worker/grading/oral.js oralAllowed.
  if (isOralScope(scope) && !oralAllowed(trackOf(student), scope.type))
    return h.json({ error: "the degree oral exam is for students on a master's track", track: trackOf(student) }, 403);
  // A course of one track ("Systematic Theology II: Contextual", JTS): its unit exams, tests and oral open to that track only,
  // and to no one where the track is closed (worker/jts-gate.js).
  const only = onlyTrack(scope.code || catalog.courses[scope.slug]?.code);
  if (only && (trackOf(student) !== only || !jtsOpen(env)))
    return h.json({ error: 'this course is for students on the JTS Transfer Associate track', track: trackOf(student) }, 403);
  // The degree oral opens once the degree's courses are on the record.
  if (scope.type === 'od') {
    const done = withJts((await env.DB.prepare('SELECT code, track, jts_at FROM course_completions WHERE student_id = ?').bind(student.id).all()).results);
    const plan = scope.degree === 'thm' ? await loadThmStudyPlan(env, student.id) : null;
    const why = degreeShortfall(scope.degree, done, trackOf(student), plan?.substitutions);
    if (why) return h.json({ error: "finish the degree's courses first", shortfall: why }, 409);
  }

  const recent = (await env.DB.prepare(
    'SELECT * FROM attempts WHERE student_id = ? AND scope = ? AND shadow = 0 ORDER BY started_at DESC, rowid DESC LIMIT 5')
    .bind(student.id, scope.scope).all()).results ?? [];
  const crossVersionLock = await readingFamilyLock(env, student.id, scope);
  if (crossVersionLock) return familyLockReply(h, crossVersionLock);
  const open = recent.find((a) => a.status === 'open');
  const pending = recent.find((a) => a.status === 'pending');
  const locked = recent.find((a) => a.locked_until && Date.parse(a.locked_until) > Date.now());
  let attempt = open || pending;
  if (attempt && attempt === open && isOralScope(scope)) attempt = await freshOral(env, attempt, scope);
  if (!attempt && locked)
    return h.json({ error: 'locked after a failed attempt', lock: { until: locked.locked_until, kind: locked.lock_kind }, track: locked.track }, 423);
  // An open sitting follows a deliberate profile change. Submitted/pending
  // attempts keep the level at which they were submitted.
  const track = trackOf(student);
  if (attempt && attempt.status === 'open' && (attempt.lang !== lang || attempt.track !== track)) {
    await env.DB.prepare("UPDATE attempts SET lang = ?, track = ? WHERE id = ? AND status = 'open'").bind(lang, track, attempt.id).run();
    // A simultaneous submission may have closed it while the profile loaded.
    attempt = await loadAttempt(env, attempt.id);
    if (!attempt) return attemptGone(h);
  }
  // Master's tracks: one unit, textbook or readings test open at a time. A sitting
  // left open longer than the window no longer blocks (it was abandoned).
  if (!attempt && env.MASTERS_PACE !== 'off' && isMasters(track) && MASTERS_MIN_TEST_MIN[scope.type]) {
    const since = new Date(Date.now() - MASTERS_OPEN_WINDOW_MIN * 60000).toISOString();
    const other = (await env.DB.prepare(
      "SELECT scope, started_at FROM attempts WHERE student_id = ? AND shadow = 0 AND status = 'open' AND scope != ? AND started_at > ? ORDER BY started_at DESC LIMIT 20")
      .bind(student.id, scope.scope, since).all()).results ?? [];
    const busy = other.find((a) => MASTERS_MIN_TEST_MIN[(parseScope(a.scope) || {}).type]);
    if (busy) return h.json({ error: 'another test is open: finish and submit it first', otherOpen: busy.scope }, 409);
  }
  if (!attempt) {
    const id = crypto.randomUUID();
    // the degree oral's questions come from this student's own courses, and are kept with the attempt
    const draw = scope.type === 'od' ? await degreeDraw(env, student.id, id, (await watchStatus(env, student.id)).watched) : null;
    if (draw && !draw.qids.length) throw new h.HttpError(400, "unknown test: its answer keys may not be on the server yet");
    await env.DB.prepare(
      `INSERT INTO attempts (id, student_id, scope, track, lang, shadow, status, started_at${draw ? ', draw_json' : ''}) VALUES (?, ?, ?, ?, ?, 0, 'open', ?${draw ? ', ?' : ''})`)
      .bind(id, student.id, scope.scope, trackOf(student), lang, nowIso(), ...(draw ? [JSON.stringify(draw)] : [])).run();
    attempt = await loadAttempt(env, id);
  }
  return h.json(await attemptView(env, attempt, scope));
}

async function answerMC(request, env, h) {
  const b = await h.body(request);
  const student = await studentFor(env, h, b.code);
  if (!student) return noStudent(h);
  const attempt = await ownAttempt(env, h, student, b.attemptId);
  if (!attempt) return attemptGone(h);
  if (attempt.status !== 'open') return attemptClosed(h);
  const qid = String(b.qid || '');
  const choice = b.choice;
  if (!Number.isInteger(choice) || choice < 0 || choice > 9) throw new h.HttpError(400, 'choice must be a whole number');
  const scope = await loadScope(env, attempt.scope);
  if (!scope) throw new h.HttpError(409, 'the test is no longer on the server');
  const crossVersionLock = await readingFamilyLock(env, student.id, scope);
  if (crossVersionLock) return familyLockReply(h, crossVersionLock);
  const banked = await bankedFor(env, student.id, attempt.scope, attempt.id);
  if (banked.mc || !scope.qids.mc.includes(qid)) throw new h.HttpError(400, 'that question is not part of this attempt');
  const key = (await loadKeys(env, [qid])).get(qid);
  if (!key) throw new h.HttpError(409, 'the answer key is not on the server');
  const options = pick(key.key.options, attempt.lang) || [];
  if (choice >= options.length) throw new h.HttpError(400, 'choice is not one of the options');

  const right = choice === key.key.answer;
  const t = nowIso();
  await env.DB.prepare(
    `INSERT INTO answer_grades (attempt_id, student_id, qid, kind, lang, answer_text, verdict, graded_by, created_at, graded_at)
     VALUES (?, ?, ?, 'mc', ?, ?, ?, 'exact', ?, ?) ON CONFLICT(attempt_id, qid) DO NOTHING`)
    .bind(attempt.id, student.id, qid, attempt.lang, String(choice), right ? 'right' : 'wrong', t, t).run();
  // The first answer stands, whoever wrote it: read back what is stored, and
  // say which choice that was -- a retried click whose first reply was lost
  // may name another option, and the page must show the one recorded.
  // The attempt is open, so the reply is the verdict only (disclosureOf):
  // never the right option or its explanation.
  const stored = await env.DB.prepare('SELECT verdict, answer_text FROM answer_grades WHERE attempt_id = ? AND qid = ?').bind(attempt.id, qid).first();
  return h.json({ right: stored.verdict === 'right', choice: Number(stored.answer_text) });
}

async function gradeAnswers(request, env, h) {
  const b = await h.body(request);
  const student = await studentFor(env, h, b.code);
  if (!student) return noStudent(h);
  const attempt = await ownAttempt(env, h, student, b.attemptId);
  if (!attempt) return attemptGone(h);
  if (attempt.status !== 'open') return attemptClosed(h);
  if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > MAX_ITEMS) throw new h.HttpError(400, `send 1 to ${MAX_ITEMS} items`);
  const scope = await loadScope(env, attempt.scope);
  if (!scope) throw new h.HttpError(409, 'the test is no longer on the server');
  const crossVersionLock = await readingFamilyLock(env, student.id, scope);
  if (crossVersionLock) return familyLockReply(h, crossVersionLock);

  if (isOralScope(scope) && oralTimeUp(attempt)) return h.json({ error: 'time is up', timeUp: true }, 409);

  const rows = await env.DB.prepare('SELECT * FROM answer_grades WHERE attempt_id = ?').bind(attempt.id).all();
  const items = itemsOf(scope, attempt, rows.results ?? []);
  const banked = await bankedFor(env, student.id, attempt.scope, attempt.id);
  const allowed = new Set([...items.fill, ...items.sa]);
  const seen = new Set();
  const asked = [];
  for (const it of b.items) {
    if (!it || typeof it.qid !== 'string' || typeof it.answer !== 'string') throw new h.HttpError(400, 'each item needs a qid and an answer (text)');
    if (!allowed.has(it.qid)) throw new h.HttpError(400, 'that question is not part of this attempt');
    if (seen.has(it.qid)) throw new h.HttpError(400, 'a question appears twice');
    seen.add(it.qid);
    const isFill = items.fill.includes(it.qid);
    if (isFill && it.answer.length > MAX_FILL_CHARS) throw new h.HttpError(400, `an answer is longer than ${MAX_FILL_CHARS} characters`);
    asked.push({ ...it, kind: isFill ? 'fill' : 'sa' });
  }
  // A written answer that is too long is the student's to shorten: say which one, so the page can point at it.
  // A final's essays may be longer, as its meta row says (never beyond MAX_ESSAY_CHARS).
  const saMax = scope.type === 'fn' && Number.isInteger(scope.meta?.maxChars) ? Math.min(Math.max(scope.meta.maxChars, MAX_SA_CHARS), MAX_ESSAY_CHARS) : MAX_SA_CHARS;
  const tooLong = asked.filter((a) => a.kind === 'sa' && a.answer.length > saMax).map((a) => a.qid);
  if (tooLong.length) return h.json({ error: `an answer is longer than ${saMax} characters`, tooLong, max: saMax }, 422);

  // What is already settled: a banked short answer or fill-in, or an answer given earlier in this attempt.
  const done = new Map((rows.results ?? []).map((r) => [r.qid, r]));
  const bankedFill = new Set((banked.fill || []).filter((q) => items.fill.includes(q)));
  const fresh = asked.filter((a) => !done.has(a.qid) && !(a.kind === 'sa' && banked.sa.includes(a.qid)) && !(a.kind === 'fill' && bankedFill.has(a.qid)));
  // Validate the whole batch before grading any item. Students may expand and
  // resend in this same open sitting; no failed grade or lockout is written.
  // An oral answer is what this server wrote down from the recording, or one the page marks typed.
  const typedNow = [];
  if (isOralScope(scope)) {
    for (const a of fresh) {
      const mode = modeOf(await takesOf(env, attempt.id, a.qid), a.answer, (b.items.find((x) => x.qid === a.qid) || {}).typed, await isExempt(env, student.id));
      if (!mode) return h.json({ error: 'an oral answer must be the transcript of its recording', notSpoken: a.qid }, 422);
      if (mode === 'typed') typedNow.push(a);
    }
  }
  const short = fresh.filter((a) => a.kind === 'sa' && a.answer.trim() && wordCount(a.answer) < MIN_SA_WORDS + (env.MASTERS_PACE !== 'off' && isMasters(attempt.track) ? MASTERS_EXTRA_SA_WORDS : 0));
  if (short.length) return h.json({ error: canned('short', attempt.lang), needsExpansion: short.map((a) => a.qid) }, 422);
  if (fresh.length && (await gradedThisHour(env, student.id)) + fresh.length > HOURLY_CAP)
    return h.json({ error: 'too many answers graded this hour. Wait a while and try again.' }, 429, { 'retry-after': '600' });

  for (const a of typedNow) await recordTyped(env, attempt, a.qid, a.answer);
  let graded = [];
  if (fresh.length) {
    const keys = await loadKeys(env, fresh.map((a) => a.qid));
    if (fresh.some((a) => !keys.get(a.qid))) throw new h.HttpError(409, 'the answer key is not on the server');
    const entries = fresh.map((a) => ({ qid: a.qid, kind: a.kind, answer: a.answer, key: keys.get(a.qid).key, rubricVersion: keys.get(a.qid).rubricVersion, maxChars: saMax }));
    graded = await gradeWritten(env, attempt, entries);
  }
  const byQid = new Map(graded.map((g) => [g.qid, g]));
  // An item answered earlier keeps its first grade. The attempt is open, so
  // the reply is the verdict only (disclosureOf): never the answer wanted.
  const disclosure = disclosureOf(attempt);
  return h.json({
    items: asked.map((a) => {
      if (byQid.has(a.qid)) return byQid.get(a.qid);
      const was = done.get(a.qid);
      if (was) return { qid: a.qid, gradeId: was.id, verdict: was.verdict, feedback: feedbackFor(was, disclosure), gradedBy: was.graded_by };
      return { qid: a.qid, verdict: a.kind === 'fill' ? 'right' : 'met', feedback: null, banked: true };
    }),
  });
}

async function submit(request, env, h, attemptId) {
  const b = await h.body(request);
  const student = await studentFor(env, h, b.code);
  if (!student) return noStudent(h);
  const attempt = await ownAttempt(env, h, student, attemptId);
  if (!attempt) return attemptGone(h);
  const written = writtenOf(b);
  if (attempt.status !== 'open') return h.json(await view(env, attempt, written));
  const scope = await loadScope(env, attempt.scope);
  const crossVersionLock = await readingFamilyLock(env, student.id, scope);
  if (crossVersionLock) return familyLockReply(h, crossVersionLock);
  const earliest = scope && env.MASTERS_PACE !== 'off' ? earliestSubmit(attempt.track, scope.type, attempt.started_at) : null;
  if (earliest) return h.json({ error: 'too soon to submit this test', earliest }, 425);
  const r = await settle(env, attempt.id, { submitting: true, written });
  return h.json(r.result);
}

/* The student's own short answers on a track where they are not graded,
   { qid: text }, sent so the server can tell which model answers were earned
   (attempts.js modelAnswersOf). Read, never stored. */
const MAX_WRITTEN = 40;
function writtenOf(b) {
  const w = b && b.written;
  if (!w || typeof w !== 'object' || Array.isArray(w)) return null;
  const out = {};
  for (const [q, t] of Object.entries(w).slice(0, MAX_WRITTEN)) if (typeof q === 'string' && typeof t === 'string') out[q] = t.slice(0, MAX_SA_CHARS + 1);
  return out;
}

async function view(env, attempt, written = null) {
  const scope = await loadScope(env, attempt.scope);
  return await resultOf(env, attempt, scope, undefined, { written });
}

/* POST /api/attempt/<id>/review: where the attempt stands, as GET says, and
   the model answers of a passed reflection attempt for the questions the
   student answered in `written`. Changes nothing. */
async function review(request, env, h, attemptId) {
  const b = await h.body(request);
  const student = await studentFor(env, h, h.headerCode(request) ?? b.code);
  if (!student) return noStudent(h);
  const attempt = await ownAttempt(env, h, student, attemptId);
  if (!attempt) return attemptGone(h);
  return h.json(await view(env, attempt, writtenOf(b)));
}

async function collect(request, env, h, attemptId) {
  const url = new URL(request.url);
  const student = await studentFor(env, h, h.headerCode(request) ?? url.searchParams.get('code'));
  if (!student) return noStudent(h);
  let attempt = await ownAttempt(env, h, student, attemptId);
  if (!attempt) return attemptGone(h);
  if (attempt.status === 'pending') {
    // A pending item may have been graded by a person since: settle if nothing is left waiting.
    const scope = await loadScope(env, attempt.scope);
    if (scope && (await standing(env, attempt, scope)).verdict.status !== 'pending') {
      await settle(env, attempt.id);
      attempt = await loadAttempt(env, attempt.id);
    }
  }
  return h.json(await view(env, attempt));
}

async function appeal(request, env, h) {
  const b = await h.body(request);
  const student = await studentFor(env, h, b.code);
  if (!student) return noStudent(h);
  let gradeId = Number(b.gradeId);
  if (!Number.isInteger(gradeId) && typeof b.attemptId === 'string' && typeof b.qid === 'string') {
    // the page may name the answer by its attempt and question instead
    gradeId = (await env.DB.prepare('SELECT id FROM answer_grades WHERE attempt_id = ? AND qid = ? AND student_id = ?').bind(b.attemptId, b.qid, student.id).first())?.id;
  }
  if (!Number.isInteger(gradeId)) throw new h.HttpError(400, 'gradeId is required');
  const note = h.str(b.note, 1000, { field: 'note' });
  const g = await env.DB.prepare(
    `SELECT g.id, g.kind, g.verdict, g.student_id, a.shadow FROM answer_grades g JOIN attempts a ON a.id = g.attempt_id WHERE g.id = ?`).bind(gradeId).first();
  if (!g || g.student_id !== student.id || g.shadow) return h.fail(404, 'no such answer');
  if (!['fill', 'sa'].includes(g.kind) || !['not_met', 'partly', 'wrong'].includes(g.verdict))
    throw new h.HttpError(409, 'only a written answer that did not meet the standard can be sent for review');
  const open = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM appeals WHERE student_id = ? AND status = 'open'`).bind(student.id).first())?.n || 0;
  if (open >= OPEN_APPEALS_MAX) return h.json({ error: `you already have ${OPEN_APPEALS_MAX} reviews waiting. Wait for a result before asking for another.` }, 429);
  const dup = await env.DB.prepare(`SELECT 1 FROM appeals WHERE grade_id = ? AND status = 'open'`).bind(gradeId).first();
  if (dup) return h.json({ ok: true, already: true });
  await env.DB.prepare('INSERT INTO appeals (grade_id, student_id, note, status, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(gradeId, student.id, note, 'open', nowIso()).run();
  return h.json({ ok: true });
}

/* The production trial. The browser keeps grading as it did and sends what it
   did; the server grades the same answers and records them, flagged shadow.
   Students see nothing, credit is untouched, nothing is locked. */
async function shadow(request, env, ctx, h) {
  const b = await h.body(request);
  const student = await studentFor(env, h, b.code);
  if (!student) return noStudent(h);
  const scope = await loadScope(env, String(b.scope || ''));
  if (!scope || scope.type === 'fn') throw new h.HttpError(400, 'unknown test');
  if (!Array.isArray(b.answers) || b.answers.length > MAX_SHADOW) throw new h.HttpError(400, `send up to ${MAX_SHADOW} answers`);
  const lang = LANGS.includes(b.lang) ? b.lang : LANGS.includes(student.lang) ? student.lang : 'en';
  const all = new Set([...scope.qids.mc, ...scope.qids.fill, ...scope.qids.sa]);
  const answers = [];
  const seen = new Set();
  for (const a of b.answers) {
    if (!a || typeof a.qid !== 'string' || !all.has(a.qid) || seen.has(a.qid)) continue;
    seen.add(a.qid);
    const kind = scope.qids.mc.includes(a.qid) ? 'mc' : scope.qids.fill.includes(a.qid) ? 'fill' : 'sa';
    if (kind === 'mc') { if (Number.isInteger(a.choice)) answers.push({ qid: a.qid, kind, choice: a.choice }); continue; }
    if (typeof a.answer === 'string') answers.push({ qid: a.qid, kind, answer: a.answer.slice(0, kind === 'fill' ? MAX_FILL_CHARS : MAX_SA_CHARS) });
  }
  const clientResult = JSON.stringify(b.clientResult ?? null).slice(0, 4000);
  const work = shadowWork(env, student, scope, lang, answers, clientResult).catch((e) => console.error('shadow error', e && e.stack || e));
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(work); else await work;
  return h.json({ ok: true });
}

export async function shadowWork(env, student, scope, lang, answers, clientResult) {
  const id = crypto.randomUUID();
  const t = nowIso();
  await env.DB.prepare(
    `INSERT INTO attempts (id, student_id, scope, track, lang, shadow, status, started_at, submitted_at, client_result)
     VALUES (?, ?, ?, ?, ?, 1, 'open', ?, ?, ?)`).bind(id, student.id, scope.scope, trackOf(student), lang, t, t, clientResult).run();
  const attempt = await loadAttempt(env, id);
  const mc = answers.filter((a) => a.kind === 'mc');
  const keys = await loadKeys(env, answers.map((a) => a.qid));
  for (const a of mc) {
    const k = keys.get(a.qid);
    if (!k) continue;
    await env.DB.prepare(
      `INSERT INTO answer_grades (attempt_id, student_id, qid, kind, lang, answer_text, verdict, graded_by, created_at, graded_at)
       VALUES (?, ?, ?, 'mc', ?, ?, ?, 'exact', ?, ?) ON CONFLICT(attempt_id, qid) DO NOTHING`)
      .bind(id, student.id, a.qid, lang, String(a.choice), a.choice === k.key.answer ? 'right' : 'wrong', t, t).run();
  }
  const written = answers.filter((a) => a.kind !== 'mc' && keys.get(a.qid));
  if (written.length && (await gradedThisHour(env, student.id)) + written.length <= HOURLY_CAP) {
    for (let i = 0; i < written.length; i += MAX_ITEMS) {
      const part = written.slice(i, i + MAX_ITEMS);
      await gradeWritten(env, attempt, part.map((a) => ({ qid: a.qid, kind: a.kind, answer: a.answer, key: keys.get(a.qid).key, rubricVersion: keys.get(a.qid).rubricVersion })));
    }
  }
  await settle(env, id, { submitting: true });
}
