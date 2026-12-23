/* Course certificates in Portuguese, Swahili, Tamil and Haitian Creole
 * (tools/certificate-languages.mjs): no English unit names, citation or verse,
 * every unit named as its lesson names it, and nothing that identifies a
 * certificate changed. Builds the certificate pages alone, in a temporary
 * folder; needs no site build. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { parse } from 'node-html-parser';
import { DICTIONARY_LANGUAGES } from '../src/lib/languages.mjs';
import { localizeMarkup } from '../src/lib/language-content.ts';
import { applyDictionary } from '../tools/language-dictionary.mjs';
import { certificateCourse, certificateText, scriptUnitNames, unitNames } from '../tools/certificate-languages.mjs';

const plain = (s) => parse(String(s)).text.replace(/\s+/g, ' ').trim();
const files = fs.readdirSync('public').filter((f) => certificateCourse(f)).sort();
const source = new Map(files.map((f) => [f, fs.readFileSync(`public/${f}`, 'utf8')]));
const build = (file, lang) => {
  const root = parse(localizeMarkup(source.get(file), lang, 'en'), { comment: true, parseNoneClosedTags: true });
  const done = certificateText(root, file, lang);
  applyDictionary(root, lang, file);
  return { root, done };
};
const live = (root) => {
  const window = {};
  vm.runInNewContext(root.querySelectorAll('script').find((s) => s.innerHTML.includes('CTS_CERT_WORDS=')).innerHTML, { window });
  return window.CTS_CERT_WORDS;
};

test('every translated course has its certificate checked', () => {
  const courses = new Set(files.map(certificateCourse));
  assert.ok(courses.size >= 69, `only ${courses.size} courses`);
});

for (const lang of DICTIONARY_LANGUAGES) test(`${lang}: course certificates carry no English`, () => {
  const problems = [];
  for (const file of files) {
    const course = certificateCourse(file), names = unitNames(course, lang), english = unitNames(course, 'en');
    const { root, done } = build(file, lang);
    if (!done) problems.push(`${file}: not translated`);
    for (const node of root.querySelectorAll('[data-cts-fallback]'))
      if (!node.closest('[data-cts-legacy-control]') && /[A-Za-z]{3}/.test(node.text)) problems.push(`${file}: English left: ${plain(node.innerHTML).slice(0, 90)}`);
    // The printed list, line by line.
    for (const list of root.querySelectorAll('.curriculum ol, ol')) {
      const items = list.querySelectorAll('li');
      if (items.length < 5) continue;
      items.forEach((li, i) => { if (!plain(li.innerHTML).endsWith(plain(names[i + 1] || '\0'))) problems.push(`${file}: line ${i + 1} is not the lesson's name: ${li.text.slice(0, 80)}`); });
    }
    // The names the page's script writes.
    const words = live(root);
    for (const [n, en] of Object.entries(scriptUnitNames(source.get(file)))) {
      if (!english[n]) continue; // a name for a unit the course does not have; the page never shows it
      if (!names[n]) problems.push(`${file}: no ${lang} name for unit ${n}`);
      else if (words.t(en) !== names[n]) problems.push(`${file}: unit ${n} is written as "${words.t(en)}", the lesson says "${names[n]}"`);
      else if (/\b(?:the|of|and|with)\b/i.test(en) && names[n] === english[n]) problems.push(`${file}: unit ${n} is English: ${en}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('a list of units added in English would be caught', () => {
  const file = 'CTSActsCertificate.html';
  const { root } = build(file, 'pt');
  assert.match(root.querySelector('.curriculum').text, /De Jerusalém/);
  assert.doesNotMatch(root.querySelector('.curriculum').text, /From Jerusalem/);
  const untouched = parse(localizeMarkup(source.get(file), 'pt', 'en'), { comment: true });
  assert.match(untouched.querySelector('.curriculum').text, /From Jerusalem/);
  assert.ok(untouched.querySelector('.curriculum [data-cts-fallback]'));
});

test('what identifies a certificate is unchanged', () => {
  // The English page and the translated one, less the added words: the same
  // scripts (number, date, progress keys), title, ids of the fields they fill.
  const FIELDS = /^(?:cert-?id|cert-?name|student-?name|completion-?date|cert-?date|certMeta|c-name|c-date)/i;
  for (const file of files) for (const lang of DICTIONARY_LANGUAGES) {
    const plainPage = parse(source.get(file), { comment: true, parseNoneClosedTags: true }), { root } = build(file, lang);
    const scripts = (r) => r.querySelectorAll('script').map((s) => s.getAttribute('src') || s.innerHTML).filter((s) => !s.includes('CTS_CERT_WORDS='));
    assert.deepEqual(scripts(root), scripts(plainPage), `${file} ${lang}`);
    const { root: again } = { root: parse(localizeMarkup(source.get(file), lang, 'en'), { comment: true, parseNoneClosedTags: true }) };
    applyDictionary(again, lang, file);
    assert.equal(root.querySelector('title').text, again.querySelector('title').text, `${file} ${lang}: title`);
    const ids = (r) => [...new Set(r.querySelectorAll('[id]').map((e) => e.id).filter((id) => FIELDS.test(id)))].sort();
    assert.deepEqual(ids(root), ids(again), `${file} ${lang}: fields`);
  }
});

test('the wording files match each other, and claim no accreditation', () => {
  const data = Object.fromEntries(DICTIONARY_LANGUAGES.map((l) => [l, JSON.parse(fs.readFileSync(`src/data/interface/certificates/${l}.json`, 'utf8'))]));
  const keys = Object.keys(data.pt.text);
  const slots = (s) => [...new Set(s.match(/\{\d\}/g) || [])].sort().join();
  for (const lang of DICTIONARY_LANGUAGES) {
    assert.equal(data[lang]['@status'], 'machine');
    assert.equal(data[lang]['@date'].months.length, 12);
    assert.deepEqual(Object.keys(data[lang].text), keys, lang);
    for (const k of keys) {
      assert.equal(slots(data[lang].text[k]), slots(k), `${lang}: ${k}`);
      assert.doesNotMatch(data[lang].text[k], /credencia|acredita|idhinish|ithibati|அங்கீகாரம்|akredit/i, `${lang}: ${k}`);
    }
  }
  assert.equal(certificateCourse('CTSMDivCertificate.html'), null);
  assert.equal(certificateCourse('CTSST2CCertificate.html'), null);
});
