import { canonicalCountry } from '../src/lib/countries.mjs';
import { programLevel, PROGRAM_NAMES } from './outreach.js';

/* GET /staff/overview: the seminary's live numbers on one page, for a phone.
 * Same students as the roster: merged records are left out (the
 * student_activity view does that) and so is the tester placeholder. Counts
 * only; no names, emails or student codes. */
const DAY = 86400000;
const TESTER_EMAIL = 'tester@chapalaseminary.org';
const HEARD_LABELS = { ai: 'AI assistant', search: 'Web search', referral: 'Pastor or friend', church: 'Church or study group', social: 'Social media', other: 'Other' };
const LANGS = { en: 'English', es: 'Spanish', fr: 'French', pt: 'Portuguese', sw: 'Swahili', ta: 'Tamil', ht: 'Haitian Creole', id: 'Indonesian' };

const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);
const tally = (list) => { const m = new Map(); for (const k of list) m.set(k, (m.get(k) || 0) + 1); return m; };
const sorted = (m) => [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));

export async function overviewData(env, asOf = new Date()) {
  const q = async (sql, ...b) => (await env.DB.prepare(sql).bind(...b).all()).results ?? [];
  const rows = await q(`SELECT a.student_id, a.country, a.lang, a.track, a.goal, a.heard, a.created_at, a.units_passed, a.courses_done, a.last_unit_at
    FROM student_activity a WHERE lower(COALESCE(a.email, '')) <> ?`, TESTER_EMAIL);
  const certs = await q(`SELECT DISTINCT c.student_id, c.verify_code FROM certificates c JOIN student_activity a ON a.student_id = c.student_id
    WHERE c.revoked_at IS NULL AND lower(COALESCE(a.email, '')) <> ?`, TESTER_EMAIL);
  const comps = await q(`SELECT c.completed_at FROM course_completions c JOIN student_activity a ON a.student_id = c.student_id
    WHERE c.source IN ('server','legacy','offline') AND lower(COALESCE(a.email, '')) <> ?`, TESTER_EMAIL);
  const work = async (sql) => new Set((await q(sql, TESTER_EMAIL)).map((r) => r.student_id));
  const passedBy = (prefix) => work(`SELECT DISTINCT t.student_id FROM attempts t JOIN student_activity a ON a.student_id = t.student_id
    WHERE t.status = 'passed' AND t.shadow = 0 AND t.scope LIKE '${prefix}%' AND lower(COALESCE(a.email, '')) <> ?`);
  const readingsPassed = await passedBy('rd:'), finalsPassed = await passedBy('fn:');
  const papers = await work(`SELECT DISTINCT t.student_id FROM assignments t JOIN student_activity a ON a.student_id = t.student_id
    WHERE lower(COALESCE(a.email, '')) <> ?`);
  const ago = (d) => new Date(asOf.getTime() - d * DAY).toISOString();
  const total = rows.length;
  const joined = (d) => rows.filter((r) => r.created_at >= ago(d)).length;
  const country = (r) => { const c = canonicalCountry(r.country) || ''; return c === 'OT' ? '' : c; };
  const recent = ago(7);
  const countries = new Map();
  for (const r of rows) { const c = country(r); if (!c) continue; const e = countries.get(c) || { code: c, students: 0, new7: 0 }; e.students++; if (r.created_at >= recent) e.new7++; countries.set(c, e); }
  const countryList = [...countries.values()].sort((a, b) => b.students - a.students || a.code.localeCompare(b.code));
  const heardKey = (v) => { const s = String(v ?? '').trim(); return !s || s === '—' || s === '-' ? '' : Object.hasOwn(HEARD_LABELS, s) ? s : 'other'; };   // never a student's own words: /numbers sends these out
  const heard = sorted(tally(rows.map((r) => heardKey(r.heard)))).map(([k, n]) => ({ label: k ? HEARD_LABELS[k] || 'Other' : 'Not answered', students: n, share: pct(n, total) }));
  const started = rows.filter((r) => r.units_passed > 0).length;
  const lang = sorted(tally(rows.map((r) => r.lang || ''))).map(([k, n]) => ({ label: k ? LANGS[k] || k : 'Not given', students: n }));
  const program = sorted(tally(rows.map((r) => PROGRAM_NAMES[programLevel(r.track, r.goal)].en))).map(([k, n]) => ({ label: k, students: n }));
  // Master's students: Th.M., M.Div., JTS, and any other track the site starts to record.
  const CERT = new Set(['', 'cert', 'certificate', 'assoc', 'associate']);
  const trackOf = (r) => { const t = String(r.track || '').toLowerCase(); return t === 'mth' ? 'thm' : t; };
  const mine = rows.filter((r) => !CERT.has(trackOf(r)));
  const label = (t) => (['thm', 'mdiv', 'jts'].includes(t) ? PROGRAM_NAMES[t].en : t.toUpperCase());
  const order = (t) => ['thm', 'mdiv', 'jts'].indexOf(t) < 0 ? 9 : ['thm', 'mdiv', 'jts'].indexOf(t);
  const line = (name, list) => ({ name, registered: list.length, new7: list.filter((r) => r.created_at >= recent).length,
    started: list.filter((r) => r.units_passed > 0).length, active30: list.filter((r) => r.last_unit_at && r.last_unit_at >= ago(30)).length,
    finishedCourse: list.filter((r) => r.courses_done > 0).length,
    readings: list.filter((r) => readingsPassed.has(r.student_id)).length, papers: list.filter((r) => papers.has(r.student_id)).length,
    finals: list.filter((r) => finalsPassed.has(r.student_id)).length });
  const tracks = [...new Set(mine.map(trackOf))].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  const masters = [...tracks.map((t) => line(label(t), mine.filter((r) => trackOf(r) === t))), line('All master\'s', mine)];
  return {
    masters, asOf: asOf.toISOString(), total, countries: countryList.length,
    new24h: rows.filter((r) => r.created_at >= ago(1)).length, new7: joined(7), new30: joined(30),
    finishedUnit: started, finishedUnitPct: pct(started, total),
    finishedCourse: rows.filter((r) => r.courses_done > 0).length,
    finishedCoursePct: pct(rows.filter((r) => r.courses_done > 0).length, started),
    completions7: comps.filter((c) => c.completed_at >= ago(7)).length,
    completions30: comps.filter((c) => c.completed_at >= ago(30)).length,
    certificates: new Set(certs.map((c) => c.verify_code)).size,
    active30: rows.filter((r) => r.last_unit_at && r.last_unit_at >= ago(30)).length,
    heard, countryList, lang, program,
  };
}

const mexicoTime = (iso) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));

export function churchText(d, date) {
  const top = d.countryList.slice(0, 10).map((c) => `${c.code} ${c.students}`).join(', ');
  const m = d.masters[d.masters.length - 1];
  const per = d.masters.slice(0, -1).map((x) => `${x.name} ${x.registered}`).join(', ');
  return `Chapala Theological Seminary, as of ${date}\n`
    + `Master's students: ${m.registered}${per ? ` (${per})` : ''}; ${m.started} started, ${m.finishedCourse} finished a course, ${m.active30} active in the last 30 days\n`
    + `Students who have finished at least one course: ${d.finishedCourse} (${d.finishedCoursePct}% of those who started a unit)\n`
    + `Course completions: ${d.completions7} in the last 7 days, ${d.completions30} in the last 30 days\n`
    + `Students: ${d.total}\nCountries: ${d.countries}\nTop countries: ${top || 'none yet'}\n`
    + `Finished at least one unit: ${d.finishedUnitPct}%`;
}

export async function overviewPage(env, user, { esc, html, STYLE }, asOf = new Date()) {
  const d = await overviewData(env, asOf);
  const when = mexicoTime(d.asOf);
  const big = (n, label) => `<div class="big"><b>${n}</b><span>${esc(label)}</span></div>`;
  const table = (head, body) => `<div class="wrap narrow"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
  const text = churchText(d, when + ' (Mexico City)');
  return html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>CTS overview</title><style>${STYLE}
.hero{background:#4A1E3A;color:#fff;border-radius:8px;padding:14px;max-width:600px;margin:8px 0}.hero b{display:block;font-size:3.2rem;line-height:1}.hero span{font-size:1.05rem;font-weight:600}.hero small{display:block;margin-top:6px}
.bigs{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;max-width:600px;margin:8px 0 16px}
.big{background:#fff;border:1px solid #e7d8e4;border-radius:8px;padding:10px}.big b{display:block;font-size:2rem;color:#4A1E3A}.big span{font-size:.8rem}
h2{font-size:1.05rem;color:#4A1E3A;margin:18px 0 4px}td:nth-child(n+2){text-align:right}</style></head><body>
<h1>CTS overview</h1>
<p>As of ${esc(when)} (Mexico City time). <a href="/staff/students">Roster</a> · <a href="/staff/overview">Refresh</a></p>
<h2 style="margin-top:8px">Master's students</h2>
${table(['Track', 'Registered', 'New in 7 days', 'Started', 'Active in 30 days', 'Finished a course', 'Readings test passed', 'Ministry paper submitted', 'Final passed'],
  d.masters.map((m, i) => `<tr${i === d.masters.length - 1 ? ' style="font-weight:bold"' : ''}><td>${esc(m.name)}</td><td>${m.registered}</td><td>${m.new7}</td><td>${m.started}</td><td>${m.active30}</td><td>${m.finishedCourse}</td><td>${m.readings}</td><td>${m.papers}</td><td>${m.finals}</td></tr>`).join(''))}
<div class="hero"><b>${d.finishedCourse}</b><span>Students who have finished at least one course</span>
<small>${d.completions7} completions in the last 7 days · ${d.completions30} in the last 30 days · ${d.finishedCoursePct}% of the ${d.finishedUnit} students who started (finished a unit) went on to finish a course</small></div>
<div class="bigs">${big(d.total, 'students')}${big(d.countries, 'countries')}${big(d.new24h, 'new in 24 hours')}${big(d.new7, 'new in 7 days')}${big(d.new30, 'new in 30 days')}
${big(d.finishedUnitPct + '%', `finished at least one unit (${d.finishedUnit})`)}${big(d.certificates, 'certificates issued')}${big(d.active30, 'active in the last 30 days')}</div>
<h2>How students found CTS</h2>
${table(['Answer', 'Students', 'Share'], d.heard.map((h) => `<tr><td>${esc(h.label)}</td><td>${h.students}</td><td>${h.share}%</td></tr>`).join(''))}
<h2>Countries</h2>
${table(['Country', 'Students', 'New in 7 days'], d.countryList.map((c) => `<tr><td>${esc(c.code)}</td><td>${c.students}</td><td>${c.new7}</td></tr>`).join('') || '<tr><td colspan="3">none yet</td></tr>')}
<h2>Study language</h2>
${table(['Language', 'Students'], d.lang.map((l) => `<tr><td>${esc(l.label)}</td><td>${l.students}</td></tr>`).join(''))}
<h2>Program</h2>
${table(['Program', 'Students'], d.program.map((l) => `<tr><td>${esc(l.label)}</td><td>${l.students}</td></tr>`).join(''))}
<h2>Copy for church</h2>
<pre id="church">${esc(text)}</pre>
<button type="button" id="copy">Copy</button> <span id="copied"></span>
<p><small>Counts only, no names. Merged records and the tester account are left out. Country is the student's own answer; "Other / prefer not to say" is not counted as a country. "Active" means passed a unit in the period.</small></p>
<script>document.getElementById('copy').onclick=async()=>{const t=document.getElementById('church').textContent;try{await navigator.clipboard.writeText(t)}catch(e){const r=document.createRange();r.selectNode(document.getElementById('church'));getSelection().removeAllRanges();getSelection().addRange(r);document.execCommand('copy')}document.getElementById('copied').textContent='Copied'}</script>
</body></html>`);
}

/* GET /numbers/<key>: the same counts as plain text, for an assistant that
 * writes the enrollment reports (Dr. Cook, 29 and 31 Dec 2026). The address is
 * the password: only the key's SHA-256 is kept here, because this repository
 * is public. To change the key, replace the hash. It reads counts only: no
 * names, emails, student codes or single records. A wrong key is a plain 404. */
const NUMBERS_KEY_SHA256 = 'a157234ae248238aa7e1f9fbbba1d609a6bc0ac36505dc3938bbf0d9b90bd6cc';
const PLAIN = { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' };

export function numbersText(d) {
  const block = (title, lines) => `\n${title}\n${lines.map((l) => '- ' + l).join('\n') || '- none yet'}\n`;
  return `Chapala Theological Seminary: student numbers\nAs of ${mexicoTime(d.asOf)} (Mexico City time). Live counts, no personal data.\n`
    + block('Students', [`Registered: ${d.total}`, `Countries: ${d.countries}`, `New in 24 hours: ${d.new24h}`, `New in 7 days: ${d.new7}`, `New in 30 days: ${d.new30}`,
      `Finished at least one unit: ${d.finishedUnit} (${d.finishedUnitPct}% of all students)`, `Finished at least one course: ${d.finishedCourse}`,
      `Passed a unit in the last 30 days: ${d.active30}`, `Course completions: ${d.completions7} in 7 days, ${d.completions30} in 30 days`, `Certificates issued: ${d.certificates}`])
    + block("Master's students", d.masters.map((m) => `${m.name}: ${m.registered} registered, ${m.new7} new in 7 days, ${m.started} finished a unit, ${m.finishedCourse} finished a course, ${m.active30} active in 30 days`))
    + block('Program', d.program.map((x) => `${x.label}: ${x.students}`))
    + block('How students found CTS', d.heard.map((x) => `${x.label}: ${x.students} (${x.share}%)`))
    + block('Study language', d.lang.map((x) => `${x.label}: ${x.students}`))
    + block('Countries (two-letter codes)', d.countryList.map((c) => `${c.code}: ${c.students} (${c.new7} new in 7 days)`))
    + "\nMerged records and the tester account are left out. Country is the student's own answer.\n";
}

export async function handleNumbers(request, env) {
  const no = () => new Response('Not found', { status: 404, headers: PLAIN });
  const key = /^\/numbers\/([0-9a-f]{32})$/.exec(new URL(request.url).pathname)?.[1];
  if (!key || !env.DB || !['GET', 'HEAD'].includes(request.method)) return no();
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const hex = [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (hex !== (env.NUMBERS_KEY_SHA256 || NUMBERS_KEY_SHA256)) return no();
  return new Response(numbersText(await overviewData(env)), { headers: PLAIN });
}
