// Haitian Creole (ht) student emails: every message exists, is in Creole, and
// links into /ht/ pages (docs/creole.md).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {register} from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function load(url, ctx, next) {
  return next(url, url.endsWith('.json') ? {...ctx, importAttributes: {...ctx.importAttributes, type: 'json'}} : ctx);
}`));
const {verificationEmail, codeEmail, certificateEmail, languageLink, emailLanguage} = await import('../worker/email.js');
const {note, welcomeNote} = await import('../worker/outreach.js');
const {appealEmail} = await import('../worker/grading/appeal-email.js');
const {gradedEmail} = await import('../worker/grading/queue.js');
const {paperEmail, facultyPaperEmail} = await import('../worker/assignments.js');
const {inviteEmail} = await import('../worker/confirm-invite.js');
const site = 'https://example.test';

test('Creole messages are complete and link to Creole pages', () => {
  assert.equal(emailLanguage('ht'), 'ht');
  assert.equal(languageLink(site, 'index.html#catalog', 'ht'), site + '/ht/index.html?cts_lang=ht#catalog');
  const stop = {site, stopUrl: site + '/stop-notes/SYNTHETIC'};
  const messages = [
    verificationEmail('123456', site + '/ht/cts-confirm-email.html#t', 'ht'),
    codeEmail({students: [{name: 'Synthetic', id: 'SYNTHETIC'}], origin: site, lang: 'ht'}),
    certificateEmail({name: 'Synthetic', award: 'Old Testament Survey', code: '0123456789', page: 'CTSOTSCertificate.html', origin: site, lang: 'ht'}),
    welcomeNote({name: 'Synthetic', lang: 'ht'}, stop),
    note('quiet', {name: 'Synthetic', lang: 'ht', last_unit: 'ots 1'}, stop),
    note('not_started', {name: 'Synthetic', lang: 'ht'}, stop),
    appealEmail({name: 'Synthetic', lang: 'ht', site, upheld: false, passed: true, courseDone: true, feedback: 'Kòmantè'}),
    gradedEmail('Synthetic', 'failed', 'ht', site),
    paperEmail({name: 'Synthetic', passed: true, total: 90, pass: 70, link: 'L', lang: 'ht'}),
    facultyPaperEmail({name: 'Synthetic', note: 'N', link: 'L', lang: 'ht'}),
    inviteEmail({name: 'Synthetic', lang: 'ht'}, {link: site + '/x', stopUrl: site + '/stop', site}),
  ];
  for (const m of messages) {
    assert.ok(m && m.subject && m.text);
    assert.match(m.text, /Seminè Teyolojik Chapala|Bonjou|kòd/);
    assert.doesNotMatch(m.text, /undefined|Dear |Bonjour|Estimado|Olá/);
  }
  assert.match(messages[1].text, /\/ht\/cts-backup.html\?cts_lang=ht/);
  assert.match(messages[3].text, /\/ht\/CTSNTUnit1.html\?cts_lang=ht/);
  assert.match(messages[6].text, /ou fini kou a/);
  assert.match(messages[7].text, /\/ht\/index.html\?cts_lang=ht/);
});
