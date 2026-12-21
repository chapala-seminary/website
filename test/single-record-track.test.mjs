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
      JSON, String,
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

  // 3. Saving the form with the track unchanged keeps the record's own token
  //    (Associate stays "ad") and asks for no track change.
  p = load({ [REG]: reg('cert'), cts_student: student('ad'), cts_track: 'ad', cts_goal: 'assoc' });
  p.run("ctsSaveSharedRegistration('New Name', '', 'MX', 'cert')");
  assert.equal(p.storage.get('cts_track'), 'ad', page); checks++;
  assert.equal(JSON.parse(p.storage.get('cts_student')).track, 'ad', page); checks++;
  assert.equal(JSON.parse(p.storage.get('cts_student')).name, 'New Name', page); checks++;
  assert.equal(p.storage.has('cts_track_change'), false, page); checks++;
  // A track picked here on purpose goes to the record as a deliberate change.
  p = load({ [REG]: reg('cert'), cts_student: student('cert'), cts_track: 'cert' });
  p.run("ctsSaveSharedRegistration('Test Student', '', 'MX', 'mtheol')");
  assert.equal(p.storage.get('cts_track'), 'thm', page); checks++;
  assert.equal(p.storage.get('cts_track_change'), '1', page); checks++;
  // First registration on this page (no record yet) is a sign-up, not a change.
  p = load({});
  p.run("ctsSaveSharedRegistration('Test Student', '', 'MX', 'mdiv')");
  assert.equal(p.storage.get('cts_track'), 'mdiv', page); checks++;
  assert.equal(p.storage.has('cts_track_change'), false, page); checks++;

  // The form's save handler uses it.
  assert.ok(/saveRegBtn'\)\.addEventListener[\s\S]{0,1500}ctsSaveSharedRegistration\(name, email, country, track\)/.test(html), page); checks++;
}
console.log(`PASS — ${checks} single-page record-track assertions`);
