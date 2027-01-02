// Synthetic students only: courses accepted from another school, through the
// actual Worker and D1 (docs/transfer-credit.md).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { chromium } from 'playwright';
import catalog from '../worker/catalog.json' with { type: 'json' };
const BASE = process.env.API_BASE || 'http://127.0.0.1:8798';
let checks = 0;
const check = (ok, message) => { assert.ok(ok, message); checks++; };
const post = async (path, body) => {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-grading-mode': 'shadow', 'x-test-degree-oral': 'off' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const get = async (path) => (await fetch(BASE + path)).json();
const { key } = JSON.parse(fs.readFileSync(new URL('./fixtures/access-test-key.json', import.meta.url)));
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const jwt = b64({ alg: 'RS256', kid: 'cts-test-1' }) + '.' + b64({ aud: ['cts-test-aud'], iss: 'https://cts-test.cloudflareaccess.com', exp: Math.floor(Date.now() / 1000) + 600, email: 'transfer-staff@example.test' });
const headers = { 'cf-access-jwt-assertion': jwt + '.' + crypto.sign('sha256', Buffer.from(jwt), crypto.createPrivateKey({ key, format: 'jwk' })).toString('base64url'), origin: BASE };
const staff = (path, init = {}) => fetch(BASE + path, { ...init, headers: { ...headers, ...init.headers }, redirect: 'manual' });
const roster = async (name) => (await (await staff('/staff/students.json')).json()).find((r) => r.name === name);

const tag = crypto.randomUUID(), name = 'Synthetic Transfer ' + tag;
const registration = await post('/api/register', { name, email: tag + '@example.test', track: 'thm' });
check(registration.status === 201, 'synthetic student registers');
const code = registration.body.code;
const path = `/staff/students/${(await roster(name)).n}/transfers`;
const send = (fields, h = {}) => staff(path, { method: 'POST', headers: h, body: new URLSearchParams({ approved: 'yes', action: 'accept', school: 'Example <School>', coursework: 'Two short courses', ...fields }) });
let browser;
try {
  check((await fetch(BASE + path)).status === 403, 'a student cannot open the page');
  check((await send({ code: 'CTSHERMENEUTICS' }, { origin: 'https://other.example' })).status === 403, 'a form on another site is refused');
  check((await send({ code: 'CTSHERMENEUTICS', approved: '' })).status === 400, 'approval must be ticked');
  check((await send({ code: 'CTSHERMENEUTICS', school: ' ' })).status === 400, 'the school is required');
  check((await send({ code: 'CTSOTS' })).status === 400, 'a foundation course cannot be transferred');
  check((await send({ code: 'constructor' })).status === 400, 'an unknown course is refused');
  check((await get('/api/student/' + code)).completions.length === 0, 'refusals write nothing');

  for (const c of ['CTSHERMENEUTICS', 'CTSAPOL', 'COUNSELING']) check((await send({ code: c })).status === 303, c + ' is accepted');
  check((await send({ code: 'CTSAPOL' })).status === 409, 'the same course is not accepted twice');
  let state = await get('/api/student/' + code);
  check(state.completions.length === 3 && state.completions.every((c) => c.transfer && c.track === 'thm'), 'three courses count at the Th.M. level, marked as transfers');
  let row = await roster(name);
  check(row.program_progress === '3/15' && row.foundation === '0/7' && row.courses_done === 0, 'staff see 3/15, and no course finished at CTS');
  const form = await (await staff(path)).text();
  check(form.includes('Example &lt;School&gt;') && !form.includes('<School>') && form.includes('transfer-staff@example.test'), 'the page shows the reason and who approved it, escaped');
  check(!form.includes('<option value="CTSOTS"') && !form.includes('<option value="CTSAPOL"'), 'foundation and held courses are not offered');

  const challenge = await post('/api/email/start', { code, email: tag + '@example.test' });
  check((await post('/api/email/confirm', { code, verification: challenge.body.devCode })).status === 200, 'email confirmed');
  check((await post('/api/certificate', { code, level: 'course', course: 'CTSHERMENEUTICS' })).status === 409, 'no CTS certificate for a transferred unit course');
  check((await post('/api/certificate', { code, level: 'course', course: 'COUNSELING' })).status === 409, 'nor for a transferred single-page course');

  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const page = await browser.newPage();
  await page.goto(BASE + '/CTSThMCertificate.html?cts_lang=en');
  await page.evaluate((c) => window.CTS_SYNC.restore(c), code);
  await page.waitForFunction(() => document.getElementById('totalNum')?.textContent === '3 / 15' && document.getElementById('cts-transfer-note'));
  check((await page.locator('#cts-transfer-note').innerText()).includes('Includes 3 courses accepted from another school.'), 'the student sees what the total includes');

  // Twelve more, done at CTS, make the degree; eleven do not.
  const core = ['CTSOTS', 'CTSNT', 'CTSST', 'CTSEVANGELISM', 'CTSPM', 'CTSCH', 'WISESPEAK'];
  const more = Object.keys(catalog.completions).filter((c) => !core.includes(c) && !catalog.completions[c].track && !['CTSHERMENEUTICS', 'CTSAPOL', 'COUNSELING'].includes(c)).slice(0, 5);
  const done = [...core, ...more];
  const progress = Object.entries(catalog.courses).filter(([, c]) => done.includes(c.code)).flatMap(([course, c]) => c.units.map((unit) => ({ course, unit })));
  const textbooks = Object.entries(catalog.textbooks).filter(([, t]) => done.includes(t.code)).map(([slug]) => ({ slug, passedAt: new Date().toISOString() }));
  const sync = (codes) => post('/api/sync', { code, progress, textbooks, doneCodes: codes, completionTracks: Object.fromEntries(codes.map((c) => [c, 'thm'])) });
  state = (await sync(done.slice(0, 11))).body;
  check(!state.degrees.thm, 'three transfers and eleven courses are not a Th.M.');
  state = (await sync(done)).body;
  check(state.degrees.thm, 'three transfers and twelve courses are');

  // At most half the program: seven of the Th.M.'s fifteen.
  const spare = Object.keys(catalog.completions).filter((c) => !catalog.completions[c].track && !state.doneCodes.includes(c));
  for (const c of spare.slice(0, 3)) check((await send({ code: c })).status === 303, 'up to seven transfers are accepted');
  const both = (await Promise.all([spare[3], spare[4]].map((c) => send({ code: c })))).map((r) => r.status).sort();
  check(both[0] === 303 && both[1] === 409, 'two approvals at once cannot pass the limit');
  check((await send({ code: spare[5] })).status === 409, 'an eighth is refused on the Th.M.');
  const full = await (await staff(path)).text();
  check(full.includes('7 of 7') && !full.includes('Accept course</button>'), 'the page shows the limit and offers no more');

  const id = /name="id" value="(\d+)"/.exec(await (await staff(path)).text())[1];
  check((await staff(path, { method: 'POST', body: new URLSearchParams({ approved: 'yes', action: 'withdraw', id }) })).status === 303, 'a transfer can be withdrawn');
  state = await get('/api/student/' + code);
  check(state.completions.length === 18 && !state.completions.some((c) => c.code === 'CTSHERMENEUTICS'), 'withdrawal removes that course only');
  check((await (await staff(path)).text()).includes('Withdrawn '), 'the withdrawn approval stays on file');
  check((await staff(path, { method: 'POST', body: new URLSearchParams({ approved: 'yes', action: 'withdraw', id }) })).status === 409, 'it cannot be withdrawn twice');
  check((await send({ code: 'CTSHERMENEUTICS' })).status === 303, 'and can be accepted again');
  console.log(`PASS — ${checks} transfer-credit API/browser checks.`);
} finally {
  if (browser) await browser.close();
  await fetch(BASE + '/api/student/' + code, { method: 'DELETE' });
}
