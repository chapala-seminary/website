import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { makeReview } from '../tools/exam-review.mjs';

const fp = (value) => createHash('sha256').update(value).digest('hex').slice(0, 16);

const SLUG = 'elecfixturereadings';
const PAGE = 'CTSElecFixtureReadings';
const REVISION = 'fixture-20261219';
const LANGS = ['en', 'es', 'fr', 'ht'];

const MAIN_PASSAGES = {
  en: 'Reformed teaching affirms that saving faith rests wholly upon the unmerited covenant mercy promised in Christ Jesus our Lord.',
  es: 'La enseñanza reformada afirma que la fe salvadora descansa por completo en la misericordia del pacto prometida en Cristo Jesús.',
  fr: 'La doctrine réformée affirme que la foi salvatrice repose entièrement sur la miséricorde de cette alliance promise en Jésus-Christ.',
  ht: 'Ansèyman refòme a afime ke lafwa ki sove a chita nèt sou mizèrikòd alyans Bondye te pwomèt nan Jezikri Seyè nou an pou toujou.',
};

const EXTRA_PASSAGES = {
  en: 'Throughout the historical confessions gathered in this reading room, pastors and teachers urged congregations to examine every human tradition by the plain testimony of Holy Scripture, cultivating humility, prayerful diligence, mutual charity, and steadfast hope amid trials.',
  es: 'A lo largo de las confesiones históricas reunidas en esta sala de lectura, los pastores exhortaron a las congregaciones a examinar toda tradición humana mediante el testimonio claro de las Sagradas Escrituras, cultivando humildad, oración constante y esperanza firme.',
  fr: 'Tout au long des confessions historiques réunies dans cette salle de lecture, les pasteurs ont exhorté les Églises à examiner chaque tradition humaine à la lumière du témoignage clair des Saintes Écritures, en cultivant humilité, prière fervente et espérance fidèle.',
  ht: 'Nan tout konfesyon istorik ki sanble nan sal lekti sa a, pastè ak anseyan yo te ankouraje legliz yo pou yo egzamine chak tradisyon lèzòm dapre temwayaj klè Ekriti Sent yo, pandan y ap kiltive imilite, lapriyè pèseveran, charite frè ak sè, ak esperans solid nan mitan eprèv.',
};

const STANDALONE_PASSAGES = {
  en: 'Wesleyan theology likewise emphasizes that true holiness bears visible fruit through neighborly love, patient service, disciplined worship, and continual gratitude for justifying grace in every season of Christian discipleship.',
  es: 'La teología wesleyana destaca asimismo que la verdadera santidad produce fruto visible mediante el amor al prójimo, el servicio paciente, la adoración fiel y la gratitud continua por la gracia justificadora en toda etapa.',
  fr: 'La théologie wesleyenne souligne également que la sainteté véritable porte un fruit visible par l’amour du prochain, le service patient, le culte fidèle et une gratitude constante pour la grâce justificatrice en toute saison.',
  ht: 'Teyoloji wesleyen an souliye tou ke vrè sentete a pote fwi vizib nan renmen pwochen an, sèvis ak pasyans, adorasyon fidèl, ak rekonesans kontinyèl pou lagras ki jistifye kwayan yo nan chak sezon lavi disip Kris la.',
};

function renderRoomHtml(lang, r1Paragraphs) {
  const r1Body = r1Paragraphs.map((p) => `<p>${p}</p>`).join('\n');
  return `<!doctype html><html lang="${lang}"><body><main>
<article data-id="1"><h2>Reading 1</h2>\n${r1Body}\n</article>
<article data-id="2"><h2>Reading 2</h2>\n<p>${STANDALONE_PASSAGES[lang]}</p>\n</article>
</main></body></html>`;
}

function withFixture(fn) {
  const prevCwd = process.cwd();
  const prevKeys = process.env.ASSESSMENT_KEYS;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cts-exam-review-refresh-'));
  try {
    const site = path.join(tmp, 'site');
    const keys = path.join(tmp, 'assessment-keys');
    const dist = path.join(site, 'dist');
    fs.mkdirSync(path.join(site, 'src/content/textbooks'), { recursive: true });
    fs.mkdirSync(path.join(site, 'src/content/readings'), { recursive: true });
    fs.mkdirSync(path.join(site, 'src/data'), { recursive: true });
    const releaseDir = path.join(keys, 'reading-releases', REVISION);
    fs.mkdirSync(path.join(releaseDir, 'readings'), { recursive: true });

    const prompt1 = {
      en: 'Reformed teaching affirms that saving faith rests upon ____ mercy.',
      es: 'La enseñanza reformada afirma que la fe salvadora descansa en la misericordia del ____.',
      fr: 'La doctrine réformée affirme que la foi salvatrice repose sur la miséricorde de cette ____.',
      ht: 'Ansèyman refòme a afime ke lafwa ki sove a chita sou mizèrikòd ____ Bondye te pwomèt.',
    };
    const answer1 = {
      en: 'covenant',
      es: 'pacto',
      fr: 'alliance',
      ht: 'alyans',
    };
    const prompt2 = {
      en: 'Wesleyan theology emphasizes that true ____ bears visible fruit through neighborly love.',
      es: 'La teología wesleyana destaca que la verdadera ____ produce fruto visible.',
      fr: 'La théologie wesleyenne souligne que la ____ véritable porte un fruit visible.',
      ht: 'Teyoloji wesleyen an souliye ke vrè ____ a pote fwi vizib nan renmen pwochen an.',
    };
    const answer2 = {
      en: 'holiness',
      es: 'santidad',
      fr: 'sainteté',
      ht: 'sentete',
    };

    fs.writeFileSync(
      path.join(site, 'src/content/readings', `${SLUG}.json`),
      JSON.stringify({
        slug: SLUG,
        page: PAGE,
        course: 'CTSElecRef3',
        kind: 'reading',
        keys: 'private',
        keyRevision: REVISION,
        title: { en: 'Fixture Readings' },
        test: {
          revision: REVISION,
          draw: 2,
          pass: 2,
          questions: [
            { reading: 1, prompt: prompt1 },
            { reading: 2, prompt: prompt2 },
          ],
        },
      }),
    );

    fs.writeFileSync(
      path.join(releaseDir, 'manifest.json'),
      JSON.stringify({
        revision: REVISION,
        reviewLanguages: LANGS,
        previousRevisions: [],
      }),
    );

    fs.writeFileSync(
      path.join(releaseDir, 'readings', `${SLUG}.json`),
      JSON.stringify({
        slug: SLUG,
        keyRevision: REVISION,
        test: {
          questions: [
            { reading: 1, prompt: prompt1, answer: answer1 },
            { reading: 2, prompt: prompt2, answer: answer2 },
          ],
        },
      }),
    );

    const writeRoom = (lang, paragraphs) => {
      const dir = lang === 'en' ? dist : path.join(dist, lang);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${PAGE}.html`), renderRoomHtml(lang, paragraphs));
      const testPath = path.join(dir, `${PAGE}Test.html`);
      if (!fs.existsSync(testPath)) {
        fs.writeFileSync(testPath, `<!doctype html><html lang="${lang}"><body></body></html>`);
      }
    };

    for (const lang of LANGS) {
      assert.ok(MAIN_PASSAGES[lang].length >= 35 && MAIN_PASSAGES[lang].length < 160);
      assert.ok(EXTRA_PASSAGES[lang].length > 240);
      assert.ok(STANDALONE_PASSAGES[lang].length >= 160);
      writeRoom(lang, [MAIN_PASSAGES[lang], EXTRA_PASSAGES[lang]]);
    }

    process.env.ASSESSMENT_KEYS = keys;
    process.chdir(site);

    const initial = makeReview(dist, { write: true, refresh: true });
    assert.equal(initial.repinned.length, LANGS.length * 2);

    const refsFile = path.join(keys, 'exam-review-references.json');
    const readRefs = () => JSON.parse(fs.readFileSync(refsFile, 'utf8'));
    const readReview = (lang) =>
      JSON.parse(fs.readFileSync(path.join(dist, 'assets/exam-review', `${SLUG}@${REVISION}.${lang}.json`), 'utf8'));

    assert.equal(readRefs()[`${SLUG}@${REVISION}/ht/1`].extra, fp(EXTRA_PASSAGES.ht));
    assert.equal('extra' in readRefs()[`${SLUG}@${REVISION}/ht/2`], false);

    return fn({ dist, writeRoom, readRefs, readReview });
  } finally {
    process.chdir(prevCwd);
    if (prevKeys === undefined) delete process.env.ASSESSMENT_KEYS;
    else process.env.ASSESSMENT_KEYS = prevKeys;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

test('refresh missing re-pins a review whose pinned extra passage was removed and clears stale extra', () => {
  withFixture(({ dist, writeRoom, readRefs, readReview }) => {
    writeRoom('ht', [MAIN_PASSAGES.ht]);

    const result = makeReview(dist, { write: true, refresh: 'missing' });
    const key = `${SLUG}@${REVISION}/ht/1`;
    assert.deepEqual(result.repinned, [key]);

    const refs = readRefs();
    assert.equal(refs[key].paragraph, fp(MAIN_PASSAGES.ht));
    assert.equal('extra' in refs[key], false);
    assert.equal(refs[`${SLUG}@${REVISION}/en/1`].extra, fp(EXTRA_PASSAGES.en));
    assert.deepEqual(readReview('ht').questions[0].paragraphs, [MAIN_PASSAGES.ht]);

    const verify = makeReview(dist, { write: false, refresh: false });
    assert.deepEqual(verify.repinned, []);
  });
});

test('refresh missing re-pins a review whose pinned extra passage text changed to the new extra passage', () => {
  withFixture(({ dist, writeRoom, readRefs, readReview }) => {
    const revisedExtra =
      'Nan edisyon revize sal lekti sa a, anseyan legliz yo montre kijan chak konfesyon lafwa dwe soumèt anba pawòl klè Ekriti Sent yo, pou fòme disip ki mache nan imilite, lapriyè sensè, renmen frè ak sè, ak fidelite chak jou devan Bondye nan tout sikonstans lavi a.';
    assert.ok(revisedExtra.length > 240);
    writeRoom('ht', [MAIN_PASSAGES.ht, revisedExtra]);

    const result = makeReview(dist, { write: true, refresh: 'missing' });
    const key = `${SLUG}@${REVISION}/ht/1`;
    assert.deepEqual(result.repinned, [key]);

    const refs = readRefs();
    assert.equal(refs[key].paragraph, fp(MAIN_PASSAGES.ht));
    assert.equal(refs[key].extra, fp(revisedExtra));
    assert.deepEqual(readReview('ht').questions[0].paragraphs, [MAIN_PASSAGES.ht, revisedExtra]);

    const verify = makeReview(dist, { write: false, refresh: false });
    assert.deepEqual(verify.repinned, []);
  });
});

test('refresh missing still re-pins a review whose main passage is missing', () => {
  withFixture(({ dist, writeRoom, readRefs, readReview }) => {
    const revisedMain =
      'Reformed confessional teaching declares that saving faith rests entirely upon the covenant grace revealed in Christ our Mediator.';
    assert.ok(revisedMain.length >= 35 && revisedMain.length < 160);
    writeRoom('en', [revisedMain, EXTRA_PASSAGES.en]);

    const result = makeReview(dist, { write: true, refresh: 'missing' });
    const key = `${SLUG}@${REVISION}/en/1`;
    assert.deepEqual(result.repinned, [key]);

    const refs = readRefs();
    assert.equal(refs[key].paragraph, fp(revisedMain));
    assert.equal(refs[key].extra, fp(EXTRA_PASSAGES.en));
    assert.deepEqual(readReview('en').questions[0].paragraphs, [revisedMain, EXTRA_PASSAGES.en]);

    const verify = makeReview(dist, { write: false, refresh: false });
    assert.deepEqual(verify.repinned, []);
  });
});

test('refresh false throws Review context changed when a pinned extra passage is missing', () => {
  withFixture(({ dist, writeRoom }) => {
    writeRoom('ht', [MAIN_PASSAGES.ht]);

    assert.throws(
      () => makeReview(dist, { write: false, refresh: false }),
      { name: 'Error', message: `Review context changed: ${SLUG}@${REVISION}/ht/1` },
    );
  });
});

test('refresh false throws Review context changed when a pinned extra passage fingerprint does not match', () => {
  withFixture(({ dist, writeRoom }) => {
    const alteredExtra = `${EXTRA_PASSAGES.ht} Yon lòt fraz te ajoute nan fen paragraf kontèks sa a.`;
    writeRoom('ht', [MAIN_PASSAGES.ht, alteredExtra]);

    assert.throws(
      () => makeReview(dist, { write: false, refresh: false }),
      { name: 'Error', message: `Review context changed: ${SLUG}@${REVISION}/ht/1` },
    );
  });
});

test('refresh false still throws when a pinned main passage is missing or a pin is absent', () => {
  withFixture(({ dist, writeRoom, readRefs }) => {
    const revisedMain =
      'Reformed confessional teaching declares that saving faith rests entirely upon the covenant grace revealed in Christ our Mediator.';
    writeRoom('en', [revisedMain, EXTRA_PASSAGES.en]);

    assert.throws(
      () => makeReview(dist, { write: false, refresh: false }),
      { name: 'Error', message: `${SLUG}/en/Q1: no assigned teaching passage` },
    );

    writeRoom('en', [MAIN_PASSAGES.en, EXTRA_PASSAGES.en]);
    const withoutPin = Object.fromEntries(
      Object.entries(readRefs()).filter(([key]) => key !== `${SLUG}@${REVISION}/en/1`),
    );
    fs.writeFileSync(
      path.join(process.env.ASSESSMENT_KEYS, 'exam-review-references.json'),
      `${JSON.stringify(withoutPin, null, 1)}\n`,
    );

    assert.throws(
      () => makeReview(dist, { write: false, refresh: false }),
      { name: 'Error', message: `Review reference needs editorial refresh: ${SLUG}@${REVISION}/en/1` },
    );
  });
});
