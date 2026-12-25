/* The name on the course certificates and the student's record (cts_student).
 *
 * Holy Spirit and Life of Christ read the record as a bare name: they printed
 * its JSON, and typing a name put the typed text in place of the whole record.
 * Checked here in a browser, in English and Spanish, with invented records and
 * an invented seminary: the name shows, typing keeps the rest of the record, a
 * record already replaced comes back from the seminary's copy, and no course
 * page stops on one. Needs no site build. CHROME_PATH as in run-tests.sh. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { localizeMarkup } from '../src/lib/language-content.ts';

const RECORD = { name: 'Prueba Uno', email: 'prueba@example.test', country: 'MX', track: 'mdiv', goal: 'mdiv', heard: 'friend', bachelor: 'yes', email_verified_at: '2026-10-01T00:00:00Z' };
const CODE = 'CTS-TEST-TEST-TEST';
const UNITS = { unit1: true, unit2: true, unit3: true, unit4: true, unit5: true, unit6: true, unit7: true, unit8: true, unit9: true, unit10: true, unit11: true, unit12: true };
const TWO = [['CTSHSCertificate.html', 'hs'], ['CTSLOCCertificate.html', 'loc']];
const COURSE = `<!DOCTYPE html><html lang="en"><body data-page-lang="en"><div id="regError" hidden></div><input id="regName"><input id="regEmail">
<script>window.CTS_UNIT={course:'hs',unit:1,totalUnits:10,code:'CTSHS',title:{en:'T',es:'T'},mc:[],sa:[],minWords:{cert:1,masters:1}};</script>
<script src="/assets/js/cts-grading.js" defer></script><script src="/assets/js/cts-engine.js" defer></script><script src="/assets/js/cts-sync.js" defer></script></body></html>`;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.json': 'application/json' };

let server, base, browser, online, calls;
before(async () => {
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x').pathname;
    if (url.startsWith('/api/')) {
      let body = ''; for await (const c of req) body += c;
      calls.push({ url, method: req.method, body: body && JSON.parse(body) });
      const state = { student: { id: CODE, ...RECORD }, progress: [], doneCodes: [], completions: [] };
      const known = online && (url === '/api/health' || (url === '/api/student' && req.headers['x-cts-code'] === CODE.replace(/-/g, '')) || url === '/api/sync');
      res.writeHead(known ? 200 : 503, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(url === '/api/health' ? { ok: true } : known ? state : {}));
    }
    res.setHeader('content-type', TYPES[path.extname(url)] || 'application/octet-stream');
    if (url === '/course.html') return res.end(COURSE);
    const file = path.join('public', url.replace(/^\/es\//, '/'));
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.statusCode = 404; return res.end(); }
    if (url.startsWith('/es/') && file.endsWith('.html')) return res.end(localizeMarkup(fs.readFileSync(file, 'utf8'), 'es', 'en'));
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
});
after(async () => { await browser?.close(); server?.close(); });

/* One page in a clean browser. `saved` is what cts_student holds. */
async function visit(page, saved, { code = CODE, up = true, lang = 'en', track = 'mdiv' } = {}, use) {
  online = up; calls = [];
  const context = await browser.newContext(), tab = await context.newPage(), errors = [];
  tab.on('pageerror', (e) => errors.push(e.message));
  tab.on('dialog', (d) => d.dismiss());
  await context.addInitScript(({ saved, code, units, track }) => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    if (saved !== null) localStorage.setItem('cts_student', saved);
    if (code) localStorage.setItem('cts_student_code', code);
    localStorage.setItem('cts_track', track);
    for (const c of ['hs', 'loc', 'ch', 'nt']) localStorage.setItem(`cts_${c}_progress`, JSON.stringify(units));
  }, { saved, code, units: UNITS, track });
  await tab.goto(`${base}/${lang === 'en' ? '' : lang + '/'}${page}`);
  await tab.waitForTimeout(400);
  try {
    return await use({
      tab, errors,
      raw: () => tab.evaluate(() => localStorage.getItem('cts_student')),
      record: () => tab.evaluate(() => { try { return JSON.parse(localStorage.getItem('cts_student')); } catch { return null; } }),
      type: async (text) => { await tab.locator('#nameInput').fill(''); await tab.locator('#nameInput').pressSequentially(text); },
      name: () => tab.locator('#c-name').textContent(),
    });
  } finally { await context.close(); }
}
const units = (tab, c) => tab.evaluate((c) => JSON.parse(localStorage.getItem(`cts_${c}_progress`)), c);

for (const [page, course] of TWO) for (const lang of ['en', 'es']) {
  test(`${page} (${lang}): shows the name; typing keeps the record`, () => visit(page, JSON.stringify(RECORD), { lang }, async (p) => {
    assert.equal(await p.name(), 'Prueba Uno');
    assert.equal(await p.tab.locator('#nameInput').inputValue(), 'Prueba Uno');
    await p.type('Prueba Dos');
    assert.equal((await p.record())?.name, 'Prueba Uno', 'a half-typed name must not reach the record');
    assert.equal(await p.name(), 'Prueba Dos');
    await p.tab.locator('#nameInput').blur();
    assert.deepEqual(await p.record(), { ...RECORD, name: 'Prueba Dos' });
    await p.type(''); await p.tab.locator('#nameInput').blur();
    assert.equal((await p.record()).name, 'Prueba Dos', 'an emptied field must not empty the record');
    assert.deepEqual(p.errors, []);
  }));

  test(`${page} (${lang}): a replaced record comes back from the seminary`, async () => {
    for (const damaged of ['Otro Nombre', '12345', 'true', '"Otro"', '{"name":"Otro Nom', '[]']) await visit(page, damaged, { lang }, async (p) => {
      assert.deepEqual({ ...await p.record(), id: undefined }, { ...RECORD, id: undefined }, damaged);
      assert.equal(await p.name(), 'Prueba Uno', damaged);
      assert.ok(calls.filter((c) => c.url === '/api/sync').every((c) => c.body.student.name === 'Prueba Uno'), 'the typed text must not be sent as the name');
      assert.ok(!calls.some((c) => c.url === '/api/register'), 'no second student record');
      assert.deepEqual(await units(p.tab, course), UNITS);
      assert.deepEqual(p.errors, []);
    });
  });
}

for (const [page] of TWO) {
  test(`${page}: seminary out of reach, nothing more is lost`, () => visit(page, 'Otro Nombre', { up: false }, async (p) => {
    assert.equal(await p.name(), 'Otro Nombre');
    await p.type('Tercer Nombre'); await p.tab.locator('#nameInput').blur();
    assert.equal(await p.raw(), 'Otro Nombre', 'left for the next visit to repair');
    assert.equal(await p.name(), 'Tercer Nombre');
    assert.deepEqual(p.errors, []);
  }));
  test(`${page}: no student code, so no seminary copy`, async () => {
    await visit(page, 'Otro Nombre', { code: null, up: false }, async (p) => {
      assert.equal(await p.name(), 'Otro Nombre');
      await p.type('Tercer Nombre'); await p.tab.locator('#nameInput').blur();
      assert.deepEqual(await p.record(), { name: 'Tercer Nombre' });
    });
    // The record edited by hand in the name box: what can be read is kept.
    await visit(page, JSON.stringify(RECORD) + ' x', { code: null, up: false }, async (p) => {
      const { email_verified_at, ...kept } = RECORD;
      assert.deepEqual(await p.record(), kept);
      await p.tab.reload();
      assert.equal(await p.name(), 'Prueba Uno');
    });
  });
}

test('course page: a replaced record does not stop it, and registering again works', async () => {
  for (const damaged of ['Otro Nombre', '12345', 'true', '"Otro"', '{"name":"Otro Nom']) {
    await visit('course.html', damaged, {}, async (p) => {
      assert.equal((await p.record())?.email, RECORD.email, damaged);
      assert.deepEqual(p.errors, [], damaged);
    });
    await visit('course.html', damaged, { code: null, up: false }, async (p) => {
      await p.tab.locator('#regName').fill('Prueba Uno'); await p.tab.locator('#regEmail').fill(RECORD.email);
      assert.equal(await p.tab.evaluate(() => window.saveRegistration()), true, damaged);
      const saved = await p.record();
      assert.equal(saved.name, 'Prueba Uno'); assert.equal(saved.email, RECORD.email); assert.equal(saved.track, 'mdiv');
      assert.deepEqual(await units(p.tab, 'hs'), UNITS);
      assert.deepEqual(p.errors, [], damaged);
    });
  }
});

test('no page saves a bare name in place of the record', () => {
  const wrong = [];
  for (const f of fs.readdirSync('public').filter((f) => f.endsWith('.html'))) {
    const s = fs.readFileSync('public/' + f, 'utf8');
    for (const m of s.matchAll(/(?:setItem|ls_?[sS]et)\(\s*['"]cts_student['"]\s*,\s*([^;]{1,60})/g))
      if (!/^JSON\.stringify\(\s*[\w$]+\s*\)/.test(m[1])) wrong.push(`${f}: ${m[1]}`);
    if (/=\s*(?:lsGet|localStorage\.getItem)\(\s*['"]cts_student['"]\s*\)\s*\|\|\s*(''|"")\s*;/.test(s) && !/charAt\(0\) === '\{'/.test(s) && !/savedRecord/.test(s)) wrong.push(`${f}: reads the record as a name`);
  }
  assert.deepEqual(wrong, []);
});

// each track has its own page and is sent to it
for (const [page, track] of [['CTSNTCertificate.html', 'cert'], ['CTSNTMDivCertificate.html', 'mdiv'], ['CTSNTThMCertificate.html', 'thm'], ['CTSCHCertificate.html', 'cert']])
  test(`${page}: a name added to a record without one keeps the rest`, async () => {
    const { name, ...rest } = RECORD;
    await visit(page, JSON.stringify(rest), { code: null, up: false, track }, async (p) => {
      assert.ok(p.tab.url().endsWith(page));
      await p.tab.evaluate(() => {
        const box = document.getElementById('name-input'); box.value = 'Prueba Uno';
        document.getElementById('save-name-btn')?.click();
      });
      assert.deepEqual(await p.record(), RECORD);
    });
  });
