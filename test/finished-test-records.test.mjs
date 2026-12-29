/* A finished master's test records itself once its 15 minutes are over, and an
 * answer the last try did not accept is not sent again without a word
 * (Dec 2026). Both live engines, in a real browser with its clock moved by the
 * test, against a small grading API kept in the page. Needs no build, server
 * or answer key: every question and answer here is made up.
 *
 *   node test/finished-test-records.test.mjs
 */
import fs from 'node:fs';
import { chromium } from 'playwright';

const js = (n) => fs.readFileSync(`public/assets/js/${n}.js`, 'utf8');
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const fails = []; let checks = 0;
const ok = (c, m, d) => { checks++; if (!c) fails.push(m + (d !== undefined ? '\n        ' + JSON.stringify(d) : '')); };
const T0 = Date.parse('2026-12-24T12:00:00Z');
const words = (i) => `Made up answer number ${i} with enough plain words in it to count as a real written answer for this test page.`;

/* The stand-in for the server: first answer stands, 90/90/80, 15 minutes. */
function api(scope) {
  const G = window.CTSGrading, load = () => JSON.parse(localStorage.getItem('stub') || 'null');
  const save = (d) => localStorage.setItem('stub', JSON.stringify(d));
  const D = load() || { n: 0, tries: [], calls: { grade: 0, submit: 0 } }; save(D);
  const reply = (data, status = 200) => Promise.resolve({ ok: status === 200, status, data });
  const cur = (d) => d.tries[d.tries.length - 1];
  const kept = (d) => { const mc = d.tries.slice(0, -1).some((t) => t.mcOK), a = {}; for (const t of d.tries.slice(0, -1)) for (const [q, v] of Object.entries(t.a)) if (['right', 'met'].includes(v.verdict) && !q.includes('/mc/')) a[q] = { ...v, banked: true }; return { mc, a }; };
  const view = (d) => { const t = cur(d), k = kept(d); return { attemptId: t.id, status: t.status, track: 'mdiv', needs: { mc: true, fill: true, sa: true }, banked: { mc: k.mc, fill: Object.keys(k.a).filter((q) => q.includes('/fill/')), sa: Object.keys(k.a).filter((q) => q.includes('/sa/')) }, answered: { ...k.a, ...t.a }, items: { mc: [] }, lock: t.lock ? { until: new Date(t.lock).toISOString(), kind: t.mcOK ? 'sa' : 'full' } : null }; };
  G.registered = () => true;
  G.calls.attempt = () => { const d = load(); let t = cur(d); if (!t || t.status === 'failed') { if (t && t.lock > Date.now()) return reply({ lock: { until: new Date(t.lock).toISOString(), kind: 'sa' } }, 423); d.tries.push({ id: 'a' + (++d.n), started: Date.now(), status: 'open', a: {} }); save(d); } return reply(view(d)); };
  G.calls.mc = (id, q, j) => { const d = load(), t = cur(d); t.a[q] = { verdict: j === 0 ? 'right' : 'wrong', choice: j }; save(d); return reply({ right: j === 0, choice: j }); };
  G.calls.grade = (id, items) => { const d = load(), t = cur(d); d.calls.grade++; const out = items.map((it) => { const fill = it.qid.includes('/fill/'); const v = { qid: it.qid, verdict: fill ? (it.answer === 'grace' ? 'right' : 'wrong') : (/OFF/.test(it.answer) ? 'not_met' : 'met'), gradeId: 1, answerText: it.answer }; t.a[it.qid] = v; return v; }); save(d); return reply({ items: out }); };
  G.calls.submit = () => { const d = load(), t = cur(d); d.calls.submit++; const open = t.started + 15 * 60000;
    if (Date.now() < open) { save(d); return reply({ error: 'too soon to submit this test', earliest: new Date(open).toISOString() }, 425); }
    const k = kept(d), all = { ...k.a, ...t.a }, n = (kind, v) => Object.entries(all).filter(([q, x]) => q.includes('/' + kind + '/') && x.verdict === v).length;
    t.mcOK = k.mc || n('mc', 'right') >= 9; t.status = t.mcOK && n('fill', 'right') >= 9 && n('sa', 'met') >= 8 ? 'passed' : 'failed';
    if (t.status === 'failed') t.lock = Date.now() + 15 * 60000;
    save(d); const v = view(d); return reply({ ...v, scores: { mc: { right: 10, total: 10, need: 9 }, fill: { right: n('fill', 'right'), total: 10, need: 9 }, sa: { right: n('sa', 'met'), total: 10, need: 8 } } }); };
  G.calls.status = () => reply(view(load()));
  G.calls.review = () => reply({}, 404);
}
const ten = (f) => Array.from({ length: 10 }, (_, i) => f(i));
const opts = ['A', 'B', 'C', 'D'].map((x) => ({ en: x, es: x, fr: x }));
const fillQs = (scope) => ten((i) => ({ qid: `${scope}/fill/${i}`, prompt: { en: `Blank ${i} ____` } }));

const single = {
  name: 'single-page courses', scope: 'sp:demo-u1',
  html: `<body data-page-lang="en"><div id="unit1"><div id="mcq_1"></div><div id="essay_1"></div><button class="submit-btn" onclick="submitUnit(1)">Submit</button><div id="result_1"></div></div>`,
  async boot(p) {
    await p.evaluate(({ qs, opts }) => {
      window.CTS_FILL_DATA = { demo: { 1: qs } };
      window.UNITS = { 1: { mcq: Array.from({ length: 10 }, (_, i) => ({ textEn: 'Q' + i, options: opts })), essays: Array.from({ length: 10 }, (_, i) => ({ promptEn: 'Write ' + i })) } };
      window.state = { registration: { track: 'mdiv' }, unitState: JSON.parse(localStorage.getItem('demo') || 'null') || { 1: { mcq: Array(10).fill(null), essays: Array(10).fill(''), fillAnswers: Array(10).fill(''), fillChecked: Array(10).fill(false) } } };
      window.saveState = () => localStorage.setItem('demo', JSON.stringify(window.state.unitState));
      window.renderUnitNav = window.updateProgress = () => {}; window.ctsIsAssociate = () => false;
    }, { qs: fillQs('sp:demo-u1'), opts });
    for (const f of ['cts-grading', 'cts-fill']) await p.addScriptTag({ content: js(f) });
    await p.evaluate(api, this.scope);
    await p.addScriptTag({ content: js('cts-single-live') });
    await p.evaluate(() => { CTSSingleLive.units({ units: [1], course: 'demo', scopePrefix: 'sp:demo-u', fillKey: 'demo', saKey: 'essays', saText: { en: 'promptEn', es: 'promptEs', fr: 'promptFr' } }); renderQuiz(1); });
    await p.clock.runFor(500);
  },
  mc: (i, j) => `input[data-live-mc="${i},${j}"]`, fill: (i) => `[data-cts-fill="${i}"] input`, sa: (i) => `textarea[data-live-sa="${i}"]`, submit: '.submit-btn',
  passed: (p) => p.evaluate(() => !!state.unitState[1].passed)
};
const unit = {
  name: 'unit courses', scope: 'u:Demo/1',
  html: `<body data-page-lang="en"><div id="questionsContainer"></div><button id="submitExamBtn">Submit</button><button id="resetExamBtn">Reset</button><div id="examResult"></div>`,
  async boot(p) {
    await p.evaluate(({ qs, opts }) => {
      localStorage.setItem('cts_student', JSON.stringify({ name: 'Test Student', track: 'mdiv' })); localStorage.setItem('cts_track', 'mdiv');
      window.CTS_UNIT = { grading: 'live', course: 'demo', unit: 1, totalUnits: 2, scope: 'u:Demo/1', sourceLang: 'en', languages: ['en'],
        mc: Array.from({ length: 10 }, (_, i) => ({ qid: 'u:Demo/1/mc/' + i, stem: { en: 'Q' + i }, options: { en: opts.map((o) => o.en) } })), fill: qs,
        sa: Array.from({ length: 10 }, (_, i) => ({ qid: 'u:Demo/1/sa/' + i, prompt: { en: 'Write ' + i } })) };
    }, { qs: fillQs('u:Demo/1'), opts });
    for (const f of ['cts-grading', 'cts-fill']) await p.addScriptTag({ content: js(f) });
    await p.evaluate(api, this.scope);
    await p.addScriptTag({ content: js('cts-engine') });
    await p.clock.runFor(500);
  },
  mc: (i, j) => `.question[data-mc="${i}"] .option[data-opt="${j}"]`, fill: (i) => `input[data-fill="${i}"]`, sa: (i) => `textarea[data-sa="${i}"]`, submit: '#submitExamBtn',
  passed: (p) => p.evaluate(() => !!JSON.parse(localStorage.getItem('cts_demo_progress') || '{}').unit1)
};

async function open(k, ctx) {
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en">' + k.html }));
  await p.goto('https://cts.test/');
  await k.boot(p);
  return { p, errs };
}
const stub = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('stub')));
const text = (p) => p.locator('body').innerText();
async function choices(k, p) {
  for (let i = 0; i < 10; i++) { await p.locator(k.mc(i, 0)).click({ force: true }); await p.clock.runFor(100); }
}
async function blanks(k, p) {
  for (let i = 0; i < 10; i++) { await p.locator(k.fill(i)).fill('grace'); await p.locator(k.fill(i)).press('Enter'); await p.clock.runFor(100); }
}
async function submit(k, p) { await p.locator(k.submit).click(); await p.clock.runFor(500); }

for (const k of [single, unit]) {
  // 1. finished in a minute, 9 of 10 written answers accepted: recorded at 15 minutes, page left open
  let ctx = await browser.newContext(); await ctx.clock.install({ time: T0 });
  let { p, errs } = await open(k, ctx);
  await choices(k, p); await blanks(k, p);
  for (let i = 0; i < 10; i++) await p.locator(k.sa(i)).fill((i === 3 ? 'OFF ' : '') + words(i));
  await submit(k, p);
  ok((await text(p)).includes('You can submit this test at'), `${k.name}: before 15 minutes the wait is stated`, (await text(p)).slice(0, 200));
  ok((await text(p)).includes('will be recorded by itself'), `${k.name}: and that the result will be recorded by itself`);
  ok(!(await k.passed(p)), `${k.name}: nothing is recorded early`);
  const before = (await stub(p)).calls.submit;
  await p.clock.runFor(10 * 60000);
  ok((await stub(p)).calls.submit === before, `${k.name}: the server is not asked again during the wait`);
  await p.clock.runFor(6 * 60000);
  ok(await k.passed(p), `${k.name}: the pass is recorded once the 15 minutes are over`, (await stub(p)).tries.at(-1).status);
  ok((await stub(p)).calls.submit === before + 1, `${k.name}: with one more submission`);
  ok(errs.length === 0, `${k.name}: no page error`, errs);
  await ctx.close();

  // 2. the same, but the page is closed during the wait and opened later
  ctx = await browser.newContext(); await ctx.clock.install({ time: T0 });
  ({ p } = await open(k, ctx));
  await choices(k, p); await blanks(k, p);
  for (let i = 0; i < 10; i++) await p.locator(k.sa(i)).fill(words(i));
  await submit(k, p);
  await p.clock.runFor(20 * 60000 - 19 * 60000);
  await p.close();
  await ctx.clock.runFor(20 * 60000);
  ({ p, errs } = await open(k, ctx));
  await p.clock.runFor(16 * 60000);
  ok(await k.passed(p), `${k.name}: a pass left unrecorded is recorded when the page is opened again`);
  ok(errs.length === 0, `${k.name}: no page error on returning`, errs);
  await ctx.close();

  // 3. answers not accepted: the next try marks them and asks before sending them again
  ctx = await browser.newContext(); await ctx.clock.install({ time: T0 });
  ({ p, errs } = await open(k, ctx));
  await choices(k, p); await blanks(k, p);
  for (let i = 0; i < 10; i++) await p.locator(k.sa(i)).fill((i < 4 ? 'OFF ' : '') + words(i));
  await submit(k, p);
  ok(!(await text(p)).includes('will be recorded by itself'), `${k.name}: a test that would not pass is not promised a record`);
  await p.clock.runFor(16 * 60000);
  ok((await stub(p)).tries.at(-1).status === 'open', `${k.name}: nor sent for the student`);
  await submit(k, p);
  ok((await stub(p)).tries.at(-1).status === 'failed', `${k.name}: the student's own Submit records the failed try`);
  await p.clock.runFor(16 * 60000);
  ok(await p.locator('.cts-stale-answer').count() === 4, `${k.name}: the four old answers are marked`, await p.locator('.cts-stale-answer').count());
  await p.locator(k.sa(0)).fill(words(0));
  ok(await p.locator('.cts-stale-answer').count() === 3, `${k.name}: a rewritten answer loses its mark`);
  const graded = (await stub(p)).calls.grade;
  await submit(k, p);
  ok((await text(p)).includes('Nothing has been sent yet'), `${k.name}: Submit asks before sending them again`);
  ok((await stub(p)).calls.grade === graded, `${k.name}: and sends nothing`);
  for (let i = 1; i < 4; i++) await p.locator(k.sa(i)).fill(words(i));
  await submit(k, p);
  ok((await stub(p)).calls.grade > graded, `${k.name}: the rewritten answers are sent`);
  await p.clock.runFor(16 * 60000);
  ok(await k.passed(p), `${k.name}: and the unit passes by itself after the wait`);
  ok(errs.length === 0, `${k.name}: no page error on the retake`, errs);
  await ctx.close();
}
await browser.close();
if (fails.length) { console.error(`FAIL — ${fails.length} of ${checks}`); for (const f of fails) console.error('  ✗ ' + f); process.exit(1); }
console.log(`PASS — ${checks} checks: finished tests record themselves after the wait; answers not accepted are not resent silently.`);
