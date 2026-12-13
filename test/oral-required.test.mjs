// The course oral exam as a requirement (Dr. Cook, 12 Dec 2026).
//
//   node test/oral-required.test.mjs
//
// Pure functions, no server:
//   - any track may sit a course oral (scope "or:"); only the master's tracks
//     and JTS may sit the degree oral ("od:") -- worker/grading/oral.js oralAllowed;
//   - on the master's tracks every unit course needs its course oral from
//     2027-01-01T06:00:00Z (src/data/required-from.json), under the paper's
//     rule (worker/awards.js testCounts): not before the date; a master's
//     completion the record held before it is exempt; a pass recorded at any
//     time -- in December too -- satisfies it;
//   - Certificate and Associate completions never need it.
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(
  `export async function load(url, ctx, next) {
     if (url.endsWith('.json')) return next(url, { ...ctx, importAttributes: { ...ctx.importAttributes, type: 'json' } });
     return next(url, ctx);
   }`));
const A = await import('../worker/awards.js');
const { oralAllowed, oralSlug } = await import('../worker/grading/oral.js');
const catalog = (await import('../worker/catalog.json')).default;
const fs = await import('node:fs');

let checks = 0;
const fails = [];
function ok(cond, label, detail) {
  checks++;
  if (!cond) fails.push(label + (detail !== undefined ? `\n        ${JSON.stringify(detail)}` : ''));
}

const FROM = '2027-01-01T06:00:00Z';
const DEC = '2026-12-20T12:00:00.000Z', JAN = '2027-01-10T12:00:00.000Z';

/* ---- who may sit which oral ------------------------------------------- */
for (const track of ['cert', 'assoc', 'ad', '', null, undefined])
  ok(oralAllowed(track, 'or') && !oralAllowed(track, 'od'), `track ${track}: may sit a course oral (practice), not the degree oral`);
for (const track of ['mdiv', 'thm', 'jts'])
  ok(oralAllowed(track, 'or') && oralAllowed(track, 'od'), `track ${track}: may sit both orals`);
ok(!oralAllowed('cert'), 'without a type, the degree rule (master\'s only)');

/* ---- what the catalog carries ------------------------------------------ */
const SCHED = JSON.parse(fs.readFileSync('src/data/required-from.json', 'utf8'));
const orals = Object.entries(catalog.assessments).filter(([, a]) => a.kind === 'oral');
ok(orals.length === Object.keys(catalog.courses).length, 'every unit course has a course oral', orals.length);
for (const [slug, c] of Object.entries(catalog.courses)) {
  const s = oralSlug(c.pages), a = catalog.assessments[s];
  ok(a && a.kind === 'oral' && a.code === c.code && a.course === slug && a.page === 'CTSOralExam', `${slug}: catalog entry ${s}`, a);
  ok(a && a.requiredFrom === FROM && SCHED[s] === FROM, `${s}: required from ${FROM}`, a && a.requiredFrom);
  ok(JSON.stringify(A.assessmentsFor(c.code).filter((x) => catalog.assessments[x].kind === 'oral')) === JSON.stringify([s]), `${c.code}: its oral is among what it requires`);
}
for (const code of ['COUNSELING', 'STORYTEL', 'WISESPEAK', 'ETHICS'])
  ok(!A.assessmentsFor(code).some((x) => catalog.assessments[x].kind === 'oral'), `${code}: a single-page course has no course oral`);
ok(!A.assessmentsFor('CTSST').some((x) => catalog.assessments[x].kind === 'final'), 'a final is still never required');
{
  const win = {};
  new Function('window', fs.readFileSync('public/assets/js/cts-required-tests.js', 'utf8'))(win);
  const st = (win.CTS_REQUIRED_ASSESSMENTS.CTSST || []);
  ok(JSON.stringify(st.map((t) => t.kind)) === '["paper","oral"]' && st[1].slug === 'oral-ctsst' && st[1].course === 'st' && st[1].requiredFrom === FROM,
    'the pages are told: the paper, then the oral, with its course for /CTSOralExam.html?course=st', st);
}

/* ---- the rule, on Systematic Theology ---------------------------------- */
const CODE = 'CTSST', SLUG = 'st', ORAL = 'oral-ctsst';
const units = A.courseUnits(SLUG);
const paper = A.assessmentsFor(CODE).find((x) => catalog.assessments[x].kind === 'paper');
const base = [...A.testsFor(CODE), paper];                 // everything but the oral
const at = (now, completions = []) => ({ now, completions });
for (const level of ['thm', 'mdiv', 'jts']) {
  ok(A.textbookShortfall(CODE, level, base, at(DEC)) === null, `${level}: before 1 Jan 2027 the oral is not required`);
  ok(A.textbookShortfall(CODE, level, base, at(JAN)) === `oral exam not recorded as passed: ${ORAL}`, `${level}: from 1 Jan 2027 it is`, A.textbookShortfall(CODE, level, base, at(JAN)));
  ok(A.courseShortfall(SLUG, units, level, base, at(JAN)) === `oral exam not recorded as passed: ${ORAL}`, `${level}: and the course certificate waits for it`);
  ok(A.courseShortfall(SLUG, units, level, [...base, ORAL], at(JAN)) === null, `${level}: with the oral passed the course is complete`);
}
for (const level of ['cert', 'assoc'])
  ok(A.courseShortfall(SLUG, units, level, A.testsFor(CODE), at(JAN)) === null, `${level}: never needs the oral (or the paper, or the tests)`);
// the paper is named before the oral when both are missing
ok(/^ministry paper not recorded as passed/.test(A.textbookShortfall(CODE, 'mdiv', A.testsFor(CODE), at(JAN)) || ''), 'the paper is asked for first, then the oral');

/* ---- passed in December, course completed in January -------------------- */
// Students were told a course-oral pass taken before 1 Jan 2027 is recorded and
// credited (Dr. Cook, 12 Dec 2026). textbook_results holds the pass with its
// time; the rule asks only whether a pass is held, never when it was made.
{
  const passedInDecember = [...base, { textbook: ORAL, passed_at: DEC }];
  ok(A.textbookShortfall(CODE, 'mdiv', passedInDecember, at(JAN)) === null, 'oral passed in December, course completed in January: no shortfall');
  ok(A.courseShortfall(SLUG, units, 'thm', passedInDecember, at(JAN)) === null, 'the same on the Th.M., through the whole course check');
  // a December failure leaves nothing in textbook_results: the oral is simply still to pass (the 24-hour wait is the attempt's own lock)
  ok(A.textbookShortfall(CODE, 'mdiv', base, at(JAN)) !== null, 'a fail before the date is no pass: the oral is still asked for, nothing more');
}

/* ---- the exemption: a master's completion recorded before the date ------ */
{
  const before = [{ code: CODE, track: 'mdiv', completed_at: '2026-12-15T10:00:00.000Z' }];
  ok(A.textbookShortfall(CODE, 'mdiv', base, at(JAN, before)) === null, 'a master\'s completion recorded before 1 Jan 2027 stays valid without the oral');
  ok(A.exemptionsFor(before).includes(ORAL), 'and the record names the exemption for the browser (cts_textbook_oral-ctsst_exempt)', A.exemptionsFor(before));
  const sqlite = [{ code: CODE, track: 'thm', completed_at: '2027-01-01 05:59:59' }];
  ok(A.textbookShortfall(CODE, 'thm', base, at(JAN, sqlite)) === null, 'one second before the moment (SQLite time, UTC) is before');
  const afterIt = [{ code: CODE, track: 'mdiv', completed_at: '2027-01-01T06:00:01Z' }];
  ok(A.textbookShortfall(CODE, 'mdiv', base, at(JAN, afterIt)) !== null && !A.exemptionsFor(afterIt).includes(ORAL), 'a completion after the moment is not exempt');
  const certBefore = [{ code: CODE, track: 'cert', completed_at: '2026-12-15T10:00:00.000Z' }];
  ok(A.textbookShortfall(CODE, 'mdiv', base, at(JAN, certBefore)) !== null && !A.exemptionsFor(certBefore).includes(ORAL),
    'a Certificate completion from before, raised to the M.Div. after: the oral is required');
}

if (fails.length) {
  console.error(`oral-required: ${fails.length} of ${checks} checks failed`);
  for (const f of fails) console.error('  FAIL ' + f);
  process.exit(1);
}
console.log(`oral-required: ${checks} checks pass`);
