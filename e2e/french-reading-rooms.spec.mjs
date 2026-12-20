/* A French student opens the reading room of every denominational elective
 * and reads all five digests in French (#188, sprint #631 item 5).
 *
 * The French digests are not in the room's source HTML (src/body/rooms has
 * only English and Spanish); the build inserts them from
 * src/data/french-readings. test/elective-french-room-parity.test.mjs checks
 * that store against the source. This checks what the student actually sees
 * on the built page: five digests that open in place, each a full French text
 * (not English, not a stub), no English left showing unless the student asks
 * for it, and a link to the French readings test that opens in French.
 *
 * Pentecostal first: those four rooms were the ones a December check could
 * not open (#188).
 */
import { test, expect } from './fixtures.mjs';

const FAMILIES = ['PC', 'Bap', 'Wes', 'Ref', 'Ang'];
const ROOMS = FAMILIES.flatMap((f) => [1, 2, 3, 4, 5].map((n) => `CTSElec${f}${n}`));

// A few very common words in each language. A French text uses far more of
// the French ones; an English text left untranslated flips the balance.
const EN = new Set('the and of to is that with for this was are which his their from not by have who but they were be he it as on at'.split(' '));
const FR = new Set('le la les de des et est que qui une un dans pour pas sur par au aux du il elle ce cette sont ont avec ne se'.split(' '));
function words(text) {
  const w = text.toLowerCase().match(/[a-zàâçéèêëîïôûùüÿœ']+/g) || [];
  let en = 0, fr = 0;
  for (const x of w) { if (EN.has(x)) en++; if (FR.has(x)) fr++; }
  return { count: w.length, en, fr };
}
// A digest is about 2,000 words; well under that means a stub or a fragment.
const MIN_DIGEST_WORDS = 1200;

/* English text a student can see on the page. The source text sits beside
 * each French passage (lang="en"), hidden until "Afficher l'anglais". */
const visibleEnglish = (page) => page.evaluate(() => [...document.querySelectorAll('[lang="en"]')]
  .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'
    && (el.innerText || '').trim().length > 40)
  .map((el) => el.innerText.trim().slice(0, 80)));

for (const room of ROOMS) {
  test(`French reading room ${room}: five full French digests and a French test`, async ({ device }) => {
    const { page } = await device('French reader');
    await page.goto(`/fr/${room}Readings.html`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');

    const digests = page.locator('details.digest-inline');
    await expect(digests).toHaveCount(5);
    for (let i = 0; i < 5; i++) {
      const d = digests.nth(i);
      await d.locator('summary').click();
      await expect(d).toHaveAttribute('open', '');
      const w = words(await d.locator('.dg-scroll').innerText());
      expect(w.count, `${room} digest ${i + 1}: visible words`).toBeGreaterThan(MIN_DIGEST_WORDS);
      expect(w.en, `${room} digest ${i + 1} reads as English (en ${w.en}, fr ${w.fr})`).toBeLessThan(w.fr * 0.25);
    }
    expect(await visibleEnglish(page), `${room}: English showing in French mode`).toEqual([]);

    const test = page.locator(`a[href$="/fr/${room}ReadingsTest.html"]`).first();
    await expect(test).toBeAttached();
    await page.goto(await test.getAttribute('href'));
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    const t = words(await page.locator('body').innerText());
    expect(t.en, `${room} readings test reads as English (en ${t.en}, fr ${t.fr})`).toBeLessThan(t.fr * 0.25);
  });
}
