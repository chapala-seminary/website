// The rule for a course's required tests, as the Worker applies it
// (worker/awards.js): a textbook test, a five-reading test, or both (Dr. Cook
// and ChatGPT's authorization, 9 Oct 2026), and the protection of master's
// completions the record already held when a reading test was activated.
//
//   node test/required-tests.test.mjs
//
// Pure functions, no server: every case is stated with the time and the
// record it is judged against. test/api.test.mjs drives the same rule through
// the Worker; tools/verify-required-tests.mjs through the pages.

import { register } from 'node:module';
// worker/awards.js imports worker/catalog.json the way the Worker's bundler
// does, without an import attribute; Node needs to be told it is JSON.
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

const CODE = 'CTSPENTECOSTAL', BOOK = 'pentecostal', READ = 'pentecostalreadings';
const R = '2026-11-01T00:00:00.000Z';                 // the activation, as Robert would set it
const before = '2026-10-20T15:00:00.000Z', after = '2026-11-05T15:00:00.000Z';
const active = (completions = [], now = after) => ({ requiredFrom: { [READ]: R }, now, completions });

/* ---- what the course requires ------------------------------------------- */

ok(JSON.stringify(A.testsFor(CODE)) === JSON.stringify([BOOK, READ]), 'Pentecostalism requires its textbook test and its five-reading test, textbook first', A.testsFor(CODE));
ok(A.textbookFor(CODE) === BOOK, 'its textbook is still "the textbook" for anything that asks for one');
ok(JSON.stringify(A.testsFor('CTSGENESIS')) === '["genesisdods","genesisreadings"]', 'Genesis keeps its required-reading test; its new textbook test (11 Oct) comes first');
ok(JSON.stringify(A.testsFor('CTSWR')) === '["comparativereligion","wrreadings"]', 'World Religions keeps its required-reading test; its new textbook test (11 Oct) comes first');
ok(A.testsFor('CTSNOSUCHCOURSE').length === 0, 'a course with no test requires none');
// shipped NOT in force (null) -- or, once Robert runs tools/activate-required.mjs,
// the moment it recorded in src/data/required-from.json, and nothing else
const fs = await import('node:fs');
const SCHED = fs.existsSync('src/data/required-from.json') ? JSON.parse(fs.readFileSync('src/data/required-from.json', 'utf8')) : {};
const shipped = SCHED[READ] ?? null;
// every dated test was dated by activate-required.mjs, at the moment it recorded;
// a stray date (a trial run left behind) would hold students for no reason
for (const dir of ['src/content/textbooks', 'src/content/readings'])
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const r = JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'));
    if (r.requiredFrom != null) ok(SCHED[r.slug] === r.requiredFrom, `${r.slug}: requiredFrom ${r.requiredFrom} is not the moment recorded in src/data/required-from.json`);
  }
ok(catalog.textbooks[READ].requiredFrom === shipped, 'the pilot ships NOT in force (requiredFrom null) until Robert activates it, and then from the moment he set', catalog.textbooks[READ]);
ok(!('requiredFrom' in catalog.textbooks.genesisreadings) && !('requiredFrom' in catalog.textbooks.wrreadings),
  'Genesis and World Religions carry no activation date: they have counted since 4 Oct and still do');
ok(JSON.stringify(catalog.courses.pentecostal.tests) === JSON.stringify([BOOK, READ]), 'the catalog lists both tests on the course');

/* ---- as shipped: the reading test is not in force ----------------------- */

/* The ministry papers became required on 1 Dec 2026 (catalog.assessments);
   these checks are about the textbook and reading tests, so the papers are
   held out of force here. */
// `now: before` (20 Oct 2026): these "not yet activated" checks stay before
// every dated test, so they do not change once a real date (e.g. 21 Dec 2026) has passed.
const noPaper = { requiredFrom: Object.fromEntries(Object.keys(catalog.assessments || {}).map((s) => [s, null])), now: before };

ok(A.textbookShortfall(CODE, 'mdiv', [BOOK], noPaper) === null, 'not yet activated: an M.Div. completion needs the textbook test only');
ok(/textbook test/.test(A.textbookShortfall(CODE, 'mdiv', [READ]) || ''), 'not yet activated: a reading pass does not stand in for the textbook test');
ok(A.textbookShortfall('CTSGENESIS', 'thm', []) !== null, 'Genesis is held without its reading test, as before');
ok(A.textbookShortfall('CTSGENESIS', 'thm', ['genesisreadings'], noPaper) === null, 'and complete with it');

/* ---- in force: both tests, each on its own ------------------------------ */

ok(/required-reading test not recorded as passed: pentecostalreadings/.test(A.textbookShortfall(CODE, 'mdiv', [BOOK], active()) || ''),
  'textbook passed, reading test not: the M.Div. completion is held for the reading test');
ok(/textbook test not recorded as passed: pentecostal$/.test(A.textbookShortfall(CODE, 'mdiv', [READ], active()) || ''),
  'reading test passed, textbook not: held for the textbook test');
ok(A.textbookShortfall(CODE, 'mdiv', [BOOK, READ], active()) === null, 'both passed: the M.Div. completion stands');
ok(A.textbookShortfall(CODE, 'thm', [{ textbook: BOOK }, { textbook: READ }], active()) === null, 'both passed, as record rows: the Th.M. completion stands');
ok(A.textbookShortfall(CODE, 'thm', [], active()) !== null, 'neither passed: held');
for (const level of ['cert', 'associate', null])
  ok(A.textbookShortfall(CODE, level, [], active()) === null, `${level || 'no'} level: Certificate and Associate requirements unchanged -- no test needed`);
ok(A.textbookShortfall(CODE, 'mdiv', [BOOK], active([], before)) === null, 'before the activation moment the reading test does not count yet');
ok(A.textbookShortfall('CTSGENESIS', 'mdiv', ['genesisreadings'], active()) === null, 'an activation date on one test changes nothing about another course');

const units = catalog.courses.pentecostal.units;
ok(/units not recorded/.test(A.courseShortfall('pentecostal', units.slice(1), 'mdiv', [BOOK, READ], active()) || ''), 'units are still required first');
ok(/required-reading/.test(A.courseShortfall('pentecostal', units, 'mdiv', [BOOK], active()) || ''), 'all units and the textbook, no reading test: the certificate is refused');
ok(A.courseShortfall('pentecostal', units, 'mdiv', [BOOK, READ], active()) === null, 'all units and both tests: the certificate is supported');

/* ---- the four student-record cases (9 Oct 2026) ------------------------- */

// Case 1: completed before activation, recorded by the server at a master's level.
const case1 = [{ code: CODE, track: 'mdiv', completed_at: before }];
ok(A.textbookShortfall(CODE, 'mdiv', [BOOK], active(case1)) === null, 'Case 1: a master\'s completion the record held before activation needs no reading test');
ok(A.textbookShortfall(CODE, 'thm', [BOOK], active([{ code: CODE, track: 'thm', completed_at: before }])) === null, 'Case 1 on the Th.M. as well');
ok(/textbook test/.test(A.textbookShortfall(CODE, 'mdiv', [], active(case1)) || ''), 'Case 1 protects from the new test only: the textbook rule of 4 Oct is unchanged');
// (the textbook and reading tests only: a dated ministry paper is exempted beside them, #318)
// (and the course oral, oral-<pages>, from 1 Jan 2027: Dr. Cook, 12 Dec 2026)
const testsOnly = (list) => list.filter((s) => !/paper$|final$|^oral-/.test(s));
ok(JSON.stringify(testsOnly(A.exemptionsFor(case1, active()))) === JSON.stringify([READ]), 'Case 1: the record names the exemption, for the browser to show', A.exemptionsFor(case1, active()));
ok(testsOnly(A.exemptionsFor(case1)).length === (shipped && Date.parse(before) < Date.parse(shipped) ? 1 : 0), 'and names none while the test is not activated (one, once it is and the completion came first)');
ok(A.textbookShortfall(CODE, 'mdiv', [BOOK], active([{ code: CODE, track: 'mdiv', completed_at: '2026-10-20 15:00:00' }])) === null,
  'Case 1 with the time as SQLite writes it');
ok(A.textbookShortfall(CODE, 'mdiv', [BOOK], active([{ code: 'CTSPENTECOSTALMDIVCERTIFICATE', track: 'mdiv', completed_at: before }])) === null,
  'Case 1 with an old form of the completion code');

// Case 2: finished before, but the server first heard of it after activation.
ok(A.textbookShortfall(CODE, 'mdiv', [BOOK], active([{ code: CODE, track: 'mdiv', completed_at: after }])) !== null,
  'Case 2: a completion the server recorded after activation needs the reading test');
ok(A.textbookShortfall(CODE, 'mdiv', [BOOK], active([{ code: CODE, track: 'mdiv', completed_at: R }])) !== null,
  'Case 2 at the very moment of activation: not before it, so the test counts');
ok(A.textbookShortfall(CODE, 'mdiv', [BOOK], active([{ code: CODE, track: 'mdiv', completed_at: 'yesterday' }])) !== null,
  'an unreadable time is never "before"');

// Case 3: a Certificate or Associate completion from before, now on a master's track.
for (const track of ['cert', 'assoc', null])
  ok(A.textbookShortfall(CODE, 'mdiv', [BOOK], active([{ code: CODE, track, completed_at: before }])) !== null,
    `Case 3: a ${track || 'level-unknown'} completion from before activation does not excuse the M.Div. student from the reading test`);
ok(A.exemptionsFor([{ code: CODE, track: 'cert', completed_at: before }], active()).length === 0, 'Case 3: no exemption is named');

// Case 4: started, not finished, when the test was activated.
ok(A.textbookShortfall(CODE, 'mdiv', [BOOK], active([])) !== null, 'Case 4: no completion in the record, so the reading test is required');
ok(A.textbookShortfall(CODE, 'mdiv', [BOOK], active([{ code: 'CTSGENESIS', track: 'mdiv', completed_at: before }])) !== null,
  'Case 4: another course finished before does not count for this one');

/* ---- the final synthesis exam and the ministry paper stay inactive ------ */
/* (Dr. Cook, 2 Nov 2026.) They live in catalog.assessments, never in
   catalog.textbooks or a course's tests, so no rule above -- and not beta's
   activation default (worker/test-activation.js), which makes every textbook
   entry with requiredFrom null required -- can make them count for anyone. */
{
  const { activatedTests } = await import('../worker/test-activation.js');
  const ASSESS = Object.entries(catalog.assessments || {});
  ok(ASSESS.some(([s, a]) => s === 'otsfinal' && a.kind === 'final') && ASSESS.some(([s, a]) => s === 'otspaper' && a.kind === 'paper'),
    'the catalog carries the OTS final and paper', Object.keys(catalog.assessments || {}));
  for (const [slug, a] of ASSESS) {
    // null until Dr. Cook dates it with activate-required.mjs (#318, 11 Nov 2026); never a stray date
    ok(a.requiredFrom === null || SCHED[slug] === a.requiredFrom, `${slug}: requiredFrom is null, or the moment activate-required.mjs recorded`, a.requiredFrom);
    ok(!(slug in catalog.textbooks), `${slug}: not in catalog.textbooks`);
    ok(!Object.values(catalog.courses).some((c) => (c.tests || []).includes(slug)), `${slug}: in no course's tests`);
    ok(!A.testsFor(a.code).includes(slug), `${slug}: not among the tests ${a.code} requires`, A.testsFor(a.code));
    const policy = activatedTests({ MASTER_TESTS_ACTIVE_FROM: '2026-10-01T00:00:00.000Z' });
    ok(!(slug in policy), `${slug}: beta's activation default never activates it`);
  }
  // the OTS rule is exactly what it was, with or without a final or paper pass
  for (const level of ['cert', 'assoc', 'thm', 'mdiv'])
    for (const held of [[], ['oldtestament'], ['oldtestament', 'otsreadings']])
      ok(A.textbookShortfall('CTSOTS', level, [...held, 'otsfinal', 'otspaper'], active()) === A.textbookShortfall('CTSOTS', level, held, active()),
        `CTSOTS ${level} with ${held.join('+') || 'no tests'}: a final or paper pass changes nothing`);
  ok(A.courseShortfall('ots', catalog.courses.ots.units, 'mdiv', ['otsfinal', 'otspaper']) === A.courseShortfall('ots', catalog.courses.ots.units, 'mdiv', []),
    'an M.Div. OTS completion is neither helped nor held by the final or the paper');
}

/* ---- what the pages are given ------------------------------------------- */
{
  const fs = await import('node:fs');
  const js = fs.readFileSync(new URL('../public/assets/js/cts-required-tests.js', import.meta.url), 'utf8');
  const win = {};
  new Function('window', js)(win);
  const m = win.CTS_REQUIRED_TESTS || {};
  ok(JSON.stringify(m[CODE]?.map((t) => t.slug)) === JSON.stringify([BOOK, READ]), 'cts-required-tests.js gives the pages both tests', m[CODE]);
  ok(m[CODE]?.[1]?.requiredFrom === shipped, 'and the reading test\'s activation, as shipped');
  ok(m.COUNSELING?.[0]?.slug === 'counseling' && m.STORYTEL?.[0]?.slug === 'narrative', 'the single-page courses keep their textbooks');
  // the final and paper are not tests in this map; since #318 the paper sits
  // in a map of its own, not in force as shipped (finals are never required)
  ok(!Object.values(m).flat().some((t) => /final$|paper$/.test(t.kind || '') || /^(otsfinal|otspaper)$/.test(t.slug)), 'the textbook and reading map is not told of the final or the paper');
  const am = win.CTS_REQUIRED_ASSESSMENTS || {};
  ok(JSON.stringify((am.CTSOTS || []).filter((t) => t.kind !== 'oral').map((t) => t.slug)) === '["otspaper"]', 'the paper has a map of its own; the final is never in it (Dr. Cook, 12 Nov 2026)', am.CTSOTS);
  ok(!Object.values(am).flat().some((t) => t.kind === 'final'), 'no final is in the requirements map');
  ok(Object.values(am).flat().every((t) => t.requiredFrom === null || SCHED[t.slug] === t.requiredFrom), 'and each is not in force, or dated as activate-required.mjs recorded');
}

/* The suite's Worker must not change when a dated activation passes: every test
   with a date in src/data/required-from.json is held at "not yet required" in
   test/wrangler.local.jsonc (TEST_REQUIRED_FROM), and the rule itself is tested
   on pentecostalreadings, held as active since 2001. On 28 Oct 2026, 06:00 UTC,
   the eight core reading tests' date passed and the suite went red without it. */
{
  const fs = await import('node:fs');
  const dated = JSON.parse(fs.readFileSync(new URL('../src/data/required-from.json', import.meta.url), 'utf8'));
  const line = fs.readFileSync(new URL('./wrangler.local.jsonc', import.meta.url), 'utf8').split('\n').find((l) => /^\s*"TEST_REQUIRED_FROM":/.test(l));
  let held = {};
  try { held = JSON.parse(JSON.parse(line.trim().replace(/^"TEST_REQUIRED_FROM":\s*/, '').replace(/,$/, ''))); } catch (e) {}
  // pentecostalreadings is the rule's own test case, held active on purpose (below),
  // also now that it carries a real date (Dr. Cook, 20 Dec 2026: every test required)
  const missing = Object.keys(dated).filter((slug) => slug !== 'pentecostalreadings' && (!(slug in held) || Date.parse(held[slug]) <= Date.now()));
  ok(!missing.length, 'every dated test is held at "not yet required" in the suite\'s Worker', missing);
  ok(held.pentecostalreadings === '2001-01-01T00:00:00Z', 'and the rule is still tested on pentecostalreadings, active since 2001');
}


/* ---- real scheduled activation, independent of test Worker's 2099 override ----
 * The Worker integration suite deliberately postpones all dated exams with
 * TEST_REQUIRED_FROM. Test the production catalog's unmodified scheduling
 * and the academic earned-level boundary here, using a fixed post-cutoff
 * clock, WITHOUT modifying live student records or exam policy.
 *
 * This confirms the effective rule, not faculty/rights signoff on a bank:
 * release still needs a separate human academic review and a synthetic
 * browser/Worker test with actual activated questions.
 */
{
  // textbook and reading tests only: a pilot ministry paper, once dated
  // (#318) sit in the same schedule and are checked in masters-assessments.test.mjs
  const dated = Object.entries(SCHED).filter(([slug]) => catalog.textbooks[slug]);
  const electives = dated.filter(([slug]) => slug.startsWith('elec'));
  ok(dated.length === 135, 'post-activation: 135 explicitly dated examinations in the academic schedule', dated.length);
  // ...the eight foundation/core reading tests plus the Islam course's textbook and reading tests (Dr. Cook, 5 Dec 2026);
  // the Anglican electives' ten were dated on release (Dr. Cook, 12 Dec 2026: required when put online);
  // every other textbook and reading test from 21 Dec 2026 06:00 UTC (Dr. Cook, 20 Dec 2026: required now),
  // all but the replaced Teaching textbook (countsAs: never required itself);
  // Systematic Theology II's two tests (new 21 Dec 2026) from 1 Jan 2027 06:00 UTC, with its paper;
  // Systematic Theology II: Contextual's two tests (JTS track only) from 1 Jan 2027 06:00 UTC
  ok(electives.length === 50 && dated.length - electives.length === 85,
    'post-activation: 50 elective tests and 85 foundation/core tests', {
      elective: electives.length, core: dated.length - electives.length,
    });

  const latest = Math.max(...dated.map(([, date]) => Date.parse(date)));
  ok(Number.isFinite(latest), 'post-activation: every dated examination has a valid activation timestamp');
  if (Number.isFinite(latest)) {
    const afterAllDates = new Date(latest + 3600000).toISOString();
    const oldMasterCompletion = '2026-10-20T00:00:00.000Z';
    for (const [slug, date] of dated) {
      const t = catalog.textbooks[slug];
      ok(!!t && t.requiredFrom === date,
        'post-activation: catalog and source schedule agree for ' + slug);
      if (!t) continue;
      const earned = [{ code: t.code, track: 'mdiv', completed_at: oldMasterCompletion }];
      const ctx = (completions = []) => ({ now: afterAllDates, completions });
      ok(A.testCounts(slug, t.code, ctx()),
        'post-activation: the dated test actually counts for a new master student: ' + slug);
      ok(!A.testCounts(slug, t.code, ctx(earned)),
        'post-activation: previously earned master completion is grandfathered: ' + slug);
      const allExceptTarget = A.testsFor(t.code).filter((test) => test !== slug);
      const missing = A.textbookShortfall(t.code, 'mdiv', allExceptTarget, ctx());
      ok(typeof missing === 'string' && missing.includes(slug),
        'post-activation: missing activated test blocks M.Div completion: ' + slug, missing);
      const thmMissing = A.textbookShortfall(t.code, 'thm', allExceptTarget, ctx());
      ok(typeof thmMissing === 'string' && thmMissing.includes(slug),
        'post-activation: missing activated test blocks Th.M completion: ' + slug, thmMissing);
      ok(A.textbookShortfall(t.code, 'mdiv', allExceptTarget, ctx(earned)) === null,
        'post-activation: earned master completion stays valid without retaking: ' + slug);
      ok(A.textbookShortfall(t.code, 'associate', allExceptTarget, ctx()) === null,
        'post-activation: Associate remains exempt from master test rule: ' + slug);
      ok(A.textbookShortfall(t.code, 'cert', allExceptTarget, ctx()) === null,
        'post-activation: Certificate remains exempt from master test rule: ' + slug);
    }
  }
}

if (fails.length) {
  console.log(`FAIL — ${fails.length} of ${checks} required-test checks:`);
  for (const f of fails) console.log('  - ' + f);
  process.exit(1);
}
console.log(`PASS — ${checks} required-test checks: two tests where a course has two, the four record cases, Certificate and Associate unchanged.`);
