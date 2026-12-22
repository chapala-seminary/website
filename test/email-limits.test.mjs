// Registrations are never limited; the emails they cause are (worker/api.js
// EMAIL_SENDS). And the student code travels in the x-cts-code header, with
// the older form still answering. The real routes against the real schema
// (every migration, in node:sqlite), with no server and no network.
//
//   node --test test/email-limits.test.mjs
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
const { handle, EMAIL_SENDS } = await import('../worker/api.js');
const { codeEmail } = await import('../worker/email.js');
const { mailName, oneLine, withoutAddresses } = await import('../worker/email-address.js');
const { outreachCounts, scheduled, welcomeNote } = await import('../worker/outreach.js');

/* A D1-shaped wrapper over node:sqlite. */
function d1() {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  });
  return { prepare: (sql) => stmt(sql), raw: db,
    batch: async (list) => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
}
function site(over = {}) {
  const sent = [];
  const env = { DB: d1(), WELCOME_MODE: 'send', OUTREACH_MODE: 'send', GRADING_MODE: 'live', SITE_ORIGIN: 'https://site.test',
    EMAIL_FROM: 'CTS <cts@example.test>', EMAIL: { send: async (m) => { sent.push(m); return { messageId: 'x' }; } }, ...over };
  const call = async (method, path, { body, from = '192.0.2.1', code } = {}) => {
    const waits = [];
    const headers = { 'CF-Connecting-IP': from };
    if (body) headers['content-type'] = 'application/json';
    if (code) headers['x-cts-code'] = code;
    const r = await handle(new Request('https://site.test' + path, { method, headers, body: body && JSON.stringify(body) }), env, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    return { status: r.status, body: await r.json() };
  };
  return { env, sent, call, reg: (n, over = {}, from) => call('POST', '/api/register', { from, body: { name: `Learner ${n}`, email: `learner${n}@example.test`, track: 'cert', ...over } }) };
}

test('a classroom on one connection all registers; only the welcome notes stop', async () => {
  const s = site(), room = EMAIL_SENDS.welcome.perConnectionPerHour + 25, codes = new Set();
  for (let i = 0; i < room; i++) { const r = await s.reg(i); assert.equal(r.status, 201); codes.add(r.body.code); }
  assert.equal(codes.size, room);
  assert.equal(s.sent.length, EMAIL_SENDS.welcome.perConnectionPerHour);
  // the last one, who got no note, still studies: the record syncs and answers
  const last = [...codes].at(-1);
  assert.equal((await s.call('POST', '/api/sync', { body: { code: last, student: { name: 'Learner Last' } } })).status, 200);
  assert.equal((await s.call('GET', '/api/student', { code: last })).body.student.name, 'Learner Last');
  // another connection is not affected
  await s.reg('elsewhere', {}, '198.51.100.7');
  assert.equal(s.sent.length, EMAIL_SENDS.welcome.perConnectionPerHour + 1);
});

test('one address gets a few welcome notes a day, whatever the connection', async () => {
  const s = site();
  for (let i = 0; i < 8; i++)
    assert.equal((await s.reg(i, { email: i % 2 ? 'shared@example.test' : 'Shared@Example.test', separate: true }, `192.0.2.${i + 1}`)).status, 201);
  assert.equal(s.sent.length, EMAIL_SENDS.welcome.perAddressPerDay);
  // the next day it can be written to again
  s.env.DB.raw.exec('UPDATE code_email_requests SET at = at - 86400');
  await s.reg('next', { email: 'shared@example.test', separate: true });
  assert.equal(s.sent.length, EMAIL_SENDS.welcome.perAddressPerDay + 1);
});

test('no address, or welcome notes off: nothing is sent or counted', async () => {
  const s = site();
  await s.reg(1, { email: '' });
  s.env.WELCOME_MODE = 'off';
  await s.reg(2);
  assert.equal(s.sent.length, 0);
  assert.equal(s.env.DB.raw.prepare('SELECT COUNT(*) AS n FROM code_email_requests').get().n, 0);
});

test('confirmation codes: five a day to one address, across records, and forty an hour from one connection', async () => {
  const s = site({ WELCOME_MODE: 'off' });
  const codes = [];
  for (let i = 0; i < 50; i++) codes.push((await s.reg(i, { email: '' })).body.code);
  const ask = (i, email, from) => s.call('POST', '/api/email/start', { from, body: { code: codes[i], email } });
  for (let i = 0; i < 5; i++) assert.equal((await ask(i, 'one@example.test', '198.51.100.1')).status, 200);
  assert.equal((await ask(5, 'one@example.test', '198.51.100.2')).status, 429);
  assert.equal((await ask(5, 'two@example.test', '198.51.100.2')).status, 200, 'the same student may confirm another address');
  assert.equal(s.sent.length, 6);
  let ok = 0;
  for (let i = 6; i < 50; i++) if ((await ask(i, `c${i}@example.test`, '203.0.113.9')).status === 200) ok++;
  assert.equal(ok, EMAIL_SENDS.confirm.perConnectionPerHour);
});

test('the confirmation limit is apart from the welcome limit', async () => {
  const s = site();
  let code;
  for (let i = 0; i < EMAIL_SENDS.welcome.perConnectionPerHour + 5; i++) code = (await s.reg(i)).body.code;
  assert.equal((await s.call('POST', '/api/email/start', { body: { code, email: 'last@example.test' } })).status, 200);
});

test('an email that could not go out is not counted', async () => {
  const s = site({ WELCOME_MODE: 'off' });
  const { code } = (await s.reg(1, { email: '' })).body;
  const working = s.env.EMAIL.send;
  s.env.EMAIL.send = async () => { throw new Error('refused for a@example.test'); };
  for (let i = 0; i < 7; i++) assert.equal((await s.call('POST', '/api/email/start', { body: { code, email: 'a@example.test' } })).status, 502);
  s.env.EMAIL.send = working;
  assert.equal((await s.call('POST', '/api/email/start', { body: { code, email: 'a@example.test' } })).status, 200);
});

test('names: kept on one line, and never a web address in an email', async () => {
  assert.equal(oneLine('Ana\r\nMaría\tPérez'), 'Ana María Pérez');
  for (const n of ['María J. López', "Kofi O'Neil-Mensah", 'J.R. Núñez', 'Jean‑Baptiste', '李 明', 'Rev. Dr. Ana Ruiz']) assert.equal(mailName(n), n);
  for (const n of ['http://x.test now', 'www.x.test', 'visit example.com', 'a@b.test']) assert.equal(mailName(n), '');
  const s = site();
  const r = await s.reg(1, { name: 'www.example.test\nCall me' });
  assert.equal(r.status, 201, 'nobody is refused for a name');
  assert.equal(r.body.student.name, 'www.example.test Call me');
  assert.match(s.sent[0].text, /^Dear student,/);
  assert.match(welcomeNote({ name: 'Ana Ruiz', lang: 'es' }, { stopUrl: 'x', site: 'https://site.test' }).text, /^Estimado\/a Ana:/);
  const mail = codeEmail({ students: [{ name: 'see example.com', id: 'CTS-1' }, { name: 'Ana Ruiz', id: 'CTS-2' }], lang: 'en' }).text;
  assert.ok(mail.includes('  CTS-1\n  Ana Ruiz: CTS-2') && !mail.includes('example.com'));
  await s.call('POST', '/api/sync', { body: { code: r.body.code, student: { name: 'Ana\nRuiz' } } });
  assert.equal((await s.call('GET', '/api/student', { code: r.body.code })).body.student.name, 'Ana Ruiz');
});

test('the student code in the header, and the older form in the address', async () => {
  const s = site({ WELCOME_MODE: 'off' });
  const { code } = (await s.reg(1)).body, other = (await s.reg(2)).body.code;
  assert.equal((await s.call('GET', '/api/student', { code })).body.student.id, code);
  assert.equal((await s.call('GET', '/api/student', { code: code.replace(/-/g, '').toLowerCase() })).body.student.id, code, 'typed without dashes');
  assert.equal((await s.call('GET', `/api/student/${code}`)).body.student.id, code, 'older pages');
  assert.equal((await s.call('GET', '/api/student')).status, 404, 'no code, no record');
  assert.equal((await s.call('PUT', '/api/student', { code })).status, 405);
  // an attempt, and a ministry paper
  s.env.DB.raw.prepare(`INSERT INTO grading_keys (qid, kind, source, data_json, content_hash, updated_at) VALUES ('u:CTSJohn/1/mc/0', 'mc', 'unit', ?, 'x', 'x')`)
    .run(JSON.stringify({ prompt: { en: 'An invented question' }, options: { en: ['A', 'B'] }, answer: 0 }));
  s.env.DB.raw.prepare(`INSERT INTO attempts (id, student_id, scope, track, lang, shadow, status, started_at) VALUES ('attempt-0001', ?, 'u:CTSJohn/1', 'cert', 'en', 0, 'open', '2026-12-01T00:00:00Z')`).run(code);
  assert.equal((await s.call('GET', '/api/attempt/attempt-0001', { code: other })).status, 404, 'only your own attempt');
  const viaHeader = await s.call('GET', '/api/attempt/attempt-0001', { code }), viaAddress = await s.call('GET', `/api/attempt/attempt-0001?code=${code}`);
  assert.equal(viaHeader.status, 200);
  assert.equal(viaHeader.body.status, 'open');
  assert.deepEqual(viaHeader, viaAddress);
  // the review of a passed attempt: the code in the header, or in the body as pages send it
  const review = (o) => s.call('POST', '/api/attempt/attempt-0001/review', o);
  assert.equal((await review({ code, body: { written: {} } })).status, 200);
  assert.deepEqual(await review({ code, body: { written: {} } }), await review({ body: { code, written: {} } }));
  assert.equal((await review({ code: other, body: { written: {} } })).status, 404);
  assert.equal((await review({ body: { written: {} } })).status, 400);
  for (const r of [await s.call('GET', '/api/assignment?slug=otspaper', { code }), await s.call('GET', `/api/assignment?code=${code}&slug=otspaper`)]) {
    assert.equal(r.status, 200); assert.equal(r.body.slug, 'otspaper');
  }
  assert.equal((await s.call('DELETE', '/api/student', { code })).body.deleted, true);
  assert.equal((await s.call('DELETE', `/api/student/${other}`)).body.deleted, true);
  assert.equal((await s.call('GET', '/api/student', { code })).status, 404);
});

test('no page script puts the code in an address', () => {
  for (const f of ['assets/js/cts-sync.js', 'assets/js/cts-certify.js', 'assets/js/cts-grading.js', 'assets/js/cts-paper.js', 'CTSPrivacy.html']) {
    const text = fs.readFileSync(new URL('../public/' + f, import.meta.url), 'utf8');
    assert.ok(text.includes('x-cts-code') || f.endsWith('cts-paper.js'), f);
    assert.doesNotMatch(text, /'\/student\/'|[?&]code="/, f);
  }
});

test('the certificate route counts wrong codes like the others', async () => {
  const s = site();
  const { code } = (await s.reg(1, {}, '192.0.2.50')).body;
  const ask = (c, from) => s.call('POST', '/api/certificate', { from, body: { code: c, level: 'certificate' } });
  for (let i = 0; i < 20; i++) assert.equal((await ask(`CTS-ZZZZ-ZZZZ-${1000 + i}`, '192.0.2.60')).status, 404);
  assert.equal((await ask('CTS-ZZZZ-ZZZZ-2000', '192.0.2.60')).status, 429);
  assert.equal((await ask(code, '192.0.2.50')).status, 403, 'a student elsewhere is answered as before');
});

test('the log says how many, never who', async () => {
  assert.deepEqual(outreachCounts({ considered: 5, capped: 1, results: [{ student: 'Ana', status: 'sent' }, { status: 'sent' }, { status: 'failed', error: 'x' }] }),
    { considered: 5, capped: 1, sent: 2, failed: 1 });
  assert.equal(withoutAddresses('550 <ana.ruiz@example.test> unknown; to:bo@example.test'), '550 <[address]> unknown; to:[address]');
  const s = site({ WELCOME_MODE: 'off' });
  const { code } = (await s.reg(1, { name: 'Ana Ruiz', email: 'ana.ruiz@example.test' })).body;
  s.env.DB.raw.prepare("UPDATE students SET created_at = '2026-11-01T00:00:00.000Z' WHERE id = ?").run(code);
  const lines = [], log = console.log;
  console.log = (...a) => lines.push(a.join(' '));
  try { await scheduled({ scheduledTime: Date.parse('2026-12-23T15:00:00Z') }, s.env); } finally { console.log = log; }
  assert.equal(s.sent.length, 1, 'the note itself still goes');
  const text = lines.join('\n');
  assert.match(text, /^outreach \{.*"sent":1/m);
  assert.doesNotMatch(text, /Ana|Ruiz|example\.test|CTS-/);
});
