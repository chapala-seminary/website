// A refused email keeps the service's reason for the seminary's records, and
// neither the student's message nor the record repeats an address.
import assert from 'node:assert/strict';
import { failureText, sendEmail } from '../worker/email.js';
const msg = { to: 'student@example.org', subject: 's', text: 't' };
const from = { EMAIL_FROM: 'CTS <certificates@example.org>' };
const refuse = (code) => ({ send: async () => { throw Object.assign(new Error('refused student@example.org'), { code }); } });
const failure = async (env) => { try { await sendEmail({ ...from, ...env }, msg); } catch (e) { return e; } assert.fail('expected a failure'); };
const realError = console.error, realFetch = globalThis.fetch;
console.error = () => {};
try {
  let e = await failure({ EMAIL: refuse('E_RECIPIENT_SUPPRESSED') });
  assert.equal(e.message, 'the email could not be sent');
  assert.equal(e.status, 502);
  assert.equal(failureText(e), 'the email could not be sent (cloudflare E_RECIPIENT_SUPPRESSED)');
  assert.equal(failureText(await failure({ EMAIL: refuse(undefined) })), 'the email could not be sent (cloudflare no code)');
  assert.equal(failureText(await failure({ EMAIL: refuse('to student@example.org') })), 'the email could not be sent (cloudflare no code)');
  globalThis.fetch = async () => new Response('bad student@example.org', { status: 422 });
  e = await failure({ RESEND_API_KEY: 'x' });
  assert.equal(failureText(e), 'the email could not be sent (resend 422)');
  assert.equal(failureText(await failure({ EMAIL: refuse('E_DAILY_LIMIT_EXCEEDED'), RESEND_API_KEY: 'x' })), 'the email could not be sent (resend 422)');
  assert.equal(failureText(new Error('email is not configured')), 'email is not configured');
} finally { console.error = realError; globalThis.fetch = realFetch; }
console.log('email failure reason: ok');
