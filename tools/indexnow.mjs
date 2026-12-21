/* Tell Bing (and the other IndexNow search engines) which pages the live
 * site has, right after a production release (issue #631, item 11).
 *
 *   node tools/indexnow.mjs --production            send the live sitemap's URLs
 *   node tools/indexnow.mjs --production --dry-run  show what would be sent
 *   npm run indexnow                                 the same as the first line
 *
 * IndexNow is a free protocol: the site proves it owns its host with a key
 * file at the site root (public/<key>.txt, whose only content is the key),
 * then lists URLs that are new or changed. One request reaches Bing, Yandex,
 * Seznam, Naver and the others; Google does not use IndexNow.
 *
 * Production only. It refuses to run without --production, refuses to run
 * from any branch but main inside GitHub Actions, and reads the sitemap and
 * key file from https://chapalaseminary.org itself, so it can only ever
 * announce pages that are already live there. Beta is never announced: the
 * beta site is noindex (worker/index.js) and must stay out of every index.
 *
 * It runs as the last step of .github/workflows/production.yml, where a
 * failure here does not fail the release. It can also be run by hand after a
 * manual `npm run deploy`.
 */
import fs from 'node:fs';

const HOST = 'chapalaseminary.org';
const SITE = `https://${HOST}`;
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const BATCH = 10000; // the protocol's limit per request

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const die = (msg) => { console.error(`indexnow: ${String(msg).replace(/[^\x20-\x7e]/g, ' ')}`); process.exit(1); };

if (!args.has('--production'))
  die('refusing to run without --production. IndexNow is only for the live site, never beta.');
if (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_REF !== 'refs/heads/main')
  die(`refusing to run from ${process.env.GITHUB_REF || 'an unknown ref'}: only a main (production) release is announced.`);

const keys = fs.readdirSync('public').filter((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (keys.length !== 1) die(`expected exactly one IndexNow key file (public/<32 hex>.txt), found ${keys.length}`);
const key = keys[0].replace(/\.txt$/, '');
if (fs.readFileSync(`public/${keys[0]}`, 'utf8').trim() !== key) die(`public/${keys[0]} must contain only its own key`);
const keyLocation = `${SITE}/${key}.txt`;

async function text(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'cts-indexnow' } });
  if (!res.ok) die(`${url} answered ${res.status}`);
  return res.text();
}

const liveKey = (await text(keyLocation)).trim();
if (liveKey !== key) die(`${keyLocation} is not live yet (or holds another key); deploy first`);

const sitemap = await text(`${SITE}/sitemap.xml`);
const urls = [...new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()))]
  .filter((u) => u.startsWith(`${SITE}/`));
if (!urls.length) die('the live sitemap lists no URLs');

console.log(`indexnow: ${urls.length} URLs from the live sitemap, key ${key.slice(0, 6)}…`);
if (dryRun) { console.log(urls.slice(0, 10).join('\n') + (urls.length > 10 ? `\n… and ${urls.length - 10} more` : '')); process.exit(0); }

for (let i = 0; i < urls.length; i += BATCH) {
  const urlList = urls.slice(i, i + BATCH);
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: HOST, key, keyLocation, urlList }),
  });
  // 200: received; 202: received, key check pending. Anything else is a refusal.
  if (res.status !== 200 && res.status !== 202)
    die(`IndexNow refused URLs ${i + 1}–${i + urlList.length}: ${res.status} ${(await res.text()).slice(0, 300)}`);
  console.log(`indexnow: sent URLs ${i + 1}–${i + urlList.length} (${res.status})`);
}
