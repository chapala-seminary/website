/* The partner-transfer tracks stay off the live site until their agreements
 * are signed: the JTS Transfer Associate (Dr. Cook, 8 Dec 2026) and the
 * proposed MINTS Bachelor Transfer (15 Dec 2026, MOU not signed).
 *
 *   node --test test/partner-gate.test.mjs
 *
 * One mechanism for both: the Worker opens a track only where its var is
 * "open" (worker/jts-gate.js; JTS_TRACK, MINTS_TRACK, set for beta and the
 * local test server, never for production), and the browser removes every
 * block marked data-jts / data-mints and every option of that value on the
 * seminary's own address (public/assets/js/cts-jts-gate.js, cts-track.js).
 * No student data.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parse } from 'jsonc-parser';
import { jtsOpen, mintsOpen, partnerOpen } from '../worker/jts-gate.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('the Worker: closed with no var (production), open where the var is "open"', () => {
  for (const open of [jtsOpen, mintsOpen]) {
    assert.equal(open({}), false);
    assert.equal(open(undefined), false);
    assert.equal(open({ JTS_TRACK: 'closed', MINTS_TRACK: 'yes' }), false);
  }
  assert.equal(mintsOpen({ MINTS_TRACK: 'open' }), true);
  assert.equal(mintsOpen({ JTS_TRACK: 'open' }), false, 'opening JTS does not open MINTS');
  assert.equal(jtsOpen({ MINTS_TRACK: 'open' }), false, 'opening MINTS does not open JTS');
  assert.equal(partnerOpen('mints', {}), false);
  assert.equal(partnerOpen('mints', { MINTS_TRACK: 'open' }), true);
  assert.equal(partnerOpen('thm', {}), true);
});

test('the Worker refuses the MINTS track where it is closed, as it does JTS', () => {
  const api = read('worker/api.js');
  assert.match(api, /if \(track === 'mints' && !mintsOpen\(env\)\) throw new HttpError\(400/);
  assert.equal((api.match(/track === 'mints' && !mintsOpen\(env\)/g) || []).length, 2, 'on registration and on Change track');
});

test('wrangler.jsonc: MINTS_TRACK and JTS_TRACK are set for beta only, never for production', () => {
  const cfg = parse(read('wrangler.jsonc'));
  const prod = cfg.vars || {};
  assert.equal(prod.MINTS_TRACK, undefined, 'production has no MINTS_TRACK');
  assert.equal(prod.JTS_TRACK, undefined, 'production has no JTS_TRACK');
  for (const [name, env] of Object.entries(cfg.env || {})) {
    if (name === 'beta') continue;
    assert.equal((env.vars || {}).MINTS_TRACK, undefined, `${name} has no MINTS_TRACK`);
  }
  assert.equal(cfg.env.beta.vars.MINTS_TRACK, 'open', 'beta opens the MINTS track');
  assert.equal(parse(read('test/wrangler.local.jsonc')).vars.MINTS_TRACK, 'open', 'the local test server opens it');
});

/* A tiny stand-in for the page: elements with attributes, removable. */
function fakePage(host, nodes) {
  const live = nodes.map((n) => ({ ...n, attrs: { ...n.attrs }, parentNode: null }));
  const parent = { removeChild(n) { const i = live.indexOf(n); if (i >= 0) live.splice(i, 1); } };
  for (const n of live) {
    n.parentNode = parent;
    n.removeAttribute = (a) => { delete n.attrs[a]; };
  }
  const matches = (n, sel) => sel.split(',').some((one) => {
    one = one.trim();
    let m;
    if ((m = /^option\[value="(\w+)"\]$/.exec(one))) return n.tag === 'option' && n.attrs.value === m[1];
    if ((m = /^\[([\w-]+)\]\[hidden\]$/.exec(one))) return m[1] in n.attrs && 'hidden' in n.attrs;
    if ((m = /^\[([\w-]+)\]$/.exec(one))) return m[1] in n.attrs;
    return false;
  });
  const document = { readyState: 'complete', querySelectorAll: (sel) => live.filter((n) => matches(n, sel)), addEventListener() {} };
  const window = {};
  return { live, sandbox: { window, document, location: { hostname: host } } };
}
const NODES = [
  { tag: 'div', attrs: { 'data-jts': '', hidden: '' } },
  { tag: 'div', attrs: { 'data-mints': '', hidden: '' } },
  { tag: 'a', attrs: { 'data-mints': '', hidden: '', href: 'CTSMINTSCertificate.html' } },
  { tag: 'option', attrs: { value: 'jts' } },
  { tag: 'option', attrs: { value: 'mints' } },
  { tag: 'option', attrs: { value: 'thm' } },
];

for (const host of ['chapalaseminary.org', 'www.chapalaseminary.org']) {
  test(`the browser gate on the live site (${host}): every MINTS and JTS block and choice is removed`, () => {
    const { live, sandbox } = fakePage(host, NODES);
    vm.runInNewContext(read('public/assets/js/cts-jts-gate.js'), sandbox);
    assert.equal(sandbox.window.CTS_MINTS_OPEN, false);
    assert.equal(sandbox.window.CTS_JTS_OPEN, false);
    assert.deepEqual(live.map((n) => n.attrs.value || n.tag), ['thm']);
  });
}

test('the browser gate on beta: the MINTS and JTS blocks are shown and the choices kept', () => {
  const { live, sandbox } = fakePage('beta.chapalaseminary.org', NODES);
  vm.runInNewContext(read('public/assets/js/cts-jts-gate.js'), sandbox);
  assert.equal(sandbox.window.CTS_MINTS_OPEN, true);
  assert.equal(live.length, NODES.length);
  assert.ok(live.every((n) => !('hidden' in n.attrs)), 'nothing left hidden');
});

test('Change track (cts-track.js) drops the MINTS choice on the live site only', () => {
  const src = read('public/cts-track.js');
  assert.match(src, /var MINTS_OPEN = JTS_OPEN;/);
  assert.match(src, /\(MINTS_OPEN \? '<button data-t="mints">'/);
  for (const [host, kept] of [['chapalaseminary.org', ['thm']], ['beta.chapalaseminary.org', ['jts', 'mints', 'thm']]]) {
    const { live, sandbox } = fakePage(host, NODES.filter((n) => n.tag === 'option'));
    sandbox.localStorage = { getItem: () => null };   // no student: the control itself is not built
    vm.runInNewContext(read('public/cts-track.js'), sandbox);
    assert.deepEqual(live.map((n) => n.attrs.value), kept, host);
  }
});

test('every MINTS block on the home page starts hidden and is marked for the gate', () => {
  const html = read('src/body/index/head.html');
  const tags = html.match(/<[^>]*\bdata-mints\b[^>]*>/g) || [];
  assert.ok(tags.length >= 4, `the card, the comparison row, the requirements and the progress link (${tags.length})`);
  for (const t of tags) assert.match(t, /\bhidden\b/, t);
  // the registration choice is an option the gate removes
  assert.match(html, /<option value="mints">/);
  assert.match(html, /cts-jts-gate\.js/);
});

test('the MINTS page: hidden by default, sent home on the live site, says what the agreement says', () => {
  const html = read('public/CTSMINTSCertificate.html');
  assert.match(html, /<main data-mints hidden>/);
  assert.match(html, /if \(\/\^\(www\\\.\)\?chapalaseminary\\\.org\$\/\.test\(location\.hostname\)\) location\.replace/);
  assert.match(html, /cts-jts-gate\.js/);
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const must of [
    'Bachelor of Arts in Theological Studies',
    'up to the number of semester credit hours set in the signed agreement',
    'up to 60 semester credit hours',
    'admission requirements and fees',
    'financial aid',
    'CTS courses remain free',
    'CTS is not accredited, and the agreement with MINTS does not make CTS accredited',
    'pending a signed agreement',
    'up to 50% of a MINTS master’s degree',
    'acceptable bachelor’s degree or a recognized equivalent',
    'not a transfer of credit',
  ]) assert.ok(text.includes(must), `the page says: ${must}`);
  assert.ok(!/MINTS (?:is|International Seminary is) accredited/i.test(text), 'the page never claims MINTS is accredited');
  // Spanish too
  for (const must of ['Licenciatura en Estudios Teológicos', 'siguen siendo gratuitos', 'no hace que CTS esté acreditado', 'pendientes de un acuerdo firmado'])
    assert.ok(text.includes(must), `the page says (es): ${must}`);
});

test('the MINTS course lists: one list, counted by its length, the same in the Worker and the browser', async () => {
  const awardsSrc = read('worker/awards.js').replace(/import catalog from '\.\/catalog\.json';/, `const catalog = ${read('worker/catalog.json')};`);
  const W = await import('data:text/javascript,' + encodeURIComponent(awardsSrc));
  const B = new Function('window', 'localStorage', read('public/assets/js/cts-degrees.js') + '; return window.CTSDegrees;')({}, { getItem: () => null, setItem() {} });
  assert.deepEqual(B.MINTS_REQUIRED, W.MINTS_REQUIRED);
  assert.deepEqual(B.MINTS_MASTERS_COURSES, W.MINTS_MASTERS_COURSES);
  assert.equal(W.DEGREES.mints.courses, W.MINTS_REQUIRED.length);
  assert.equal(B.DEGREES.mints.courses, W.MINTS_REQUIRED.length);
  const cat = JSON.parse(read('worker/catalog.json'));
  for (const c of [...W.MINTS_REQUIRED, ...W.MINTS_MASTERS_COURSES]) assert.ok(cat.completions[c], `${c} is a course`);
  assert.ok(W.MINTS_MASTERS_COURSES.every((c) => !W.MINTS_REQUIRED.includes(c)), 'no course counted twice');
  // the page has no fixed count: it reads the list
  const page = read('public/CTSMINTSCertificate.html');
  assert.match(page, /var R=D\.MINTS_REQUIRED\.length;/);
});
