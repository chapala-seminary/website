// A new Certificate student's first lesson (Dr. Cook, 1-2 Jan 2027): the
// ungraded warm-up near the top of New Testament Survey, Unit 1, and, once the
// unit is passed, "Go to Unit 2" where the locked written boxes used to be.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { GradingStub, STUB_CODE, bankOf } from './lib/grading-stub.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8798';
const SHOTS = process.env.SHOTS;
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
let checks = 0; const ok = (v, m) => { assert.ok(v, m); checks++; };
const bank = bankOf('u:CTSNT/1');
async function open(track) {
  const stub = new GradingStub({ track });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => { try { sessionStorage.setItem('cts_pledge_all', '1'); } catch (e) {} });
  await context.route('**/*', (r) => new URL(r.request().url()).origin === new URL(base).origin ? r.fallback() : r.abort());
  await stub.install(context);
  await context.addInitScript(({ code, track }) => {
    window.CTS_GRADING_TEST = { pollMs: [100, 150], codeWaitMs: 1000, timeoutMs: 4000 };
    localStorage.setItem('cts_student', JSON.stringify({ name: 'New Student', track, email: 'n@example.test', email_verified_at: '2027-01-01' }));
    localStorage.setItem('cts_track', track); localStorage.setItem('cts_student_code', code); localStorage.setItem('cts_lang', 'en');
  }, { code: STUB_CODE, track });
  const page = await context.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/CTSNTUnit1.html`); await page.waitForTimeout(1200);
  return { stub, context, page, errors };
}
const shot = async (page, name, sel) => { if (!SHOTS) return; await page.locator(sel).first().evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 70)); await page.waitForTimeout(250); await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
try {
  const { stub, context, page, errors } = await open('cert');
  const warm = page.locator('.cts-warmup:visible');
  ok(await warm.count() === 1, 'one warm-up is shown');
  ok(await page.evaluate(() => { const c = [...document.querySelectorAll('.cts-warmup')].find((e) => e.offsetParent); const h = [...c.parentNode.querySelectorAll('h2')]; return !!(h[0].compareDocumentPosition(c) & 4) && !!(c.compareDocumentPosition(h[1]) & 4); }), 'after the first section, before the second');
  await shot(page, '1-warmup', '.cts-warmup:visible');
  const before = stub.log.filter((c) => /attempt|mc|grade/.test(c.path)).length;
  await warm.locator('[data-warm="0,1"]').click();
  ok(/Correct/.test(await warm.innerText()), 'a right answer is marked at once');
  await warm.locator('[data-warm="1,2"]').click();
  ok(/Not quite. The answer is Malachi/.test(await warm.innerText()), 'a wrong one shows the answer, and the student goes on');
  await warm.locator('[data-warm="2,2"]').click();
  ok(/You have begun/.test(await warm.innerText()), 'after three, the student is told to read on');
  await shot(page, '2-warmup-done', '.cts-warmup:visible .question:nth-of-type(3)');
  ok(stub.log.filter((c) => /attempt|mc|grade/.test(c.path)).length === before, 'nothing about the warm-up is sent or graded');
  ok(await page.evaluate(() => !localStorage.getItem('cts_nt_u1_mc_passed')), 'and nothing is recorded');

  const go = page.locator('button:visible, a:visible').filter({ hasText: /take the exam/i }).first();
  if (await go.count()) await go.click();
  await page.waitForSelector('button.option[data-mc]:visible');
  ok(await page.locator('textarea[data-sa]').count() === bank.sa.length, 'before passing, the written boxes are there for reflection');
  for (let i = 0; i < bank.mc.length; i++) {
    const open = page.locator(`button.option[data-mc="${i}"]`).first(); await open.waitFor();
    const shown = await page.locator(`button.option[data-mc="${i}"][data-opt="${bank.mc[i].answer}"]`).first(); await shown.click();
    await page.waitForSelector(`.question[data-mc="${i}"] .feedback-text.correct`);
  }
  // with every answer right, the page submits by itself
  await page.waitForSelector('.cts-written-done');
  const done = page.locator('.cts-written-done');
  ok(await page.locator('textarea[data-sa]').count() === 0, 'once passed, no locked boxes');
  ok(/nothing more to write here/.test(await done.innerText()), 'the page says the unit is finished');
  ok(await done.locator('a.btn').getAttribute('href') === 'CTSNTUnit2.html' && /Go to Unit 2/.test(await done.locator('a.btn').innerText()), 'and the button goes to Unit 2');
  await shot(page, '3-passed', '.cts-written-done');
  await done.locator('summary').click();
  ok((await done.locator('details').innerText()).length > 300, 'the written questions can still be read');
  assert.deepEqual(errors, []); await context.close();

  const m = await open('thm');
  ok(await m.page.locator('.cts-written-done').count() === 0 && await m.page.locator('textarea[data-sa]').count() === bank.sa.length, "a master's student keeps the written boxes");
  await m.context.close();
  const p2 = await browser.newPage(); await p2.goto(`${base}/CTSNTUnit2.html`); await p2.waitForTimeout(500);
  ok(await p2.locator('.cts-warmup').count() === 0, 'Unit 2 has no warm-up');
} finally { await browser.close(); }
console.log(`PASS — ${checks} first-unit checks: warm-up, then "Go to Unit 2"`);
