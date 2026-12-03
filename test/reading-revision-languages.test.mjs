// A pinned reading revision may gain a language in the private keys before the
// public page (or the reverse) without breaking the build, while any change to
// the English prompt, the order, or a shared language still fails closed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readingQuestions } from '../tools/grading-keys-lib.mjs';

const slug = 'langfixturereadings', revision = 'lang-fixture-1';
const q = (prompt, extra = {}) => ({ prompt, reading: 1, ...extra });
function setup(privateQs) {
  const keys = fs.mkdtempSync(path.join(os.tmpdir(), 'cts-rev-lang-'));
  const dir = path.join(keys, 'reading-releases', revision, 'readings');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${slug}.json`), JSON.stringify({ slug, test: { questions: privateQs } }));
  return keys;
}
const pub = qs => ({ slug, keyRevision: revision, private: true, test: { questions: qs } });
const withKey = p => q(p, { answer: { en: 'Word' }, accept: { en: ['word'] } });

test('a language only in the private keys is accepted and shown', () => {
  const keys = setup([withKey({ en: 'A ____ here', sw: 'Neno ____', ta: 'சொல் ____' })]);
  try {
    const { questions } = readingQuestions('.', pub([q({ en: 'A ____ here', sw: 'Neno ____' })]), () => {}, keys);
    assert.deepEqual(questions[0].prompt, { en: 'A ____ here', sw: 'Neno ____', ta: 'சொல் ____' });
    assert.equal(questions[0].answer.en, 'Word');
  } finally { fs.rmSync(keys, { recursive: true, force: true }); }
});

test('a language only on the public page is accepted and kept', () => {
  const keys = setup([withKey({ en: 'A ____ here' })]);
  try {
    const { questions } = readingQuestions('.', pub([q({ en: 'A ____ here', ta: 'சொல் ____' })]), () => {}, keys);
    assert.deepEqual(questions[0].prompt, { en: 'A ____ here', ta: 'சொல் ____' });
  } finally { fs.rmSync(keys, { recursive: true, force: true }); }
});

test('a changed English prompt or a changed shared language still fails closed', () => {
  for (const [priv, publ] of [
    [{ en: 'Other ____' }, { en: 'A ____ here' }],
    [{ en: 'A ____ here', sw: 'Neno ____' }, { en: 'A ____ here', sw: 'Tofauti ____' }],
    [{ sw: 'Neno ____' }, { en: 'A ____ here', sw: 'Neno ____' }],
  ]) {
    const keys = setup([withKey(priv)]);
    try { assert.throws(() => readingQuestions('.', pub([q(publ)]), () => {}, keys), /does not match public prompts/); }
    finally { fs.rmSync(keys, { recursive: true, force: true }); }
  }
});
