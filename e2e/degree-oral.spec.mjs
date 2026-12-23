/* The degree oral, as a Th.M. or M.Div. student meets it before the diploma
 * (Dr. Cook, 5 Dec 2026; #491, sprint #631 item 1).
 *
 * test/oral-exam.api.mjs checks the rules at the API (ten questions from ten
 * completed courses, eight to pass, a second follow-up, the closer review).
 * This walks the page: courses done, the award is refused until the degree
 * oral is passed, the student sits /CTSOralExam.html?degree=<degree> with the
 * microphone, and the award is then issued.
 *
 * The finished courses are written to the record from outside the Worker
 * (priorCourses), so this file runs in the 'seeded' project after every other
 * journey (playwright.config.mjs SEEDS_D1). As in e2e/oral-exam.spec.mjs, the
 * microphone is Chromium's fake one and the upload's body is swapped for the
 * words the student "says" (with AI_FAKE the transcript is the bytes read as
 * text; [[met]] is the fake grader's verdict).
 */
import { test, expect } from './fixtures.mjs';
import fs from 'node:fs';
import { BASE, db, record, person, priorCourses, catalog, siteFetch } from './lib/site.mjs';
import { signUp } from './lib/student.mjs';

test.use({
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  },
});

/* A degree's courses: its required core (worker/awards.js), then other unit
   courses from the catalog up to the number the degree needs. */
const awardsJs = fs.readFileSync(new URL('../worker/awards.js', import.meta.url), 'utf8');
const listOf = (name) => {
  const block = awardsJs.match(new RegExp(`export const ${name} = \\[([^\\]]*)\\]`))[1];
  return [...(/\.\.\.FOUNDATION/.test(block) ? listOf('FOUNDATION') : []), ...[...block.matchAll(/'([A-Z0-9]+)'/g)].map((m) => m[1])];
};
const unitCourses = Object.values(catalog.courses).filter((c) => Array.isArray(c.units) && c.units.length).map((c) => c.code);
const fill = (core, n) => [...new Set([...core, ...unitCourses])].slice(0, n);
const DEGREES = {
  thm: { title: 'Master of Theology', courses: fill(listOf('FOUNDATION'), 15) },
  mdiv: { title: 'Master of Divinity', courses: fill(listOf('MDIV_CORE'), 30) },
  // the JTS Transfer Associate needs the degree oral too (Dr. Cook, 21 Dec 2026)
  jts: { title: 'JTS Transfer Associate', courses: listOf('JTS_REQUIRED') },
};

let said = 0;
const MAIN = () => `${++said}. In my own words: the course taught that God's Word is true and sufficient, and I would explain this to my church with the passages we studied together in the course. [[met]]`;
const FOLLOW = () => `${++said}. Because the course showed it from Scripture, and I have seen it lived out in my own church. [[met]]`;

const api = async (p, body) => {
  const r = await siteFetch(`${BASE}/api${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};

async function speak(page) {
  const rec = page.locator('#or-record');
  await expect(rec).toBeVisible({ timeout: 30_000 });
  await rec.click();
  await expect(page.locator('#or-stop')).toBeVisible();
  await page.waitForTimeout(1200);
  await page.locator('#or-stop').click();
  await expect(page.locator('.or-heard')).toBeVisible({ timeout: 30_000 });
  await page.locator('#or-send').click();
}

for (const [degree, D] of Object.entries(DEGREES)) {
  test(`a ${degree} student whose courses are done sits the degree oral, and the degree is then issued`, async ({ device, students }) => {
    const { page } = await device('laptop');
    const who = person(`Degree oral ${degree}`);
    let code;

    await test.step('signs up, has a confirmed email, and has the degree courses on the record', async () => {
      code = await signUp(page, { ...who, track: degree });
      students.push(code);
      // The sign-up form has just sent its own confirmation code, so a second
      // is refused for a minute; the confirmation itself is another journey's.
      const id = (await record(code)).student.id;
      db(`UPDATE students SET email_verified_at = '${new Date().toISOString()}' WHERE id = '${id}'`);
      priorCourses(id, D.courses, degree);
    });

    await test.step('the award is held for the degree oral', async () => {
      const cert = await api('/certificate', { code, level: degree, title: D.title });
      expect(cert.status, JSON.stringify(cert.body)).toBe(409);
      expect(cert.body?.needs).toBe('degree-oral');
    });

    await test.step('sits the degree oral on the page: ten questions, each with a follow-up', async () => {
      await page.route('**/api/oral/transcribe**', (route) => {
        const part = new URL(route.request().url()).searchParams.get('part');
        return route.continue({ postData: Buffer.from(part === 'followup' ? FOLLOW() : MAIN()) });
      });
      await page.goto(`/CTSOralExam.html?degree=${degree}`);
      await expect(page.locator('#or-title')).toContainText(D.title);
      await page.locator('#or-begin').click();
      for (let i = 1; i <= 10; i++) {
        await expect(page.locator('#or-question h3'), `question ${i}`).toContainText(new RegExp(`Question ${i}\\b.*/ 10`), { timeout: 30_000 });
        await speak(page);
        await expect(page.locator('#or-question')).toContainText(/Fake follow-up/, { timeout: 30_000 });
        await speak(page);
        await expect(page.locator('#or-next')).toBeVisible({ timeout: 30_000 });
        await page.locator('#or-next').click();
      }
      await page.locator('#or-finish').click();
      await expect(page.locator('#or-result')).toContainText(/passed/i, { timeout: 60_000 });
      await expect(page.locator('#or-result')).toContainText('10 / 10');
    });

    await test.step('the pass is on the record, and the degree is issued', async () => {
      expect((await record(code)).textbooks.map((t) => t.textbook)).toContain(`oral-degree-${degree}`);
      const cert = await api('/certificate', { code, level: degree, title: D.title });
      expect(cert.status, JSON.stringify(cert.body)).toBe(201);
      expect(cert.body?.verifyCode).toBeTruthy();
    });
  });
}
