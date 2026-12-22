// The one-time reminder before the legacy browser-credit window closes
// (worker/legacy-reminder.js; Dr. Cook, 9 Dec 2026). Pure: no Worker, no D1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEGACY_REMINDER, legacyNote, legacyReminderCandidates, legacyWindow } from '../worker/legacy-reminder.js';

const env = { LEGACY_SYNC_COHORT_BEFORE: '2026-10-20T18:10:35.000Z', LEGACY_SYNC_UNTIL: '2026-12-20T00:00:00.000Z' };
const opts = { stopUrl: 'https://chapalaseminary.org/stop-notes/abc', site: 'https://chapalaseminary.org', until: new Date(env.LEGACY_SYNC_UNTIL) };
// A database that records what it was asked and answers with the rows given.
const fakeDb = (rows, seen = {}) => ({ DB: { prepare: (sql) => ({ bind: (...args) => { seen.sql = sql; seen.args = args; return { all: async () => ({ results: rows }) }; } }) } });

test('the window is open until LEGACY_SYNC_UNTIL and closed from that moment', () => {
  assert.ok(legacyWindow(env, new Date('2026-12-09T17:00:00Z')));
  assert.equal(legacyWindow(env, new Date('2026-12-20T00:00:00Z')), null);
  assert.equal(legacyWindow({ ...env, LEGACY_SYNC_UNTIL: '' }, new Date('2026-12-09T17:00:00Z')), null);
  assert.equal(legacyWindow({ LEGACY_SYNC_UNTIL: env.LEGACY_SYNC_UNTIL }, new Date('2026-12-09T17:00:00Z')), null);
});

test('the closing day is the Ajijic date (19 December), in each language', () => {
  const en = legacyNote({ name: 'Ana María Pérez', lang: 'en' }, opts);
  assert.equal(en.subject, 'Please open Chapala Theological Seminary before December 19');
  assert.match(en.text, /^Dear Ana,/);
  assert.match(en.text, /open chapalaseminary\.org on that same device before December 19\./);
  const es = legacyNote({ name: 'Ana', lang: 'es' }, opts);
  assert.match(es.subject, /antes del 19 de diciembre$/);
  assert.match(es.text, /antes del 19 de diciembre\. Su trabajo guardado/);
  const fr = legacyNote({ name: 'Ana', lang: 'fr' }, opts);
  assert.match(fr.subject, /avant le 19 décembre$/);
});

test('every note carries the stop link; an unknown language reads the English', () => {
  for (const lang of ['en', 'es', 'fr', 'sw', null]) {
    const m = legacyNote({ name: 'Ana', lang }, opts);
    assert.ok(m.text.endsWith(opts.stopUrl), String(lang));
  }
  assert.equal(legacyNote({ name: 'Ana', lang: 'sw' }, opts).subject, legacyNote({ name: 'Ana', lang: 'en' }, opts).subject);
});

test('candidates: only while the window is open, cohort and not-seen dates bound, bad addresses dropped', async () => {
  const seen = {};
  const rows = [{ student_id: 'a', name: 'A', email: 'a@example.test', lang: 'es' }, { student_id: 'b', name: 'B', email: 'not an address', lang: 'en' }];
  const list = await legacyReminderCandidates({ ...env, ...fakeDb(rows, seen) }, new Date('2026-12-09T17:00:00Z'));
  assert.deepEqual(list.map((c) => [c.kind, c.st.student_id]), [[LEGACY_REMINDER, 'a']]);
  assert.deepEqual(seen.args, ['tester@chapalaseminary.org', env.LEGACY_SYNC_COHORT_BEFORE, env.LEGACY_SYNC_COHORT_BEFORE, LEGACY_REMINDER, LEGACY_REMINDER, 2]);
  for (const needed of ['merged_into IS NULL', 'contact_opt_out_at IS NULL', "o.status = 'sent'", "o.status = 'failed'", 's.created_at < ?', 's.updated_at < ?']) assert.ok(seen.sql.includes(needed), needed);
  const closed = await legacyReminderCandidates({ ...env, ...fakeDb(rows) }, new Date('2026-12-21T00:00:00Z'));
  assert.deepEqual(closed, []);
});
