// The two getting-started letters, the Swahili and Tamil notes, and the query
// that compares the letters (docs/student-tracker.md). No server, no email.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function load(url, ctx, next) {
  return next(url, url.endsWith('.json') ? {...ctx, importAttributes: {...ctx.importAttributes, type: 'json'}} : ctx);
}`));
const { note, welcomeNote, letterGroup, whereTheyWere, runOutreach } = await import('../worker/outreach.js');
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';     // worker/api.js studentCode()
const site = 'https://example.test', stopUrl = `${site}/stop-notes/T`;
const NEW = 'CTS-TEST-TEST-TES0', EARLIER = 'CTS-TEST-TEST-TES1';
const SUBJECT = { en: 'One page to start with', es: 'Una página para comenzar', fr: 'Une page pour commencer', pt: 'Uma página para começar', ht: 'Yon paj pou kòmanse', sw: 'Ukurasa mmoja wa kuanzia', ta: 'தொடங்குவதற்கு ஒரு பக்கம்' };
const link = (page, lang) => (lang === 'en' ? `${site}/${page}` : `${site}/${lang}/${page}?cts_lang=${lang}`);
const get = (kind, st) => note(kind, { name: 'Ana Ruiz', ...st }, { stopUrl, site });

test('half of the ids fall in each group, and the group never changes', () => {
  assert.ok(fs.readFileSync('worker/api.js', 'utf8').includes(`'${ALPHABET}'`), 'student ids still use this alphabet');
  const groups = [...ALPHABET].map((c) => letterGroup('CTS-AAAA-AAAA-AAA' + c));
  assert.equal(groups.filter((g) => g === 'new').length, 16);
  assert.equal(groups.filter((g) => g === 'earlier').length, 16);
  assert.equal(letterGroup(NEW), 'new');
  assert.equal(letterGroup(EARLIER), 'earlier');
  for (const none of ['', null, undefined]) assert.equal(letterGroup(none), 'earlier');
});

test('the English letter is the one Dr. Cook approved, with the stop line beneath', () => {
  assert.equal(get('not_started', { student_id: NEW, lang: 'en' }).text, `Dear Ana,

Open your Bible to the page between Malachi and Matthew. It is the thinnest page in your Bible, and it covers about four hundred years. What was God doing all that time?

That is where our first lesson begins. It takes about 20 minutes to read:

  ${site}/CTSNTUnit1.html

Just read it today. The test can wait until you are ready, and you can take it as many times as you need.

If something kept you from starting, press Reply and tell me in one line. It may be something we can fix.

Grace and peace,
Wayne Cook
Chapala Theological Seminary

--
You are receiving this because you registered at example.test. To stop notes about your progress: ${stopUrl}`);
});

test('each language has the new letter; only Swahili and Tamil lack the earlier one', () => {
  for (const [lang, subject] of Object.entries(SUBJECT)) {
    const m = get('not_started', { student_id: NEW, lang }), old = get('not_started', { student_id: EARLIER, lang });
    assert.equal(m.subject, subject);
    assert.ok(m.text.includes(`  ${link('CTSNTUnit1.html', lang)}\n`) && m.text.endsWith(stopUrl) && m.text.includes('Wayne Cook\n') && m.text.includes('20'), lang);
    assert.doesNotMatch(m.text, /undefined|CTSSTUnit1|CTS-TEST/);
    if (lang === 'sw' || lang === 'ta') assert.deepEqual(old, m);
    else { assert.notEqual(old.subject, m.subject); assert.ok(old.text.includes(link('CTSSTUnit1.html', lang)), lang); }
  }
  for (const lang of [null, undefined, 'de']) assert.equal(get('not_started', { student_id: NEW, lang }).subject, SUBJECT.en);
});

test('Swahili and Tamil welcome and quiet notes: own words, own links, own course names', () => {
  const titles = read('worker/course-titles-sw-ta.json'), { courses } = read('worker/catalog.json');
  const alias = { CTS_WiseSpeak_Preaching: 'CTSPreaching', CTS_Narrative_Preaching: 'CTSNarrative', ethics_unit01: 'CTSEthics' };
  for (const lang of ['sw', 'ta']) {
    const site_ = read(`src/data/interface/${lang}.json`)['@course'];
    for (const [slug, c] of Object.entries(courses)) assert.equal(titles[lang][slug], site_[alias[c.pages] || c.pages], `${lang} ${slug}: run the site's name into worker/course-titles-sw-ta.json`);
    assert.equal(whereTheyWere('nt 3', lang).course, titles[lang].nt);
    const quiet = get('quiet', { lang, last_unit: 'nt 3' }), noUnit = get('quiet', { lang }), welcome = welcomeNote({ name: '', lang }, { stopUrl, site });
    assert.ok(quiet.text.includes(titles[lang].nt) && quiet.text.includes(link('CTSNTUnit4.html', lang)));
    assert.ok(noUnit.text.includes(`${site}/${lang}/index.html?cts_lang=${lang}#catalog`));
    assert.ok(welcome.text.includes(link('CTSNTUnit1.html', lang)) && welcome.text.includes(link('CTSSTUnit1.html', lang)) && welcome.text.includes(titles[lang].nt) && welcome.text.includes(titles[lang].st));
    for (const m of [quiet, noUnit, welcome]) {
      assert.ok(m.subject && m.text.endsWith(stopUrl));
      assert.doesNotMatch(m.text, /undefined|Dear|student|Theological|You are receiving/);
    }
  }
});

function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE students (id TEXT PRIMARY KEY, lang TEXT, merged_into TEXT);
    CREATE TABLE outreach (student_id TEXT, kind TEXT, status TEXT, sent_at TEXT);
    CREATE TABLE unit_progress (student_id TEXT, course TEXT, unit INTEGER, completed_at TEXT);`);
  return db;
}

test('the documented query groups as the letter does, reads only, and returns counts only', () => {
  const doc = fs.readFileSync('docs/student-tracker.md', 'utf8');
  const sql = /<!-- letter-comparison[^\n]*\n```sql\n([\s\S]*?)```/.exec(doc)[1].replace("'2026-12-24T00:00:00Z'", "'2020-01-01T00:00:00Z'");
  assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|DROP|REPLACE|name|email)\b/i);
  const db = database(), ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
  const add = (id, { lang = null, sent = 40, status = 'sent', kind = 'not_started', passed, merged = null } = {}) => {
    db.prepare('INSERT INTO students VALUES (?, ?, ?)').run(id, lang, merged);
    db.prepare('INSERT INTO outreach VALUES (?, ?, ?, ?)').run(id, kind, status, ago(sent));
    if (passed !== undefined) db.prepare("INSERT INTO unit_progress VALUES (?, 'nt', 1, ?)").run(id, ago(sent - passed));
  };
  for (const c of ALPHABET) add('G-' + c);                                 // 16 and 16, none passed
  add('A-0', { passed: 3 }); add('B-0', { passed: 20 }); add('C-0', { passed: 35 }); add('D-0', { sent: 10, passed: 2 }); add('E-0', { sent: 3, passed: 1 });
  add('A-1', { passed: 6 }); add('B-1', { lang: 'es', sent: 10 });
  // none of these count
  add('F-0', { lang: 'sw', passed: 1 }); add('F-1', { lang: 'ta', passed: 1 }); add('H-0', { status: 'failed', passed: 1 });
  add('I-0', { kind: 'quiet', passed: 1 }); add('J-0', { sent: 3000, passed: 1 }); add('K-0', { passed: 1 }); add('K-1', { merged: 'K-0' });
  const rows = db.prepare(sql).all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [
    { letter: 'earlier', letters_sent: 18, sent_7_days_ago: 18, passed_within_7: 1, sent_30_days_ago: 17, passed_within_30: 1 },
    { letter: 'new', letters_sent: 21, sent_7_days_ago: 20, passed_within_7: 2, sent_30_days_ago: 19, passed_within_30: 2 },
  ]);
  const jsCount = (g) => [...ALPHABET].filter((c) => letterGroup('G-' + c) === g).length;
  assert.equal(jsCount('new'), 16);
  for (const c of ALPHABET) {                                              // id by id, SQL and JavaScript agree
    const one = database();
    one.prepare('INSERT INTO students VALUES (?, NULL, NULL)').run('G-' + c);
    one.prepare("INSERT INTO outreach VALUES (?, 'not_started', 'sent', ?)").run('G-' + c, ago(1));
    assert.equal(one.prepare(sql).get().letter, letterGroup('G-' + c));
  }
});

test('the daily run sends each student the letter of their group', async () => {
  const students = [NEW, EARLIER].map((id) => ({ student_id: id, name: 'Ana Ruiz', email: `${id.slice(-1)}@example.test`, lang: 'en', units_passed: 0, courses_done: 0,
    not_started_notes: 0, not_started_failed: 0, created_at: '2026-01-01T00:00:00Z', last_progress_at: '2026-01-01T00:00:00Z' }));
  const recorded = [];
  const DB = { prepare: (sql) => { let a = []; const st = { bind: (...x) => { a = x; return st; },
    all: async () => ({ results: /student_activity/.test(sql) ? students : [] }), first: async () => ({ token: 'T' }),
    run: async () => { recorded.push(a); return {}; } }; return st; } };
  const out = await runOutreach({ DB, EMAIL_MODE: 'log', EMAIL_FROM: 'CTS <c@example.test>', SITE_ORIGIN: site }, { asOf: new Date('2026-01-05T00:00:00Z'), send: true });
  assert.deepEqual(out.results.map((r) => [r.status, r.message?.subject]), [['sent', SUBJECT.en], ['sent', 'Getting started at Chapala Theological Seminary']]);
  assert.deepEqual(recorded.map((r) => r.slice(0, 3)), [[NEW, 'not_started', 'sent'], [EARLIER, 'not_started', 'sent']]);
});
