// Technical-problem notes (src/diagnose.js; #163, sprint #631 item 12).
// Synthetic messages only. The note is for staff: nothing here sends mail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { env as makeEnv, mail, CTS } from './fixtures.mjs';
import { technicalDetails, diagnosisNote, mergeDetails, signature, courseFrom } from '../src/diagnose.js';
import { ingestMessage } from '../src/ingest.js';
import { dashboardData, digestText } from '../src/digest.js';
import { handle } from '../src/index.js';

const here = path.dirname(new URL(import.meta.url).pathname);

test('courses.js matches src/content/courses', () => {
  execFileSync(process.execPath, [path.join(here, '..', 'tools', 'gen-courses.mjs'), '--check'], { stdio: 'pipe' });
});

test('a Spanish grading error: course, unit, device, browser and code are read, and the code is called general', () => {
  const d = technicalDetails('Hola. La verificación de la Lección 6 de Evangelismo da Error 500 en mi celular Android con Chrome. No me deja continuar.', 'Error en la lección');
  assert.equal(d.course, 'CTSEvangelism');
  assert.equal(d.unit, 6);
  assert.equal(d.problem, 'grading_failed');
  assert.equal(d.device, 'phone');
  assert.equal(d.system, 'Android');
  assert.equal(d.browser, 'Chrome');
  assert.equal(d.http_status, 500);
  assert.equal(d.language, 'es');
  const n = diagnosisNote(d);
  assert.equal(n.signature, 'CTSEvangelism|6|grading_failed');
  assert.ok(n.known.some((k) => /general error code; it does not say which part failed/.test(k)));
  assert.ok(!n.known.concat(n.checks, n.reply).some((k) => /service (is )?down/i.test(k) && !/does not by itself mean/.test(k)), 'never says the service is down');
  assert.ok(n.checks.some((k) => /request reach the site/.test(k) && /answer key/.test(k) && /attempts/.test(k)), 'check status, key and attempt first');
  assert.ok(n.checks.some((k) => /beta\.chapalaseminary\.org with a test student account/.test(k)));
  assert.ok(n.reply.some((k) => /next unit of Evangelism/.test(k) && /not say the blocked test is passed or waived/.test(k)), 'a safe next step, no waiver');
  assert.ok(n.reply.some((k) => /not to submit the same test again and again/.test(k)));
  assert.ok(n.reply.some((k) => /no repair date/i.test(k)));
  assert.deepEqual(n.missing, [], 'nothing missing when the code is quoted');
});

test('a page address gives course and unit; what is missing is asked in one reply', () => {
  const d = technicalDetails('This page is blank: https://chapalaseminary.org/CTSNTUnit4.html', 'Help');
  assert.equal(d.course, 'CTSNT');
  assert.equal(d.unit, 4);
  assert.equal(d.problem, 'page_not_loading');
  assert.deepEqual(d.pages, ['https://chapalaseminary.org/CTSNTUnit4.html']);
  const n = diagnosisNote(d);
  assert.ok(n.missing.includes('which device (phone, tablet or computer)'));
  assert.ok(n.missing.includes('which browser (Chrome, Safari, ...)'));
  assert.equal(n.reply.filter((r) => r.startsWith('Ask, in the same reply')).length, 1);
});

test('"CTS" alone is the seminary, not Old Testament Survey; short titles need a word for "course"', () => {
  assert.equal(courseFrom('My CTS exam will not submit'), null);
  assert.deepEqual(courseFrom('see CTSUnit3.html'), { code: 'CTS', unit: 3 });
  assert.equal(courseFrom('Romanos 8 me bendijo'), null);
  assert.equal(courseFrom('el curso de Romanos no carga').code, 'CTSRomans');
  assert.equal(courseFrom('the women in my church study together'), null, 'Creole title "Women" is not read in English text');
  assert.equal(courseFrom('Narrative Preaching unit 2 is broken').code, 'CTS_Narrative_Preaching', 'the longest title wins');
  assert.equal(courseFrom('CTSPentecostalUnit3.html').code, 'CTSPentecostal');
  assert.equal(courseFrom('Le cours intensif sur la Genèse, leçon 2').code, 'CTSGenesis');
});

test('lost progress: no promise that anything was saved, and what not to do', () => {
  const d = technicalDetails('Perdí todo mi progreso en Hermenéutica. Ayer usé otra computadora.', '');
  assert.equal(d.problem, 'progress_lost');
  assert.equal(d.course, 'CTSHermeneutics');
  assert.equal(d.device, 'computer');
  const n = diagnosisNote(d);
  assert.ok(n.reply.some((r) => /not to clear browsing data/.test(r)));
  assert.ok(n.checks.some((c) => /Do not promise to restore anything until it is found/.test(c)));
  assert.ok(!n.checks.concat(n.reply).some((c) => /answers (are|were) saved on the server/i.test(c)));
});

test('a vague message gets questions, not checks or a group', () => {
  const d = technicalDetails('No funciona. Ayuda por favor.', '');
  assert.equal(d.problem, 'unclear');
  assert.equal(signature(d), '');
  const n = diagnosisNote(d);
  assert.ok(n.missing.includes('which course'));
  assert.ok(n.checks.every((c) => !/beta\.chapalaseminary/.test(c)));
});

test('a follow-up keeps what the first message said', () => {
  const a = technicalDetails('Evangelism unit 6 short answers: grading error on my iPhone', '');
  const b = technicalDetails('Still not working. The error says "Could not verify answers".', '');
  const m = mergeDetails(a, b);
  assert.equal(m.course, 'CTSEvangelism');
  assert.equal(m.unit, 6);
  assert.equal(m.part, 'short_answer');
  assert.equal(m.problem, 'grading_failed');
  assert.equal(m.error_text, 'Could not verify answers');
});

/* ---- in the console ---- */

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(email) {
  const h = b64({ alg: 'RS256', kid: 'k1' });
  const p = b64({ aud: ['aud'], email, iss: 'https://chapalatheological.cloudflareaccess.com', exp: Date.now() / 1000 + 600 });
  return `${h}.${p}.${crypto.sign('sha256', Buffer.from(`${h}.${p}`), privateKey).toString('base64url')}`;
}
const consoleEnv = () => makeEnv({ ACCESS_TEAM: 'chapalatheological', CONSOLE_ACCESS_AUD: 'aud', ACCESS_JWKS: JSON.stringify({ keys: [jwk] }),
  CONSOLE_ROLES: 'rev@example.org:reviewer' });
const count = async (e, sql) => (await e.DB.prepare(sql).first()).n;

test('two students with the same problem are grouped; the note shows on the case; nothing is sent', async () => {
  const e = await consoleEnv();
  const a = await ingestMessage(e, mail({ from: 'Ana <ana@example.org>', thread: 'X1', subject: 'Error', body: 'La verificación de la lección 6 de Evangelismo da error en mi celular.' }));
  const b = await ingestMessage(e, mail({ from: 'Ben <ben@example.org>', thread: 'X2', subject: 'Evangelism unit 6', body: 'Unit 6 verification failed on my laptop. Evangelism course.' }));
  const other = await ingestMessage(e, mail({ from: 'Cy <cy@example.org>', thread: 'X3', subject: 'Blank page', body: 'Church History unit 2 page is blank.' }));
  assert.equal(a.status, 'escalated');
  const sig = (id) => e.DB.prepare('SELECT tech_signature s FROM cases WHERE id = ?').bind(id).first();
  assert.equal((await sig(a.caseId)).s, 'CTSEvangelism|6|grading_failed');
  assert.equal((await sig(b.caseId)).s, 'CTSEvangelism|6|grading_failed');
  assert.equal((await sig(other.caseId)).s, 'CTSCH|2|page_not_loading');

  const d = await dashboardData(e);
  const row = (id) => d.sections.escalated.find((r) => r.id === id);
  assert.equal(row(a.caseId).same_problem, 1);
  assert.equal(row(b.caseId).same_problem, 1);
  assert.equal(row(other.caseId).same_problem, 0);
  assert.match(row(a.caseId).next_action, /Evangelism unit 6: grading or verification failed/);
  assert.match(digestText(d), /Same problem in 1 other open case\(s\): fix once, then write to each\./);

  const res = await handle(new Request(`https://console.example/console/cases/${a.caseId}`, { headers: { 'cf-access-jwt-assertion': token('rev@example.org') } }), e);
  assert.equal(res.status, 200);
  const page = await res.text();
  assert.match(page, /Technical check · for staff, nothing here is sent/);
  assert.match(page, /Course: Evangelism \(CTSEvangelism\), unit 6\./);
  assert.match(page, new RegExp(`href="/console/cases/${b.caseId}"`));
  assert.doesNotMatch(page, new RegExp(`href="/console/cases/${other.caseId}"`));

  // a staff reply does not close it, and once resolved it leaves the group
  await ingestMessage(e, mail({ from: CTS, to: ['ana@example.org'], thread: 'X1', body: 'Gracias, lo revisamos.' }));
  assert.equal((await e.DB.prepare('SELECT status FROM cases WHERE id = ?').bind(a.caseId).first()).status, 'escalated');
  await e.DB.prepare("UPDATE cases SET status = 'resolved' WHERE id = ?").bind(b.caseId).run();
  assert.equal((await dashboardData(e)).sections.escalated.find((r) => r.id === a.caseId).same_problem, 0);

  assert.equal(await count(e, 'SELECT COUNT(*) n FROM auto_replies'), 0, 'no automatic reply for a technical problem');
  assert.equal(await count(e, "SELECT COUNT(*) n FROM case_events WHERE kind = 'diagnosis'"), 3);
});

test('a non-technical case gets no technical note', async () => {
  const e = await makeEnv();
  const r = await ingestMessage(e, mail({ from: 'dee@example.org', subject: 'Registro', body: '¿Cómo me registro?' }));
  const c = await e.DB.prepare('SELECT diagnosis_json, tech_signature FROM cases WHERE id = ?').bind(r.caseId).first();
  assert.equal(c.diagnosis_json, null);
  assert.equal(c.tech_signature, null);
});
