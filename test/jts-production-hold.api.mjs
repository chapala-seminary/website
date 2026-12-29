/* The JTS Transfer Associate is held off the live site until the JTS agreement
 * is signed (Dr. Cook, 8 Dec 2026). The browser hides it there
 * (public/assets/js/cts-jts-gate.js, public/cts-track.js, the redirect at the
 * top of CTSJTSCertificate.html); this test is about the server, which must
 * refuse it whatever a browser sends (worker/jts-gate.js).
 *
 *   API_BASE=http://127.0.0.1:8798 node test/jts-production-hold.api.mjs
 *
 * It starts its own Worker on API_BASE's port + 101 with JTS_TRACK set to
 * something other than "open" -- production has no JTS_TRACK at all -- and an
 * empty database of its own, then checks that nobody can register on the
 * track, change to it, or have a course recorded at level jts. It also checks
 * the configuration: production has no JTS_TRACK, beta and the local test
 * server have "open", and every built page that offers the jts choice loads a
 * script that removes it on chapalaseminary.org. Every name here is made up.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { execFileSync } from './lib/d1-exec.mjs';
import catalog from '../worker/catalog.json' with { type: 'json' };
import { jtsOpen } from '../worker/jts-gate.js';

let checks = 0;
const check = (value, label, detail) => { assert.ok(value, label + (detail === undefined ? '' : ` -- ${JSON.stringify(detail).slice(0, 300)}`)); checks++; };

/* ---- the rule and the configuration ------------------------------------ */
check(jtsOpen({ JTS_TRACK: 'open' }) === true, 'JTS_TRACK "open" opens the track');
for (const env of [{}, undefined, { JTS_TRACK: '' }, { JTS_TRACK: 'closed' }, { JTS_TRACK: 'OPEN ' }])
  check(jtsOpen(env) === false, `anything else keeps it closed (${JSON.stringify(env)})`);
{
  // wrangler.jsonc has comments; the vars blocks are found by name.
  const conf = fs.readFileSync('wrangler.jsonc', 'utf8');
  const beta = conf.indexOf('"env"');
  check(beta > 0, 'wrangler.jsonc has its environments');
  check(!/"JTS_TRACK"/.test(conf.slice(0, beta)), 'production (the top-level config) has no JTS_TRACK, so the track is closed there');
  check(/"JTS_TRACK":\s*"open"/.test(conf.slice(beta)), 'beta has JTS_TRACK "open", so Dr. Thompson can review it there');
  check(/"JTS_TRACK":\s*"open"/.test(fs.readFileSync('test/wrangler.local.jsonc', 'utf8')), 'the local test server has it open (test/jts-track.api.mjs)');
}
{
  const live = /\^\(www\\\.\)\?chapalaseminary\\\.org\$/;
  for (const f of ['public/assets/js/cts-jts-gate.js', 'public/cts-track.js', 'public/CTSJTSCertificate.html'])
    check(live.test(fs.readFileSync(f, 'utf8')), `${f} recognises the live site`);
  const page = fs.readFileSync('public/CTSJTSCertificate.html', 'utf8');
  check(/location\.replace\("index\.html#tracks"\)/.test(page.slice(0, page.indexOf('<meta'))), 'CTSJTSCertificate.html sends live-site visitors to Programs before anything is drawn');
  check(/<main data-jts hidden>/.test(page), 'and its content is hidden until the gate shows it');
  // The transfer-and-fees note (Dr. Cook, 13 Dec; shown on beta for JTS's review,
  // Wayne 21 Dec) lives only inside that hidden block, never before the MOU on the live site.
  const inMain = (s) => { const m = /<main\b[^>]*\bdata-jts\b[^>]*\bhidden\b[^>]*>/.exec(s), n = s.indexOf('id="jts-transfer-note"'); return !!m && n > m.index && n < s.indexOf('</main>', m.index); };
  check(inMain(page), 'the JTS transfer-and-fees note is inside the hidden JTS block');
  const fees = /JTS[’']s registration, tuition/;
  const elsewhere = ['src/body/index/head.html', 'src/body/index/tail.html', 'public/FreeOnlineSeminary.html'].filter((f) => fs.existsSync(f) && fees.test(fs.readFileSync(f, 'utf8')));
  check(elsewhere.length === 0, 'the fees wording appears on no other page', elsewhere);
  for (const f of ['dist/CTSJTSCertificate.html', ...['es', 'fr', 'sw', 'pt', 'ta', 'ht'].map((l) => `dist/${l}/CTSJTSCertificate.html`)].filter((f) => fs.existsSync(f))) {
    const s = fs.readFileSync(f, 'utf8');
    check(inMain(s) && s.includes('.test(location.hostname)) location.replace("index.html#tracks")'), `${f}: the note is in the hidden block and live-site visitors are sent away`);
  }
}
if (fs.existsSync('dist/index.html')) {
  // Every built page (all languages) that offers the jts choice or a JTS block loads a gate.
  const pages = [];
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) pages.push(p); } };
  walk('dist');
  // (search-engine data marked data-jts offers nothing and shows nothing: the Worker takes it out, checked below)
  const offer = pages.filter((p) => { const s = fs.readFileSync(p, 'utf8').replace(/<script type="application\/ld\+json"[\s\S]*?<\/script>/g, ''); return /value="jts"|data-jts/.test(s); });
  const ungated = offer.filter((p) => !/cts-jts-gate\.js|cts-track\.js/.test(fs.readFileSync(p, 'utf8')));
  check(offer.length > 0, 'the build has pages that offer the JTS track');
  check(ungated.length === 0, `every one of the ${offer.length} built pages offering JTS loads a gate`, ungated.slice(0, 5));
  const shown = offer.filter((p) => /<(?:div|tr|a|main)\b[^>]*\bdata-jts\b(?![^>]*\bhidden\b)[^>]*>/.test(fs.readFileSync(p, 'utf8')));
  check(shown.length === 0, 'and every JTS block is built hidden', shown.slice(0, 5));
}

/* ---- the server, with the track closed ---------------------------------- */
const port = Number(new URL(process.env.API_BASE || 'http://127.0.0.1:8798').port) + 101;
const base = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.resolve('.wrangler-jtshold-'));
const config = 'test/wrangler.local.jsonc';
const post = async (route, body) => {
  const r = await fetch(base + route, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-grading-mode': 'shadow', connection: 'close' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
let worker, log;
async function start() {
  log = fs.openSync(path.join(dir, 'dev.log'), 'a');
  worker = spawn('npx', ['wrangler', 'dev', '--config', config, '--port', String(port), '--persist-to', dir, '--var', 'JTS_TRACK:closed'], { stdio: ['ignore', log, log], detached: true });
  for (let i = 0; i < 90; i++) {
    try { const r = await fetch(base + '/api/health'); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('the closed-track Worker did not start');
}
async function stop() { if (worker) { try { process.kill(-worker.pid, 'SIGTERM'); } catch {} await new Promise((r) => worker.once('exit', r)); worker = null; fs.closeSync(log); } }

try {
  const setup = path.join(dir, 'setup.sql');
  fs.writeFileSync(setup, fs.readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort().map((f) => fs.readFileSync('migrations/' + f, 'utf8')).join('\n'));
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'chapala-students', '--local', '--persist-to', dir, '--config', config, '--file', setup], { stdio: 'pipe' });
  await start();
  const RUN = Date.now().toString(36);

  // Search engines and AI assistants read the page as sent, its application/ld+json included.
  const JTS = /\bJTS\b|Jamaica Theological/;
  const programs = async (origin, path) => {
    const html = await (await fetch(origin + path)).text();
    return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((x) => x.includes('EducationalOccupationalProgram'));
  };
  for (const path of ['/CTSBeforeYouBegin.html', '/es/CTSBeforeYouBegin.html', '/fr/CTSBeforeYouBegin.html']) {
    const closed = await programs(base, path);
    check(closed.length === 4 && !closed.some((x) => JTS.test(x)), `${path}: where the track is closed, its search-engine data lists the four other programs only`, closed.length);
    const open = await programs(process.env.API_BASE || 'http://127.0.0.1:8798', path);
    check(open.length === 5 && open.some((x) => JTS.test(x)), `${path}: where the track is open, it lists JTS too`, open.length);
  }
  for (const path of ['/llms.txt', '/llms-full.txt', '/robots.txt', '/sitemap.xml']) {
    const r = await fetch(base + path);
    const text = await r.text();
    check(r.status === 200 && !JTS.test(text) && !text.includes('CTSJTSCertificate'), `${path} does not name JTS`, r.status);
  }
  // The course only JTS students take: its pages answer with the front page here, and are served where the track is open.
  for (const page of ['CTSST2CCourse', 'CTSST2CUnit1', 'CTSST2CCertificate', 'CTSST2CPaper', 'CTSST2CReadings', 'CTSTextbookTheologyInContext', 'CTSTextbookTheologyInContextTest']) for (const lang of ['', '/es']) {
    const closed = await fetch(`${base}${lang}/${page}.html`, { redirect: 'manual' });
    check(closed.status === 302 && closed.headers.get('location') === `${lang}/index.html`, `${lang}/${page}.html is held where the track is closed`, closed.status);
    const open = await fetch(`${process.env.API_BASE || 'http://127.0.0.1:8798'}${lang}/${page}.html`, { redirect: 'manual' });
    check(open.status === 200, `${lang}/${page}.html is served where the track is open`, open.status);
  }
  check((await fetch(`${base}/CTSST2Certificate.html`, { redirect: 'manual' })).status === 200, 'Systematic Theology II is served as before');
  check(!/Systematic Theology II: Contextual/.test(await (await fetch(`${base}/CTSOralExam.html`)).text()), 'the oral exam page does not name the course');

  const who = (i) => ({ name: `JTS Hold Tester ${RUN} ${i}`, email: `jts-hold-${RUN}-${i}@example.test`, country: 'JM' });

  const reg = await post('/api/register', { ...who(1), track: 'jts' });
  check(reg.status === 400 && /not open/.test(reg.body?.error || ''), 'registering on the JTS track is refused where it is closed', reg);
  check(!reg.body?.code, 'and no student code is handed out', reg.body);

  const cert = await post('/api/register', { ...who(2), track: 'cert' });
  check(cert.status === 201 && cert.body?.code, 'registering on another track still works', cert);
  const code = cert.body.code;
  const change = await post('/api/sync', { code, student: { ...who(2), track: 'jts', trackChange: true } });
  check(change.status === 400 && /not open/.test(change.body?.error || ''), 'Change track to JTS is refused where it is closed', change);
  const after = await post('/api/sync', { code, student: { ...who(2), track: 'cert' } });
  check(after.status === 200 && after.body?.student?.track === 'cert', 'the student stays on their own track', after.body?.student);

  // A browser cannot record a course at level jts either, even with every test passed.
  const course = 'CTSOTS';
  const tests = Object.entries(catalog.textbooks).filter(([, t]) => t.code === course).map(([slug]) => ({ slug, passedAt: '2026-11-01T00:00:00Z' }));
  const st = await post('/api/sync', { code, progress: [], textbooks: tests, doneCodes: [course], completionTracks: { [course]: 'jts' } });
  const row = (st.body?.completions || []).find((c) => c.code === course);
  check(st.status === 200, 'a sync that names the jts level is still accepted', st.status);
  check(!row || row.track !== 'jts', 'but nothing is recorded at level jts where the track is closed', row);
  check(!(st.body?.completions || []).some((c) => c.track === 'jts'), 'no completion of this record is at level jts', st.body?.completions);
} finally {
  await stop();
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`jts-production-hold: ${checks} checks passed`);
