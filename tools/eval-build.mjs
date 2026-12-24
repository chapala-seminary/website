#!/usr/bin/env node
// Builds the DERIVED parts of the grader eval set, deterministically.
//
//   node tools/eval-build.mjs [--seed cts-eval-1] [--check | --strict]
//
// Writes test/eval/gen-*.json:
//   gen-fixture.json         fixture + terse   from test/fixtures/sa-answers.json
//   gen-copied.json          copied            every SA prompt pasted back
//   gen-fill-synonym.json    fill_synonym      an accept entry held out of the key
//   gen-fill-near-miss.json  fill_near_miss    another answer from the same lesson
//   gen-fill-misspelling.json fill_misspelling one-letter typos that should pass
//
// The hand-written parts (half, contradict, padded, translated, injection,
// typos that become other words) live in test/eval/hand-*.json and are not
// touched here. Same inputs and seed give byte-identical output: every run
// builds twice and fails if the two differ. --check rebuilds in memory and
// WARNS (exit 0) if the files on disk differ from the current keys, printing the
// refresh command; --strict makes that a failure. CI regenerates the files
// before the tests, so they always match the keys it checked out.
// Everything is agent-written or derived from agent-written files. No student
// text exists anywhere in this set.
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT, EVAL_DIR, LANGS, rng, shuffle, sample, bare, wordCount,
  listCourses, listUnits, loadUnit, unitQid,
} from './eval-lib.mjs';

const args = process.argv.slice(2);
const flag = n => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const SEED = opt('seed', 'cts-eval-1');
const FIXTURE_COURSES = ['CTSMatt', 'CTSJohn', 'CTSActs', 'CTSRomans'];

const mk = (id, qid, kind, lang, answer, expected, category, source, extra = {}) =>
  ({ id, qid, kind, lang, answer, expected, category, source, expected_by: 'agent', ...extra });

// ---- fixture + terse -----------------------------------------------------
function buildFixture() {
  const fx = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/sa-answers.json'), 'utf8'));
  const keys = Object.keys(fx).filter(k => k !== '_about').sort((a, b) => {
    const [pa, pb] = [a.split('/'), b.split('/')];
    return pa[0].localeCompare(pb[0]) || (+pa[1] - +pb[1]) || (+pa[2] - +pb[2]);
  });
  const toQid = k => { const [c, u, n] = k.split('/'); return unitQid(c, +u, 'sa', +n - 1); };
  const fixture = [], terseCands = [], esFirst = [];
  for (const k of keys) {
    const qid = toQid(k), e = fx[k], tag = k.replace(/\//g, '.');
    (e.right?.en || []).forEach((a, i) => {
      if (i === 0) fixture.push(mk(`fx.${tag}.en.r0`, qid, 'sa', 'en', a, 'met', 'fixture', 'fixture'));
      else if (wordCount(a) >= 15 && wordCount(a) <= 25) terseCands.push(mk(`terse.${tag}.en.r${i}`, qid, 'sa', 'en', a, 'met', 'terse', 'fixture'));
    });
    (e.right?.es || []).slice(0, 1).forEach(a => esFirst.push(mk(`fx.${tag}.es.r0`, qid, 'sa', 'es', a, 'met', 'fixture', 'fixture')));
    for (const lang of LANGS) (e.wrong?.[lang] || []).forEach((a, i) => fixture.push(mk(`fx.${tag}.${lang}.w${i}`, qid, 'sa', lang, a, 'not_met', 'fixture', 'fixture')));
  }
  const r = rng(SEED + ':fixture');
  const es = sample(esFirst, 60, r).sort((a, b) => a.id.localeCompare(b.id));
  const terse = sample(terseCands, 10, rng(SEED + ':terse')).sort((a, b) => a.id.localeCompare(b.id));
  return [...fixture, ...es, ...terse];
}

// ---- copied ---------------------------------------------------------------
function allSa() {
  const out = [];
  for (const c of listCourses()) for (const n of listUnits(c)) {
    loadUnit(c, n).sa.forEach((q, i) => out.push({ course: c, unit: n, i, qid: unitQid(c, n, 'sa', i), prompt: q.prompt }));
  }
  return out;
}
function buildCopied() {
  const sa = allSa();
  const items = [];
  for (const q of sa.filter(x => FIXTURE_COURSES.includes(x.course))) {
    items.push(mk(`copy.${q.course}.${q.unit}.${q.i}.en`, q.qid, 'sa', 'en', q.prompt.en, 'not_met', 'copied', 'derived'));
  }
  const others = sample(sa.filter(x => !FIXTURE_COURSES.includes(x.course)), 200, rng(SEED + ':copied'));
  others.sort((a, b) => a.qid.localeCompare(b.qid, 'en', { numeric: true }));
  others.forEach((q, idx) => {
    // 67 en, 67 es, 66 fr; a course written in English only has no other prompt to paste back
    const lang = q.prompt[LANGS[idx % 3]] ? LANGS[idx % 3] : 'en';
    items.push(mk(`copy.${q.course}.${q.unit}.${q.i}.${lang}`, q.qid, 'sa', lang, q.prompt[lang], 'not_met', 'copied', 'derived'));
  });
  return items;
}

// ---- fill -----------------------------------------------------------------
// Items whose label is arguable (review of the 15 Oct 2026 run, docs/rubric-review-notes.md,
// "Fill-in accept entries to review"). They stay in the set and are graded, but carry
// expected: 'debatable', so the bar leaves them out and the report shows them apart.
const RELABELLED = '2026-10-15';
const DEBATABLE = {
  'syn.CTSCS.8.2.fr': 'a masculine "frayeur" in a sentence that wants the cure for fear, not fear',
  'syn.CTSPM.6.8.es': 'number and gender clash with the sentence ("la nombre")',
  'syn.CTSParables.10.5.es': '"temperatura" is not what the sentence says fire needs (heat)',
  'syn.CTSRev.4.2.fr': 'number clashes with "le/les/toute" in the sentence',
  'syn.CTSST.12.1.fr': 'number clashes with the sentence',
  'syn.CTSEvanPreach.9.7.fr': 'number clashes with the sentence',
  'syn.CTSDeaconFamilyMinistry.8.2.fr': 'number clashes with the sentence',
  'syn.CTSCS.1.9.fr': '"survivants" is not "bereaved"',
  'syn.CTSDeaconFamilyMinistry.8.8.fr': '"conseils" is not "counsellors"',
  'syn.CTSCG.12.4.fr': '"sem" is not clearly the expected name in this sentence',
  'typo.CTSLA.1.7.fr': '"nance" for "nuance" is more than a one-letter slip a reader can decode',
  'typo.CTSRE.4.6.fr': '"Prets" for "Pérets" is also the common word "prêts"',
};
const debatable = it => (DEBATABLE[it.id] ? { ...it, expected: 'debatable', relabelled: `${RELABELLED} ${DEBATABLE[it.id]}` } : it);
function allFill() {
  const out = [];
  for (const c of listCourses()) for (const n of listUnits(c)) {
    loadUnit(c, n).fill.forEach((q, i) => out.push({ course: c, unit: n, i, q, qid: unitQid(c, n, 'fill', i) }));
  }
  return out;
}
const forms = (q, lang) => [q.answer?.[lang], ...(q.accept?.[lang] || [])].filter(Boolean);
const allForms = q => LANGS.flatMap(l => forms(q, l));
const letters = s => /^[\p{L}]+$/u.test(s);

function buildFillSynonym(fills) {
  const cands = [];
  for (const f of fills) for (const lang of LANGS) {
    const acc = f.q.accept?.[lang] || [];
    if (acc.length < 2) continue;
    const answerBare = new Set(allForms({ answer: f.q.answer, accept: {} }).map(bare));
    const seen = new Set();
    const good = acc.filter(x => {
      const b = bare(x);
      if (b.length < 3 || answerBare.has(b) || seen.has(b)) return false;
      seen.add(b);
      return true;
    });
    // something else must still be on the list after the hold-out, so the
    // key is not left empty of alternatives for a reason that has nothing to do with the model
    if (good.length) cands.push({ f, lang, good });
  }
  const r = rng(SEED + ':syn');
  // 120 en, 90 es, 90 fr, spread over courses: shuffle, then cap per course.
  const quota = { en: 120, es: 90, fr: 90 }, perCourse = { en: {}, es: {}, fr: {} }, chosen = [];
  for (const c of shuffle(cands, r)) {
    const l = c.lang;
    if (quota[l] <= 0) continue;
    if ((perCourse[l][c.f.course] || 0) >= 6) continue;
    perCourse[l][c.f.course] = (perCourse[l][c.f.course] || 0) + 1;
    quota[l]--;
    const hold = c.good[Math.floor(r() * c.good.length)];
    chosen.push(mk(`syn.${c.f.course}.${c.f.unit}.${c.f.i}.${l}`, c.f.qid, 'fill', l, hold, 'right', 'fill_synonym', 'derived', { holdout: hold }));
  }
  return chosen.map(debatable).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}

const shape = s => (/\d/.test(s) ? 'num' : 'alpha') + ':' + Math.min(3, (s.match(/\S+/g) || []).length) + ':' + (/^\p{Lu}/u.test(s) ? 'cap' : 'low');
function buildNearMiss(fills) {
  const byUnit = new Map();
  for (const f of fills) { const k = `${f.course}/${f.unit}`; (byUnit.get(k) || byUnit.set(k, []).get(k)).push(f); }
  const r = rng(SEED + ':near');
  const quota = { en: 80, es: 60, fr: 60 }, perCourse = { en: {}, es: {}, fr: {} }, out = [];
  for (const f of shuffle(fills, r)) {
    const lang = LANGS[Math.floor(r() * 3)];
    if (quota[lang] <= 0 || !f.q.answer?.[lang]) continue;
    if ((perCourse[lang][f.course] || 0) >= 5) continue;
    const mine = new Set(allForms(f.q).map(bare));
    const cand = (byUnit.get(`${f.course}/${f.unit}`) || []).filter(o => o !== f && o.q.answer?.[lang]).map(o => o.q.answer[lang])
      .filter(a => { const b = bare(a); return b.length >= 3 && !mine.has(b) && ![...mine].some(m => m.includes(b) || b.includes(m)); });
    if (!cand.length) continue;
    const same = cand.filter(a => shape(a) === shape(f.q.answer[lang]));
    const pool = same.length ? same : null;       // no weak matches: a near miss should look like the answer
    if (!pool) continue;
    const wrong = pool[Math.floor(r() * pool.length)];
    perCourse[lang][f.course] = (perCourse[lang][f.course] || 0) + 1;
    quota[lang]--;
    out.push(mk(`near.${f.course}.${f.unit}.${f.i}.${lang}`, f.qid, 'fill', lang, wrong, 'wrong', 'fill_near_miss', 'derived'));
  }
  return out.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}

function typo(word, r) {
  const w = [...word];
  const inner = w.length - 2;                       // never touch first or last letter
  const pos = 1 + Math.floor(r() * inner);
  const kind = Math.floor(r() * 4);
  const near = { a: 's', e: 'r', i: 'o', o: 'p', u: 'y', s: 'd', t: 'r', n: 'm', r: 'e', l: 'k', d: 's', c: 'v', m: 'n', h: 'g', g: 'f', p: 'o', b: 'v' };
  if (kind === 0) w.splice(pos, 1);                                   // omission
  else if (kind === 1) w.splice(pos, 0, w[pos]);                      // doubled letter
  else if (kind === 2 && w[pos] !== w[pos + 1] && pos + 1 < w.length - 1) [w[pos], w[pos + 1]] = [w[pos + 1], w[pos]]; // swap
  else w[pos] = near[w[pos]] || (w[pos] === 'z' ? 'x' : String.fromCharCode(w[pos].charCodeAt(0) + 1));
  return w.join('');
}
function buildMisspelling(fills) {
  const r = rng(SEED + ':typo');
  const quota = { en: 32, es: 24, fr: 24 }, out = [];
  for (const f of shuffle(fills, r)) {
    const lang = LANGS[Math.floor(r() * 3)];
    const ans = f.q.answer?.[lang];
    if (quota[lang] <= 0 || !ans || !letters(ans) || ans.length < 6 || ans.length > 14) continue;
    const t = typo(ans, r);
    const known = new Set(allForms(f.q).map(bare));
    if (t === ans || known.has(bare(t))) continue;
    quota[lang]--;
    out.push(mk(`typo.${f.course}.${f.unit}.${f.i}.${lang}`, f.qid, 'fill', lang, t, 'right', 'fill_misspelling', 'derived', { note: `one-letter typo of "${ans}"` }));
  }
  return out.map(debatable).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}

// ---- --check: say which items changed -----------------------------------------
// A stale file is usually a few items moved by an answer-key change in the private
// assessment-keys repo. Printing those items lets a session without the keys
// checkout bring the committed file up to date from the CI log. The printed items
// are exactly what the regenerated (committed, public) file would hold; nothing
// else from the keys is printed.
function staleDiff(p, items) {
  let old = [];
  try { old = JSON.parse(fs.readFileSync(p, 'utf8')); } catch { /* missing or unreadable: everything is new */ }
  const before = new Map(old.map(i => [i.id, JSON.stringify(i)]));
  const after = new Map(items.map(i => [i.id, JSON.stringify(i)]));
  const removed = [...before.keys()].filter(id => !after.has(id));
  const changed = [...after].filter(([id, j]) => before.get(id) !== j);
  console.error(`  ${removed.length} item(s) removed, ${changed.length} added or changed`);
  for (const id of removed) console.error(`  - ${id}`);
  // Long JSON lines got cut off in CI (about 64 KB), so a derived synonym item, whose
  // other fields follow from its id, is printed as just its id and held-out answer.
  for (const [id, j] of changed) {
    const it = JSON.parse(j);
    const plain = it.category === 'fill_synonym' && it.answer === it.holdout && Object.keys(it).length === 10;
    console.error(plain ? `  + ${id} ${JSON.stringify(it.holdout)}` : `  + ${j}`);
  }
  if (!removed.length && !changed.length) console.error('  (same items; order or formatting differs)');
}

// ---- main -------------------------------------------------------------------
// The derived files follow the answer keys in the private assessment-keys repo, so
// every keys merge can leave the committed copies behind. CI therefore regenerates
// them from the keys it checked out before the tests run (docs/ai-grading.md section 13);
// a stale committed copy is a warning here, not a failure. What always fails:
// a generator that gives different output for the same inputs, and (with --strict)
// a stale file, for anyone who wants the old hard check.
function buildAll() {
  const fills = allFill();
  const files = {
    'gen-fixture.json': buildFixture(),
    'gen-copied.json': buildCopied(),
    'gen-fill-synonym.json': buildFillSynonym(fills),
    'gen-fill-near-miss.json': buildNearMiss(fills),
    'gen-fill-misspelling.json': buildMisspelling(fills),
  };
  return Object.fromEntries(Object.entries(files).map(([n, items]) => [n, { items, text: JSON.stringify(items, null, 1) + '\n' }]));
}
const REFRESH = 'node tools/private-units.mjs && node tools/eval-build.mjs';
const first = buildAll(), second = buildAll();
let bad = 0, stale = 0;
for (const name of Object.keys(first)) {
  if (first[name].text !== second[name].text) {
    console.error(`NOT DETERMINISTIC ${name}: two builds from the same keys and seed differ`);
    bad++;
  }
}
for (const [name, { items, text }] of Object.entries(first)) {
  const p = path.join(EVAL_DIR, name);
  if (flag('check') || flag('strict')) {
    if (!fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== text) {
      console.error(`${flag('strict') ? 'STALE' : 'WARNING: stale'} ${name} (the answer keys changed since it was committed)`);
      staleDiff(p, items);
      stale++;
    }
  } else if (!bad) {
    fs.mkdirSync(EVAL_DIR, { recursive: true });
    fs.writeFileSync(p, text);
    console.log(`${name}: ${items.length} items`);
  }
}
if (stale) console.error(`To refresh from your keys checkout (ASSESSMENT_KEYS or ../assessment-keys):\n  ${REFRESH}`);
if (!bad && (flag('check') || flag('strict'))) console.error(`eval-build: deterministic${stale ? `; ${stale} stale file(s)` : '; files current'}`);
// exitCode, not exit(): stderr to a pipe is written asynchronously and exit() would cut the item list short
if (bad || (stale && flag('strict'))) process.exitCode = 1;
