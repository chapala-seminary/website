import {canonicalReadingScope} from '../src/lib/reading-bank-scope.mjs';
import { SENDABLE_EMAIL, oneLine } from './email-address.js';
import { loadThmStudyPlan } from './study-plans.js';
import { SITE_LANGUAGES } from '../src/lib/languages.mjs';
import { canonicalCountry } from '../src/lib/countries.mjs';
/* Chapala Theological Seminary — student records API.
 *
 * A plain fetch handler with no framework and no dependencies, so it runs
 * unchanged as a Pages Function, as a Worker with static assets, or in a test.
 *
 * Shape of the system, decided in claude/cms-and-student-records.md:
 *
 *   localStorage is primary.  It is instant, works offline, and is what every
 *   existing student already has.  This API mirrors it so that clearing a
 *   browser or picking up a different phone is no longer the end of a degree.
 *   If this API is down, the site keeps working exactly as it does today.
 *
 * Identity is a student code.  No email infrastructure, no passwords.  The
 * cost is that the code is a bearer credential: whoever holds it holds the
 * record.  That is why codes are 50 bits of entropy rather than a counter,
 * why a wrong code is never distinguished from a missing one, and why there
 * is a delete path.
 *
 * Merging is monotonic.  A unit passed on any device stays passed and keeps
 * its earliest completion time.  Nothing this API does can take progress away
 * from a student, which makes a stale or offline device harmless.
 */

import { activationEnvironment } from './test-activation.js';
import { jtsOpen } from './jts-gate.js';
import { testContext, browserRequiredFrom } from './test-context.js';
import { gradingRoute } from './grading/routes.js';
import { assignmentRoute } from './assignments.js';
import { DEGREES_WITH_ORAL, degreeOralSlug, watchStatus } from './grading/oral.js';
import { isLive, legacySyncOpen, legacyCohortMember } from './grading/mode.js';
import { completeCourseIfDone, completeSingleIfDone, loadStudent } from './grading/attempts.js';
import { SINGLES } from './grading/singles.js';
import { courseShortfall, textbookShortfall, exemptionsFor, degreeShortfall, resolveCourse, studentLevel, canonicalCode, certificateLevel, DEGREES, onlyTrack, withJts } from './awards.js';
import catalog from './catalog.json';
import { emailConfigured, emailLogOnly, sendEmail, verificationEmail, certificateEmail, codeEmail } from './email.js';
import { sendWelcome } from './outreach.js';
import { notify, notifyBatch, retryFailed } from './notify.js';
import { awardTitle, officialTitle } from './award-names.js';

const MAX = { name: 120, email: 160, country: 80, track: 24, goal: 400, heard: 40, title: 200, course: 64, code: 40 };
const TRACKS = new Set(['cert', 'certificate', 'associate', 'thm', 'mdiv', 'jts']);
// Older pages store some tracks under short names (the unit-page sign-up saves
// Associate as "ad"). Accept them and record the full name, so those students
// still reach the seminary record instead of being refused.
const TRACK_ALIAS = { ad: 'associate', assoc: 'associate', mth: 'thm' };
const trackName = (t) => TRACK_ALIAS[t] || t;
// The language a student reads in, from the language switch (cts_lang). Anything
// else is dropped rather than refused: it is a preference, not a record.
const lang = (v) => (SITE_LANGUAGES.includes(v) ? v : null);
const LEVELS = new Set(['course', 'certificate', 'associate', 'thm', 'mdiv', 'jts']);

/* Crockford base32 without I, L, O and U: no character can be confused with
 * another when a student reads a code off one screen and types it into
 * another, and no four letters can accidentally spell anything. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function newCode(len) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let out = '';
  for (const b of bytes) out += ALPHABET[b % 32];
  return out;
}
const studentCode = () => `CTS-${newCode(4)}-${newCode(4)}-${newCode(4)}`;   // 60 bits
const verifyCode = () => newCode(10);                                        // 50 bits

/* Students will type these with spaces, lower case, or the wrong dashes. */
function normaliseCode(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.toUpperCase().replace(/[^0-9A-Z]/g, '')
    .replace(/I/g, '1').replace(/L/g, '1').replace(/O/g, '0').replace(/U/g, 'V');
  const m = /^CTS([0-9A-Z]{12})$/.exec(s);
  return m ? `CTS-${m[1].slice(0, 4)}-${m[1].slice(4, 8)}-${m[1].slice(8)}` : null;
}
/* The record a code stands for. A student who registered twice has had the
   second record merged into the first (migrations/0010_merged_students.sql,
   tools/merge-duplicate-students.sql); the merged record stays, pointing at
   the first, so the code saved in that student's other browser keeps working
   and syncs to the one record. Every lookup by code goes through here. */
async function resolveCode(env, raw) {
  const id = normaliseCode(raw);
  if (!id) return null;
  const row = await env.DB.prepare('SELECT merged_into FROM students WHERE id = ?').bind(id).first();
  return row?.merged_into || id;
}
function normaliseVerify(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.toUpperCase().replace(/[^0-9A-Z]/g, '')
    .replace(/I/g, '1').replace(/L/g, '1').replace(/O/g, '0').replace(/U/g, 'V');
  return /^[0-9A-Z]{10}$/.test(s) ? s : null;
}

const now = () => new Date().toISOString();
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
const fail = (status, error) => json({ error }, status);

function str(v, max, { required = false, field = 'field' } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw new HttpError(400, `${field} is required`);
    return null;
  }
  if (typeof v !== 'string') throw new HttpError(400, `${field} must be text`);
  const t = v.trim();
  if (!t && required) throw new HttpError(400, `${field} is required`);
  if (t.length > max) throw new HttpError(400, `${field} is longer than ${max} characters`);
  return t || null;
}
/* Whether the student holds a bachelor's degree (migrations/0022): asked, never required. */
const bachelorOf = (v) => (v === 'yes' || v === 'no' ? v : null);

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function body(request) {
  if (!/^application\/json/.test(request.headers.get('content-type') || ''))
    throw new HttpError(415, 'send application/json');
  const text = await request.text();
  if (text.length > 512 * 1024) throw new HttpError(413, 'payload too large');
  try { return JSON.parse(text || '{}'); }
  catch { throw new HttpError(400, 'body is not valid JSON'); }
}

/* ---- reading and merging a student's state ------------------------------ */

async function loadState(env, id) {
  const student = await env.DB.prepare(
    'SELECT id, name, email, email_verified_at, country, track, goal, heard, bachelor, lang, created_at, updated_at FROM students WHERE id = ?')
    .bind(id).first();
  if (!student) return null;
  const [progress, completions, certs, textbooks, honors, unitPasses] = await Promise.all([
    env.DB.prepare('SELECT course, unit, completed_at FROM unit_progress WHERE student_id = ? ORDER BY course, unit').bind(id).all(),
    env.DB.prepare('SELECT code, track, completed_at, jts_at, source FROM course_completions WHERE student_id = ? ORDER BY code').bind(id).all(),
    env.DB.prepare('SELECT verify_code, level, course, title, issued_at, revoked_at FROM certificates WHERE student_id = ? ORDER BY issued_at').bind(id).all(),
    env.DB.prepare('SELECT textbook, passed_at FROM textbook_results WHERE student_id = ? ORDER BY textbook').bind(id).all(),
    // before migration 0020 is applied there is no table: no honors, not a failed load
    env.DB.prepare('SELECT course, data, recorded_at FROM honors_readings WHERE student_id = ? ORDER BY course').bind(id).all().catch(() => ({ results: [] })),
    env.DB.prepare("SELECT scope, track FROM attempts WHERE student_id = ? AND status = 'passed' AND shadow = 0 AND scope >= 'u:' AND scope < 'u;'").bind(id).all(),
  ]);
  // Each completion carries the track it was earned on and the course name
  // the certificate page wrote, so a device restored from a code can rebuild
  // the lists the degree pages count (cts_mdiv_done_codes, cts_degree_courses)
  // and not only the gating list. The degrees are computed here once, by the
  // same rules that issue them, for the privacy page and the tracker.
  const done = (completions.results ?? []).map(r => ({
    code: r.code, track: r.track ?? null, name: catalog.completions[r.code]?.name ?? null, completed_at: r.completed_at,
    ...(r.source === 'transfer' ? { transfer: true } : {}),   // accepted from another school (worker/transfers.js)
    ...(r.jts_at ? { jts: true } : {}),       // also passed in full on the JTS track (migration 0025)
  }));
  const counted = withJts(completions.results ?? []);
  const thmStudyPlan = await loadThmStudyPlan(env, id);
  const degrees = {};
  for (const level of Object.keys(DEGREES)) degrees[level] = degreeShortfall(level, counted, studentLevel(student.track, student.goal), thmStudyPlan?.substitutions) === null;
  return {
    student,
    thmStudyPlan,
    requiredFrom: browserRequiredFrom(env),
    progress: progress.results ?? [],
    doneCodes: done.map(d => d.code),
    completions: done,
    degrees,
    certificates: certs.results ?? [],
    // the textbook tests passed (migration 0009): a course's completion on the
    // master's tracks waits for its textbook's (worker/awards.js)
    textbooks: textbooks.results ?? [],
    // honors reading attestations (migration 0020): optional, on the student's
    // honor, never credit; kept so a new browser shows "with honors" too
    honors: honors.results ?? [],
    // The required-reading tests this record does not need: a master's
    // completion of the course it held before the test was activated
    // (worker/awards.js exemptBefore). The browser keeps them so its pages say
    // what the record says (cts-sync.js). Never a pass: passes are above.
    exemptions: exemptionsFor(counted, testContext(env, counted)),
    // The highest level each unit was passed at live, Associate and above
    // (#298): a new device, or one from before the pages stored it, would
    // otherwise take the course's level for every unit and reopen units the
    // student already passed at the master's level (cts-level-gate.js).
    unitLevels: unitLevelsOf(unitPasses.results ?? []),
  };
}

const UNIT_RANK = { assoc: 1, thm: 2, mdiv: 2, jts: 2 };
const SLUG_OF_PAGES = new Map(Object.entries(catalog.courses || {}).map(([slug, c]) => [c.pages, slug]));
function unitLevelsOf(rows) {
  const best = new Map();
  for (const r of rows) {
    const m = /^u:([^/]+)\/(\d+)$/.exec(String(r.scope || ''));
    const course = m && SLUG_OF_PAGES.get(m[1]);
    const level = studentLevel(r.track);
    const rank = UNIT_RANK[level];
    if (!course || !rank) continue;
    const key = `${course}/${m[2]}`;
    // a JTS pass is named over a Th.M. or M.Div. one: only it counts toward JTS credit beside a held course (27 Dec 2026)
    if (!best.has(key) || UNIT_RANK[best.get(key).track] < rank || (level === 'jts' && UNIT_RANK[best.get(key).track] === rank)) best.set(key, { course, unit: Number(m[2]), track: level === 'mdiv' ? 'thm' : level });
  }
  return [...best.values()];
}

/* Honors readings the browser holds (cts_honors_v1:<course>). They are the
 * student's own attestation, not graded credit, so they are kept in every
 * grading mode. The first one recorded for a course stands. */
function honorsRows(id, raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Map();
  for (const h of raw.slice(0, 200)) {
    if (!h || typeof h !== 'object') continue;
    const course = String(h.course || '');
    if (!/^[A-Za-z0-9]{1,40}$/.test(course) || seen.has(course)) continue;
    const data = typeof h.data === 'string' ? h.data : '';
    if (!data || data.length > 4000) continue;
    try { if (!JSON.parse(data) || typeof JSON.parse(data) !== 'object') continue; } catch { continue; }
    seen.set(course, data);
  }
  return [...seen].map(([course, data]) => [id, course, data, now()]);
}

/* A textbook test passed on any device stays passed, with the earliest time
 * either side knows about -- the same rule as a unit. */
function textbookRows(id, raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Map();
  for (const t of raw.slice(0, 200)) {
    if (!t || typeof t !== 'object') continue;
    const slug = String(t.slug || t.textbook || '').toLowerCase();
    if (!/^[a-z]{2,40}$/.test(slug)) continue;
    // A final or a ministry paper is recorded only by the server (worker/assignments.js, grading/attempts.js).
    if (catalog.assessments?.[slug]) continue;
    const at = typeof t.passedAt === 'string' && !Number.isNaN(Date.parse(t.passedAt)) ? new Date(t.passedAt).toISOString() : now();
    const prev = seen.get(slug);
    if (!prev || at < prev) seen.set(slug, at);
  }
  return [...seen].map(([slug, at]) => [id, slug, at]);
}

/* A unit passed on any device stays passed, and keeps the earliest completion
 * time either side knows about. That is the whole conflict-resolution story,
 * and it is why an offline or stale device can never cost a student progress. */
function progressRows(id, raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Map();
  for (const p of raw.slice(0, 5000)) {
    if (!p || typeof p !== 'object') continue;
    const course = str(p.course, MAX.course, { field: 'course' });
    const unit = Number(p.unit);
    if (!course || !Number.isInteger(unit) || unit < 0 || unit > 200) continue;
    const at = typeof p.completedAt === 'string' && !Number.isNaN(Date.parse(p.completedAt))
      ? new Date(p.completedAt).toISOString() : now();
    const key = `${course}\u0000${unit}`;
    const prev = seen.get(key);
    if (!prev || at < prev.at) seen.set(key, { course, unit, at });
  }
  return [...seen.values()].map(v => [id, v.course, v.unit, v.at]);
}

/* doneCodes is the gating list every browser has kept; completionTracks is
 * {CODE: 'mdiv'|'thm'} from the master's lists the certificate pages keep
 * alongside it. A browser that sends the map knows its lists, so a code
 * missing from them was earned on the certificate track -- that is what the
 * lists mean. A browser that sends no map at all predates it (or the sync
 * client is older), and there the student's own track is the best answer.
 * 'jts' (the JTS Transfer Associate, cts_jts_done_codes) ranks with the master's
 * levels: it is done to the same standard. Where the JTS track is closed (the
 * live site until the JTS agreement is signed, worker/jts-gate.js) a browser
 * cannot record a course at level jts either: the declared level is ignored. */
const RANK = { cert: 0, assoc: 1, thm: 2, mdiv: 2, jts: 2 };
function completionRows(id, raw, tracks, studentTrack, jtsAllowed = true) {
  if (!Array.isArray(raw)) return [];
  const sent = tracks && typeof tracks === 'object';
  const t = sent ? tracks : {};
  const fallback = !sent && (studentTrack === 'thm' || studentTrack === 'mdiv' || studentTrack === 'jts') ? studentTrack : 'cert';
  const out = new Map();
  for (const c of raw.slice(0, 500)) {
    const code = str(c, MAX.code, { field: 'done code' });
    if (!code || !/^[A-Z0-9_]+$/i.test(code)) continue;
    // today's code for an old one; a code that is not a course is not kept
    const up = canonicalCode(code);
    if (!up) continue;
    const declared = String(t[code.toUpperCase()] ?? t[code] ?? t[up] ?? '').toLowerCase();
    let track = declared === 'thm' || declared === 'mdiv' || declared === 'assoc' || (declared === 'jts' && jtsAllowed) ? declared : fallback;
    const named = certificateLevel(code);      // CTSOTSTHMCERTIFICATE was earned on the Th.M.
    if (named && RANK[named] > RANK[track]) track = named;
    if (onlyTrack(up) && onlyTrack(up) !== track) continue;   // a course of one track is recorded on that track only
    const had = out.get(up);                   // an old and a new code for one course: keep the higher level
    if (had && (RANK[had[2]] > RANK[track] || (RANK[had[2]] === RANK[track] && had[2] !== 'jts'))) continue;
    out.set(up, [id, up, track, now()]);
  }
  return [...out.values()];
}

/* ---- routes -------------------------------------------------------------- */

async function register(request, env, ctx) {
  const b = await body(request);
  const name = oneLine(str(b.name, MAX.name, { required: true, field: 'name' }));
  const track = trackName((str(b.track, MAX.track, { required: true, field: 'track' }) || '').toLowerCase());
  if (!TRACKS.has(track)) throw new HttpError(400, 'track must be one of: ' + [...TRACKS].join(', '));
  if (track === 'jts' && !jtsOpen(env)) throw new HttpError(400, 'the JTS track is not open yet');

  /* Registering twice (Wayne, 5 Oct 2026: six students had two records).
     Email is optional again (Wayne, 19 Oct 2026): a student with no address
     enrolls and studies. An address that is present must look like one.
     A live record with the same email is usually the same person on a new
     browser, often typing the name differently (Wayne, 18 Dec 2026: 101
     addresses held 215 records, 76 of them under differing names), so no
     second record is made: the page offers to email that address its code
     instead (/api/code/email), and never hands the code back here -- the
     email is unverified, and a code given to whoever typed an address would
     give away that student's record. Two people can share an address (a
     study-group coordinator's, a household's): they choose "Register
     separately", which is `separate: true`. No email never matches another
     record. Existing codes and addresses are left
     as they are; a later blank sync does not erase a stored address. */
  const email = str(b.email, MAX.email, { field: 'email' });
  if (email && !EMAIL_RE.test(email)) throw new HttpError(400, 'that does not look like an email address');
  if (b.separate !== true && email) {
    const same = await env.DB.prepare(
      `SELECT 1 FROM students WHERE merged_into IS NULL AND lower(trim(email)) = ? LIMIT 1`)
      .bind(email.toLowerCase().trim()).first();
    if (same) return json({ existing: true, error: 'a student record already has this email' }, 409);
  }

  const t = now();
  // A collision at 60 bits is not going to happen, but a silent overwrite of
  // somebody's record if it did is not a risk worth carrying for three lines.
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = studentCode();
    const res = await env.DB.prepare(
      `INSERT INTO students (id, name, email, country, track, goal, heard, bachelor, lang, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`)
      .bind(id, name, email, canonicalCountry(str(b.country, MAX.country, { field: 'country' })),
        track, str(b.goal, MAX.goal, { field: 'goal' }), str(b.heard, MAX.heard, { field: 'heard' }), bachelorOf(b.bachelor), lang(b.lang), t, t).run();
    if (res.meta?.changes) {
      /* The welcome note (worker/outreach.js sendWelcome; Wayne, 12 Nov 2026):
         after the response, so registering never waits on the mail service
         or fails because of it. No address, no note. */
      if (email) {
        const welcome = welcomeWithinLimits(request, env, id, email);
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(welcome); else await welcome;
      }
      return json({ code: id, student: (await loadState(env, id)).student }, 201);
    }
  }
  throw new HttpError(503, 'could not allocate a student code, please try again');
}

/* Registering always works; only the note is limited (EMAIL_SENDS). Never throws. */
async function welcomeWithinLimits(request, env, id, email) {
  if (env.WELCOME_MODE !== 'send') return;
  try {
    if (await reserveEmail(request, env, 'welcome', email)) await sendWelcome(env, id);
    else console.log('welcome note not sent: limit reached');
  } catch (e) { console.error('welcome note error', e && e.stack || e); }
}

async function sync(request, env) {
  const b = await body(request);
  const id = await resolveCode(env, b.code);
  if (!id) throw new HttpError(400, 'a student code is required');

  const exists = await env.DB.prepare(
    'SELECT id, name, email, email_verified_at, country, track, goal, lang, created_at FROM students WHERE id = ?').bind(id).first();
  if (!exists) return fail(404, 'no record for that student code');

  const statements = [];
  const s = b.student;
  // A code since merged into another record adds its progress there but does
  // not rewrite who the student is: its browser still holds the details of
  // the record that was merged away, and the merge kept the better of the two.
  const viaMerged = normaliseCode(b.code) !== id;
  if (s && typeof s === 'object' && !viaMerged) {
    // Identity is last-writer-wins; progress is never overwritten. Renaming
    // yourself is something a student does on purpose, losing a passed unit
    // is not. The one exception is a VERIFIED email: only /api/email/confirm
    // changes it, so a stale device cannot swap it for an address nobody
    // confirmed.
    const name = oneLine(str(s.name, MAX.name, { field: 'name' }));
    const track = trackName((str(s.track, MAX.track, { field: 'track' }) || '').toLowerCase()) || null;
    if (track && !TRACKS.has(track)) throw new HttpError(400, 'unknown track: ' + track);
    if (track === 'jts' && !jtsOpen(env)) throw new HttpError(400, 'the JTS track is not open yet');
    // The track and goal change only when the student chose them on purpose
    // (Change track, the sign-up form: trackChange). Every routine save resends
    // the browser's copy, and an old device's "Certificate" used to overwrite a
    // master's student's record, so their next exams were graded and their
    // courses recorded at Certificate level (#298, #292, #239).
    const chosen = s.trackChange === true;
    statements.push(env.DB.prepare(
      `UPDATE students SET name = COALESCE(?, name),
         email = CASE WHEN email_verified_at IS NULL THEN COALESCE(?, email) ELSE email END,
         country = COALESCE(?, country), track = COALESCE(?, track),
         goal = CASE WHEN ? THEN ? ELSE goal END, heard = COALESCE(?, heard), bachelor = COALESCE(?, bachelor), lang = COALESCE(?, lang), updated_at = ? WHERE id = ?`)
      .bind(name, str(s.email, MAX.email, { field: 'email' }), canonicalCountry(str(s.country, MAX.country, { field: 'country' })),
        chosen ? track : null, chosen && Object.hasOwn(s, 'goal') ? 1 : 0, str(s.goal, MAX.goal, { field: 'goal' }) || '', str(s.heard, MAX.heard, { field: 'heard' }), bachelorOf(s.bachelor), lang(b.lang), now(), id));
  }

  // Browsers resend their full record. D1 counts an UPDATE as a write even
  // when the value stays the same, so conflict handlers only update a pass
  // whose date is earlier, or a completion whose earned level rises.
  /* GRADING_MODE=live (docs/ai-grading.md section 7): the server is the grader of
     record. A browser's report of what it passed is not credit, so nothing
     below is written from it. The student's details above are still kept, and
     the reply carries the server's own records. In shadow mode, and in a Worker
     with no GRADING_MODE, this is exactly what it always was.
     During the cutover window (LEGACY_SYNC_UNTIL, worker/grading/mode.js) a
     live Worker still takes a pre-switch record's units and textbook passes
     from the browser, as legacy credit -- but not one it has already sat a
     live test for, so the window cannot undo a live result -- and works out
     any completion from them itself; it takes no completion or level from
     the browser's lists. */
  const live = isLive(env, request);
  const legacy = live && legacySyncOpen(env, request) && legacyCohortMember(env, request, exists.created_at);
  const imports = !live || legacy;
  let progressNow = imports ? progressRows(id, b.progress) : [];
  let textbookClaims = imports ? textbookRows(id, b.textbooks) : [];
  if (legacy && (progressNow.length || textbookClaims.length)) {
    const sat = (await env.DB.prepare(
      `SELECT a.scope, k.data_json FROM attempts a LEFT JOIN grading_keys k ON k.qid = a.scope || '/meta/0'
       WHERE a.student_id = ? AND a.shadow = 0`).bind(id).all()).results ?? [];
    const scopes = new Set(sat.map((r) => canonicalReadingScope(r.scope)));
    const singleUnits = new Set();
    for (const r of sat) {
      try { const m = r.data_json ? JSON.parse(r.data_json) : null; if (m && m.course && m.unit != null) singleUnits.add(`${m.course}\u0000${Number(m.unit)}`); } catch { /* not a single-page course */ }
    }
    progressNow = progressNow.filter(([, course, unit]) => {
      const pages = catalog.courses[course]?.pages;
      return !(pages && scopes.has(`u:${pages}/${unit}`)) && !singleUnits.has(`${course}\u0000${unit}`);
    });
    textbookClaims = textbookClaims.filter(([, slug]) => !scopes.has(`tb:${slug}`) && !scopes.has(`rd:${slug}`));
  }
  for (const row of progressNow)
    statements.push(env.DB.prepare(
      `INSERT INTO unit_progress (student_id, course, unit, completed_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(student_id, course, unit) DO UPDATE SET completed_at = excluded.completed_at
       WHERE excluded.completed_at < unit_progress.completed_at`)
      .bind(...row));

  const textbookRowsNow = textbookClaims;
  for (const row of textbookRowsNow)
    statements.push(env.DB.prepare(
      `INSERT INTO textbook_results (student_id, textbook, passed_at) VALUES (?, ?, ?)
       ON CONFLICT(student_id, textbook) DO UPDATE SET passed_at = excluded.passed_at
       WHERE excluded.passed_at < textbook_results.passed_at`)
      .bind(...row));

  // In a batch of their own, after the record's: a Worker deployed before
  // migration 0020 is applied loses only the honors, never the sync.
  const honorsStatements = honorsRows(id, b.honors).map((row) => env.DB.prepare(
    `INSERT INTO honors_readings (student_id, course, data, recorded_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(student_id, course) DO NOTHING`).bind(...row));

  // A completion's level only rises: a row with none takes the first any
  // device reports, and a Certificate or Associate completion is raised when a
  // device reports it done at a higher level (the student did the further
  // work). A stale device reporting a lower level changes nothing.
  // A JTS completion is a different track, not a higher level (Dr. Cook,
  // 2 Dec 2026): 'jts' is written only for a course the record does not hold,
  // never over an existing row, and a 'jts' row is never changed. JTS credit beside
  // a Certificate or Associate row (jts_at, 27 Dec 2026) comes only from exams
  // graded here (worker/grading/attempts.js), never from a browser's report.
  // An old device's track is not the student's (#298): only a chosen change counts.
  const trackNow = (s && typeof s === 'object' && s.trackChange === true && String(s.track || '').toLowerCase()) || exists.track;
  let completions = imports && !legacy ? completionRows(id, b.doneCodes, b.completionTracks, trackNow, jtsOpen(env)) : [];
  /* A master's-level completion of a course with a textbook is not recorded
     until the record holds a pass on its textbook test (Dr. Cook, 4 Oct
     2026). The browser reports its completions on every sync, so the course
     is recorded by the sync after the test is passed. Completions the record
     already holds are left as they are. */
  /* A course may require two tests (a textbook and its five readings, 9 Oct
     2026); each must be passed. A required-reading test with an activation
     date does not hold a completion the record already held at a master's
     level before that date -- judged by the record as it stood before this
     request, with the times the server wrote (worker/awards.js testCounts). */
  {
    const passed = new Set(textbookRowsNow.map(([, slug]) => slug));
    for (const r of (await env.DB.prepare('SELECT textbook FROM textbook_results WHERE student_id = ?').bind(id).all()).results ?? []) passed.add(r.textbook);
    const recorded = withJts((await env.DB.prepare('SELECT code, track, completed_at, jts_at FROM course_completions WHERE student_id = ?').bind(id).all()).results);
    const ctx = testContext(env, recorded);
    completions = completions.filter(([, code, track]) => !textbookShortfall(code, track, [...passed], ctx));
  }
  // Which of these the record did not hold before this request: those are the
  // completions the seminary has not heard about, and the ones it is told of
  // below. Read before the batch, so a course re-reported from a second device
  // is not announced twice.
  const held = new Set(completions.length
    ? ((await env.DB.prepare('SELECT code FROM course_completions WHERE student_id = ?').bind(id).all()).results ?? []).map((r) => r.code)
    : []);
  for (const row of completions)
    statements.push(env.DB.prepare(
      `INSERT INTO course_completions (student_id, code, track, completed_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(student_id, code) DO UPDATE SET track = CASE
         WHEN excluded.track = 'jts' THEN course_completions.track
         WHEN course_completions.track IS NULL THEN excluded.track
         WHEN course_completions.track = 'cert' AND excluded.track IN ('assoc', 'thm', 'mdiv') THEN excluded.track
         WHEN course_completions.track = 'assoc' AND excluded.track IN ('thm', 'mdiv') THEN excluded.track
         ELSE course_completions.track END
       WHERE excluded.track IS NOT 'jts' AND (course_completions.jts_at IS NULL OR excluded.track = 'assoc') AND (
             (course_completions.track IS NULL AND excluded.track IS NOT NULL)
          OR (course_completions.track = 'cert' AND excluded.track IN ('assoc', 'thm', 'mdiv'))
          OR (course_completions.track = 'assoc' AND excluded.track IN ('thm', 'mdiv')))`).bind(...row));

  if (statements.length) await env.DB.batch(statements);
  if (honorsStatements.length) {
    try { await env.DB.batch(honorsStatements); } catch (e) { console.error('honors not kept', e?.message || e); }
  }

  /* In the cutover window the server, not the browser, decides what the
     imported units complete: the same check a live pass runs, at the
     record's own level, with its textbook and reading requirements. Legacy
     units count towards a first completion only (earnedLevel). */
  if (legacy && (progressNow.length || textbookRowsNow.length)) {
    const learner = await loadStudent(env, id);
    const level = studentLevel(learner.track, learner.goal);
    const courses = new Set(progressNow.map(([, course]) => course));
    for (const slug of courses) {
      const single = Object.keys(SINGLES).find((code) => SINGLES[code].course === slug);
      if (single) await completeSingleIfDone(env, learner, single, level);
      else if (catalog.courses[slug]) await completeCourseIfDone(env, learner, slug, level);
    }
    for (const [, testSlug] of textbookRowsNow) {
      const code = catalog.textbooks[testSlug]?.code;
      const slug = code && Object.keys(catalog.courses).find((s) => catalog.courses[s].code === code);
      if (slug && !courses.has(slug)) await completeCourseIfDone(env, learner, slug, level);
    }
  }

  // The notice to the seminary, from the request that recorded the completion
  // (Wayne's audit item 5). One per course, kept in `notifications`; a failed
  // send is retried here on the student's next sync. Never fails the sync.
  const student = { ...exists, ...(s && typeof s === 'object' ? { name: str(s.name, MAX.name, { field: 'name' }) || exists.name } : {}) };
  // Several new at once -- a returning student's first visit, bringing
  // everything they finished on the old site -- go as one email.
  const notices = await notifyBatch(env, student,
    completions.filter(([, code]) => !held.has(code)).map(([, code, track]) => ({ kind: 'course', code, track })));
  notices.push(...await retryFailed(env, student));

  const state = await loadState(env, id);
  // The test configuration sends nothing; it is told what would have gone
  // out so the suite can check it. Never present in a deployed Worker.
  return json(emailLogOnly(env) ? { ...state, notifications: notices } : state);
}

async function hydrate(env, rawCode) {
  const id = await resolveCode(env, rawCode);
  // A malformed code and an unknown code get the same answer on purpose:
  // the difference would tell someone guessing that they were close.
  const state = id ? await loadState(env, id) : null;
  return state ? json(state) : fail(404, 'no record for that student code');
}

/* Whether the record supports a certificate for this course, and at what level
 * it was earned: { course, awardLevel }, { why } when it does not, or
 * { unknown }. The one rule for every course certificate -- a student's own
 * claim (issueCertificate) and a study group's (worker/coord.js). */
export async function courseAward(env, student, name) {
  const c = resolveCourse(name);
  if (!c) return { unknown: true };
  const id = student.id;
  const own = studentLevel(student.track, student.goal);
  let awardLevel = own;
  // One stored name per course, so "ots" and "CTSOTS" are the same award.
  const course = c.slug || c.code;
  const tb = (await env.DB.prepare('SELECT textbook FROM textbook_results WHERE student_id = ?').bind(id).all()).results ?? [];
  // A course accepted from another school counts toward a program but is not a CTS course finished: no course certificate.
  const readDone = async () => withJts((await env.DB.prepare("SELECT code, track, completed_at, jts_at FROM course_completions WHERE student_id = ? AND source <> 'transfer'").bind(id).all()).results);
  const held = (list) => list.find((r) => (canonicalCode(r.code) || String(r.code).toUpperCase()) === c.code);
  let done = await readDone(), completion = held(done);
  /* Units graded on paper but no completion: recording the course was cut short
     (worker/offline-papers.js). Record it now, at the level the work was done at,
     never at the student's present track: paper exams are Certificate work
     (Dr. Cook, 26 Dec 2026). The same for any JTS student: a certificate names
     JTS only when the record holds the course for JTS (27 Dec 2026). */
  if (!completion && c.units && (own === 'jts' || await env.DB.prepare(
    "SELECT 1 FROM unit_progress WHERE student_id = ? AND course = ? AND source = 'offline' LIMIT 1").bind(id, c.slug).first())) {
    const r = await completeCourseIfDone(env, student, c.slug, own);
    if (!r.done) await completeCourseIfDone(env, student, c.slug, 'cert');
    done = await readDone(); completion = held(done);
  }
  if (completion) awardLevel = studentLevel(completion.track || own, completion.track ? null : student.goal);
  if (completion?.jts_at && own === 'jts') awardLevel = 'jts';     // earned at both levels: a JTS student's names JTS
  if (c.units) {
    const rows = await env.DB.prepare(
      'SELECT unit FROM unit_progress WHERE student_id = ? AND course = ?').bind(id, c.slug).all();
    const why = courseShortfall(c.slug, (rows.results ?? []).map((r) => r.unit), awardLevel, tb, testContext(env, done));
    if (why) return { why };
    if (!completion && own === 'jts') return { why: 'course completion not recorded: ' + c.code };
  } else {
    // A single-page course keeps no units; its completion code is the record.
    if (!completion) return { why: 'course completion not recorded: ' + c.code };
    const why = textbookShortfall(c.code, awardLevel, tb, testContext(env, done));
    if (why) return { why };
  }
  return { course, awardLevel, completedAt: completion?.completed_at || null };
}

/* Put an award on the register: { verifyCode, reissued, notice }. The caller has
 * already checked that the record supports it.
 * Re-issuing the same award returns the same code rather than a second one,
 * so a student who prints their certificate twice does not end up with two
 * verification codes for one achievement. */
export async function registerAward(env, student, { level, course, title }) {
  const existing = await env.DB.prepare(
    `SELECT verify_code FROM certificates
     WHERE student_id = ? AND level = ? AND COALESCE(course, '') = COALESCE(?, '') AND revoked_at IS NULL`)
    .bind(student.id, level, course).first();
  if (existing) return { verifyCode: existing.verify_code, reissued: true };
  for (let attempt = 0; attempt < 5; attempt++) {
    const vc = verifyCode();
    const res = await env.DB.prepare(
      `INSERT INTO certificates (verify_code, student_id, student_name, level, course, title, issued_at)
       VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(verify_code) DO NOTHING`)
      .bind(vc, student.id, student.name, level, course, title, now()).run();
    if (!res.meta?.changes) continue;
    // The seminary hears of every award it issues, once (worker/notify.js).
    const notice = await notify(env, student, { kind: 'certificate', code: vc, level, course, title });
    return { verifyCode: vc, reissued: false, notice };
  }
  throw new HttpError(503, 'could not allocate a verification code, please try again');
}

const NO_EMAIL_LEVELS = new Set(['course', 'certificate']);
async function issueCertificate(request, env) {
  const b = await body(request);
  const id = await resolveCode(env, b.code);
  if (!id) throw new HttpError(400, 'a student code is required');
  const student = await env.DB.prepare(
    'SELECT id, name, email, email_verified_at, country, track, goal, lang FROM students WHERE id = ?').bind(id).first();
  if (!student) return fail(404, 'no record for that student code');
  // Students start with only a code; a certificate needs a confirmed email,
  // so the seminary can reach the person it certified and send them a copy.
  // A student for whom an email is unsafe, or who has none, may register a
  // course certificate or the Certificate of Ministry without one (Wayne Cook,
  // 25 Dec 2026), but only by asking for it: the page first says that anyone
  // with the code can look up their name. Degrees still need the address.
  const level = (str(b.level, 24, { required: true, field: 'level' }) || '').toLowerCase();
  const withoutEmail = !student.email_verified_at && b.withoutEmail === true && NO_EMAIL_LEVELS.has(level);
  if (!student.email_verified_at && !withoutEmail)
    return json({ error: 'a verified email is required for a certificate', needs: 'email', withoutEmail: NO_EMAIL_LEVELS.has(level) }, 403);

  if (!LEVELS.has(level)) throw new HttpError(400, 'level must be one of: ' + [...LEVELS].join(', '));
  let course = str(b.course, MAX.course, { required: level === 'course', field: 'course' });
  // The page may still send a title (older pages do); it is checked for size
  // and then ignored. The title of record is the server's (officialTitle,
  // set below once the course is resolved).
  str(b.title, MAX.title, { field: 'title' });
  // The page the student is on, for the link in their email. A filename only,
  // and only one this site serves; anything else is dropped, not echoed.
  const page = /^[A-Za-z0-9_]+\.html$/.test(String(b.page || '')) ? String(b.page) : null;

  // Grading is still client-side, so this cannot prove the work was done. It
  // can refuse an award the record does not support: every unit of the course
  // for a course certificate, the course counts and required courses for a
  // degree (worker/awards.js). A fabricated certificate therefore needs a
  // fabricated complete record first.
  // A course certificate names the level the course was EARNED at: the
  // completion the record holds for it (written by the server, and only ever
  // raised by work done at the higher level), not the student's current
  // track. A Certificate-level course stays a Certificate-level award after a
  // move to the Th.M. (ChatGPT's review of #125, 19 Oct 2026). A completion
  // with no level (before migration 0003) counts at the student's own level,
  // as degree_progress and degreeShortfall already count it. A unit course
  // with no completion recorded (units reported by a browser-graded build,
  // which record no level) is judged and named at the student's own level, as
  // before: that record holds nothing better, and that level's required tests
  // are enforced (courseShortfall).
  const own = studentLevel(student.track, student.goal);
  let awardLevel = own;
  if (level === 'course') {
    const r = await courseAward(env, student, course);
    if (r.unknown) throw new HttpError(400, 'unknown course: ' + course);
    if (r.why) return fail(409, r.why);
    ({ course, awardLevel } = r);
  } else {
    // A degree already on the register stands: no rule added later is asked of it
    // (a Th.M. finished on 30 Nov 2026, before the degree oral; Dr. Cook, 2 Jan 2027).
    const held = await env.DB.prepare(
      'SELECT verify_code, issued_at FROM certificates WHERE student_id = ? AND level = ? AND revoked_at IS NULL').bind(id, level).first();
    if (held) return json({ verifyCode: held.verify_code, reissued: true, issuedAt: held.issued_at });
    const rows = await env.DB.prepare(
      'SELECT code, track, jts_at FROM course_completions WHERE student_id = ?').bind(id).all();
    const plan = level === 'thm' ? await loadThmStudyPlan(env, id) : null;
    const why = degreeShortfall(level, withJts(rows.results), own, plan?.substitutions);
    if (why) return fail(409, why);
    // The degree oral (Dr. Cook, 5 Dec 2026: before anyone graduates). It applies when the degree is
    // awarded, whenever the courses were finished; a watched student's diploma also waits for staff
    // to read the transcripts (worker/grading/oral.js). The test suite may skip it for a test that is
    // about something else (AI_FAKE only).
    const skipOral = env.AI_FAKE && request.headers.get('x-test-degree-oral') === 'off';
    if (DEGREES_WITH_ORAL.includes(level) && !skipOral) {
      const passed = await env.DB.prepare('SELECT 1 FROM textbook_results WHERE student_id = ? AND textbook = ?').bind(id, degreeOralSlug(level)).first();
      if (!passed) return json({ error: 'degree oral exam not passed', needs: 'degree-oral', degree: level }, 409);
      const watch = await watchStatus(env, id);
      if (watch.watched && !watch.approved) return json({ error: 'the degree is being reviewed before it is issued', needs: 'review', degree: level }, 409);
    }
  }

  const title = officialTitle(level, course, awardLevel);
  if (!title) throw new HttpError(400, 'cannot name this award');

  const { verifyCode: vc, reissued, notice: n } = await registerAward(env, student, { level, course, title });
  if (reissued) return json({ verifyCode: vc, reissued: true });
  // And the student gets their own copy: the award, the code, where to
  // print it. Their address is verified (checked above). A failed send
  // does not undo the award -- the certificate exists and the page shows
  // the code either way -- so the answer says only whether it went.
  // With no confirmed address, nothing is sent: an unconfirmed one may be
  // somebody else's, or one the student does not want used.
  let emailed = false;
  if (!withoutEmail) try {
    await sendEmail(env, { to: student.email, ...certificateEmail({
      name: student.name, award: awardTitle({ level, course, title }, lang(b.lang) || student.lang), code: vc, page,
      origin: new URL(request.url).origin, lang: lang(b.lang) || student.lang }) });
    emailed = true;
  } catch (e) { console.error('certificate email failed', e && e.message); }
  return json({ verifyCode: vc, reissued: false, emailed,
    ...(emailLogOnly(env) && n ? { notification: n } : {}) }, 201);
}

/* ---- email verification (needed to claim a certificate) ------------------
 *
 * POST /api/email/start   {code, email}         -> a code and link are emailed
 * POST /api/email/confirm {code, verification}  -> the email is stored, verified
 * POST /api/email/link    {token}               -> same confirmation, no sign-in
 *
 * Limits: one send a minute and five a day per student; five wrong guesses
 * per code, after which a new one must be asked for. The code is stored only
 * as a hash and expires in 15 minutes. */
const EMAIL_RE = SENDABLE_EMAIL;   // no "gmail..com" slips at sign-up (21 Dec 2026)
const CHALLENGE = { ttlMin: 15, resendSec: 60, perDay: 5, attempts: 5 };

async function hashCode(id, code) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id + ':' + code));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function sixDigits() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  return String(n).padStart(6, '0');
}

/* "Email me my code": the code of every live record with this address, sent
 * to that address and nowhere else. It is how a student who registered once
 * gets back to their record on a new browser, and what the page offers when a
 * second registration is paused (register(), above).
 *
 * The answer is the same whether or not the address has a record, so this
 * cannot be used to find out who studies here. It is throttled by address
 * (three a day: nobody needs more, and nobody's inbox should be filled from
 * here) and by the asking address (twenty an hour: a classroom on one
 * connection is not stopped, and nobody can mail a list from it). Both are counted on every request, found or not, and stored hashed.
 */
const CODE_EMAIL = { perAddressPerDay: 3, perIpPerHour: 20 };
async function hashed(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d).slice(0, 16)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
/* Notes sent because of something typed into a page: the welcome after
 * registering, and the confirmation code. Emails are limited, never
 * registrations: a classroom on one connection signs up and studies as before.
 * Counted per address and day (UTC) and per connection and hour, hashed, apart
 * for each kind. Five confirmations a day is what one student could always
 * ask for (CHALLENGE.perDay). */
export const EMAIL_SENDS = {
  welcome: { perAddressPerDay: 3, perConnectionPerHour: 40 },
  confirm: { perAddressPerDay: 5, perConnectionPerHour: 40 },
};
/* Takes one send, counted and checked in a single statement so requests at the
   same moment cannot pass together. Null when a limit is reached; otherwise a
   function that gives the send back, for an email that could not go out. */
async function reserveEmail(request, env, kind, email) {
  const limit = EMAIL_SENDS[kind], t = unix();
  // the test suite registers a whole seminary from one address
  const perConnection = Number(env.TEST_EMAILS_PER_CONNECTION) || limit.perConnectionPerHour;
  const byAddress = await hashed(`${kind}-email\u0000${email.toLowerCase().trim()}`);
  const byConnection = await bucketOf(request, `${kind}-email`);
  await env.DB.prepare('DELETE FROM code_email_requests WHERE at < ?').bind(t - 86400).run();
  const taken = await env.DB.prepare(
    `INSERT INTO code_email_requests (bucket, at)
     SELECT b.bucket, ?1 FROM (SELECT ?2 AS bucket UNION ALL SELECT ?3) b
     WHERE (SELECT COUNT(*) FROM code_email_requests WHERE bucket = ?2 AND at >= ?4) < ?5
       AND (SELECT COUNT(*) FROM code_email_requests WHERE bucket = ?3 AND at >= ?6) < ?7`)
    .bind(t, byAddress, byConnection, t - (t % 86400), limit.perAddressPerDay, t - 3600, perConnection).run();
  if (!taken.meta?.changes) return null;
  return () => env.DB.batch([byAddress, byConnection].map((bucket) => env.DB.prepare(
    'DELETE FROM code_email_requests WHERE rowid = (SELECT rowid FROM code_email_requests WHERE bucket = ? AND at = ? LIMIT 1)').bind(bucket, t)));
}

async function emailMyCode(request, env) {
  const b = await body(request);
  const email = (str(b.email, MAX.email, { required: true, field: 'email' }) || '').toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'that does not look like an email address');
  if (!emailConfigured(env)) throw new HttpError(503, 'email is not set up yet');

  const t = unix();
  const byAddress = await hashed('code-email\u0000' + email);
  const byIp = await bucketOf(request, 'code-email');
  const count = async (bucket, since) => (await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM code_email_requests WHERE bucket = ? AND at >= ?').bind(bucket, since).first())?.n || 0;
  if (await count(byAddress, t - 86400) >= CODE_EMAIL.perAddressPerDay
      || await count(byIp, t - 3600) >= CODE_EMAIL.perIpPerHour)
    return json({ error: 'too many requests. Try again tomorrow.' }, 429);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO code_email_requests (bucket, at) VALUES (?, ?), (?, ?)').bind(byAddress, t, byIp, t),
    env.DB.prepare('DELETE FROM code_email_requests WHERE at < ?').bind(t - 86400),
  ]);

  const students = (await env.DB.prepare(
    `SELECT id, name, lang FROM students WHERE merged_into IS NULL AND lower(trim(email)) = ? ORDER BY created_at`)
    .bind(email).all()).results ?? [];
  if (students.length)
    await sendEmail(env, { to: email, ...codeEmail({ students, origin: new URL(request.url).origin, lang: lang(b.lang) || students[0]?.lang }) });
  return json({ ok: true, requiredFrom: browserRequiredFrom(env) });
}

async function emailStart(request, env) {
  const b = await body(request);
  const id = await resolveCode(env, b.code);
  if (!id) return fail(404, 'no record for that student code');
  const email = (str(b.email, MAX.email, { required: true, field: 'email' }) || '').toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'that does not look like an email address');
  const student = await env.DB.prepare('SELECT id, lang FROM students WHERE id = ?').bind(id).first();
  if (!student) return fail(404, 'no record for that student code');
  if (!emailConfigured(env)) throw new HttpError(503, 'email is not set up yet');

  if (lang(b.lang)) await env.DB.prepare('UPDATE students SET lang = ?, updated_at = ? WHERE id = ?').bind(lang(b.lang), now(), id).run();
  const t = new Date(), today = t.toISOString().slice(0, 10);
  const prev = await env.DB.prepare('SELECT sent_at, sends_today, sends_day FROM email_challenges WHERE student_id = ?').bind(id).first();
  if (prev) {
    const wait = CHALLENGE.resendSec - Math.floor((t - new Date(prev.sent_at)) / 1000);
    if (wait > 0) return json({ error: `wait ${wait} seconds before asking for another code` }, 429, { 'retry-after': String(wait) });
    if (prev.sends_day === today && prev.sends_today >= CHALLENGE.perDay)
      return json({ error: 'too many codes today. Try again tomorrow.' }, 429);
  }
  const release = await reserveEmail(request, env, 'confirm', email);
  if (!release) return json({ error: 'too many codes for now. Try again later.' }, 429);
  const sendsToday = prev && prev.sends_day === today ? prev.sends_today + 1 : 1;

  const code = sixDigits();
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
  const linkHash = await hashCode('email-link', token);
  const preferredLanguage = lang(b.lang) || student.lang || 'en';
  const link = new URL((preferredLanguage === 'en' ? '/' : '/' + preferredLanguage + '/') + 'cts-confirm-email.html', request.url);
  // The language route and the explicit choice, so a device that remembers
  // another language still opens the page in this one (public/cts-lang.js).
  if (preferredLanguage !== 'en') link.searchParams.set('cts_lang', preferredLanguage);
  // A fragment is never sent to the server or included in referrer headers.
  link.hash = 'token=' + token;
  const expires = new Date(t.getTime() + CHALLENGE.ttlMin * 60000).toISOString();
  await env.DB.prepare(
    `INSERT INTO email_challenges (student_id, email, code_hash, link_hash, expires_at, attempts, sent_at, sends_today, sends_day)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)
     ON CONFLICT(student_id) DO UPDATE SET email = excluded.email, code_hash = excluded.code_hash,
       link_hash = excluded.link_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = excluded.sent_at,
       sends_today = excluded.sends_today, sends_day = excluded.sends_day`)
    .bind(id, email, await hashCode(id, code), linkHash, expires, t.toISOString(), sendsToday, today).run();

  try {
    const r = await sendEmail(env, { to: email, ...verificationEmail(code, link.href, lang(b.lang) || student.lang) });
    // The test configuration sends nothing; it gets the code back instead so
    // the suite can finish a verification. Never true in a deployed Worker.
    return json({ sent: true, ...(r.logged ? { devCode: code, devLink: link.href } : {}) });
  } catch (e) {
    await env.DB.prepare('DELETE FROM email_challenges WHERE student_id = ? AND code_hash = ?')
      .bind(id, await hashCode(id, code)).run();
    await release();
    throw new HttpError(e.status || 502, e.message || 'the email could not be sent');
  }
}

async function emailConfirm(request, env) {
  const b = await body(request);
  const id = await resolveCode(env, b.code);
  if (!id) return fail(404, 'no record for that student code');
  const typed = String(b.verification ?? '').replace(/\D/g, '');
  if (typed.length !== 6) throw new HttpError(400, 'the verification code is 6 digits');
  const ch = await env.DB.prepare('SELECT * FROM email_challenges WHERE student_id = ?').bind(id).first();
  if (!ch) return fail(404, 'no verification is waiting for that student code');
  if (new Date(ch.expires_at) < new Date() || ch.attempts >= CHALLENGE.attempts) {
    await env.DB.prepare('UPDATE email_challenges SET expires_at = ? WHERE student_id = ? AND sent_at = ?').bind(now(), id, ch.sent_at).run();
    return fail(410, 'that code has expired. Ask for a new one.');
  }
  if (await hashCode(id, typed) !== ch.code_hash) {
    await env.DB.prepare('UPDATE email_challenges SET attempts = attempts + 1 WHERE student_id = ? AND sent_at = ?').bind(id, ch.sent_at).run();
    return fail(400, 'that code is not right');
  }
  return await completeEmailChallenge(env, ch);
}

async function completeEmailChallenge(env, ch) {
  const t = now();
  // Consume atomically: simultaneous code/link submissions cannot both win,
  // and an older request cannot consume a newly resent challenge.
  const result = await env.DB.batch([
    env.DB.prepare(`UPDATE students SET email = ?, email_verified_at = ?, updated_at = ?
      WHERE id = ? AND EXISTS (SELECT 1 FROM email_challenges
        WHERE student_id = ? AND code_hash = ? AND sent_at = ? AND expires_at > ? AND attempts < ?)`)
      .bind(ch.email, t, t, ch.student_id, ch.student_id, ch.code_hash, ch.sent_at, t, CHALLENGE.attempts),
    env.DB.prepare('DELETE FROM email_challenges WHERE student_id = ? AND code_hash = ? AND sent_at = ? AND expires_at > ? AND attempts < ?')
      .bind(ch.student_id, ch.code_hash, ch.sent_at, t, CHALLENGE.attempts),
  ]);
  if (result[0].meta?.changes !== 1) return fail(410, 'that confirmation has expired or was already used');
  return json({ verified: true, email: ch.email });
}

async function emailLink(request, env) {
  const b = await body(request);
  if (typeof b.token !== 'string' || !/^[a-f0-9]{64}$/.test(b.token))
    return fail(400, 'that confirmation link is not valid');
  const ch = await env.DB.prepare(`SELECT c.* FROM email_challenges c
    JOIN students s ON s.id = c.student_id WHERE c.link_hash = ? AND s.merged_into IS NULL`)
    .bind(await hashCode('email-link', b.token)).first();
  if (!ch) return fail(410, 'that confirmation has expired or was already used');
  return await completeEmailChallenge(env, ch);
}

async function lookupCertificate(env, raw) {
  const vc = normaliseVerify(raw);
  const row = vc ? await env.DB.prepare(
    `SELECT verify_code, student_name, level, course, title, issued_at, revoked_at
     FROM certificates WHERE verify_code = ?`).bind(vc).first() : null;
  return row || null;
}

async function deleteStudent(env, rawCode) {
  const id = await resolveCode(env, rawCode);
  if (!id) return fail(404, 'no record for that student code');
  // A student who asks to be forgotten is forgotten under every code: the
  // record, and any record of theirs merged into it.
  const merged = ((await env.DB.prepare('SELECT id FROM students WHERE merged_into = ?').bind(id).all()).results ?? [])
    .map((r) => r.id);
  const res = await env.DB.prepare('DELETE FROM students WHERE id = ?').bind(id).run();
  if (!res.meta?.changes) return fail(404, 'no record for that student code');
  // The foreign keys cascade, but D1 does not enable them by default, so the
  // dependent rows are removed explicitly rather than on trust.
  const gone = [id, ...merged];
  // the staff re-grade's log (migration 0023) knows a student only through the attempt, so it goes before the attempts do
  try { await env.DB.batch(gone.map((g) => env.DB.prepare('DELETE FROM regrade_log WHERE attempt_id IN (SELECT id FROM attempts WHERE student_id = ?)').bind(g))); }
  catch (e) { console.error('re-grade log not deleted', e?.message || e); }
  await env.DB.batch([
    ...merged.map((m) => env.DB.prepare('DELETE FROM students WHERE id = ?').bind(m)),
    ...gone.flatMap((g) => [
      env.DB.prepare('DELETE FROM thm_study_plans WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM transfer_credits WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM unit_progress WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM course_completions WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM textbook_results WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM certificates WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM email_challenges WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM notifications WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM outreach WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM contact_tokens WHERE student_id = ?').bind(g),
      // Written answers and everything that hangs on them (docs/ai-grading.md, section 10).
      env.DB.prepare('DELETE FROM calibration WHERE grade_id IN (SELECT id FROM answer_grades WHERE student_id = ?)').bind(g),
      env.DB.prepare('DELETE FROM grade_queue WHERE grade_id IN (SELECT id FROM answer_grades WHERE student_id = ?)').bind(g),
      env.DB.prepare('DELETE FROM appeals WHERE student_id = ? OR grade_id IN (SELECT id FROM answer_grades WHERE student_id = ?)').bind(g, g),
      env.DB.prepare('DELETE FROM answer_grades WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM attempts WHERE student_id = ?').bind(g),
      // Ministry papers (migrations/0019_assignments.sql): the student's own text and its grades.
      env.DB.prepare('DELETE FROM assignments WHERE student_id = ?').bind(g),
      // Oral exam transcripts (migrations/0021_oral_takes.sql).
      env.DB.prepare('DELETE FROM oral_takes WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM oral_followups WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM oral_exemptions WHERE student_id = ?').bind(g),
      env.DB.prepare('DELETE FROM oral_watch WHERE student_id = ?').bind(g),
    ]),
  ]);
  // apart, like the sync's: before migration 0020 there is nothing to delete
  try { await env.DB.batch(gone.map((g) => env.DB.prepare('DELETE FROM honors_readings WHERE student_id = ?').bind(g))); }
  catch (e) { console.error('honors not deleted', e?.message || e); }
  return json({ deleted: true });
}

/* ---- the public verification page ---------------------------------------- */

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* /verify is English with Spanish beneath it, as it always was. /fr/verify
 * is French only: the certificate email a French student receives links
 * there (worker/email.js), and a French reader is never shown a bilingual
 * English/Spanish page (French review, 13 Oct 2026). */
const FR_MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
function frenchDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${+m[3] === 1 ? '1er' : +m[3]} ${FR_MONTHS[+m[2] - 1]} ${m[1]}` : String(iso || '').slice(0, 10);
}
function verifyPageFr(cert, typed) {
  const lookup = typed === undefined;
  const ok = cert && !cert.revoked_at;
  const title = lookup ? 'Vérifier un certificat' : ok ? 'Certificat vérifié'
    : cert ? 'Certificat retiré' : 'Certificat introuvable';
  const rows = lookup ? `
      <p>Saisissez le code de vérification du certificat.</p>
      <form action="/fr/verify" method="get">
        <label for="verify-code">Code de vérification</label>
        <input id="verify-code" name="code" required maxlength="32" autocomplete="off" spellcheck="false">
        <button type="submit">Vérifier</button>
      </form>` : ok ? `
      <dl>
        <dt>Décerné à</dt><dd>${esc(cert.student_name)}</dd>
        <dt>Titre</dt><dd>${esc(awardTitle(cert, 'fr'))}</dd>
        <dt>Délivré le</dt><dd>${esc(frenchDate(cert.issued_at))}</dd>
        <dt>Code</dt><dd class="code">${esc(cert.verify_code)}</dd>
      </dl>` : `
      <p class="muted">Aucun certificat n’a été délivré avec le code
        <span class="code">${esc(typed || '')}</span>.</p>`;
  return verifyShell('fr', `${title} · Séminaire théologique de Chapala`, `
  ${lookup ? '' : `<div class="status ${ok ? 'ok' : 'no'}">${ok ? '✓ Vérifié' : '· Non vérifié'}</div>`}
  <h1>Séminaire théologique de Chapala</h1>
  ${rows}
  <footer>
    Cette page confirme que le séminaire a délivré ce certificat. Le Séminaire
    théologique de Chapala n’est pas un établissement accrédité.
    <br><a href="/fr/index.html">chapalaseminary.org</a>
  </footer>`);
}
function verifyPagePt(cert, typed) {
  const lookup = typed === undefined;
  const ok = cert && !cert.revoked_at;
  const title = lookup ? 'Verificar um certificado' : ok ? 'Certificado verificado'
    : cert ? 'Certificado revogado' : 'Certificado não encontrado';
  const date = iso => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    const months = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    return match && months[+match[2] - 1] ? `${+match[3]} de ${months[+match[2] - 1]} de ${match[1]}` : String(iso || '').slice(0, 10);
  };
  const rows = lookup ? `
      <p>Digite o código de verificação do certificado.</p>
      <form action="/pt/verify" method="get">
        <label for="verify-code">Código de verificação</label>
        <input id="verify-code" name="code" required maxlength="32" autocomplete="off" spellcheck="false">
        <button type="submit">Verificar</button>
      </form>` : ok ? `
      <dl>
        <dt>Concedido a</dt><dd>${esc(cert.student_name)}</dd>
        <dt>Título</dt><dd>${esc(awardTitle(cert, 'pt'))}</dd>
        <dt>Emitido em</dt><dd>${esc(date(cert.issued_at))}</dd>
        <dt>Código</dt><dd class="code">${esc(cert.verify_code)}</dd>
      </dl>` : `
      <p class="muted">${cert ? 'Este certificado foi revogado.' : 'Não foi emitido nenhum certificado com este código:'}
        <span class="code">${esc(typed || '')}</span></p>`;
  return verifyShell('pt', `${title} · Seminário Teológico de Chapala`, `
  ${lookup ? '' : `<div class="status ${ok ? 'ok' : 'no'}">${ok ? '✓ Verificado' : '· Não verificado'}</div>`}
  <h1>Seminário Teológico de Chapala</h1>
  <p class="muted">Tradução preliminar em português; revisão de idioma pendente.</p>
  <h2>${title}</h2>
  ${rows}
  <footer>
    Esta página confirma que o seminário emitiu este certificado. O Seminário
    Teológico de Chapala não é uma instituição credenciada.
    <br><a href="/pt/index.html?cts_lang=pt">chapalaseminary.org</a>
  </footer>`);
}
function verifyPage(cert, typed, lang) {
  if (lang === 'fr') return verifyPageFr(cert, typed);
  if (lang === 'pt') return verifyPagePt(cert, typed);
  const lookup = typed === undefined;
  const ok = cert && !cert.revoked_at;
  const title = lookup ? 'Verify a certificate · Verificar un certificado' : ok ? 'Certificate verified · Certificado verificado'
    : cert ? 'Certificate withdrawn · Certificado retirado'
      : 'No such certificate · Certificado no encontrado';
  const rows = lookup ? `
      <p>Enter the certificate verification code.<br><span lang="es">Escriba el código de verificación del certificado.</span></p>
      <form action="/verify" method="get">
        <label for="verify-code">Verification code · Código de verificación</label>
        <input id="verify-code" name="code" required maxlength="32" autocomplete="off" spellcheck="false">
        <button type="submit">Verify · Verificar</button>
      </form>` : ok ? `
      <dl>
        <dt>Awarded to · Otorgado a</dt><dd>${esc(cert.student_name)}</dd>
        <dt>Award · Reconocimiento</dt><dd>${esc(cert.title)}</dd>
        <dt>Issued · Emitido</dt><dd>${esc(cert.issued_at.slice(0, 10))}</dd>
        <dt>Code · Código</dt><dd class="code">${esc(cert.verify_code)}</dd>
      </dl>` : `
      <p class="muted">No certificate has been issued with the code
        <span class="code">${esc(typed || '')}</span>.
        <br><span lang="es">No se ha emitido ningún certificado con ese código.</span></p>`;
  return verifyShell('en', `${title} · Chapala Theological Seminary`, `
  ${lookup ? '' : `<div class="status ${ok ? 'ok' : 'no'}">${ok ? '✓ Verified · Verificado' : '· Not verified · No verificado'}</div>`}
  <h1>Chapala Theological Seminary</h1>
  ${rows}
  <footer>
    This page confirms that the seminary issued this certificate. Chapala
    Theological Seminary is not an accredited institution.
    <br><span lang="es">Esta página confirma que el seminario emitió este
    certificado. El Seminario Teológico de Chapala no es una institución
    acreditada.</span>
    <br><a href="/">chapalaseminary.org</a>
  </footer>
`);
}
function verifyShell(lang, title, card) {
  return `<!doctype html>
<html lang="${lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<style>
  :root{--ink:#2b2320;--muted:#6b615c;--line:#e2d8c8;--gold:#9c7c38;--oxblood:#6b2333;--ok:#1f6b3b}
  body{margin:0;background:#fbf6ea;color:var(--ink);font:16px/1.55 Georgia,"Times New Roman",serif}
  main{max-width:620px;margin:0 auto;padding:40px 20px}
  .card{background:#fff;border:1px solid var(--line);border-radius:10px;padding:28px}
  h1{font-size:1.5rem;margin:0 0 4px;color:var(--oxblood)}
  .status{font-size:.75rem;letter-spacing:.16em;text-transform:uppercase;margin-bottom:18px}
  .ok{color:var(--ok)} .no{color:var(--oxblood)}
  dl{display:grid;grid-template-columns:auto 1fr;gap:8px 18px;margin:0}
  dt{font-size:.72rem;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);align-self:center}
  dd{margin:0}
  .code{font-family:ui-monospace,Menlo,Consolas,monospace;letter-spacing:.08em}
  .muted{color:var(--muted)}
  footer{margin-top:22px;font-size:.82rem;color:var(--muted)}
  a{color:var(--gold)}
  label{display:block} input,button{box-sizing:border-box;max-width:100%;font:inherit;padding:10px;margin-top:8px}
  input{width:100%;border:1px solid var(--muted);border-radius:4px} button{background:var(--oxblood);color:#fff;border:0;border-radius:4px;cursor:pointer}
</style></head>
<body><main><div class="card">${card}</div></main></body></html>`;
}

/* ---- dispatch ------------------------------------------------------------- */


/* ---- making a guessed code cost something -------------------------------- *
 *
 * A student code is a bearer credential: whoever holds it holds the record.
 * Sixty bits makes guessing one infeasible, but "infeasible" is an argument
 * about arithmetic, and arithmetic is not a defence on its own -- it says
 * nothing about somebody working through a list of codes leaked from a shared
 * computer, and it leaves the seminary with no way to notice.
 *
 * Cloudflare's own rate limiting is the first line, but on the free plan that
 * is one rule, matched on path, counted by address, over a ten-second window.
 * It stops a flood and nothing slower. And the rate-limiting BINDING, which
 * would be the natural thing to reach for, is not available to Pages
 * Functions. So the real guard is here.
 *
 * Only FAILURES are counted. Limiting every request would slow the students
 * this exists to protect -- a class finishing a unit together shares one
 * address -- while doing nothing extra to someone guessing, whose requests are
 * failures almost by definition.
 *
 * Registration is deliberately NOT throttled here. It is the one endpoint
 * where a burst from one address is the normal case: a room full of students
 * signing up together. The zone rule covers a flood of them, and a row per
 * registration is cheap; throttling it would lock out a classroom to make an
 * abuser's life slightly harder.
 */
const THROTTLE = { window: 600, limit: 20 };   // failed lookups per address per 10 minutes
const unix = () => Math.floor(Date.now() / 1000);

/* The address is never stored in the clear. This table would otherwise be a
   log of who used the site and when, which the seminary has no reason to keep
   and an attacker would very much like to read. */
async function bucketOf(request, kind) {
  const ip = request.headers.get('CF-Connecting-IP')
    || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim()
    || 'unknown';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(kind + '\u0000' + ip));
  return [...new Uint8Array(digest).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* Run something that can answer "no such record", and count it when it does.
   The check happens BEFORE the lookup, so a blocked address costs a row read
   and nothing else. */
async function guarded(request, env, kind, run) {
  let bucket;
  try { bucket = await bucketOf(request, kind); } catch { return await run(); }

  const since = unix() - THROTTLE.window;
  const seen = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM lookup_failures WHERE bucket = ? AND at >= ?').bind(bucket, since).first();
  if ((seen?.n || 0) >= THROTTLE.limit)
    return json({ error: 'too many attempts. Wait a few minutes and try again.' }, 429,
      { 'retry-after': String(THROTTLE.window) });

  const res = await run();
  if (res.status === 404 || (kind === 'email-link' && res.status >= 400)) {
    const t = unix();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO lookup_failures (bucket, at) VALUES (?, ?)').bind(bucket, t),
      /* Pruned here rather than on a schedule. The rows are worthless once the
         window has passed, and a cron job is one more thing to deploy and then
         forget about until the table is enormous. */
      env.DB.prepare('DELETE FROM lookup_failures WHERE at < ?').bind(t - THROTTLE.window),
    ]);
  }
  return res;
}

/* The student code a page sends in a header, or null when it sends none. */
const headerCode = (request) => request.headers.get('x-cts-code') || null;

export async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  try {
    // /fr/verify and /fr/verify/<code> are the French page (verifyPageFr).
    // /es/verify keeps the bilingual page every Spanish link already uses.
    const routed = /^\/(es|fr|pt)(\/verify(?:\/.*)?)$/.exec(path);
    const verifyPath = routed ? routed[2] : path;
    const verifyLang = routed ? routed[1] : null;
    const verifyBase = ['fr', 'pt'].includes(verifyLang) ? `/${verifyLang}/verify` : '/verify';
    if (verifyPath === '/verify' && method === 'GET') {
      const code = (url.searchParams.get('code') || '').trim();
      if (code) return new Response(null, { status: 303, headers: {
        location: verifyBase + '/' + encodeURIComponent(code.slice(0, 32)), 'cache-control': 'no-store',
      } });
      return new Response(verifyPage(null, undefined, verifyLang), { headers: {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
      } });
    }
    if (!env?.DB) throw new HttpError(503, 'student records are not configured');
    env = await activationEnvironment(env);

    if (path === '/api/register' && method === 'POST') return await register(request, env, ctx);
    if (path === '/api/sync' && method === 'POST')
      return await guarded(request, env, 'student', () => sync(request, env));

    let m;
    /* The code comes in the x-cts-code header. The older form, with the code
       in the address, still answers: a page opened before an update uses it. */
    if ((m = /^\/api\/student(?:\/([^/]+))?$/.exec(path))) {
      const code = headerCode(request) ?? (m[1] === undefined ? null : decodeURIComponent(m[1]));
      if (method === 'GET')
        return await guarded(request, env, 'student', () => hydrate(env, code));
      /* Throttled too, and for a sharper reason than the others: a guessed
         code here does not read somebody's record, it destroys it. */
      if (method === 'DELETE')
        return await guarded(request, env, 'student', () => deleteStudent(env, code));
      return fail(405, 'method not allowed');
    }
    if (path === '/api/certificate' && method === 'POST')
      return await guarded(request, env, 'student', () => issueCertificate(request, env));
    if (path === '/api/code/email' && method === 'POST') return await emailMyCode(request, env);
    if (path === '/api/email/start' && method === 'POST')
      return await guarded(request, env, 'student', () => emailStart(request, env));
    if (path === '/api/email/confirm' && method === 'POST')
      return await guarded(request, env, 'student', () => emailConfirm(request, env));
    if (path === '/api/email/link' && method === 'POST')
      return await guarded(request, env, 'email-link', () => emailLink(request, env));
    // Public, static: the courses and the completion codes with their names,
    // for anyone reading the records (the student tracker turns codes into
    // course names with it). Nothing about any student is in it.
    if (path === '/api/catalog' && method === 'GET')
      return json(catalog, 200, { 'cache-control': 'public, max-age=3600' });

    if ((m = /^\/api\/verify\/([^/]+)$/.exec(path)) && method === 'GET') {
      return await guarded(request, env, 'verify', async () => {
        const cert = await lookupCertificate(env, decodeURIComponent(m[1]));
        return cert && !cert.revoked_at
          ? json({ valid: true, name: cert.student_name, title: cert.title, level: cert.level, course: cert.course, issued: cert.issued_at })
          : json({ valid: false }, cert ? 200 : 404);
      });
    }
    if ((m = /^\/verify\/([^/]+)$/.exec(verifyPath)) && method === 'GET') {
      return await guarded(request, env, 'verify', async () => {
      const typed = decodeURIComponent(m[1]);
      const cert = await lookupCertificate(env, typed);
      return new Response(verifyPage(cert, typed, verifyLang), {
        status: cert ? 200 : 404,
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
      });
      });
    }
    if (path === '/api/health') return json({ ok: true, requiredFrom: browserRequiredFrom(env) });

    // AI grading: attempts, multiple choice, written answers, appeals, the shadow trial.
    if (path === '/api/attempt' || path.startsWith('/api/attempt/') || path === '/api/mc' || path === '/api/grade'
        || path === '/api/appeal' || path === '/api/shadow' || path.startsWith('/api/oral/')) {
      const res = await gradingRoute(path, method, request, env, ctx, { json, fail, HttpError, body, str, resolveCode, guarded, headerCode });
      if (res) return res;
      return fail(405, 'method not allowed');
    }
    // Ministry papers: submit, and the result (worker/assignments.js).
    if (path === '/api/assignment') {
      const res = await assignmentRoute(path, method, request, env, ctx, { json, fail, HttpError, body, str, resolveCode, guarded, headerCode });
      if (res) return res;
      return fail(405, 'method not allowed');
    }

    return fail(404, 'no such endpoint');
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.message);
    // Never hand a database error back to a browser; it is the one place a
    // schema or a student's details could leak.
    console.error('student-records error', e && e.stack || e);
    return fail(500, 'something went wrong');
  }
}

export default { fetch: handle };
