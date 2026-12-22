// The single-page courses (Preaching/WiseSpeak, Counseling, Narrative Preaching)
// follow the seminary record's track, not a track their own form saved earlier
// (#312, #298). Runs the pages' own functions in a VM with synthetic storage.
//
//   node test/single-record-track.test.mjs
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const PAGES = [
  ['CTS_WiseSpeak_Preaching.html', 'cts_wisespeak_reg', 'cts_wisespeak_state'],
  ['CTSCounseling.html', 'cts_drakeford_reg', 'cts_drakeford_state'],
  ['CTS_Narrative_Preaching.html', 'cts_storytel_reg', 'cts_storytel_state'],
];
// Cut a top-level `function name(){...}` out of the page by matching braces.
function fn(html, name) {
  const at = html.indexOf(`function ${name}(`);
  assert.ok(at >= 0, `${name} missing`);
  let i = html.indexOf('{', at), depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(at, i + 1);
  }
  throw new Error(`${name} unterminated`);
}
function listener(html) {
  const at = html.indexOf("document.addEventListener('cts-sync-applied'");
  assert.ok(at >= 0, 'cts-sync-applied listener missing');
  let i = html.indexOf('{', at), depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(at, i + 1) + ');';
  }
  throw new Error('listener unterminated');
}

let checks = 0;
for (const [page, REG, STATE] of PAGES) {
  const html = fs.readFileSync(`public/${page}`, 'utf8');
  const src = ['ctsRecordTrack', 'ctsSaveSharedRegistration', 'ctsAdoptRecordTrack', 'saveState', 'loadState'].map((n) => fn(html, n)).join('\n') + '\n' + listener(html);
  function load(entries) {
    const storage = new Map(Object.entries(entries));
    const events = {};
    const rendered = [];
    const ctx = vm.createContext({
      localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
      document: { addEventListener: (e, f) => { events[e] = f; } },
      JSON, String, window: {},
      migrateLayout: (x) => x,
      renderRegStatus: () => rendered.push('reg'),
      renderQuiz: (n) => rendered.push(n),
      renderUnitNav: () => {},
    });
    vm.runInContext(`var state = { unitState: {1:{},2:{}}, registration: null };\n${src}\nloadState();`, ctx);
    return { storage, events, rendered, state: () => vm.runInContext('state', ctx), run: (c) => vm.runInContext(c, ctx) };
  }
  const reg = (track) => JSON.stringify({ name: 'Test Student', email: '', country: 'MX', track });
  const student = (track) => JSON.stringify({ name: 'Test Student', track });

  // 1. A stale page registration (Certificate) under an M.Div. record follows the record.
  let p = load({ [REG]: reg('cert'), cts_student: student('mdiv'), cts_track: 'mdiv' });
  assert.equal(p.state().registration.track, 'mdiv', page); checks++;
  assert.equal(JSON.parse(p.storage.get(REG)).track, 'mdiv', page); checks++;
  // Th.M. record: this form's token is "mtheol".
  p = load({ [REG]: reg('mdiv'), cts_student: student('thm'), cts_track: 'thm' });
  assert.equal(p.state().registration.track, 'mtheol', page); checks++;
  // An Associate record ("ad") is "cert" on this form, never master's.
  p = load({ [REG]: reg('mdiv'), cts_student: student('ad'), cts_track: 'ad' });
  assert.equal(p.state().registration.track, 'cert', page); checks++;
  // No shared record: the page's own registration stands.
  p = load({ [REG]: reg('mtheol') });
  assert.equal(p.state().registration.track, 'mtheol', page); checks++;

  // 2. The record arrives after the page opened (new device): the page follows it.
  p = load({ [REG]: reg('cert'), cts_student: student('cert'), cts_track: 'cert' });
  assert.equal(p.state().registration.track, 'cert', page); checks++;
  p.storage.set('cts_track', 'mdiv');
  p.events['cts-sync-applied']();
  assert.equal(p.state().registration.track, 'mdiv', page); checks++;
  assert.ok(p.rendered.includes('reg') && p.rendered.includes(1), page); checks++;

  // 3. The page's form never changes the program: "Change track" is the only
  //    place (Dr. Cook, 21 Dec 2026). Name, email and country still save.
  p = load({ [REG]: reg('cert'), cts_student: student('ad'), cts_track: 'ad', cts_goal: 'assoc' });
  p.run("ctsSaveSharedRegistration('New Name', '', 'MX')");
  assert.equal(p.storage.get('cts_track'), 'ad', page); checks++;
  assert.equal(JSON.parse(p.storage.get('cts_student')).track, 'ad', page); checks++;
  assert.equal(JSON.parse(p.storage.get('cts_student')).name, 'New Name', page); checks++;
  assert.equal(p.storage.has('cts_track_change'), false, page); checks++;
  p = load({ [REG]: reg('mdiv'), cts_student: student('mdiv'), cts_track: 'mdiv' });
  p.run("ctsSaveSharedRegistration('Test Student', 'x@example.invalid', 'MX')");
  assert.equal(p.storage.get('cts_track'), 'mdiv', page); checks++;
  assert.equal(JSON.parse(p.storage.get('cts_student')).email, 'x@example.invalid', page); checks++;
  assert.equal(p.storage.has('cts_track_change'), false, page); checks++;
  // First registration on this page (no record yet) starts at Certificate, with no change marker.
  p = load({});
  p.run("ctsSaveSharedRegistration('Test Student', '', 'MX')");
  assert.equal(p.storage.get('cts_track'), 'cert', page); checks++;
  assert.equal(JSON.parse(p.storage.get('cts_student')).track, 'cert', page); checks++;
  assert.equal(p.storage.has('cts_track_change'), false, page); checks++;

  // 4. No track choice on the page; the program is shown where it was.
  assert.ok(!html.includes('id="programTrack"'), `${page}: track choice removed`); checks++;
  assert.ok(html.includes('data-cts-track-here') && html.includes('src="cts-track.js"'), `${page}: program shown by cts-track.js`); checks++;
  assert.ok(!/cts_track_change/.test(fn(html, 'ctsSaveSharedRegistration')), `${page}: the form never asks for a track change`); checks++;

  // The form's save handler uses it.
  assert.ok(/saveRegBtn'\)\.addEventListener[\s\S]{0,1500}ctsSaveSharedRegistration\(name, email, country\)/.test(html), page); checks++;
}
// 5. cts-track.js shows the program and opens "Change track" from the form, in the page's language.
{
  const { chromium } = await import('playwright');
  const src = fs.readFileSync('public/cts-track.js', 'utf8');
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const page = await browser.newPage();
    await page.route('http://cts.test/**', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body><span data-cts-track-here></span></body></html>' }));
    await page.goto('http://cts.test/x.html');
    // unregistered: nothing shown
    await page.addScriptTag({ content: src });
    assert.equal(await page.locator('[data-cts-track-here]').innerText(), ''); checks++;
    assert.equal(await page.locator('#cts-track-ctl').count(), 0); checks++;
    // a page's form registers the student, then asks for the control
    await page.evaluate(() => { localStorage.setItem('cts_student', JSON.stringify({ name: 'T', track: 'ad' })); localStorage.setItem('cts_track', 'ad'); window.CTSTrack.refresh(); });
    assert.equal(await page.locator('[data-cts-track-here] .cts-track-cur').innerText(), 'Associate of Divinity'); checks++;
    assert.equal(await page.locator('#cts-track-ctl .menu').isVisible(), false); checks++;
    await page.locator('[data-cts-track-here] .cts-track-open').click();
    assert.equal(await page.locator('#cts-track-ctl .menu').isVisible(), true); checks++;
    // Spanish: the page's language switch relabels it
    await page.evaluate(() => { localStorage.setItem('cts_track', 'mdiv'); localStorage.setItem('cts_student', JSON.stringify({ name: 'T', track: 'mdiv' })); document.body.classList.add('spanish'); });
    await page.waitForFunction(() => document.querySelector('[data-cts-track-here] .cts-track-open').textContent.startsWith('Cambiar plan'));
    assert.equal(await page.locator('[data-cts-track-here] .cts-track-cur').innerText(), 'Maestría en Divinidad'); checks++;
  } finally { await browser.close(); }
}
console.log(`PASS — ${checks} single-page record-track assertions`);
