import { loadThmStudyPlan, handleThmStudyPlan } from './study-plans.js';
import { handleTransfers } from './transfers.js';
import { thmFoundation, withEither, JTS_REQUIRED, JTS_ELECTIVE_POOL, JTS_ELECTIVES } from './awards.js';
import { canonicalCountry } from '../src/lib/countries.mjs';
/* The seminary's own view of its students: /staff/...
 *
 * Wayne's CTS Student Tracker was fed from completion emails, which arrived
 * for some students and not others. The records the site keeps are complete,
 * so this is the tracker's source now: one row per student -- program,
 * country, language, courses, degree progress, last progress, the notes the
 * seminary has sent -- as a page, a CSV and JSON.
 *
 *   GET  /staff/students            the roster (?show=quiet | not_started | all)
 *   GET  /staff/overview            live counts for a phone: students, countries, progress
 *   GET  /staff/students.csv        the same, for a spreadsheet or the tracker
 *   GET  /staff/students.json
 *   GET  /staff/notes               who the next daily run would write to, and
 *                                   the notes themselves, in both languages
 *   POST /staff/students/<n>/notes  stop=1 | stop=0: stop or resume notes to one student
 *   POST /staff/notes/run           run today's notes now (as the daily run would)
 *   POST /staff/digest              the weekly summary (?send=1 also emails it)
 *   GET  /staff/confirm-invite      the one-time "please confirm your registration" note
 *   POST /staff/confirm-invite/sample  mail the note to the signed-in staff member
 *   POST /staff/confirm-invite/send    send it to the next batch (CONFIRM_INVITE_MODE=send only)
 *   GET  /staff/fair-grading        the one-time fairer-grading notice to master's students:
 *                                   counts by version, course and language, and the note in 7 languages
 *   GET  /staff/fair-grading.json   the same counts (no names or addresses)
 *   POST /staff/fair-grading/sample mail a sample (made-up student) to the signed-in staff member
 *   POST /staff/fair-grading/send   send it to the next batch (FAIR_GRADING_NOTICE_MODE=send only)
 *   GET/POST /staff/groups          coordinator-led study groups (worker/coord.js)
 *   POST /staff/groups/sheet        enter one paper sheet, the same rules as /coord
 *   POST /staff/groups/score        enter a paper version A-K score (worker/offline-papers.js)
 *   /staff/grading/...              the faculty's grading pages (worker/staff-grading.js):
 *                                   appeals, pending answers, calibration, fill-in rulings,
 *                                   possible copying, AI usage
 *
 * WHO CAN SEE IT
 *
 * Only someone Cloudflare Access has let in. Access is Cloudflare's login
 * gate: an application on /staff/* with a policy naming the people allowed
 * (Robert, Wayne) by email, who sign in with a one-time code sent to that
 * address. Access puts a signed token on every request it lets through, and
 * this file checks that token itself -- signature, audience, issuer, expiry --
 * rather than trusting that Access is in front: a Worker is also reachable at
 * its workers.dev address, where no Access rule may apply. No valid token, no
 * page. Not configured (ACCESS_TEAM and ACCESS_AUD unset), no page either.
 *
 * Nothing here shows a student code. The code is the key to a student's whole
 * record; the roster identifies students by name and email, and by row number
 * for the one thing it can change (whether they receive notes).
 *
 * Config (wrangler.jsonc vars; setup in docs/student-tracker.md):
 *   ACCESS_TEAM   the Zero Trust team name: <team>.cloudflareaccess.com
 *   ACCESS_AUD    the Access application's audience tag
 *   ACCESS_JWKS   tests only: the public key to check tokens against, instead
 *                 of fetching Access's. tools/verify-worker-config.mjs refuses
 *                 a deployed config that sets it.
 */
import catalog from './catalog.json';
import { handleGrading } from './staff-grading.js';
import { handleStaffGroups } from './coord.js';
import { overviewPage } from './staff-overview.js';
import { confirmInvitePage, runConfirmInvites, sendSample } from './confirm-invite.js';
import { fairGradingPage, recipients as fairGradingRecipients, runFairGradingNotice, sendSample as sendFairGradingSample, summary as fairGradingSummary } from './fair-grading-notice.js';
import { candidates, runOutreach, digest, sendDigest, note, welcomeNote, programLevel, PROGRAM_NAMES, QUIET_DAYS, NOT_STARTED_DAYS } from './outreach.js';

const DAY = 86400000;
const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const text = (b) => new TextDecoder().decode(b);

let certCache = { at: 0, team: '', keys: [] };
async function accessKeys(env) {
  if (env.ACCESS_JWKS) return JSON.parse(env.ACCESS_JWKS).keys || [];
  if (certCache.team === env.ACCESS_TEAM && Date.now() - certCache.at < 3600000) return certCache.keys;
  const r = await fetch(`https://${env.ACCESS_TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error('could not fetch the Access signing keys: ' + r.status);
  certCache = { at: Date.now(), team: env.ACCESS_TEAM, keys: (await r.json()).keys || [] };
  return certCache.keys;
}

/** The signed-in person's email, or null. `aud` is the Access application's
 *  audience tag: the staff pages' by default; the coordinator pages pass their
 *  own (COORD_ACCESS_AUD, worker/coord.js), so a coordinator's sign-in is
 *  never accepted here and a staff sign-in never opens /coord. */
export async function accessUser(request, env, aud = env.ACCESS_AUD) {
  if (!env.ACCESS_TEAM || !aud) return null;
  const jwt = request.headers.get('cf-access-jwt-assertion') || '';
  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(text(b64url(parts[0])));
    const claims = JSON.parse(text(b64url(parts[1])));
    if (header.alg !== 'RS256') return null;
    const jwk = (await accessKeys(env)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const good = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(parts[2]),
      new TextEncoder().encode(parts[0] + '.' + parts[1]));
    if (!good) return null;
    const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const now = Date.now() / 1000;
    if (!auds.includes(aud)) return null;
    if (claims.iss !== `https://${env.ACCESS_TEAM}.cloudflareaccess.com`) return null;
    if (!(claims.exp > now) || (claims.nbf && claims.nbf > now + 60)) return null;
    return claims.email || claims.sub || 'staff';
  } catch (e) {
    console.error('access token check failed', e && e.message);
    return null;
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NOSTORE = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' };
const html = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...NOSTORE } });
const json = (v, status = 200) => new Response(JSON.stringify(v, null, 1), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...NOSTORE } });

const NEED = { certificate: 12, associate: 25, thm: 15, mdiv: 30, jts: JTS_REQUIRED.length + JTS_ELECTIVES };

/* How students say they found the seminary (the registration form's reg-heard
   select; stored as these keys in students.heard). Wayne asked (14 Oct 2026,
   website#95) to see the counts, not just the column: is the U.S. enrollment
   arriving through AI assistants or ordinary search? The form wrote an em dash
   when the question was skipped, and records from before migration 0003 have
   nothing at all; both count as "not answered". */
const HEARD = {
  ai: 'AI assistant (ChatGPT, Gemini, etc.)', search: 'Google or other web search', referral: 'Pastor or friend',
  church: 'Church or study group', social: 'Social media', other: 'Other',
};
const NOT_ANSWERED = 'not answered';
const heardKey = (v) => { const s = String(v ?? '').trim(); return !s || s === '\u2014' || s === '-' ? '' : s; };
const heardLabel = (v) => { const k = heardKey(v); return k ? HEARD[k] || k : ''; };

/** Counts per answer, overall and for the United States against everywhere else. */
export function heardSummary(rows) {
  const total = rows.length;
  const keys = [...Object.keys(HEARD), ...new Set(rows.map((r) => heardKey(r.heard)).filter((k) => k && !HEARD[k])), ''];
  return keys.map((k) => {
    const mine = rows.filter((r) => heardKey(r.heard) === k);
    const us = mine.filter((r) => r.country === 'US').length;
    return { answer: k || NOT_ANSWERED, label: k ? HEARD[k] || k : NOT_ANSWERED, students: mine.length,
      share: total ? Math.round((mine.length / total) * 100) : 0, us, elsewhere: mine.length - us };
  }).filter((x) => x.students > 0 || HEARD[x.answer]);
}

/* One row per student, everything the roster shows, computed once. */
async function roster(env, asOf = new Date()) {
  const rows = (await env.DB.prepare(
    `SELECT s.rowid AS n, s.bachelor, a.*, d.foundation_done, d.assoc_done, d.masters_done, d.mdiv_core_done
     FROM student_activity a JOIN students s ON s.id = a.student_id JOIN degree_progress d ON d.student_id = a.student_id
     WHERE lower(COALESCE(a.email, '')) <> 'tester@chapalaseminary.org'
     ORDER BY a.last_progress_at DESC`).all()).results ?? [];
  return Promise.all(rows.map(async (r) => {
    const level = programLevel(r.track, r.goal);
    const plan = level === 'thm' ? await loadThmStudyPlan(env, r.student_id) : null;
    if (plan) {
      const done = (await env.DB.prepare("SELECT code FROM course_completions WHERE student_id = ? AND COALESCE(track, ?) IN ('thm','mdiv')").bind(r.student_id, r.track).all()).results || [];
      const have = new Set(done.map(c => c.code));
      r.foundation_done = thmFoundation(plan.substitutions).filter(c => have.has(c)).length;
    }
    let counted = level === 'thm' || level === 'mdiv' ? r.masters_done : level === 'associate' ? r.assoc_done : r.courses_done;
    let foundation = `${r.foundation_done}/7`, poolNote = '';
    if (level === 'jts') {
      // JTS counts only completions recorded at level jts (worker/awards.js
      // degreeShortfall): the 23 required (and up to JTS_ELECTIVES electives from the pool: now 0).
      const have = withEither(((await env.DB.prepare("SELECT code FROM course_completions WHERE student_id = ? AND (track = 'jts' OR jts_at IS NOT NULL)").bind(r.student_id).all()).results || []).map(c => c.code));
      const required = JTS_REQUIRED.filter(c => have.has(c)).length;
      const electives = JTS_ELECTIVE_POOL.filter(c => !JTS_REQUIRED.includes(c) && have.has(c)).length;
      counted = required + Math.min(electives, JTS_ELECTIVES);
      foundation = `${required}/${JTS_REQUIRED.length} required`;
      if (JTS_ELECTIVES && !JTS_ELECTIVE_POOL.length) poolNote = ' (elective list not set)';
    }
    const days = Math.floor((asOf.getTime() - Date.parse(r.last_progress_at)) / DAY);
    const m = /^(\S+) (\d+)$/.exec(r.last_unit || '');
    const c = m && catalog.courses[m[1]];
    const started = r.units_passed > 0 || r.courses_done > 0;
    return {
      n: r.n, name: r.name, email: r.email || '', email_verified: !!r.email_verified_at,
      email_confirmed: r.email_verified_at ? 'yes' : 'no',
      country: canonicalCountry(r.country) || '',
      lang: r.lang || '', program: PROGRAM_NAMES[level].en, courses_done: r.courses_done,
      program_progress: `${Math.min(counted, NEED[level])}/${NEED[level]}${poolNote}`, foundation,
      units_passed: r.units_passed, notices: r.notices_sent,
      last_unit: c ? `${c.title?.en || m[1]}, unit ${m[2]}` : '',
      last_progress: String(r.last_progress_at).slice(0, 10), days_since_progress: days,
      status: !started ? (days >= NOT_STARTED_DAYS ? 'not started' : 'new') : days >= QUIET_DAYS ? 'quiet' : 'active',
      notes: r.contact_opt_out_at ? 'stopped' : 'on', last_note: String(r.last_contacted_at || '').slice(0, 10),
      registered: String(r.created_at).slice(0, 10), heard: r.heard || '', bachelor: r.bachelor || '',
    };
  }));
}

const COLUMNS = [
  ['name', 'Name'], ['email', 'Email'], ['email_confirmed', 'Email confirmed'], ['country', 'Country'], ['lang', 'Language'], ['program', 'Program'],
  ['program_progress', 'Toward program'], ['foundation', 'Foundation / plan'], ['courses_done', 'Courses'],
  ['notices', 'Notices'], ['units_passed', 'Units'], ['last_unit', 'Last unit'], ['last_progress', 'Last progress'],
  ['days_since_progress', 'Days since'], ['status', 'Status'], ['last_note', 'Last note'], ['notes', 'Notes'],
  ['registered', 'Registered'], ['heard', 'Found us by'],
];

function csv(rows) {
  // A cell a spreadsheet would read as a formula gets a leading apostrophe:
  // names and emails are typed by whoever registers.
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [COLUMNS.map(([, h]) => h).join(','), ...rows.map((r) => COLUMNS.map(([k]) => cell(r[k])).join(','))].join('\r\n') + '\r\n';
}

const STYLE = `body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#faf8f9;color:#2b1d27}
h1{font-size:1.3rem;color:#4A1E3A;margin:0 0 4px}p{margin:6px 0 12px;max-width:900px}
nav a{margin-right:14px;color:#4A1E3A}nav a.on{font-weight:bold;text-decoration:none}
.wrap{overflow-x:auto;border:1px solid #e7d8e4;border-radius:8px;background:#fff}.wrap.narrow{display:inline-block;min-width:0;margin:6px 0}
details{margin:0 0 12px}summary{cursor:pointer;color:#4A1E3A}.narrow table{min-width:0}
table{border-collapse:collapse;font-size:.85rem;min-width:100%}th,td{padding:6px 8px;border-bottom:1px solid #f0e6ee;text-align:left;white-space:nowrap}
th{background:#f6eef4;position:sticky;top:0}tr.quiet td{background:#fff7e6}tr.not-started td{background:#fdeeee}
button{font:inherit;font-size:.8rem;padding:2px 8px;border-radius:12px;border:1px solid #c8b6c2;background:#fff;cursor:pointer}
pre{white-space:pre-wrap;background:#fff;border:1px solid #e7d8e4;border-radius:8px;padding:12px;max-width:760px}`;

function rosterPage(rows, show, user) {
  const pick = { quiet: (r) => r.status === 'quiet', not_started: (r) => r.status === 'not started', all: () => true }[show] || (() => true);
  const list = rows.filter(pick);
  const count = (s) => rows.filter((r) => r.status === s).length;
  const tab = (k, label) => `<a href="?show=${k}"${show === k ? ' class="on"' : ''}>${label}</a>`;
  return html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>CTS students</title><style>${STYLE}</style></head><body>
<h1>CTS students</h1>
<p>${rows.length} students: ${count('active')} active in the last ${QUIET_DAYS} days, ${count('quiet')} quiet, ${count('not started')} not started, ${count('new')} registered this week.
${rows.filter((r) => r.email_verified).length} of ${rows.length} have confirmed their email (${rows.filter((r) => r.email && !r.email_verified).length} gave an address and have not confirmed it). Confirmation is recorded only when the student opens the link or enters the six-digit code. An unconfirmed address is a real address that was not confirmed, not a column the report failed to load.
Signed in as ${esc(user)}. <a href="/staff/overview"><b>Overview (live numbers)</b></a> · <a href="/staff/students.csv">Download CSV</a> · <a href="/staff/notes">Notes to students</a> · <a href="/staff/confirm-invite">Confirm-registration note</a> · <a href="/staff/fair-grading">Fairer-grading notice</a></p>
<p><small>Country is an ISO code (US, MX, CU). Typed names such as USA, EEUU, and Estados Unidos are counted as the same country. OT is Other / prefer not to say.</small></p>
<p><small>"Last progress" is the last unit passed or course completed. A returning student's history from the old site arrives dated the day of their first visit to the new one, so their clock starts then.</small></p>
<details><summary>How students found the seminary (${rows.filter((r) => heardKey(r.heard)).length} of ${rows.length} answered)</summary>
<div class="wrap narrow"><table><thead><tr><th>Answer</th><th>Students</th><th>Share</th><th>United States</th><th>Elsewhere</th></tr></thead><tbody>
${heardSummary(rows).map((h) => `<tr><td>${esc(h.label)}</td><td>${h.students}</td><td>${h.share}%</td><td>${h.us}</td><td>${h.elsewhere}</td></tr>`).join('\n')}
</tbody></table></div>
<p><small>Asked once, optionally, at registration. Students registered before the answer was kept on the server (before October 2026) show as not answered. Also at <a href="/staff/heard.json">/staff/heard.json</a>.</small></p></details>
<nav>${tab('all', 'All')}${tab('quiet', `Quiet (${count('quiet')})`)}${tab('not_started', `Not started (${count('not started')})`)}</nav>
<div class="wrap"><table><thead><tr>${COLUMNS.map(([, h]) => `<th>${h}</th>`).join('')}</tr></thead><tbody>
${list.map((r) => `<tr class="${r.status.replace(' ', '-')}">${COLUMNS.map(([k]) => k === 'notes'
    ? `<td><form method="post" action="/staff/students/${r.n}/notes" style="margin:0">${r.notes === 'on' ? 'on' : 'stopped'}
       <input type="hidden" name="stop" value="${r.notes === 'on' ? 1 : 0}"><button>${r.notes === 'on' ? 'stop' : 'resume'}</button></form></td>`
    : k === 'name' ? `<td><a href="/staff/students/${r.n}/thm-plan">${esc(r[k])}</a> <a href="/staff/students/${r.n}/transfers"><small>transfers</small></a></td>`
    : k === 'heard' ? `<td>${esc(heardLabel(r[k]))}</td>` : `<td>${esc(r[k])}</td>`).join('')}</tr>`).join('\n')}
</tbody></table></div></body></html>`);
}

async function notesPage(env, user) {
  const list = await candidates(env);
  const site = (env.SITE_ORIGIN || 'https://chapalaseminary.org').replace(/\/+$/, '');
  const sample = { name: 'María López', last_unit: Object.keys(catalog.courses).includes('acts') ? 'acts 3' : '' };
  const ex = (kind, lang) => note(kind === 'new_letter' ? 'not_started' : kind, { ...sample, lang }, { stopUrl: `${site}/stop-notes/…`, site, letter: kind === 'new_letter' ? 'new' : 'earlier' });
  const block = (kind, lang, title) => { const m = kind === 'welcome' ? welcomeNote({ ...sample, lang }, { stopUrl: `${site}/stop-notes/…`, site }) : ex(kind, lang); return `<h3>${title}</h3><pre>Subject: ${esc(m.subject)}\n\n${esc(m.text)}</pre>`; };
  const welcomeMode = env.WELCOME_MODE === 'send' ? 'ON: sent right after registering' : 'OFF: not sent (WELCOME_MODE is not "send")';
  const mode = env.OUTREACH_MODE === 'send' ? 'ON: notes are sent once a day' : 'OFF: nothing is sent (OUTREACH_MODE is not "send")';
  return html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>CTS notes to students</title><style>${STYLE}</style></head><body>
<h1>Notes to students</h1>
<p>Sending is ${mode}. Signed in as ${esc(user)}. <a href="/staff/students">Back to the roster</a></p>
<p>A student is written to when they have made no progress for ${QUIET_DAYS} days (once per quiet spell), or have passed nothing a week after registering (once).
Never when they have no email, asked not to be written to, or have finished their program.</p>
<h2>The next run would write to (${list.length})</h2>
<div class="wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Language</th><th>Why</th><th>Last progress</th></tr></thead><tbody>
${list.map(({ kind, st }) => `<tr><td>${esc(st.name)}</td><td>${esc(st.email)}</td><td>${esc(st.lang || 'both')}</td><td>${kind === 'quiet' ? `quiet ${QUIET_DAYS}+ days` : 'not started'}</td><td>${esc(String(st.last_progress_at).slice(0, 10))}</td></tr>`).join('') || '<tr><td colspan="5">nobody today</td></tr>'}
</tbody></table></div>
<h2>What the notes say</h2>
<p>The welcome note goes once, right after a student registers with an email address. It is ${welcomeMode}.</p>
${block('welcome', 'en', 'Welcome, on registering (English)')}${block('welcome', 'es', 'Welcome, on registering (Spanish)')}
${block('quiet', 'en', 'Quiet for three weeks (English)')}${block('quiet', 'es', 'Quiet for three weeks (Spanish)')}
${block('not_started', 'en', 'Not started after a week (English)')}${block('not_started', 'es', 'Not started after a week (Spanish)')}
<p>Half of the students who have not started get this letter instead, chosen by student id; Swahili and Tamil students all get it.</p>
${block('new_letter', 'en', 'Not started, new letter (English)')}${block('new_letter', 'es', 'Not started, new letter (Spanish)')}
<p><small>A student whose language is not known gets both, English first.</small></p>
</body></html>`);
}

const asOfParam = (url) => { const v = url.searchParams.get('asOf'); const d = v ? new Date(v) : new Date(); return Number.isNaN(d.getTime()) ? new Date() : d; };

export async function handleStaff(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (!env.ACCESS_TEAM || !env.ACCESS_AUD)
    return html('<p>The staff pages are not set up on this site yet (docs/student-tracker.md).</p>', 503);
  const user = await accessUser(request, env);
  if (!user) return html('<p>Sign in through Cloudflare Access to see this page.</p>', 403);
  if (!env.DB) return html('<p>Student records are not configured.</p>', 503);
  const method = request.method.toUpperCase();

  if (method === 'GET' && (path === '/staff' || path === '/staff/students'))
    return rosterPage(await roster(env), url.searchParams.get('show') || 'all', user);
  if (method === 'GET' && path === '/staff/students.csv')
    return new Response(csv(await roster(env)), { headers: { 'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="cts-students-${new Date().toISOString().slice(0, 10)}.csv"`, ...NOSTORE } });
  if (method === 'GET' && path === '/staff/students.json') return json(await roster(env));
  if (method === 'GET' && path === '/staff/heard.json') return json(heardSummary(await roster(env)));
  if (method === 'GET' && path === '/staff/overview') return overviewPage(env, user, { esc, html, STYLE }, asOfParam(url));
  if (method === 'GET' && path === '/staff/notes') return notesPage(env, user);
  if (method === 'GET' && path === '/staff/confirm-invite') return confirmInvitePage(env, user, { esc, html, STYLE });
  if (method === 'GET' && path === '/staff/fair-grading') return fairGradingPage(env, user, { esc, html, STYLE });
  if (method === 'GET' && path === '/staff/fair-grading.json') return json(fairGradingSummary(await fairGradingRecipients(env)));

  let m;
  // A change must come from these pages, not from a form on another site.
  if (method === 'POST') {
    const from = request.headers.get('origin');
    if (from && from !== url.origin) return html('<p>Refused: the request did not come from this site.</p>', 403);
  }
  if (path === '/staff/groups' || path === '/staff/groups/sheet' || path === '/staff/groups/score' || path === '/staff/groups/certificate') {
    const r = await handleStaffGroups(request, env, user, url, path, { esc, html, STYLE });
    if (r) return r;
  }
  if (path === '/staff/grading' || path.startsWith('/staff/grading/'))
    return await handleGrading(request, env, user, url, path, { esc, html, json, STYLE });
  if ((method === 'GET' || method === 'POST') && (m = /^\/staff\/students\/(\d+)\/thm-plan$/.exec(path)))
    return handleThmStudyPlan(request, env, +m[1], user);
  if ((method === 'GET' || method === 'POST') && (m = /^\/staff\/students\/(\d+)\/transfers$/.exec(path)))
    return handleTransfers(request, env, +m[1], user, { esc, html, STYLE });
  if (method === 'POST' && (m = /^\/staff\/students\/(\d+)\/notes$/.exec(path))) {
    const form = await request.formData().catch(() => null);
    const stop = String(form?.get('stop') ?? url.searchParams.get('stop') ?? '1') === '1';
    await env.DB.prepare(`UPDATE students SET contact_opt_out_at = ${stop ? 'COALESCE(contact_opt_out_at, ?)' : 'NULL'} WHERE rowid = ?`)
      .bind(...(stop ? [new Date().toISOString(), +m[1]] : [+m[1]])).run();
    return new Response(null, { status: 303, headers: { location: '/staff/students', ...NOSTORE } });
  }
  if (method === 'POST' && path === '/staff/notes/run') return json(await runOutreach(env, { asOf: asOfParam(url) }));
  if (method === 'POST' && path === '/staff/confirm-invite/sample') {
    const form = await request.formData().catch(() => null);
    const r = await sendSample(env, user, String(form?.get('lang') || url.searchParams.get('lang') || 'en'));
    return confirmInvitePage(env, user, { esc, html, STYLE }, r.status === 'sent' ? `Sample (${r.lang}) sent to ${r.to}.` : `Sample not sent: ${r.why}.`);
  }
  if (method === 'POST' && path === '/staff/confirm-invite/send') {
    const form = await request.formData().catch(() => null);
    const r = await runConfirmInvites(env, { limit: Number(form?.get('limit') || url.searchParams.get('limit')) || undefined });
    if ((request.headers.get('accept') || '').includes('application/json')) return json(r);
    const sent = r.results.filter((x) => x.status === 'sent').length, failed = r.results.length - sent;
    return confirmInvitePage(env, user, { esc, html, STYLE },
      r.mode !== 'send' ? 'Sending is off on this site.' : r.error ? `Not sent: ${r.error}.` : `Sent ${sent}${failed ? `, ${failed} failed` : ''}. ${r.waiting} still waiting.`);
  }
  if (method === 'POST' && path === '/staff/fair-grading/sample') {
    const form = await request.formData().catch(() => null);
    const [lang, version] = String(form?.get('sample') || url.searchParams.get('sample') || 'en-B').split('-');
    const r = await sendFairGradingSample(env, user, lang, version);
    return fairGradingPage(env, user, { esc, html, STYLE }, r.status === 'sent' ? `Sample (${r.lang}, Version ${r.version}) sent to ${r.to}.` : `Sample not sent: ${r.why}.`);
  }
  if (method === 'POST' && path === '/staff/fair-grading/send') {
    const form = await request.formData().catch(() => null);
    const r = await runFairGradingNotice(env, { limit: Number(form?.get('limit') || url.searchParams.get('limit')) || undefined });
    if ((request.headers.get('accept') || '').includes('application/json')) return json(r);
    const sent = r.results.filter((x) => x.status === 'sent').length, failed = r.results.length - sent;
    return fairGradingPage(env, user, { esc, html, STYLE },
      r.mode !== 'send' ? 'Sending is off on this site.' : r.error ? `Not sent: ${r.error}.` : `Sent ${sent}${failed ? `, ${failed} failed` : ''}. ${r.waiting} still waiting; ${r.sentToday} of ${r.dailyCap} sent today.`);
  }
  if (method === 'POST' && path === '/staff/digest') {
    const asOf = asOfParam(url);
    return json(url.searchParams.get('send') === '1' ? await sendDigest(env, asOf) : await digest(env, asOf));
  }
  return html('<p>No such page.</p>', 404);
}
