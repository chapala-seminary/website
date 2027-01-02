// A master's diploma prints only when the degree is on the seminary's register
// (2 Jan 2027). Until then the Th.M., M.Div. and JTS pages said "ready to
// print" as soon as the courses were done, and never showed the degree oral.
// Static files and a pretend record; no Worker needed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import catalog from '../worker/catalog.json' with { type: 'json' };
const src = fs.readFileSync('public/assets/js/cts-degrees.js', 'utf8'), win = { };
new Function('window', 'localStorage', src)(win, { getItem: () => null, setItem() {} });
const { DEGREES, FOUNDATION } = win.CTSDegrees;
const CODE = 'CTS-TEST-TEST-TEST';
let record = null, needs = 'degree-oral', checks = 0;
const ok = (v, m) => { assert.ok(v, m); checks++; };
const json = (res, status, b) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x').pathname;
  if (url === '/api/certificate') return record.certificates.some((c) => !c.revoked_at)
    ? json(res, 200, { verifyCode: record.certificates[0].verify_code, reissued: true, issuedAt: record.certificates[0].issued_at })
    : json(res, 409, { error: 'x', needs, degree: record.student.track });
  if (url.startsWith('/api/health')) return json(res, 200, { ok: true });
  if (url.startsWith('/api/')) return json(res, 200, record);
  const file = path.resolve('public', '.' + url);
  if (!file.startsWith(path.resolve('public') + path.sep) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.setHeader('content-type', { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png' }[path.extname(file)] || 'application/octet-stream');
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const spare = Object.keys(catalog.completions).filter((c) => !FOUNDATION.includes(c) && !/^CTSST2/.test(c));
async function look(file, level, done, certificates, textbooks = []) {
  const d = DEGREES[level], codes = [...new Set([...d.core, ...spare])].slice(0, done ? d.courses : d.courses - 1);
  record = { student: { id: CODE, name: 'Test Student', email: 't@example.test', email_verified_at: '2026-10-01T00:00:00Z', track: level, goal: '' },
    progress: [], doneCodes: codes, completions: codes.map((code) => ({ code, track: level, name: null, completed_at: '2026-11-30T00:00:00Z' })),
    degrees: {}, certificates, textbooks, honors: [], exemptions: [], unitLevels: [], requiredFrom: {} };
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(([code, level]) => {
    if (localStorage.getItem('cts_student_code')) return;
    localStorage.setItem('cts_student_code', code); localStorage.setItem('cts_track', level); localStorage.setItem('cts_lang', 'en');
    localStorage.setItem('cts_student', JSON.stringify({ name: 'Test Student', track: level, email: 't@example.test' }));
  }, [CODE, level]);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/${file}`); await page.waitForTimeout(3500);
  const r = await page.evaluate(() => ({ print: !document.getElementById('printBtn').disabled, pdf: !!document.getElementById('cts-cert-pdf'),
    status: document.getElementById('status').innerText, panel: document.getElementById('cts-cert-panel')?.innerText || '',
    oral: !!document.querySelector('#status a[href^="/CTSOralExam.html?degree="]'), date: document.getElementById('certDate').textContent, stamp: document.querySelector('.diploma #cts-cert-verify')?.textContent || '' }));
  await page.emulateMedia({ media: 'print' });
  r.paper = await page.evaluate(() => getComputedStyle(document.querySelector('main')).display !== 'none');
  await page.emulateMedia({ media: 'screen' });
  if (process.env.SHOTS) await (await page.$('#status')).evaluate((e) => e.scrollIntoView({ block: 'center' })).then(() => page.screenshot({ path: `${process.env.SHOTS}/${level}-${done}-${certificates.length}.png` }));
  assert.deepEqual(errors, [], file);
  await ctx.close();
  return r;
}
// every degree carries the official seal (Dr. Cook, 2 Jan 2027)
for (const f of ['CTSThMCertificate', 'CTSMDivCertificate', 'CTSJTSCertificate', 'CTSAssociateCertificate', 'CTSCertificateOfMinistry'])
  ok(/class="cts-official-seal" src="assets\/img\/cts-seal-320\.png"/.test(fs.readFileSync(`public/${f}.html`, 'utf8')), `${f}: the official seal`);
try {
  for (const [file, level] of [['CTSThMCertificate.html', 'thm'], ['CTSMDivCertificate.html', 'mdiv']]) {
    let r = await look(file, level, false, []);
    ok(!r.print && !r.pdf && !r.paper && !r.oral && /Not yet eligible/.test(r.status), `${level}: one course short, nothing to print: ${JSON.stringify(r)}`);
    r = await look(file, level, true, []);
    ok(!r.print && !r.pdf && !r.paper, `${level}: courses done but not awarded, nothing to print: ${JSON.stringify(r)}`);
    ok(r.oral && /oral exam/.test(r.status) && !/ready to print/.test(r.status), `${level}: the page sends the student to the degree oral: ${JSON.stringify(r)}`);
    ok(/degree oral exam/.test(r.panel), `${level}: the register panel opens and says so: ${JSON.stringify(r)}`);
    needs = 'review';
    r = await look(file, level, true, [], [{ textbook: `oral-degree-${level}`, passed_at: '2027-01-05T00:00:00Z' }]);
    needs = 'degree-oral';
    ok(!r.print && !r.pdf && !r.oral && /reviews some degrees/.test(r.panel), `${level}: oral passed, waiting for review, nothing to print yet: ${JSON.stringify(r)}`);
    r = await look(file, level, true, [{ verify_code: 'ABCDEFGH12', level, course: null, title: 'x', issued_at: '2026-11-30T23:59:59.000Z', revoked_at: null }]);
    ok(r.print && r.pdf && r.paper && /has been awarded/.test(r.status), `${level}: on the register, it prints: ${JSON.stringify(r)}`);
    ok(/November 30, 2026/.test(r.date) && /ABCDEFGH12/.test(r.stamp), `${level}: with its own date and code: ${JSON.stringify(r)}`);
    r = await look(file, level, true, [{ verify_code: 'ABCDEFGH12', level, course: null, title: 'x', issued_at: '2026-11-30T23:59:59.000Z', revoked_at: '2026-12-31T00:00:00Z' }]);
    ok(!r.print && !r.pdf, `${level}: a revoked degree does not print: ${JSON.stringify(r)}`);
  }
} finally { await browser.close(); server.close(); }
console.log(`PASS — ${checks} degree-page checks: a master's diploma prints only when awarded`);
