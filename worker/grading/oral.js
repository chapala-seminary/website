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
 *   { qid, answer: <the transcript> } -- or { qid, answer, typed: true } for a
 *   student CTS has excused from speaking (oral_exemptions; kept as "typed").
 *   POST /api/oral/followup { code, attemptId, qid } -> { question }
 *        after the answer is graded, the AI asks one follow-up question built
 *        on what the student said (the strongest check that it is their own)
 *   POST /api/oral/transcribe?...&part=followup, then
 *   POST /api/oral/followup/answer { code, attemptId, qid, answer, typed? } -> { verdict }
 *   A question counts only when the answer AND its follow-up meet the standard.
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
 * Who sits it (Dr. Cook, 12 Dec 2026): any student may sit a course oral.
 * On the master's tracks (Th.M., M.Div., JTS) it is a requirement of every
 * unit course from 2027-01-01T06:00:00Z (src/data/required-from.json; the
 * catalog's assessments carry it as kind "oral", slug oral-<pages>), under
 * the same rule as the ministry paper (worker/awards.js testCounts): a
 * master's completion the record held before that moment stays valid
 * without it, and a pass recorded at any time -- before the date too --
 * satisfies it. For a Certificate or Associate student it is optional
 * practice: it counts toward nothing and holds nothing. The single-page
 * courses (Counseling, Narrative Preaching, Preaching, Ethics) have no
 * course oral: their questions are not unit questions this scope can draw.
 */
import { isMasters } from './rules.js';
import { addUsage, runModel, modelsOf, aiAvailable, parseJson, replyText, maxTokensFor } from './model.js';
import { LANG_NAMES } from './prompt.js';
import { wordCount } from './text.js';

export const ORAL = {
  questions: 5,
  pass: 4,
  answerSeconds: 600,   // a technical cap on one recording, not a race: slower speakers are not penalized (Dr. Cook, 5 Dec)
  minutes: 120,
  takes: 3,
  startSeconds: 60,      // to begin speaking once a question shows; then no race (Dr. Cook, 5 Dec)
  followupMinWords: 8,
  lockHours: 24,
  maxAudioBytes: 4 * 1024 * 1024,
};
/* The degree oral (Dr. Cook, 5 Dec 2026): before a Th.M., M.Div. or (21 Dec 2026) JTS Transfer Associate is awarded,
   ten questions from across the courses the student completed, with the same
   follow-ups. It applies whenever the degree is awarded, whenever the courses
   were finished. Scope od:<degree>; the draw is kept on the attempt (draw_json). */
export const DEGREE_ORAL = { questions: 10, pass: 8, minutes: 180 };
/* The JTS Transfer Associate needs the degree oral too (Dr. Cook, 21 Dec 2026). */
export const DEGREES_WITH_ORAL = ['thm', 'mdiv', 'jts'];
export const degreeOralSlug = (degree) => `oral-degree-${degree}`;
export const isOralScope = (scope) => !!scope && (scope.type === 'or' || scope.type === 'od');

export const WHISPER_MODEL = '@cf/openai/whisper-large-v3-turbo';
const WHISPER_TIMEOUT_MS = 45000;

/** Who may sit an oral. The degree oral (type 'od'): the master's tracks and
 *  the JTS track. A course oral (type 'or'): every track (Dr. Cook, 12 Dec
 *  2026) -- for a Certificate or Associate student it is optional practice
 *  that counts toward nothing and holds nothing (worker/awards.js asks for it
 *  only at a master's level). Without a type, the degree rule. */
export const oralAllowed = (track, type = 'od') => type === 'or' || isMasters(track) || track === 'jts';

/** The completion slug an oral pass is recorded under (textbook_results). */
export const oralSlug = (pages) => `oral-${String(pages).toLowerCase()}`;

/** When the sitting closes (ms), from the attempt's start. */
export const oralDeadline = (attempt) => Date.parse(attempt.started_at) + (/^od:/.test(attempt.scope || '') ? DEGREE_ORAL.minutes : ORAL.minutes) * 60000;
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

/** The questions an oral attempt asks, in order: one from each of n different
 *  groups (units of a course; courses of a degree), then more from the groups
 *  drawn when there are fewer than n. */
export function drawOral(saQids, attemptId, scopeName, n = ORAL.questions, groupOf = unitOf) {
  const rnd = seeded(`${attemptId}|${scopeName}|oral`);
  const byUnit = new Map();
  for (const q of saQids) { const u = groupOf(q); if (!byUnit.has(u)) byUnit.set(u, []); byUnit.get(u).push(q); }
  const pools = shuffled([...byUnit.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), rnd).map((u) => shuffled(byUnit.get(u), rnd));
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

export async function takesOf(env, attemptId, qid, part = 'main') {
  return (await env.DB.prepare("SELECT id, transcript, mode, created_at FROM oral_takes WHERE attempt_id = ? AND qid = ? AND part = ? ORDER BY id")
    .bind(attemptId, qid, part).all()).results ?? [];
}

/** Whether CTS has excused this student from speaking (oral_exemptions). */
export async function isExempt(env, studentId) {
  try { return !!(await env.DB.prepare('SELECT 1 FROM oral_exemptions WHERE student_id = ?').bind(studentId).first()); }
  catch { return false; }
}

/** How a sent answer was given: 'spoken' when it is one of this server's
 *  transcripts for that question, 'typed' when the page says so and CTS has
 *  excused the student from speaking, else null (refused). */
export function modeOf(takes, answer, typed, exempt = false) {
  const a = String(answer ?? '').trim();
  if (takes.some((t) => t.mode === 'spoken' && t.transcript === a)) return 'spoken';
  return typed === true && exempt ? 'typed' : null;
}

export async function recordTyped(env, attempt, qid, answer, part = 'main') {
  await env.DB.prepare("INSERT INTO oral_takes (attempt_id, student_id, qid, part, mode, transcript, created_at) VALUES (?, ?, ?, ?, 'typed', ?, ?)")
    .bind(attempt.id, attempt.student_id, qid, part, String(answer).trim(), new Date().toISOString()).run();
}

/** The follow-ups of an attempt: qid -> [round 1, round 2], in order. */
export async function followupsOf(env, attemptId) {
  const rows = (await env.DB.prepare('SELECT qid, round, question, answer, mode, verdict, feedback, graded_by, created_at FROM oral_followups WHERE attempt_id = ? ORDER BY qid, round')
    .bind(attemptId).all()).results ?? [];
  const out = new Map();
  for (const r of rows) { if (!out.has(r.qid)) out.set(r.qid, []); out.get(r.qid).push(r); }
  return out;
}

/** Whether this attempt is the closer kind (a watched student's degree oral). */
export const watchedAttempt = (attempt) => { try { return !!JSON.parse(attempt.draw_json || 'null')?.watched; } catch { return false; } };

/** The follow-up a question needs now: the unanswered one, a second round (a
 *  watched student always; anyone whose first follow-up fell short gets one
 *  more chance), or null when the question is finished. */
export function nextFollowup(fus, watched) {
  if (!fus || !fus.length) return { round: 1, row: null };
  const last = fus[fus.length - 1];
  if (last.answer == null) return { round: last.round, row: last };
  if (fus.length === 1 && (watched || last.verdict === 'not_met')) return { round: 2, row: null };
  return null;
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
  if (!isOralScope(scope)) throw new h.HttpError(400, 'not an oral exam');
  if (oralTimeUp(attempt)) return h.json({ error: 'time is up', timeUp: true }, 409);
  const qid = String(url.searchParams.get('qid') || '');
  const part = url.searchParams.get('part') === 'followup' ? 'followup' : 'main';
  const rows = (await env.DB.prepare('SELECT qid FROM answer_grades WHERE attempt_id = ?').bind(attempt.id).all()).results ?? [];
  if (!itemsOf(scope, attempt, rows).sa.includes(qid)) throw new h.HttpError(400, 'that question is not part of this attempt');
  if (part === 'main' && rows.some((r) => r.qid === qid)) throw new h.HttpError(409, 'this question is already answered');
  let since = '';
  if (part === 'followup') {
    const nx = nextFollowup((await followupsOf(env, attempt.id)).get(qid), watchedAttempt(attempt));
    if (!nx || !nx.row) throw new h.HttpError(409, 'there is no follow-up question waiting');
    since = nx.row.created_at;
  }
  const takes = (await takesOf(env, attempt.id, qid, part)).filter((t) => !since || t.created_at >= since);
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
  // What the page saw (it says so itself, so these are flags for a person to weigh, never a verdict).
  const num = (v, max) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null; };
  await env.DB.prepare("INSERT INTO oral_takes (attempt_id, student_id, qid, part, mode, transcript, away, wait_s, created_at) VALUES (?, ?, ?, ?, 'spoken', ?, ?, ?, ?)")
    .bind(attempt.id, student.id, qid, part, transcript, num(request.headers.get('x-cts-away'), 999) ?? 0, num(request.headers.get('x-cts-wait'), 86400), new Date().toISOString()).run();
  return h.json({ transcript, takesLeft: ORAL.takes - takes.length - 1 });
}

/* ---- the follow-up question ------------------------------------------------- */

const FALLBACK = {
  en: 'Explain in your own words why this matters, and give one example from a church or a life you know.',
  es: 'Explique con sus propias palabras por qué esto importa y dé un ejemplo de una iglesia o una vida que usted conozca.',
  fr: 'Expliquez avec vos propres mots pourquoi cela compte, et donnez un exemple tiré d’une Église ou d’une vie que vous connaissez.',
  sw: 'Eleza kwa maneno yako mwenyewe kwa nini jambo hili ni muhimu, na utoe mfano mmoja kutoka kanisa au maisha unayoyajua.',
  pt: 'Explique com suas próprias palavras por que isso importa e dê um exemplo de uma igreja ou de uma vida que você conhece.',
  ta: 'இது ஏன் முக்கியம் என்பதை உங்கள் சொந்த வார்த்தைகளில் விளக்கி, உங்களுக்குத் தெரிந்த ஒரு சபை அல்லது வாழ்க்கையிலிருந்து ஒரு உதாரணம் கொடுங்கள்.',
  ht: 'Eksplike ak pwòp mo pa w poukisa sa enpòtan, epi bay yon egzanp nan yon legliz oswa yon lavi ou konnen.',
  id: 'Jelaskan dengan kata-kata Anda sendiri mengapa hal ini penting, dan berikan satu contoh dari gereja atau kehidupan yang Anda kenal.',
};
const FALLBACK2 = {
  en: 'Take another part of your answer and explain how you would teach it to a new believer.',
  es: 'Tome otra parte de su respuesta y explique cómo la enseñaría a un nuevo creyente.',
  fr: 'Prenez une autre partie de votre réponse et expliquez comment vous l’enseigneriez à un nouveau croyant.',
  sw: 'Chukua sehemu nyingine ya jibu lako na ueleze jinsi ungemfundisha mwamini mpya.',
  pt: 'Pegue outra parte da sua resposta e explique como a ensinaria a um novo crente.',
  ta: 'உங்கள் பதிலின் வேறொரு பகுதியை எடுத்து, அதை ஒரு புதிய விசுவாசிக்கு எப்படிக் கற்பிப்பீர்கள் என்று விளக்குங்கள்.',
  ht: 'Pran yon lòt pati nan repons ou epi eksplike kijan ou ta anseye l bay yon nouvo kwayan.',
  id: 'Ambil bagian lain dari jawaban Anda dan jelaskan bagaimana Anda akan mengajarkannya kepada seorang percaya baru.',
};
export const FOLLOWUP_ASK = `You are an oral examiner for Chapala Theological Seminary, a Christian seminary. A master's student has just answered an exam question aloud; you have the question, the faculty's notes on a good answer, and what the student said (written down by speech recognition, so expect small errors).
Ask ONE short follow-up question (at most 30 words) that shows whether the student truly understands what they said: ask why, ask for an example or an application, or ask them to connect a point THEY made to Scripture or to the course. Build on their own words. Never reveal or hint at the faculty's notes. Never take a side on a doctrine Christians debate; if the topic is debated, ask them to explain a view fairly. Write the question in the language named in the request.
Reply with JSON only: {"question": "..."}`;
export const FOLLOWUP_GRADE = `You grade a follow-up answer in an oral exam at Chapala Theological Seminary, a Christian seminary. You have the original question, the faculty's notes, the student's first answer, the follow-up question, and the student's spoken answer to it (written down by speech recognition, so expect small errors).
Decide whether the follow-up answer shows that the student understands what they said. Be generous with accent, grammar, simple wording, transcription errors and short answers that are to the point; do not reward length. Answer "met" when it addresses the follow-up and shows understanding. Answer "not_met" only when it does not address the follow-up, is clearly wrong, or shows the student does not understand their own first answer. Never judge which side of a doctrine Christians debate the student holds.
Reply with JSON only: {"verdict": "met" | "not_met", "feedback": "one sentence to the student, in the language named in the request"}`;

async function askModel(env, system, payload, maxTokens) {
  if (!aiAvailable(env)) return null;
  const { primary, fallback } = modelsOf(env);
  for (const model of [primary, fallback]) {
    try {
      const res = await runModel(env, model, { messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(payload) }],
        max_tokens: maxTokensFor(model, maxTokens), temperature: 0.2 }, { timeoutMs: 20000 });
      const usage = (res && res.usage) || {};
      await addUsage(env, model, { calls: 1, input: Number(usage.prompt_tokens) || 0, output: Number(usage.completion_tokens) || 0 });
      const parsed = parseJson(replyText(res));
      if (parsed) return { parsed, model };
    } catch (e) {
      await addUsage(env, model, { calls: 1, errors: 1 });
      console.error('oral follow-up model error', e && e.message);
    }
  }
  return null;
}

async function ownOpenOral(request, env, h, deps, b) {
  const id = await h.resolveCode(env, b.code);
  if (!id) throw new h.HttpError(400, 'a student code is required');
  const student = await deps.loadStudent(env, id);
  if (!student) return { reply: h.fail(404, 'no record for that student code') };
  const attempt = await deps.loadAttempt(env, String(b.attemptId || ''));
  if (!attempt || attempt.student_id !== student.id) return { reply: h.fail(404, 'no such attempt') };
  if (attempt.status !== 'open') throw new h.HttpError(409, 'this attempt is already submitted');
  const scope = await deps.loadScope(env, attempt.scope);
  if (!isOralScope(scope)) throw new h.HttpError(400, 'not an oral exam');
  if (oralTimeUp(attempt)) return { reply: h.json({ error: 'time is up', timeUp: true }, 409) };
  const qid = String(b.qid || '');
  const main = await env.DB.prepare('SELECT answer_text, verdict FROM answer_grades WHERE attempt_id = ? AND qid = ?').bind(attempt.id, qid).first();
  const rows = (await env.DB.prepare('SELECT qid FROM answer_grades WHERE attempt_id = ?').bind(attempt.id).all()).results ?? [];
  if (!deps.itemsOf(scope, attempt, rows).sa.includes(qid)) throw new h.HttpError(400, 'that question is not part of this attempt');
  if (!main) throw new h.HttpError(409, 'answer the question first');
  return { student, attempt, scope, qid, main };
}

/** POST /api/oral/followup: the follow-up the question needs now -> { question, round }, or { done: true }. */
export async function followupRoute(request, env, h, deps) {
  const b = await h.body(request);
  const o = await ownOpenOral(request, env, h, deps, b);
  if (o.reply) return o.reply;
  const fus = (await followupsOf(env, o.attempt.id)).get(o.qid) || [];
  const nx = nextFollowup(fus, watchedAttempt(o.attempt));
  if (!nx) return h.json({ done: true });
  if (nx.row) return h.json({ question: nx.row.question, round: nx.round });
  const lang = o.attempt.lang || 'en';
  const key = (await deps.loadKeys(env, [o.qid])).get(o.qid)?.key || {};
  const pickL = (obj) => (obj && (obj[lang] || obj.en)) || '';
  const before = fus.map((f) => ({ follow_up: f.question, answer: f.answer }));
  const asked = await askModel(env, FOLLOWUP_ASK, { kind: 'oral-followup', language: LANG_NAMES?.[lang] || lang,
    question: pickL(key.prompt), faculty_notes: pickL(key.model), student_answer: o.main.answer_text,
    ...(before.length ? { earlier_follow_ups: before, instruction: 'Ask a different follow-up from the earlier one, probing another part of the answer.' } : {}) }, 200);
  let question = asked && typeof asked.parsed.question === 'string' ? asked.parsed.question.trim().slice(0, 400) : '';
  if (!question) question = (nx.round === 2 ? FALLBACK2[lang] || FALLBACK2.en : FALLBACK[lang] || FALLBACK.en);
  await env.DB.prepare('INSERT INTO oral_followups (attempt_id, student_id, qid, round, question, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(attempt_id, qid, round) DO NOTHING')
    .bind(o.attempt.id, o.student.id, o.qid, nx.round, question, new Date().toISOString()).run();
  const stored = ((await followupsOf(env, o.attempt.id)).get(o.qid) || []).find((f) => f.round === nx.round);
  return h.json({ question: stored.question, round: nx.round });
}

/** Grade one follow-up answer. A model that cannot answer gives the student the
 *  benefit of the doubt ("met", graded_by "ungraded"), shown to staff as a flag. */
export async function gradeFollowup(env, deps, attempt, qid, fu, mainText) {
  const lang = attempt.lang || 'en';
  const key = (await deps.loadKeys(env, [qid])).get(qid)?.key || {};
  const pickL = (obj) => (obj && (obj[lang] || obj.en)) || '';
  const r = await askModel(env, FOLLOWUP_GRADE, { kind: 'oral-followup-grade', language: LANG_NAMES?.[lang] || lang,
    question: pickL(key.prompt), faculty_notes: pickL(key.model), first_answer: mainText, followup_question: fu.question, followup_answer: fu.answer }, 200);
  const v = r && (r.parsed.verdict === 'met' || r.parsed.verdict === 'not_met') ? r.parsed.verdict : null;
  const verdict = v || 'met', by = v ? r.model : 'ungraded';
  const feedback = v && typeof r.parsed.feedback === 'string' ? r.parsed.feedback.slice(0, 400) : null;
  await env.DB.prepare('UPDATE oral_followups SET verdict = ?, feedback = ?, graded_by = ? WHERE attempt_id = ? AND qid = ? AND round = ?')
    .bind(verdict, feedback, by, attempt.id, qid, fu.round || 1).run();
  return { verdict, feedback };
}

/** POST /api/oral/followup/answer -> { verdict, round } */
export async function followupAnswerRoute(request, env, h, deps) {
  const b = await h.body(request);
  const o = await ownOpenOral(request, env, h, deps, b);
  if (o.reply) return o.reply;
  const nx = nextFollowup((await followupsOf(env, o.attempt.id)).get(o.qid), watchedAttempt(o.attempt));
  if (!nx || !nx.row) throw new h.HttpError(409, 'there is no follow-up question waiting');
  const fu = nx.row;
  const answer = String(b.answer ?? '').trim();
  const takes = (await takesOf(env, o.attempt.id, o.qid, 'followup')).filter((t) => t.created_at >= fu.created_at);
  const mode = modeOf(takes, answer, b.typed, await isExempt(env, o.student.id));
  if (!mode) return h.json({ error: 'an oral answer must be the transcript of its recording', notSpoken: o.qid }, 422);
  if (wordCount(answer) < ORAL.followupMinWords) return h.json({ error: 'too short', needsExpansion: [o.qid] }, 422);
  if (mode === 'typed') await recordTyped(env, o.attempt, o.qid, answer, 'followup');
  const upd = await env.DB.prepare('UPDATE oral_followups SET answer = ?, mode = ?, answered_at = ? WHERE attempt_id = ? AND qid = ? AND round = ? AND answer IS NULL')
    .bind(answer, mode, new Date().toISOString(), o.attempt.id, o.qid, fu.round).run();
  if (!upd.meta?.changes) return h.json({ round: fu.round, already: true });
  const g = await gradeFollowup(env, deps, o.attempt, o.qid, { ...fu, answer }, o.main.answer_text);
  return h.json({ verdict: g.verdict, round: fu.round });
}

/** Where an oral stands, question by question. A question counts when its
 *  answer meets the standard and so do its follow-ups: for most students the
 *  first follow-up, or the second chance after it; on the closer degree oral
 *  (watched) both follow-ups. Used by attempts.js standing(). */
export function oralCounts(items, rows, followups, watched = false) {
  let met = 0, pending = 0;
  const metSet = new Set();
  for (const q of items.sa) {
    const main = rows.find((r) => r.qid === q && r.kind === 'sa');
    const fus = followups.get(q) || [];
    const st = (f) => f.verdict || (f.answer != null ? 'pending' : null);
    const vs = fus.map(st);
    const fuMet = watched ? fus.length >= 2 && vs.every((v) => v === 'met') : vs.includes('met');
    const fuMaybe = vs.includes('pending') && (watched ? !vs.includes('not_met') : true);
    const mv = main?.verdict;
    if (mv === 'met' && fuMet) { met++; metSet.add(q); }
    else if ((mv === 'pending' && (fuMet || fuMaybe)) || (mv === 'met' && fuMaybe)) pending++;
  }
  return { met, pending, metSet };
}

/* ---- the closer degree oral: who is watched ----------------------------------- */

export const WATCH_RULES = { unitsInADay: 10, legacyShare: 0.5, legacyMin: 20, oralGaps: 2 };

/** Whether a student gets the closer degree oral, and why. A staff decision
 *  (watch or clear) stands; otherwise the rules decide, and a hit is recorded
 *  so staff can see it. */
export async function watchStatus(env, studentId) {
  const row = await env.DB.prepare('SELECT reason, source, cleared, approved_at FROM oral_watch WHERE student_id = ?').bind(studentId).first();
  if (row) return { watched: !row.cleared, reason: row.reason, source: row.source, approved: !!row.approved_at };
  const reasons = [];
  const day = await env.DB.prepare('SELECT substr(completed_at, 1, 10) AS d, COUNT(*) AS n FROM unit_progress WHERE student_id = ? GROUP BY d ORDER BY n DESC LIMIT 1').bind(studentId).first();
  if (day && day.n > WATCH_RULES.unitsInADay) reasons.push(`${day.n} units recorded on ${day.d}`);
  const mix = await env.DB.prepare("SELECT COUNT(*) AS n, SUM(source = 'legacy') AS legacy FROM unit_progress WHERE student_id = ?").bind(studentId).first();
  if (mix && mix.n >= WATCH_RULES.legacyMin && mix.legacy / mix.n > WATCH_RULES.legacyShare) reasons.push(`${mix.legacy} of ${mix.n} units imported from the old site`);
  const gaps = await env.DB.prepare(`SELECT COUNT(*) AS n FROM answer_grades o JOIN attempts a ON a.id = o.attempt_id
    WHERE o.student_id = ? AND (a.scope LIKE 'or:%' OR a.scope LIKE 'od:%') AND o.kind = 'sa' AND o.verdict = 'not_met'
      AND EXISTS (SELECT 1 FROM answer_grades w JOIN attempts b ON b.id = w.attempt_id
        WHERE w.student_id = o.student_id AND w.qid = o.qid AND w.verdict = 'met' AND b.scope LIKE 'u:%')`).bind(studentId).first();
  if (gaps && gaps.n >= WATCH_RULES.oralGaps) reasons.push(`${gaps.n} spoken answers fell short where the written answer met the standard`);
  if (!reasons.length) return { watched: false };
  const reason = reasons.join('; ');
  await env.DB.prepare("INSERT INTO oral_watch (student_id, reason, source, set_at) VALUES (?, ?, 'auto', ?) ON CONFLICT(student_id) DO NOTHING")
    .bind(studentId, reason, new Date().toISOString()).run();
  return { watched: true, reason, source: 'auto', approved: false };
}
