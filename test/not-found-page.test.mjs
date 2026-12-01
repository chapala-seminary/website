// The page a student gets for an address that is not there (CTS-1).
//
// Students arrive from old course links and printed handouts in six
// languages. The page has to put the reader's own language first, keep all
// six on the page, and never save a language choice or send the reader
// anywhere. These checks read the built page and then open it in a real
// browser at the kind of address a student would have typed.
//
//   npm run build && node --test test/not-found-page.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test, before, after } from 'node:test';
import { parse } from 'node-html-parser';
import { chromium } from 'playwright';

const DIST = process.env.DIST || 'dist';
const ORIGIN = 'https://chapalaseminary.org';
const LANGS = ['en', 'es', 'fr', 'sw', 'pt', 'ta'];
const HEADING = {
  en: 'This page is not here',
  es: 'Esta página no está aquí',
  fr: 'Cette page n’est pas ici',
  sw: 'Ukurasa huu haupo hapa',
  pt: 'Esta página não está aqui',
  ta: 'இந்தப் பக்கம் இங்கே இல்லை',
};
const home = (l) => (l === 'en' ? '/index.html' : `/${l}/index.html`);

const file = path.join(DIST, '404.html');
const html = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
const root = parse(html, { comment: true });

/* ---- the page as built: what a reader without JavaScript gets ------------ */

test('the page comes from src/pages/404.astro, and public/404.html is gone', () => {
  assert.ok(fs.existsSync('src/pages/404.astro'), 'src/pages/404.astro exists');
  assert.ok(!fs.existsSync('public/404.html'), 'public/404.html is deleted');
  assert.ok(html, 'dist/404.html is built');
});

test('it uses cts.css and the masthead and footer of the reading rooms', () => {
  assert.ok(root.querySelector('link[rel="stylesheet"][href^="/assets/css/cts.css"]'), 'cts.css is linked');
  assert.ok(root.querySelector('header.cts-masthead > .wrap > .eyebrow'), 'masthead eyebrow');
  assert.ok(root.querySelector('header.cts-masthead > .wrap > h1'), 'masthead heading');
  assert.ok(root.querySelector('footer.cts-foot > .wrap'), 'footer');
  assert.ok(root.querySelector('a.btn.skip[href="#content"]'), 'skip link');
  assert.ok(root.querySelector('main#content.wrap'), 'main');
  assert.ok(!root.querySelector('.cts-nav, .cts-seg'), 'no nav bar or language switch: both would save cts_lang');
});

test('it keeps noindex,follow and the canonical /404.html, with no language alternates', () => {
  assert.equal(root.querySelector('meta[name="robots"]')?.getAttribute('content'), 'noindex,follow');
  const canonical = root.querySelectorAll('link[rel="canonical"]');
  assert.equal(canonical.length, 1);
  assert.equal(canonical[0].getAttribute('href'), `${ORIGIN}/404.html`);
  assert.equal(root.querySelectorAll('link[rel="alternate"]').length, 0);
});

test('the build makes no per-language copy of the page', () => {
  for (const l of LANGS.slice(1))
    assert.ok(!fs.existsSync(path.join(DIST, l, '404.html')), `no ${l}/404.html`);
  // The language pages themselves are still made.
  assert.ok(fs.existsSync(path.join(DIST, 'es', 'index.html')), 'es/index.html is still built');
});

test('nothing on the page saves a language or sends the reader elsewhere', () => {
  assert.ok(!/cts-lang\.js/.test(html), 'cts-lang.js is not loaded: it saves cts_lang and redirects');
  assert.ok(!root.querySelector('.cts-language-controls'), 'no language controls');
  assert.ok(!root.querySelector('meta[http-equiv="refresh"]'), 'no refresh');
  const scripts = root.querySelectorAll('script').map((s) => (s.getAttribute('src') || '') + s.innerHTML).join('\n');
  assert.ok(!/setItem|removeItem|location\.(?:replace|assign|href\s*=)|sendBeacon|fetch\(|XMLHttpRequest/.test(scripts),
    'the scripts write nothing, go nowhere and report nothing');
  assert.ok(!root.querySelector('img, picture, svg, input, form, iframe'), 'no images, search box or embeds');
  assert.ok(!/\b404\b/.test(root.querySelector('body').text), 'the number 404 is not shown to a student');
});

test('all six languages are in the built page, English first', () => {
  const sections = root.querySelectorAll('main .nf-lang');
  assert.deepEqual(sections.map((s) => s.getAttribute('lang')), LANGS);
  assert.equal(root.querySelector('html').getAttribute('lang'), 'en');
  assert.equal(sections[0].getAttribute('data-role'), 'first');
  assert.ok(sections[0].closest('.nf-top'), 'English is in the top block');
  for (const s of sections.slice(1)) {
    assert.equal(s.getAttribute('data-role'), 'other');
    assert.ok(s.closest('.nf-others'), `${s.getAttribute('lang')} is under the other languages`);
  }
  for (const l of LANGS) assert.ok(html.includes(HEADING[l]), `the ${l} heading is on the page`);
});

test('each language links to its own home page and catalog, and gives the help address', () => {
  for (const s of root.querySelectorAll('main .nf-lang')) {
    const l = s.getAttribute('lang');
    const hrefs = s.querySelectorAll('a[href]').map((a) => a.getAttribute('href'));
    const local = hrefs.filter((h) => h.startsWith('/'));
    assert.ok(local.length >= 4, `${l}: buttons and short links`);
    for (const h of local) assert.ok(h === home(l) || h === `${home(l)}#catalog`, `${l}: ${h}`);
    assert.ok(hrefs.includes('mailto:info@chapalaseminary.org'), `${l}: the help address`);
    assert.ok(fs.existsSync(path.join(DIST, home(l))), `${home(l)} exists`);
  }
});

test('the footer says six languages and names the support page', () => {
  const foot = root.querySelector('footer.cts-foot');
  assert.ok(foot.text.includes('Chapala Theological Seminary · Free theological training in six languages.'));
  const support = foot.querySelector('a[href="/CTSSupport.html"]');
  assert.ok(support && support.text.includes('Support our ministry'), 'Support our ministry -> /CTSSupport.html');
  assert.ok(fs.existsSync(path.join(DIST, 'CTSSupport.html')), 'the support page exists');
});

/* ---- the page in a browser, at the address the student opened ------------ */

let browser;
before(async () => {
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
});
after(async () => { await browser?.close(); });

/* Open the page at any address, as the Worker serves it for a miss: the same
   file, status 404, the address unchanged. Nothing leaves the machine. */
async function open(address, { saved, javaScript = true, width = 1100 } = {}) {
  const ctx = await browser.newContext({ javaScriptEnabled: javaScript, viewport: { width, height: 800 } });
  const requests = [];
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url());
    requests.push({ path: url.pathname, type: route.request().resourceType() });
    if (url.origin !== ORIGIN) return route.abort();
    if (url.pathname === '/_seed.html') return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>seed</title>' });
    if (url.pathname.startsWith('/assets/')) {
      const asset = path.join(DIST, url.pathname);
      return fs.existsSync(asset) ? route.fulfill({ status: 200, path: asset }) : route.fulfill({ status: 404, body: '' });
    }
    return route.fulfill({ status: 404, contentType: 'text/html; charset=utf-8', body: html });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (saved !== undefined) {
    assert.ok(javaScript, 'saving a language needs JavaScript');
    await page.goto(`${ORIGIN}/_seed.html`);
    await page.evaluate((v) => localStorage.setItem('cts_lang', v), saved);
  }
  const response = await page.goto(ORIGIN + address, { waitUntil: 'load' });
  const order = () => page.$$eval('main .nf-lang', (els) => els
    .filter((e) => e.getClientRects().length)
    .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left)
    .map((e) => `${e.lang}:${e.dataset.role}`));
  const dom = () => page.$$eval('main .nf-lang', (els) => els.map((e) => `${e.lang}:${e.dataset.role}`));
  const stored = () => (javaScript ? page.evaluate(() => localStorage.getItem('cts_lang')) : Promise.resolve(null));
  return { ctx, page, response, errors, requests, order, dom, stored };
}

const expected = (reader) => [
  `${reader}:first`,
  ...(reader === 'en' ? [] : ['en:second']),
  ...LANGS.filter((l) => l !== reader && l !== 'en').map((l) => `${l}:other`),
];

test('the language of the address comes first, for each of the five', async () => {
  for (const l of LANGS.slice(1)) {
    // A saved language loses to the language of the address.
    const p = await open(`/${l}/CTSOldCourse_Unit3.html`, { saved: l === 'fr' ? 'es' : 'fr' });
    assert.equal(p.response.status(), 404);
    assert.deepEqual(await p.order(), expected(l), `${l}: what the eye sees`);
    assert.deepEqual(await p.dom(), expected(l), `${l}: reading and tab order match`);
    assert.equal(await p.page.getAttribute('html', 'lang'), l);
    assert.equal((await p.page.innerText('.cts-masthead h1')).trim(), HEADING[l]);
    assert.equal((await p.page.innerText('.cts-masthead p')).trim(), HEADING.en, `${l}: the English heading sits below`);
    const first = p.page.locator('main .nf-top > .nf-lang').first();
    assert.ok(await first.evaluate((e) => e.classList.contains('card')), `${l}: the full card`);
    assert.equal(await first.locator('.nf-actions a.btn.solid').getAttribute('href'), `/${l}/index.html#catalog`);
    assert.equal(await first.locator('.nf-actions a.btn:not(.solid)').getAttribute('href'), `/${l}/index.html`);
    assert.ok(await first.locator('.nf-actions .nf-also').first().isVisible(), `${l}: the buttons carry the English label too`);
    assert.ok(await first.locator('a[href="mailto:info@chapalaseminary.org"]').isVisible(), `${l}: the help address`);
    assert.equal(await p.stored(), l === 'fr' ? 'es' : 'fr', `${l}: the saved language is left alone`);
    assert.deepEqual(p.errors, []);
    await p.ctx.close();
  }
});

test('with no language in the address, the saved language comes first', async () => {
  for (const [saved, reader] of [['ta', 'ta'], ['sw', 'sw'], ['pt', 'pt'], ['es', 'es'], ['both', 'es'], ['en', 'en'], ['de', 'en'], ['', 'en']]) {
    const p = await open('/CTSBibleReadings_old.html', { saved });
    assert.deepEqual(await p.order(), expected(reader), `cts_lang=${JSON.stringify(saved)}`);
    assert.equal(await p.page.getAttribute('html', 'lang'), reader);
    assert.equal(await p.stored(), saved, `cts_lang=${JSON.stringify(saved)} is read, never written`);
    await p.ctx.close();
  }
});

test('an English reader gets one English card, single-label buttons and the address', async () => {
  for (const address of ['/CTSNTSurvey_Unit4.html', '/en/CTSNTSurvey_Unit4.html']) {
    const p = await open(address);
    assert.deepEqual(await p.order(), expected('en'));
    assert.equal(await p.stored(), null, 'nothing is saved');
    assert.equal((await p.page.innerText('.cts-masthead h1')).trim(), HEADING.en);
    assert.ok(!(await p.page.locator('.cts-masthead p').isVisible()), 'no second heading');
    const first = p.page.locator('main .nf-top > .nf-lang').first();
    assert.equal(await first.locator('.nf-actions a.btn.solid').getAttribute('href'), '/index.html#catalog');
    assert.equal(await first.locator('.nf-actions a.btn:not(.solid)').getAttribute('href'), '/index.html');
    assert.equal(await first.locator('.nf-actions .nf-also').count(), 0);
    assert.equal((await first.locator('.nf-address code').innerText()).trim(), address);
    await p.ctx.close();
  }
});

test('the address line shows the path only, and a long one does not widen a phone', async () => {
  const long = '/sw/CTSAgano_Jipya_Utangulizi_Somo_la_Nne_Sehemu_ya_Pili_toleo_la_zamani.html';
  const p = await open(`${long}?code=CTS-SECRET-0000#frag-SECRET`, { width: 320 });
  const line = p.page.locator('main .nf-address:visible');
  assert.equal(await line.count(), 1, 'one address line, in the reader’s language');
  assert.ok(await line.evaluate((e) => !!e.closest('.nf-top > .nf-lang[lang="sw"]')), 'in the Kiswahili card');
  assert.equal((await line.locator('code').innerText()).trim(), long);
  assert.ok(!(await p.page.innerText('body')).includes('SECRET'), 'the query and hash are never shown');
  const { scroll, client } = await p.page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  assert.ok(scroll <= client, `no sideways scroll at 320px (${scroll} > ${client})`);
  for (const b of await p.page.locator('main .nf-top .nf-actions .btn:visible').all()) {
    const box = await b.boundingBox();
    assert.ok(box.height >= 48, `a button is at least 48px tall (${box.height})`);
    assert.ok(box.width >= 250, `a button is full width on a phone (${box.width})`);
  }
  await p.ctx.close();
});

test('without JavaScript: English first, the other five below, no address line', async () => {
  const p = await open('/pt/CTSAtos_Unidade2.html', { javaScript: false, width: 375 });
  assert.equal(p.response.status(), 404);
  assert.deepEqual(await p.order(), expected('en'));
  assert.equal((await p.page.innerText('.cts-masthead h1')).trim(), HEADING.en);
  assert.equal(await p.page.locator('.nf-address:visible').count(), 0, 'no address line, not even an empty one');
  const body = await p.page.innerText('body');
  for (const l of LANGS) assert.ok(body.includes(HEADING[l]) || l === 'en', `${l} can be read`);
  assert.equal(await p.page.locator('main .nf-others .nf-lang a[href$="#catalog"]:visible').count(), 5);
  await p.ctx.close();
});

test('the masthead is the oxblood of the home page, and Tamil is set as Tamil', async () => {
  const p = await open('/ta/CTSPaadam.html');
  assert.equal(await p.page.$eval('.cts-masthead', (e) => getComputedStyle(e).backgroundColor), 'rgb(109, 34, 51)');
  const eyebrow = await p.page.$eval('.cts-masthead .eyebrow', (e) => ({ t: getComputedStyle(e).textTransform, s: getComputedStyle(e).letterSpacing }));
  assert.equal(eyebrow.t, 'none', 'Tamil has no capitals');
  assert.ok(['0px', 'normal'].includes(eyebrow.s), 'and no letter-spacing');
  assert.match(await p.page.$eval('main .nf-top .nf-lead', (e) => getComputedStyle(e).fontFamily), /Tamil/);
  // The stylesheet and the site icon, and nothing that runs or reports.
  assert.deepEqual(p.requests.filter((r) => !['document', 'stylesheet', 'image', 'other'].includes(r.type)), [], 'no script, tracker or font is asked for');
  assert.deepEqual(p.requests.filter((r) => r.type === 'document').map((r) => r.path), ['/ta/CTSPaadam.html'], 'and the reader is sent nowhere');
  await p.ctx.close();
});
