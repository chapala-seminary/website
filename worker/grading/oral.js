/* The oral exam at the end of a course (Dr. Cook, 5 Dec 2026): for the
 * master's tracks (and the JTS track once it exists). The student answers
 * aloud; Workers AI writes down what was said (Whisper), and the words are
 * graded like any short answer, against the same private keys as the unit
 * tests (worker/grading/model.js). Page: /CTSOralExam.html?course=<slug>.
 *
 *   scope "or:<pages>"   the course whose unit pages are <pages> (e.g. or:CTSST)
 *   POST /api/oral/transcribe?attempt=<id>&qid=<qid>
 *        header x-cts-code: the student code
 *        body: the recording itself (audio/webm, audio/mp4, audio/ogg, audio/wav)
 *        -> { transcript, takesLeft }
 *   the answer is then sent to POST /api/grade like any short answer, with
 *   { qid, answer: <the transcript> } -- or { qid, answer, typed: true } when
 *   the student cannot use a microphone (kept, and marked "typed").
 *
 * The rules:
 *   - ORAL.questions questions, each from a different unit where the course
 *     has enough, drawn anew for every attempt (seeded by the attempt id, so
 *     the draw needs no column of its own); ORAL.pass must meet the standard;
 *   - nothing is banked from an earlier attempt: a retake is a new oral;
 *   - the whole sitting has ORAL.minutes from the moment it opened: after
 *     that nothing more is graded or transcribed, and Submit settles what
 *     was answered (the page also gives each answer ORAL.answerSeconds);
 *   - at most ORAL.takes recordings per question; an answer already graded
 *     cannot be recorded again;
 *   - a spoken answer must be, word for word, a transcript this server made
 *     for that question in that attempt. Editing it makes it typed;
 *   - a failed oral waits ORAL.lockHours before the next try;
 *   - the recording is never stored: it is sent to Whisper and dropped. The
 *     transcript is the student's answer, kept as every written answer is
 *     (oral_takes, answer_grades) and removed by Delete My Record.
 * It is not yet a requirement of any credential (worker/awards.js does not
 * list it): Dr. Cook sets the date once he has tried it.
 */
import { isMasters } from './rules.js';
import { addUsage } from './model.js';

export const ORAL = {
  questions: 5,
  pass: 4,
  answerSeconds: 600,   // a technical cap on one recording, not a race: slower speakers are not penalized (Dr. Cook, 5 Dec)
  minutes: 120,
  takes: 3,
  lockHours: 24,
  maxAudioBytes: 4 * 1024 * 1024,
};
export const WHISPER_MODEL = '@cf/openai/whisper-large-v3-turbo';
const WHISPER_TIMEOUT_MS = 45000;

/** Who may sit an oral: the master's tracks, and the JTS track once there is one. */
export const oralAllowed = (track) => isMasters(track) || track === 'jts';

/** The completion slug an oral pass is recorded under (textbook_results). */
export const oralSlug = (pages) => `oral-${String(pages).toLowerCase()}`;

/** When the sitting closes (ms), from the attempt's start. */
export const oralDeadline = (attempt) => Date.parse(attempt.started_at) + ORAL.minutes * 60000;
export const oralTimeUp = (attempt, now = Date.now()) => now > oralDeadline(attempt);

const unitOf = (qid) => { const m = /^u:[^/]+\/(\d+)\//.exec(qid); return m ? Number(m[1]) : 0; };

function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled(list, rnd) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** The questions an oral attempt asks, in order: one from each of ORAL.questions
 *  different units, then (a course with fewer units) more from the units drawn. */
export function drawOral(saQids, attemptId, scopeName, n = ORAL.questions) {
  const rnd = seeded(`${attemptId}|${scopeName}|oral`);
  const byUnit = new Map();
  for (const q of saQids) { const u = unitOf(q); if (!byUnit.has(u)) byUnit.set(u, []); byUnit.get(u).push(q); }
  const pools = shuffled([...byUnit.keys()].sort((a, b) => a - b), rnd).map((u) => shuffled(byUnit.get(u), rnd));
  const out = [];
  for (let round = 0; out.length < n && pools.some((p) => p.length > round); round++)
    for (const p of pools) { if (out.length >= n) break; if (p[round]) out.push(p[round]); }
  return out;
}

/* ---- the recording -------------------------------------------------------- */

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** What was said, or throws. In the test suite (AI_FAKE) the "recording" is
 *  the text itself, so a test can say exactly what the student said. */
export async function transcribe(env, bytes, lang) {
  if (env.AI_FAKE) return new TextDecoder().decode(bytes).trim();
  if (!env.AI || typeof env.AI.run !== 'function') throw new Error('no speech model');
  const run = env.AI.run(WHISPER_MODEL, { audio: toBase64(bytes), task: 'transcribe', ...(lang ? { language: lang } : {}) });
  let timer;
  const res = await Promise.race([run, new Promise((_, no) => { timer = setTimeout(() => no(new Error('speech model timed out')), WHISPER_TIMEOUT_MS); })])
    .finally(() => clearTimeout(timer));
  await addUsage(env, WHISPER_MODEL, { calls: 1 });
  const text = res && (typeof res.text === 'string' ? res.text : Array.isArray(res.segments) ? res.segments.map((s) => s.text).join(' ') : '');
  return String(text || '').replace(/\s+/g, ' ').trim();
}

export async function takesOf(env, attemptId, qid) {
  return (await env.DB.prepare("SELECT id, transcript, mode FROM oral_takes WHERE attempt_id = ? AND qid = ? ORDER BY id")
    .bind(attemptId, qid).all()).results ?? [];
}

/** How a sent answer was given: 'spoken' when it is one of this server's
 *  transcripts for that question, 'typed' when the page says so, else null. */
export function modeOf(takes, answer, typed) {
  const a = String(answer ?? '').trim();
  if (takes.some((t) => t.mode === 'spoken' && t.transcript === a)) return 'spoken';
  return typed === true ? 'typed' : null;
}

export async function recordTyped(env, attempt, qid, answer) {
  await env.DB.prepare("INSERT INTO oral_takes (attempt_id, student_id, qid, mode, transcript, created_at) VALUES (?, ?, ?, 'typed', ?, ?)")
    .bind(attempt.id, attempt.student_id, qid, String(answer).trim(), new Date().toISOString()).run();
}

/** POST /api/oral/transcribe. `deps` are the helpers routes.js already has. */
export async function transcribeRoute(request, env, h, deps) {
  const { loadStudent, loadAttempt, loadScope, itemsOf } = deps;
  const url = new URL(request.url);
  const id = await h.resolveCode(env, request.headers.get('x-cts-code'));
  if (!id) throw new h.HttpError(400, 'a student code is required');
  const student = await loadStudent(env, id);
  if (!student) return h.fail(404, 'no record for that student code');
  const attempt = await loadAttempt(env, url.searchParams.get('attempt'));
  if (!attempt || attempt.student_id !== student.id) return h.fail(404, 'no such attempt');
  if (attempt.status !== 'open') throw new h.HttpError(409, 'this attempt is already submitted');
  const scope = await loadScope(env, attempt.scope);
  if (!scope || scope.type !== 'or') throw new h.HttpError(400, 'not an oral exam');
  if (oralTimeUp(attempt)) return h.json({ error: 'time is up', timeUp: true }, 409);
  const qid = String(url.searchParams.get('qid') || '');
  const rows = (await env.DB.prepare('SELECT qid FROM answer_grades WHERE attempt_id = ?').bind(attempt.id).all()).results ?? [];
  if (!itemsOf(scope, attempt, rows).sa.includes(qid)) throw new h.HttpError(400, 'that question is not part of this attempt');
  if (rows.some((r) => r.qid === qid)) throw new h.HttpError(409, 'this question is already answered');
  const takes = await takesOf(env, attempt.id, qid);
  if (takes.length >= ORAL.takes) return h.json({ error: 'no recordings left for this question', takesLeft: 0 }, 429);

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length) throw new h.HttpError(400, 'the recording is empty');
  if (bytes.length > ORAL.maxAudioBytes) throw new h.HttpError(413, 'the recording is too long');
  let transcript;
  try { transcript = await transcribe(env, bytes, attempt.lang); }
  catch (e) {
    console.error('oral transcription failed', e && e.message);
    return h.json({ error: 'the recording could not be written down. Try again.', retry: true }, 503);
  }
  if (!transcript) return h.json({ error: 'no words were heard in the recording', takesLeft: ORAL.takes - takes.length }, 422);
  await env.DB.prepare("INSERT INTO oral_takes (attempt_id, student_id, qid, mode, transcript, created_at) VALUES (?, ?, ?, 'spoken', ?, ?)")
    .bind(attempt.id, student.id, qid, transcript, new Date().toISOString()).run();
  return h.json({ transcript, takesLeft: ORAL.takes - takes.length - 1 });
}
