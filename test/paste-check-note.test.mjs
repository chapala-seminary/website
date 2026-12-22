/* The reminder above the short answers (#631): students sometimes paste one
 * answer twice and every later answer slides down a box. The line is in all
 * seven interface languages and both live engines show it.
 *
 *   node --test test/paste-check-note.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const window = {};
vm.runInContext(fs.readFileSync('public/assets/js/cts-grading.js', 'utf8'), vm.createContext({
  window, document: { readyState: 'complete', addEventListener() {}, documentElement: { lang: 'en' } },
  setTimeout, clearTimeout, Date, Math, JSON, Promise, String, Number, isFinite, console
}));
const S = window.CTSGrading.S;

test('the reminder is in all seven languages', () => {
  for (const lang of ['en', 'es', 'fr', 'pt', 'sw', 'ta', 'ht']) {
    assert.ok(S.pasteCheck[lang] && S.pasteCheck[lang].trim(), lang);
  }
  assert.equal(S.pasteCheck.en, 'Before you submit, check that each answer is under its own question, especially if you pasted it in.');
  assert.equal(S.pasteCheck.es, 'Antes de enviar, verifique que cada respuesta esté debajo de su propia pregunta, sobre todo si la pegó.');
});

test('unit exams and single-page courses show it above the short answers', () => {
  const engine = fs.readFileSync('public/assets/js/cts-engine.js', 'utf8');
  const single = fs.readFileSync('public/assets/js/cts-single-live.js', 'utf8');
  assert.equal((engine.match(/bi\(G\.S\.pasteCheck\)/g) || []).length, 1);
  assert.equal((single.match(/bi\(G\.S\.pasteCheck\)/g) || []).length, 2);
  for (const src of [engine, single]) {
    const at = src.indexOf('G.S.pasteCheck');
    assert.ok(src.lastIndexOf('G.S.aiNote', at) > -1 && at - src.lastIndexOf('G.S.aiNote', at) < 300, 'next to the AI note');
  }
});
