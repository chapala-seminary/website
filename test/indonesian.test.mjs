/* Indonesian (docs/indonesian.md): a starting language, at the Certificate
 * level. What it has is complete: every lesson passage and every question of
 * its courses, the interface words the other dictionary languages have, and the
 * notice that says the text is a draft and credits the Bible it quotes. What it
 * does not have is stated: an untranslated course is not half translated.
 *   node --test test/indonesian.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fillCodes } from '../worker/grading/text.js';
import { emailLanguage, verificationEmail } from '../worker/email.js';

const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const courses = fs.readdirSync('src/content/lessons').filter((c) => fs.readdirSync(`src/content/lessons/${c}`).some((f) => f.endsWith('.json')));
const units = (c) => fs.readdirSync(`src/content/lessons/${c}`).filter((f) => f.endsWith('.json'));
const has = courses.filter((c) => json(`src/content/lessons/${c}/${units(c)[0]}`).langs.includes('id'));
const FOUNDATION = ['CTS', 'CTSNT', 'CTSST', 'CTSEvangelism', 'CTSPM', 'CTSCH'];

test('the foundation courses are there; Islam waits for a native reader', () => {
  for (const c of FOUNDATION) assert.ok(has.includes(c), c);
  assert.equal(fs.readdirSync('src/data/static-exams/id/wisespeak').length, 10);
  assert.ok(!has.includes('CTSIslam'));
  assert.ok(has.length >= 42, `${has.length} courses`);
});

test('a translated course is translated whole, lessons and questions', () => {
  const missing = [];
  for (const c of has) for (const f of units(c)) {
    for (const b of json(`src/content/lessons/${c}/${f}`).blocks) if (b.text.en?.trim() && !b.text.id?.trim()) missing.push(`${c}/${f} ${b.id}`);
    const u = json(`src/content/units-public/${c}/${f}`);
    for (const s of ['mc', 'fill', 'sa']) (u[s] || []).forEach((q, i) => {
      if (!(q.stem || q.prompt).id?.trim()) missing.push(`${c}/${f} ${s} ${i + 1}`);
      if (q.options && q.options.id?.length !== q.options.en.length) missing.push(`${c}/${f} ${s} ${i + 1} options`);
      if (s === 'fill' && q.prompt.id?.split('____').length !== 2) missing.push(`${c}/${f} fill ${i + 1} blank`);
    });
  }
  assert.deepEqual(missing.slice(0, 20), []);
});

test('the interface has every word the Creole one has, and the notice credits the Bible', () => {
  const id = json('src/data/interface/id.json'), ht = json('src/data/interface/ht.json'), missing = [];
  for (const [k, v] of Object.entries(ht)) {
    if (k === '@about') continue;
    if (v && typeof v === 'object') { for (const x of Object.keys(v)) if (!id[k]?.[x]?.trim()) missing.push(`${k}: ${x}`); } else if (!id[k]?.trim()) missing.push(k);
  }
  assert.deepEqual(missing, []);
  for (const n of ['draft', 'draftPage', 'draftAnswers', 'partlyTranslated']) assert.match(id['@notice'][n], /Terjemahan Baru © Lembaga Alkitab Indonesia, 1974/, n);
  assert.match(id['@notice'].draftPage, /tingkat magister belum tersedia/);
});

test('answers and emails are taken in Indonesian', () => {
  assert.deepEqual(fillCodes('id'), ['id', 'en']);
  assert.deepEqual(fillCodes('ht'), ['ht', 'en']);
  assert.equal(emailLanguage('id'), 'id');
  assert.match(verificationEmail('123456', '', 'id').subject, /Kode verifikasi/);
});
