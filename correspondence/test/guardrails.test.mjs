// Fine-tuning of 21 Dec 2026 (#631 item 12): the founder guardrails on #163
// that the reply check and triage did not yet enforce.
// Synthetic addresses only (example.org / example.edu); nothing is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { env as makeEnv, mail, CTS } from './fixtures.mjs';
import { ingestMessage } from '../src/ingest.js';
import { processAutoReplies } from '../src/autoreply.js';
import { TEMPLATES, LANGS, render, templateVersion } from '../src/templates.js';
import { validateReply, validateSupportReply, POLICY_VERSION } from '../src/policy.js';
import { classify, flagsFor, decide } from '../src/triage.js';

const NOW = '2026-10-22T12:00:00.000Z';
const soon = (min = -5) => new Date(Date.parse(NOW) + min * 60000).toISOString();
const set = (e, k, v) => e.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, v).run();
const has = (problems, rule) => problems.some((p) => p.rule === rule);

async function live() {
  const sent = [];
  const e = await makeEnv({ SEND_ADDRESS: CTS, SEND_MAILBOX: 'cts-gmail', M2_RELEASE_GATE: 'M2_SEND_APPROVED',
    GMAIL_SEND: async () => { sent.push(1); return { id: 'g1' }; } });
  await set(e, 'auto_send', 'live');
  await set(e, 'approved_templates', JSON.stringify(Object.fromEntries(Object.keys(TEMPLATES).map((id) => [id, templateVersion(id)]))));
  e.sent = sent;
  return e;
}

test('policy version moved with the new rules', () => {
  assert.equal(POLICY_VERSION, '2026-12-21.1');
});

test('JTS, MINTS, accreditation, articulation or an MOU: always for Wayne, never automatic (rule of 29 Oct 2026)', async () => {
  for (const [subject, body] of [
    ['Greetings from JTS', 'Dear Dr. Cook, thank you for your letter. How do I register our students?'],
    ['Articulation', 'Our university would like to discuss an articulation agreement. How many courses for the M.Div.?'],
    ['Convenio', 'Queremos firmar un convenio con el seminario. ¿Cómo me inscribo?'],
    ['MOU', 'Please send the MOU draft. Is it free?'],
  ]) {
    const f = flagsFor(body, subject);
    assert.ok(f.includes('institution_agreement'), subject);
    const d = decide(classify(body, subject).category, f);
    assert.equal(d.needs_owner, 1, subject);
    assert.match(d.reason, /Wayne approves the complete email/);
  }
  const e = await live();
  const r = await ingestMessage(e, mail({ from: 'registrar@example.edu', at: soon(), subject: 'Jamaica Theological Seminary', body: 'How do I register? We also wish to discuss credit recognition.' }));
  assert.notEqual(r.auto?.action, 'planned');
  assert.equal(r.needs_owner, 1);
  assert.equal((await e.DB.prepare('SELECT COUNT(*) n FROM auto_replies').first()).n, 0);
});

test('an ordinary student question is not mistaken for an institution matter', () => {
  assert.ok(!flagsFor('How do I register? Is it free?', 'Question').includes('institution_agreement'));
  assert.ok(!flagsFor('Quiero estudiar. ¿Cuántos cursos necesito?', 'Pregunta').includes('institution_agreement'));
});

test('no automatic or drafted reply may mention partner-institution matters', () => {
  assert.ok(has(validateReply('Our MOU with JTS is nearly ready.'), 'needs_owner_approval'));
  assert.ok(has(validateReply('El convenio de acreditación está en proceso.'), 'needs_owner_approval'));
});

test('email only: no phone, WhatsApp or chat channel is offered', () => {
  assert.ok(has(validateReply('Send us a WhatsApp and we will help.'), 'phone_channel'));
  assert.ok(has(validateReply('Please call me at +52 376 123 4567.'), 'phone_channel'));
  assert.ok(has(validateReply('Puede llamarnos por teléfono.'), 'phone_channel'));
  assert.ok(has(validateReply('Appelez-nous par téléphone.'), 'phone_channel'));
  assert.deepEqual(validateReply('Simply reply to this email and a person will read it.'), []);
});

test('"reviewed by CTS": never that a professor or faculty member graded the work', () => {
  assert.ok(has(validateReply('Your professor graded your answers and you passed.'), 'faculty_grading'));
  assert.ok(has(validateReply('Your paper was reviewed by a faculty member.'), 'faculty_grading'));
  assert.ok(has(validateReply('Su examen fue calificado por el profesor.'), 'faculty_grading'));
  assert.deepEqual(validateReply('Your written work was reviewed by CTS.'), []);
});

test('CTS never sends money', () => {
  assert.ok(has(validateReply('We will send you funds for your ministry.'), 'money_offer'));
  assert.ok(has(validateReply('You may apply for a scholarship.'), 'money_offer'));
  assert.ok(has(validateReply('Le enviaremos dinero para el viaje.'), 'money_offer'));
  assert.deepEqual(validateReply('All study is free: there is nothing to pay.'), []);
});

test('every template still passes every rule, in every language', () => {
  for (const id of Object.keys(TEMPLATES)) for (const l of LANGS) assert.deepEqual(validateReply(render([id], l, 'Maria')), [], `${id} ${l}`);
});

test('the languages template no longer says other languages are unavailable', () => {
  for (const l of LANGS) assert.doesNotMatch(TEMPLATES.languages.text[l], /not available|no están disponibles|pas encore disponibles/);
});

test('technical problem: a blank "we are looking into it" is refused; a reply with a safe next step passes', () => {
  assert.ok(has(validateSupportReply('Thank you. We are looking into the error and will write when it is fixed.'), 'no_next_step'));
  assert.ok(has(validateSupportReply('Estamos revisando el error del examen.'), 'no_next_step'));
  assert.deepEqual(validateSupportReply('We are looking into the error in Unit 6. Please do not submit again. Meanwhile, continue with the next available course; your earlier credit is kept.'), []);
  assert.deepEqual(validateSupportReply('Estamos revisando el error. Mientras tanto, continúe con el siguiente curso disponible.'), []);
});

test('a planned reply whose sender has no contact row does not crash the run or stop the others', async () => {
  const e = await live();
  const a = await ingestMessage(e, mail({ from: 'ana@example.org', at: soon(), subject: 'Start', body: 'Hello, how do I register for the courses? Thank you.' }));
  const b = await ingestMessage(e, mail({ from: 'ben@example.org', at: soon(), subject: 'Free?', body: 'Hello, is it free? Thank you for the courses.' }));
  assert.equal(a.auto.action, 'planned');
  assert.equal(b.auto.action, 'planned');
  // before the fix, an inner JOIN on contacts returned no row here and the whole run threw
  await e.DB.prepare('UPDATE messages SET from_norm = ? WHERE id = ?').bind('renamed@example.org', a.messageId).run();
  e.clock.advance(31 * 60000);
  const s = await processAutoReplies(e);
  assert.equal(s.sent, 2);
  assert.equal(e.sent.length, 2);
});
