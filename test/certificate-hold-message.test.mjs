/* What a master's student is told on a course certificate page: every
 * requirement still open, the ministry paper included from the start, and in
 * the reader's language (a French M.Div. student in Preaching, 26 Dec 2026). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';
const js = (f) => fs.readFileSync(`public/assets/js/${f}`, 'utf8');
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
let checks = 0;
const dict = Object.fromEntries(['pt', 'sw', 'ta', 'ht'].map((l) => [l, fs.readFileSync(`src/data/interface/certificates/${l}.json`, 'utf8') + fs.readFileSync(`src/data/interface/${l}.json`, 'utf8')]));
try {
  const look = async (passed, track = 'mdiv', cls = '') => {
    const page = await browser.newPage();
    await page.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: `<body class="${cls}"><div id="diploma">D</div></body>` }));
    await page.goto('http://cert.test/CTSPreachingCertificate.html');
    await page.evaluate(([p, t]) => {
      document.body.dataset.courseCode = 'WISESPEAK';
      localStorage.setItem('cts_track', t);
      for (const s of p) localStorage.setItem(`cts_textbook_${s}_passed`, '1');
    }, [passed, track]);
    for (const f of ['cts-required-tests.js', 'cts-cert-fr.js', 'cts-textbook-gate.js']) await page.addScriptTag({ content: js(f) });
    const out = await page.evaluate(() => {
      const n = document.getElementById('cts-textbook-hold');
      if (!n) return { text: '', texts: [], links: [], missingFr: [] };
      const texts = []; const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const t = w.currentNode.nodeValue.replace(/[\u00a0\s]+/g, ' ').trim(); if (t && t !== '·') texts.push(t); }
      return { text: n.innerText, texts, links: [...n.querySelectorAll('a')].map((a) => a.getAttribute('href')), missingFr: texts.filter((t) => !window.CTS_CERT_FR.exact[t]) };
    });
    await page.close();
    return out;
  };
  for (const [name, passed] of [['nothing passed', []], ['readings passed', ['wisespeakreadings']], ['textbook passed', ['broadus']], ['both tests passed', ['broadus', 'wisespeakreadings']]]) {
    const en = await look(passed);
    assert.ok(en.links.includes('CTSPreachingPaper.html'), `${name}: the ministry paper is named`); checks++;
    assert.equal(en.links.includes('CTSTextbookBroadusTest.html'), !passed.includes('broadus'), `${name}: the textbook test`); checks++;
    assert.deepEqual(en.missingFr, [], `${name}: every phrase has its French`); checks++;
    for (const l of Object.keys(dict)) { assert.deepEqual(en.texts.filter((t) => !dict[l].includes(`${JSON.stringify(t)}:`)), [], `${name}: every phrase has its ${l}`); checks++; }
    const es = await look(passed, 'mdiv', 'lang-es');
    assert.match(es.text, /tarea ministerial/i, `${name}: Spanish names the paper`); checks++;
  }
  assert.equal((await look(['broadus', 'wisespeakreadings', 'preachingpaper'])).text, '', 'all passed: nothing is held'); checks++;
  assert.equal((await look([], 'cert')).text, '', 'the Certificate track is not held'); checks++;
  console.log(`PASS — ${checks} checks: a held certificate names every requirement still open, in seven languages.`);
} finally { await browser.close(); }
