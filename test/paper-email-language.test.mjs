// Ministry-assignment emails exist in English, Spanish and French. A student
// who studies in Portuguese (an email language) once got an empty message;
// any language without its own wording now reads English.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {register} from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function load(url, ctx, next) {
  return next(url, url.endsWith('.json') ? {...ctx, importAttributes: {...ctx.importAttributes, type: 'json'}} : ctx);
}`));
const {paperEmail, facultyPaperEmail} = await import('../worker/assignments.js');

test('every site language gets a ministry-assignment email with a subject and text', () => {
  for (const lang of ['en', 'es', 'fr', 'sw', 'pt', 'ta', 'ht', undefined]) {
    for (const m of [paperEmail({name: 'Synthetic', passed: false, total: 60, pass: 70, link: 'L', lang}),
                     facultyPaperEmail({name: 'Synthetic', note: 'Note', link: 'L', lang})]) {
      assert.ok(m && m.subject && m.text, String(lang));
      assert.doesNotMatch(m.text, /undefined/);
    }
  }
  assert.match(paperEmail({name: 'S', passed: true, total: 90, pass: 70, link: 'L', lang: 'pt'}).text, /^Dear S/);
});

test('the confirmation invite has a subject and text in every site language', async () => {
  const {inviteEmail} = await import('../worker/confirm-invite.js');
  for (const lang of ['en', 'es', 'fr', 'sw', 'pt', 'ta', 'ht', undefined]) {
    const m = inviteEmail({name: 'Synthetic', lang}, {link: 'https://example.test/x', stopUrl: 'https://example.test/stop', site: 'https://example.test'});
    assert.ok(m.subject && m.text && !/undefined/.test(m.text), String(lang));
  }
});
