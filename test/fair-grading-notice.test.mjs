// The one-time fairer-grading notice (worker/fair-grading-notice.js; wording
// approved by Dr. Cook, 21 Dec 2026). Runs the real SQL against the real
// schema (every migration, in node:sqlite), with no Worker and no network.
//
//   node --test test/fair-grading-notice.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { register } from 'node:module';
// worker/*.js imports catalog.json the way the Worker bundler allows; Node wants the JSON attribute
register('data:text/javascript,' + encodeURIComponent(
  `export async function load(url, ctx, next) {
     if (url.endsWith('.json')) return next(url, { ...ctx, importAttributes: { ...ctx.importAttributes, type: 'json' } });
     return next(url, ctx);
   }`));
const {
  KIND, BATCH, DAILY_CAP, LANGS, TRANSLATION_STATUS, recipients, summary, fairGradingEmail, runFairGradingNotice,
  sampleEmail, fairGradingPage, siteLink, unitOfScope, nextUnitPage,
} = await import('../worker/fair-grading-notice.js');

/* A D1-shaped wrapper over node:sqlite: prepare().bind().all()/first()/run(). */
function d1() {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return { prepare: (sql) => stmt(sql), raw: db };
}

const ASOF = new Date('2026-12-23T12:00:00.000Z');
const OLD = '2026-12-01T10:00:00.000Z';

function seed() {
  const DB = d1();
  const x = (sql, ...a) => DB.raw.prepare(sql).run(...a);
  let n = 0;
  const student = (id, o = {}) => x(
    `INSERT INTO students (id, name, email, track, lang, created_at, updated_at, contact_opt_out_at, merged_into) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, o.name ?? `Student ${id}`, o.email === undefined ? `${id}@example.test` : o.email, o.track ?? 'thm', o.lang ?? 'en',
    o.created ?? '2026-11-01T00:00:00.000Z', o.created ?? '2026-11-01T00:00:00.000Z', o.optOut ?? null, o.merged ?? null);
  const attempt = (sid, scope, status, o = {}) => x(
    `INSERT INTO attempts (id, student_id, scope, track, lang, shadow, status, started_at, submitted_at) VALUES (?, ?, ?, ?, 'en', ?, ?, ?, ?)`,
    `a${++n}`, sid, scope, o.track ?? 'thm', o.shadow ?? 0, status, o.started ?? o.at ?? OLD, o.at ?? OLD);
  const unit = (sid, course, u, at = '2026-11-20T10:00:00.000Z', source = 'legacy') => x(
    `INSERT INTO unit_progress (student_id, course, unit, completed_at, source) VALUES (?, ?, ?, ?, ?)`, sid, course, u, at, source);
  const outreach = (sid, status, at = OLD) => x(`INSERT INTO outreach (student_id, kind, status, sent_at) VALUES (?, ?, ?, ?)`, sid, KIND, status, at);

  // B: Th.M., failed OT Survey unit 3 (units 1-2 passed), quiet since 1 Dec
  student('b1', { name: 'Ana María Pérez', lang: 'es' }); unit('b1', 'ots', 1); unit('b1', 'ots', 2); attempt('b1', 'u:CTS/3', 'failed');
  // A: M.Div., failed NT Survey unit 2 on 10 Dec; the re-grade passed it on 22 Dec (server credit, no new submission)
  student('a1', { name: 'Kwame', track: 'mdiv', lang: 'sw' }); unit('a1', 'nt', 1);
  attempt('a1', 'u:CTSNT/2', 'passed', { track: 'mdiv', at: '2026-12-10T09:00:00.000Z' });
  unit('a1', 'nt', 2, '2026-12-22T10:00:00.000Z', 'server');
  // A as well, with a later still-failed unit: A wins, the earliest rescued unit is named
  student('a2', { lang: 'ta' });
  attempt('a2', 'u:CTSNT/5', 'passed', { at: '2026-12-08T09:00:00.000Z' }); unit('a2', 'nt', 5, '2026-12-22T11:00:00.000Z', 'server');
  attempt('a2', 'u:CTS/1', 'passed', { at: '2026-12-02T09:00:00.000Z' }); unit('a2', 'ots', 1, '2026-12-22T11:00:00.000Z', 'server');
  attempt('a2', 'u:CTSST/2', 'failed', { at: '2026-12-12T09:00:00.000Z' });
  // left out:
  student('optout', { optOut: '2026-12-02T00:00:00.000Z' }); attempt('optout', 'u:CTS/3', 'failed');
  student('merged', { merged: 'b1' }); attempt('merged', 'u:CTS/3', 'failed');
  student('cert', { track: 'cert' }); attempt('cert', 'u:CTS/3', 'failed', { track: 'cert' });
  student('certattempt', { track: 'thm' }); attempt('certattempt', 'u:CTS/3', 'failed', { track: 'cert' });   // failed only before moving up
  student('recent'); attempt('recent', 'u:CTS/3', 'failed'); attempt('recent', 'u:CTS/4', 'open', { started: '2026-12-20T08:00:00.000Z', at: null });
  student('recentsync'); attempt('recentsync', 'u:CTS/3', 'failed'); unit('recentsync', 'ots', 1, '2026-12-19T00:00:00.000Z', 'legacy');
  student('noemail', { email: null }); attempt('noemail', 'u:CTS/3', 'failed');
  student('bademail', { email: 'x@gmail..com' }); attempt('bademail', 'u:CTS/3', 'failed');
  student('tester', { email: 'tester@chapalaseminary.org' }); attempt('tester', 'u:CTS/3', 'failed');
  student('shadow'); attempt('shadow', 'u:CTS/3', 'failed', { shadow: 1 });
  student('newcomer', { created: '2026-12-20T00:00:00.000Z' }); attempt('newcomer', 'u:CTS/3', 'failed', { at: '2026-12-20T01:00:00.000Z' });
  // failed, then passed the retake themselves (credit right after their own submission): nothing left to tell them
  student('retook'); attempt('retook', 'u:CTS/3', 'failed'); attempt('retook', 'u:CTS/3', 'passed', { at: '2026-12-03T10:00:00.000Z' });
  unit('retook', 'ots', 3, '2026-12-03T10:00:05.000Z', 'server');
  // server credit after the re-grade start, but from a fresh submission: not Version A
  student('freshpass'); attempt('freshpass', 'u:CTS/3', 'failed'); attempt('freshpass', 'u:CTS/3', 'passed', { at: '2026-12-21T01:00:00.000Z', started: '2026-12-15T00:00:00.000Z' });
  unit('freshpass', 'ots', 3, '2026-12-21T01:00:02.000Z', 'server');
  // already sent once; failed twice
  student('sent'); attempt('sent', 'u:CTS/3', 'failed'); outreach('sent', 'sent');
  student('failedtwice'); attempt('failedtwice', 'u:CTS/3', 'failed'); outreach('failedtwice', 'failed'); outreach('failedtwice', 'failed');
  student('failedonce', { track: 'jts', lang: 'ht' }); attempt('failedonce', 'u:CTSNT/1', 'failed', { track: 'jts' }); outreach('failedonce', 'failed');
  return DB;
}

test('selection: only quiet master’s students with a failed (or re-graded) unit, each once', async () => {
  const list = await recipients({ DB: seed() }, ASOF);
  const ids = list.map((r) => r.id).sort();
  assert.deepEqual(ids, ['a1', 'a2', 'b1', 'failedonce']);
  const by = Object.fromEntries(list.map((r) => [r.id, r]));
  assert.deepEqual([by.b1.version, by.b1.course, by.b1.unit, by.b1.page, by.b1.lang], ['B', 'ots', 3, 'CTSUnit3.html', 'es']);
  assert.deepEqual([by.a1.version, by.a1.course, by.a1.unit, by.a1.page], ['A', 'nt', 2, 'CTSNTUnit3.html']);
  // the earliest unit the re-grade passed is named (OT 1, failed 2 Dec), not the later one, nor the still-failed one
  assert.deepEqual([by.a2.version, by.a2.course, by.a2.unit, by.a2.page], ['A', 'ots', 1, 'CTSUnit2.html']);
  assert.deepEqual([by.failedonce.version, by.failedonce.course], ['B', 'nt']);
  assert.deepEqual(list.slice(0, 2).map((r) => r.version), ['A', 'A'], 'Version A first');
});

test('the re-grade start can be moved; credit before it is not Version A', async () => {
  const list = await recipients({ DB: seed(), FAIR_GRADING_REGRADE_SINCE: '2026-12-23T00:00:00Z' }, ASOF);
  assert.deepEqual(list.map((r) => r.id).sort(), ['a2', 'b1', 'failedonce'], 'a1 has nothing left failed and its credit is now "before"');
  assert.equal(list.find((r) => r.id === 'a2').version, 'B');
});

test('summary: counts only, by version, course and language', async () => {
  const s = summary(await recipients({ DB: seed() }, ASOF));
  assert.equal(s.total, 4);
  assert.deepEqual(s.byVersion, { A: 2, B: 2 });
  assert.deepEqual(s.byLanguage, { sw: 1, ta: 1, es: 1, ht: 1 });
  assert.equal(s.byCourse['A · New Testament Survey'], 1);
  assert.equal(s.byCourse['A · Old Testament Survey'], 1);
  assert.ok(!JSON.stringify(s).match(/@|Kwame|Ana/), 'no names or addresses');
});

const SITE = 'https://chapalaseminary.org';
const opts = (lang) => ({ link: siteLink(SITE, 'CTSUnit4.html', lang), stopUrl: `${SITE}/stop-notes/tok`, site: SITE });

test('English is Dr. Cook’s approved wording, word for word', () => {
  const a = fairGradingEmail({ name: 'María López', lang: 'en', version: 'A', course: 'ots', unit: 3 }, opts('en'));
  assert.equal(a.subject, 'Good news about your CTS course');
  assert.equal(a.text.split('\n--\n')[0], [
    'Dear María,', '',
    'We have reviewed how written answers are graded at Chapala Theological Seminary. Some questions were asking for more than they should, and some correct answers were marked as not met. We have fixed this.', '',
    'Your earlier answers have been reviewed again, and Old Testament Survey, Unit 3 is now passed. You can continue where you left off.', '',
    'Your progress is saved. Continue here:', '  https://chapalaseminary.org/CTSUnit4.html', '',
    'We are glad you are studying with us.', 'Chapala Theological Seminary', ''].join('\n'));
  const b = fairGradingEmail({ name: '', lang: 'en', version: 'B' }, opts('en'));
  assert.match(b.text, /^Dear student,\n/);
  assert.match(b.text, /\nMaster’s students now pass a unit with 8 of 10 written answers fully correct, and the grading accepts correct answers written in your own words\.\n/);
  assert.ok(!/reviewed again/.test(b.text));
  assert.ok(b.text.endsWith(`To stop notes about your progress: ${SITE}/stop-notes/tok`));
});

test('every language: both versions, the course and unit, an 8-of-10 rule, the link in that language, the stop link', () => {
  assert.deepEqual(LANGS, ['en', 'es', 'fr', 'sw', 'pt', 'ta', 'ht', 'id']);
  const subjects = new Set();
  for (const lang of LANGS) {
    const a = fairGradingEmail({ name: 'Ana', lang, version: 'A', course: 'ots', unit: 3 }, opts(lang));
    const b = fairGradingEmail({ name: 'Ana', lang, version: 'B' }, opts(lang));
    subjects.add(a.subject);
    assert.equal(a.subject, b.subject, lang);
    assert.ok(a.text.includes('Ana'), lang);
    assert.match(a.text, /\b3\b/, lang);
    const rule = b.text.split('\n')[4];
    assert.ok(/(^|\D)8(\D|$)/.test(rule) && /(^|\D)10(\D|$)/.test(rule), `${lang}: the 8-of-10 rule`);
    assert.notEqual(a.text, b.text, lang);
    const link = lang === 'en' ? `${SITE}/CTSUnit4.html` : `${SITE}/${lang}/CTSUnit4.html?cts_lang=${lang}`;
    assert.ok(a.text.includes(`  ${link}\n`) && b.text.includes(`  ${link}\n`), lang);
    assert.ok(a.text.endsWith(`${SITE}/stop-notes/tok`), lang);
    assert.ok(!/faculty|profesor|professeur|kitivo|professor|ஆசிரியர் குழு|pwofesè/i.test(a.text + b.text), `${lang}: no promise of faculty review`);
    if (lang !== 'en') assert.equal(TRANSLATION_STATUS[lang], 'machine', `${lang} is marked as a machine translation`);
  }
  assert.equal(subjects.size, 8);
  // the course is named in the reader's language
  const name = (lang) => fairGradingEmail({ name: 'Ana', lang, version: 'A', course: 'ots', unit: 3 }, opts(lang)).text;
  assert.match(name('es'), /Panorama del Antiguo Testamento, Unidad 3/);
  assert.match(name('fr'), /Survol de l’Ancien Testament, unité 3/);
  assert.match(name('pt'), /Panorama do Antigo Testamento, Unidade 3/);
  assert.match(name('sw'), /Utangulizi wa Agano la Kale, Sehemu ya 3/);
  assert.match(name('ta'), /பழைய ஏற்பாட்டு கண்ணோட்டம், அலகு 3/);
  assert.match(name('ht'), /Apèsi sou Ansyen Testaman, Inite 3/);
  assert.match(name('id'), /Survei Perjanjian Lama, Unit 3/);
  assert.match(name('fr'), /Continuez ici\u00a0:/);
  // an unknown language reads English
  assert.equal(fairGradingEmail({ name: 'Ana', lang: 'de', version: 'B' }, opts('de')).subject, 'Good news about your CTS course');
});

test('scope and next-unit helpers', () => {
  assert.deepEqual(unitOfScope('u:CTSNT/3'), { slug: 'nt', unit: 3 });
  assert.equal(unitOfScope('tb:john'), null);
  assert.equal(nextUnitPage('ots', new Set([1, 2])), 'CTSUnit3.html');
  assert.equal(nextUnitPage('ots', new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])), null);
});

const sendEnv = (DB, over = {}) => ({ DB, EMAIL_MODE: 'log', EMAIL_FROM: 'CTS <certificates@chapalaseminary.org>', FAIR_GRADING_NOTICE_MODE: 'send', ...over });
const rows = (DB) => DB.raw.prepare(`SELECT student_id, status FROM outreach WHERE kind = ? ORDER BY id`).all(KIND);

test('switched off (unset or "off"): nothing is sent or recorded', async () => {
  for (const mode of [undefined, 'off', 'yes']) {
    const DB = seed();
    const before = rows(DB).length;
    const r = await runFairGradingNotice(sendEnv(DB, { FAIR_GRADING_NOTICE_MODE: mode }), { asOf: ASOF });
    assert.equal(r.mode, 'off'); assert.equal(r.waiting, 4); assert.deepEqual(r.results, []);
    assert.equal(rows(DB).length, before);
  }
});

test('sending: each student once, ever; the right version and language; a second run sends nothing', async () => {
  const DB = seed();
  const r = await runFairGradingNotice(sendEnv(DB), { asOf: ASOF });
  assert.equal(r.results.length, 4);
  assert.ok(r.results.every((x) => x.status === 'sent'));
  const by = Object.fromEntries(r.results.map((x) => [x.student, x]));
  assert.match(by.Kwame.message.text, /^Mpendwa Kwame,/);
  assert.match(by.Kwame.message.text, /Utangulizi wa Agano Jipya, Sehemu ya 2/);
  assert.ok(by.Kwame.message.text.includes(`${SITE}/sw/CTSNTUnit3.html?cts_lang=sw`));
  assert.match(by['Ana María Pérez'].message.text, /^Estimado\/a Ana:/);
  assert.match(by['Ana María Pérez'].message.text, /8 de 10/);
  assert.ok(by['Ana María Pérez'].message.text.includes(`${SITE}/es/CTSUnit3.html?cts_lang=es`));
  const again = await runFairGradingNotice(sendEnv(DB), { asOf: ASOF });
  assert.equal(again.results.length, 0);
  assert.equal(again.waiting, 0);
  // a month on, students who were active then are quiet now; nobody already written to comes back
  const later = await recipients({ DB }, new Date(ASOF.getTime() + 86400000 * 30));
  assert.deepEqual(later.map((x) => x.id).sort(), ['newcomer', 'recent', 'recentsync']);
  assert.equal(rows(DB).filter((x) => x.status === 'sent').length, 5, 'four new rows, plus the one sent before');
  assert.equal(rows(DB).filter((x) => x.status === 'sending').length, 0);
});

test('a failed send is recorded and retried, at most twice in all', async () => {
  const DB = seed();
  const broken = sendEnv(DB, { EMAIL_MODE: undefined, RESEND_API_KEY: 'x', EMAIL_FROM: '' });   // configured, but sending throws
  const r = await runFairGradingNotice(broken, { asOf: ASOF });
  assert.ok(r.results.length === 4 && r.results.every((x) => x.status === 'failed'));
  const r2 = await runFairGradingNotice(broken, { asOf: ASOF });
  assert.deepEqual(r2.results.map((x) => x.status), ['failed', 'failed', 'failed'], 'failedonce has now failed twice and is not retried');
  assert.equal((await recipients({ DB }, ASOF)).length, 0);
});

test('at most BATCH a press and DAILY_CAP a day', async () => {
  const DB = seed();
  const day = ASOF.toISOString();
  for (let i = 0; i < DAILY_CAP - 1; i++) DB.raw.prepare(`INSERT INTO students (id, name, track, created_at, updated_at) VALUES (?, 'Other', 'cert', ?, ?)`).run(`other${i}`, day, day);
  for (let i = 0; i < DAILY_CAP - 1; i++) DB.raw.prepare(`INSERT INTO outreach (student_id, kind, status, sent_at) VALUES (?, ?, 'sent', ?)`).run(`other${i}`, KIND, day);
  const r = await runFairGradingNotice(sendEnv(DB), { asOf: ASOF });
  assert.equal(r.results.length, 1, 'one left under today’s cap');
  const next = await runFairGradingNotice(sendEnv(DB), { asOf: new Date(ASOF.getTime() + 86400000) });
  assert.equal(next.results.length, 3, 'the rest the next day');
  const small = await runFairGradingNotice(sendEnv(seed()), { asOf: ASOF, limit: 2 });
  assert.equal(small.results.length, 2);
  assert.ok(BATCH <= DAILY_CAP);
});

test('the staff preview shows counts and samples, never a student’s name or address', async () => {
  const DB = seed();
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const page = await fairGradingPage({ DB }, 'staff@example.test', { esc, html: (s) => s, STYLE: '' });
  assert.match(page, /Would receive it now: (\d+)/);
  assert.match(page, /Sending to students is OFF/);
  for (const lang of ['English', 'Spanish', 'French', 'Swahili', 'Portuguese', 'Tamil', 'Haitian Creole']) {
    assert.ok(page.includes(`${lang}, Version A`) && page.includes(`${lang}, Version B`), lang);
  }
  assert.match(page, /machine translation, not yet reviewed/);
  for (const secret of ['Kwame', 'Ana María Pérez', 'Pérez', 'b1@example.test', 'a1@example.test', 'stop-notes/tok']) assert.ok(!page.includes(secret), secret);
  const on = await fairGradingPage({ DB, FAIR_GRADING_NOTICE_MODE: 'send' }, 'staff@example.test', { esc, html: (s) => s, STYLE: '' });
  assert.match(on, /Send to the next/);
  assert.match(sampleEmail(SITE, 'ta', 'A').text, /மரியா|María/);
});
