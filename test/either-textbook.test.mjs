// A replaced textbook: a pass on EITHER test counts (Dr. Cook, 17 Oct 2026).
//
// Christian Education's textbook changed from Trumbull, "Teaching and
// Teachers" (test slug "teaching") to Jones, "Curriculum Development for
// Christian Ministry" (test slug "curriculumjones"). The old test keeps its
// slug, its page and every pass recorded under it. The old textbook file says
// countsAs: "curriculumjones"; tools/gen-worker-catalog.mjs turns that into
// `accepts: ["teaching"]` on the new book, and the Worker (worker/awards.js)
// and the browser (cts-record.js, cts-textbook-gate.js) take a pass on either
// slug as the course's textbook test. The five-reading test is still separate.
//
//   node test/either-textbook.test.mjs
//
// Pure functions and the two browser scripts in a sandbox: no server.

import { register } from 'node:module';
import fs from 'node:fs';
import vm from 'node:vm';
register('data:text/javascript,' + encodeURIComponent(
  `export async function load(url, ctx, next) {
     if (url.endsWith('.json')) return next(url, { ...ctx, importAttributes: { ...ctx.importAttributes, type: 'json' } });
     return next(url, ctx);
   }`));
const A = await import('../worker/awards.js');
const catalog = (await import('../worker/catalog.json')).default;

let checks = 0;
const fails = [];
function ok(cond, label, detail) {
  checks++;
  if (!cond) fails.push(label + (detail !== undefined ? `\n        ${JSON.stringify(detail)}` : ''));
}

const CODE = 'CTSCE', NEW = 'curriculumjones', OLD = 'teaching', READ = 'cereadings';
/* The course's ministry paper is a requirement of its own once dated (#318).
   It is not what this test is about, so every case below holds a pass on it. */
const PAPER = Object.entries(catalog.assessments || {}).find(([, a]) => a.code === CODE && a.kind === 'paper')?.[0];
const P = (...passes) => (PAPER ? [...passes, PAPER] : passes);
const R = '2026-11-01T00:00:00.000Z', after = '2026-12-15T15:00:00.000Z';
// every test of the course in force, as on beta: the cases below are about which pass counts
const ctx = (completions = []) => ({ requiredFrom: { [NEW]: R, [OLD]: R, [READ]: R }, now: after, completions });

/* ---- the catalog --------------------------------------------------------- */

ok(catalog.textbooks[OLD]?.countsAs === NEW, 'the Trumbull book says its pass counts for the Jones book', catalog.textbooks[OLD]);
ok(JSON.stringify(catalog.textbooks[NEW]?.accepts) === JSON.stringify([OLD]), 'the Jones book accepts a pass on the Trumbull test', catalog.textbooks[NEW]);
ok(JSON.stringify(catalog.courses.ce.tests) === JSON.stringify([NEW, READ]), 'the course lists the new textbook test and the reading test, not the old one', catalog.courses.ce.tests);
ok(catalog.textbooks[OLD].page === 'CTSTextbookTeaching', 'the old book keeps its page name: no URL is broken');
// the rule for any book that is ever replaced: one step, same course, listed on the book that replaced it
for (const [slug, t] of Object.entries(catalog.textbooks)) {
  if (!t.countsAs) continue;
  const target = catalog.textbooks[t.countsAs];
  ok(!!target && !target.countsAs && target.kind === 'textbook' && target.code === t.code && (target.accepts || []).includes(slug),
    `${slug}: countsAs must name a current textbook of the same course, which accepts it`, { slug, countsAs: t.countsAs });
  ok(!Object.values(catalog.courses).some((c) => (c.tests || []).includes(slug)), `${slug}: a replaced textbook is not a requirement of any course`);
}
for (const [slug, t] of Object.entries(catalog.textbooks))
  for (const old of t.accepts || []) ok(catalog.textbooks[old]?.countsAs === slug, `${slug}: accepts ${old}, which does not say countsAs ${slug}`);

/* ---- the Worker's rule ---------------------------------------------------- */

ok(JSON.stringify(A.testsFor(CODE)) === JSON.stringify([NEW, READ]), 'Christian Education requires the Jones test and the reading test', A.testsFor(CODE));
ok(A.textbookFor(CODE) === NEW, 'its textbook is now the Jones book');
ok(A.testPassed(NEW, new Set([OLD])) && A.testPassed(NEW, new Set([NEW])) && !A.testPassed(NEW, new Set([READ])) && !A.testPassed(NEW, new Set()),
  'testPassed: the new test is passed by its own pass or by the old test, and by nothing else');
ok(!A.testPassed(OLD, new Set([NEW])), 'the rule runs one way: a Jones pass is not recorded as a Trumbull pass (nothing asks for one)');

for (const level of ['mdiv', 'thm']) {
  ok(/textbook test not recorded as passed: curriculumjones/.test(A.textbookShortfall(CODE, level, P(READ), ctx()) || ''),
    `${level}: with neither textbook test passed, the course waits for the textbook test`, A.textbookShortfall(CODE, level, P(READ), ctx()));
  ok(A.textbookShortfall(CODE, level, P(OLD, READ), ctx()) === null, `${level}: a pass on the OLD Trumbull test still counts`, A.textbookShortfall(CODE, level, P(OLD, READ), ctx()));
  ok(A.textbookShortfall(CODE, level, P(NEW, READ), ctx()) === null, `${level}: a pass on the NEW Jones test counts`);
  ok(A.textbookShortfall(CODE, level, P(OLD, NEW, READ), ctx()) === null, `${level}: both passed is fine too`);
  ok(/required-reading test not recorded as passed: cereadings/.test(A.textbookShortfall(CODE, level, P(OLD), ctx()) || ''),
    `${level}: either textbook pass is not a pass on the reading test`, A.textbookShortfall(CODE, level, P(OLD), ctx()));
  ok(/required-reading test not recorded as passed: cereadings/.test(A.textbookShortfall(CODE, level, P(NEW), ctx()) || ''),
    `${level}: nor is the new one`);
}
// the record's rows as the Worker reads them: { textbook } objects, any letter case
ok(A.textbookShortfall(CODE, 'mdiv', [{ textbook: 'Teaching' }, { textbook: READ }, ...P()], ctx()) === null, 'rows from textbook_results are read the same way');
ok(A.textbookShortfall(CODE, 'cert', [], ctx()) === null && A.textbookShortfall(CODE, 'associate', [], ctx()) === null, 'Certificate and Associate are not held, as before');
ok(A.courseShortfall('ce', catalog.courses.ce.units, 'mdiv', P(OLD, READ), ctx()) === null, 'the whole course is complete on the M.Div. track with the old textbook pass');
ok(A.courseShortfall('ce', catalog.courses.ce.units, 'mdiv', P(NEW, READ), ctx()) === null, 'and with the new one');
ok(A.courseShortfall('ce', catalog.courses.ce.units, 'mdiv', P(READ), ctx()) !== null, 'and not with neither');
// the old pass counts for Christian Education only
ok(/textbook test not recorded as passed: pentecostal/.test(A.textbookShortfall('CTSPENTECOSTAL', 'mdiv', [OLD, NEW, 'pentecostalreadings'], { requiredFrom: { pentecostalreadings: R }, now: after, completions: [] }) || ''),
  'a Christian Education pass is no pass on another course\'s textbook');
// not in force (as shipped to production: requiredFrom null and no activation): holds no one, as before
ok(A.textbookShortfall(CODE, 'mdiv', P(), { now: after, completions: [] }) === null, 'not yet activated: the new test holds no one, exactly as the old one did');
// a master's completion the record held before activation stays valid without either
ok(A.textbookShortfall(CODE, 'mdiv', [], ctx([{ code: CODE, track: 'mdiv', completed_at: '2026-10-20T15:00:00.000Z' }])) === null, 'a master\'s completion from before activation is still protected');

// the activation default (beta's cutoff, production's date): the new test takes the old one's place
{
  const { activatedTests } = await import('../worker/test-activation.js');
  const on = activatedTests({ MASTER_TESTS_ACTIVATION: '2026-10-15T05:17:56.813Z' });
  // (or, since Dr. Cook dated every test on 20 Dec 2026, each carries its own date)
  const covered = (s) => s in on || typeof catalog.textbooks[s].requiredFrom === 'string';
  ok(covered(NEW) && covered(READ), 'the activation default or its own date covers the Jones test and the reading test', Object.keys(on).filter((s) => catalog.textbooks[s].code === CODE));
  ok(!(OLD in on), 'and no longer the Trumbull test, which is not a requirement of its own');
}

/* ---- the browser: cts-required-tests.js, cts-record.js, cts-textbook-gate.js */

const requiredJs = fs.readFileSync('public/assets/js/cts-required-tests.js', 'utf8');
const recordJs = fs.readFileSync('public/assets/js/cts-record.js', 'utf8');
// The course oral is required of master's completions from 1 Jan 2027 (Dr. Cook, 12 Dec 2026).
// These checks are about the textbook: the clock is set before that date, and once after it.
const DEC = Date.parse('2026-12-15T15:00:00Z'), JAN = Date.parse('2027-01-10T15:00:00Z');
const clock = (at) => class extends Date { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } };
function browser(store, { withMap = true, now = DEC } = {}) {
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const window = {};
  const sandbox = { window, localStorage: ls, document: { addEventListener() {}, dispatchEvent() {}, querySelector: () => null, body: null }, location: { pathname: '/x.html' },
    Date: clock(now), JSON, console, setTimeout, clearTimeout, navigator: {}, CustomEvent: function () {} };
  window.localStorage = ls; window.document = sandbox.document; window.location = sandbox.location;
  vm.createContext(sandbox);
  if (withMap) vm.runInContext(requiredJs, sandbox);
  vm.runInContext(recordJs, sandbox);
  return window;
}
{
  const w = {}; new Function('window', requiredJs)(w);
  const list = w.CTS_REQUIRED_TESTS[CODE];
  ok(JSON.stringify(list.map((t) => t.slug)) === JSON.stringify([NEW, READ]), 'cts-required-tests.js lists the Jones test and the reading test for the course', list);
  ok(JSON.stringify(list[0].accepts) === JSON.stringify([OLD]), 'and says the Jones test accepts a Trumbull pass', list[0]);
  ok(!Object.values(w.CTS_REQUIRED_TESTS).flat().some((t) => t.slug === OLD), 'the Trumbull test is required nowhere');
}
const course = { slug: 'ce', code: CODE, name: 'Christian Education', page: 'CTSCECertificate.html', units: catalog.courses.ce.units };
const base = () => ({ cts_track: 'mdiv', cts_required_from: JSON.stringify({ [NEW]: R, [OLD]: R, [READ]: R }), ...(PAPER ? { [`cts_textbook_${PAPER}_passed`]: '2026-12-02' } : {}) });
/* The course's oral exam (oral-<course>) is required from 1 Jan 2027 (requiredFrom) and is
   pending for these students too once that date has passed; it is not the subject here, and
   leaving it in made these checks fail on the calendar. Only the textbook and reading tests count. */
const pendingSlugs = (store, c = course, opts) => JSON.stringify(Array.from(browser(store, opts).CTSRecord.pendingTests(c), (t) => t.slug).filter((s) => !s.startsWith('oral-')));
ok(pendingSlugs({ ...base() }) === JSON.stringify([NEW, READ]), 'browser, M.Div.: nothing passed, both tests pending', pendingSlugs({ ...base() }));
ok(pendingSlugs({ ...base(), cts_textbook_teaching_passed: '2026-10-05' }) === JSON.stringify([READ]), 'browser: a Trumbull pass clears the textbook test', pendingSlugs({ ...base(), cts_textbook_teaching_passed: '2026-10-05' }));
ok(pendingSlugs({ ...base(), cts_textbook_curriculumjones_passed: '2026-12-12' }) === JSON.stringify([READ]), 'browser: a Jones pass clears the textbook test');
ok(pendingSlugs({ ...base(), cts_textbook_teaching_passed: '2026-10-05', cts_textbook_cereadings_passed: '2026-10-06' }) === '[]', 'browser: old textbook pass and reading pass: nothing pending');
ok(pendingSlugs({ ...base(), cts_textbook_cereadings_passed: '2026-10-06' }) === JSON.stringify([NEW]), 'browser: the reading pass alone leaves the textbook test');
ok(pendingSlugs({ ...base(), cts_track: 'cert' }) === '[]', 'browser: the Certificate track is not held');
{ // from 1 Jan 2027 the course oral stands beside them, and a textbook pass does not clear it
  const jan = (store) => JSON.parse(pendingSlugs({ ...base(), ...store }, course, { now: JAN }));
  ok(JSON.stringify(jan({})) === JSON.stringify([NEW, READ, 'oral-ctsce']), 'browser, January: both tests and the oral pending', jan({}));
  ok(JSON.stringify(jan({ cts_textbook_teaching_passed: '2026-10-05', cts_textbook_cereadings_passed: '2026-10-06' })) === '["oral-ctsce"]', 'browser, January: with both passed, the oral alone', jan({ cts_textbook_teaching_passed: '2026-10-05', cts_textbook_cereadings_passed: '2026-10-06' }));
}
// a unit page hands the tests over on the course object (src/layouts/Unit.astro), with `accepts`
const onPage = { ...course, tests: [{ slug: NEW, page: 'CTSTextbookCurriculumJones', kind: 'textbook', requiredFrom: null, accepts: [OLD] }, { slug: READ, page: 'CTSCEReadings', kind: 'reading', requiredFrom: null }] };
ok(pendingSlugs({ ...base(), cts_textbook_teaching_passed: '2026-10-05' }, onPage, { withMap: false }) === JSON.stringify([READ]), 'browser, tests from the course object: a Trumbull pass clears the textbook test');
ok(pendingSlugs({ ...base() }, onPage, { withMap: false }) === JSON.stringify([NEW, READ]), 'browser, tests from the course object: nothing passed, both pending');

// the certificate gate reads the same two keys
{
  const gate = fs.readFileSync('public/assets/js/cts-textbook-gate.js', 'utf8');
  const a = gate.indexOf('  function passed(t) {'), b = gate.indexOf('  function pending()');
  ok(a > 0 && b > a, 'cts-textbook-gate.js has passed(t) before pending()');
  const passed = (store) => new Function('get', gate.slice(a, b) + '; return passed;')((k) => (k in store ? store[k] : null));
  const t = { slug: NEW, accepts: [OLD] };
  ok(passed({ cts_textbook_teaching_passed: '2026-10-05' })(t) === true, 'certificate gate: a Trumbull pass counts');
  ok(passed({ cts_textbook_curriculumjones_passed: '2026-12-12' })(t) === true, 'certificate gate: a Jones pass counts');
  ok(passed({ cts_textbook_cereadings_passed: '2026-10-06' })(t) === false, 'certificate gate: a reading pass does not');
  ok(passed({ cts_textbook_teaching_passed: '2026-10-05' })({ slug: READ }) === false, 'certificate gate: a test with no accepts is passed only by its own pass');
  ok(/!passed\(t\)/.test(gate.slice(b, b + 200)), 'certificate gate: pending() uses passed(t)');
}

if (fails.length) {
  console.error(`FAIL — ${fails.length} of ${checks} either-textbook checks:`);
  for (const f of fails) console.error('  - ' + f);
  process.exit(1);
}
console.log(`PASS — ${checks} either-textbook checks: a pass on the old Trumbull test or the new Jones test completes Christian Education's textbook requirement; the reading test stays separate.`);
