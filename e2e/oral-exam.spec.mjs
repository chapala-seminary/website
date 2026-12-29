/* The course oral exam, as a master's or JTS student meets it from 1 January
 * 2027 (Dr. Cook, 5 and 12 Dec 2026; #491, sprint #631 item 1).
 *
 * test/oral-exam.api.mjs checks every rule of the oral at the API. This walks
 * the page itself: the student signs up on the front page, opens
 * /CTSOralExam.html?course=st, presses Begin, records each answer with the
 * microphone, reads back what the server heard, sends it, answers the
 * follow-up question the same way, and finishes. The pass must reach the
 * record as oral-ctsst and a second device restored with the code.
 *
 * The microphone is Chromium's fake one (a tone), so the page really records
 * and uploads audio. Only the words differ: with AI_FAKE the Worker's
 * "transcript" is the uploaded bytes read as text (worker/grading/oral.js
 * transcribe), so the upload's body is swapped for the sentence this student
 * "says" -- the same thing the API test sends -- and [[met]] in it is the
 * fake grader's verdict. Everything else is the real page, Worker and D1.
 */
import { test, expect } from './fixtures.mjs';
import { record, person } from './lib/site.mjs';
import { signUp, restoreWithCode, ls } from './lib/student.mjs';

test.use({
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  },
});

let said = 0;
const MAIN = () => `${++said}. In my own words: the unit teaches that the Holy Spirit is a Person who teaches, guides and seals the believer, and I would explain this to my church with the verses we studied together in this course. [[met]]`;
const FOLLOW = () => `${++said}. Because the unit showed it from Scripture, and I have seen it in my own church when people were taught well. [[met]]`;

/** Record one answer through the page: Record, a moment of (fake) speech, Stop. */
async function speak(page) {
  const rec = page.locator('#or-record');
  await expect(rec, 'a Record button for the question').toBeVisible({ timeout: 30_000 });
  await rec.click();
  const stop = page.locator('#or-stop');
  await expect(stop, 'recording has started: a Stop button').toBeVisible();
  await expect(page.locator('#or-rec-state'), 'the page shows it is recording').toContainText(/Recording|Grabando/i);
  await page.waitForTimeout(1500);
  await stop.click();
  await expect(page.locator('.or-heard'), 'the page shows what the server heard').toBeVisible({ timeout: 30_000 });
  await page.locator('#or-send').click();
}

for (const track of ['mdiv', 'jts']) {
  test(`a ${track === 'jts' ? 'JTS' : 'M.Div.'} student passes the Systematic Theology oral exam through the page`, async ({ device, students }) => {
    const laptop = await device('laptop');
    const { page } = laptop;
    const who = person(`Oral ${track}`);
    let code;

    await test.step(`signs up on the ${track} track`, async () => {
      code = await signUp(page, { ...who, track });
      students.push(code);
      expect((await record(code)).student.track).toBe(track);
    });

    await test.step('the upload carries the words this student says (the fake transcriber reads them back)', async () => {
      await page.route('**/api/oral/transcribe**', async (route) => {
        const part = new URL(route.request().url()).searchParams.get('part');
        expect((route.request().postDataBuffer() || Buffer.alloc(0)).length, 'the page sent a real recording').toBeGreaterThan(0);
        await route.continue({ postData: Buffer.from(part === 'followup' ? FOLLOW() : MAIN()) });
      });
    });

    await test.step('a phone that reports how often the page asks its screen to stay on', async () => {
      await page.addInitScript(() => {
        window.__awake = { asked: 0, held: 0 };
        Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
          window.__awake.asked++; window.__awake.held++;
          const lock = new EventTarget();
          lock.release = async () => { window.__awake.held--; lock.dispatchEvent(new Event('release')); };
          return lock;
        } } });
      });
    });

    await test.step('opens the oral exam: it is the required master\'s exam, not optional practice', async () => {
      await page.goto('/CTSOralExam.html?course=st');
      await expect(page.locator('#or-title')).toContainText(/Systematic Theology/);
      await expect(page.locator('#or-about')).toContainText(/Th\.M\., M\.Div\. and JTS tracks this oral exam is required/);
      await expect(page.locator('.cts-oral-practice'), 'no "optional practice" note on this track').toHaveCount(0);
      await page.locator('#or-begin').click();
    });

    await test.step('answers five questions aloud, each with its follow-up', async () => {
      for (let i = 1; i <= 5; i++) {
        await expect(page.locator('#or-question h3'), `question ${i}`).toContainText(new RegExp(`Question ${i}\\b`), { timeout: 30_000 });
        await speak(page);
        await expect(page.locator('#or-question'), 'a follow-up question built on the answer').toContainText(/Fake follow-up/, { timeout: 30_000 });
        await speak(page);
        const next = page.locator('#or-next');
        await expect(next, 'the question is done').toBeVisible({ timeout: 30_000 });
        await next.click();
      }
      expect(await page.evaluate(() => window.__awake), 'one request, held through the whole exam').toEqual({ asked: 1, held: 1 });
      await page.locator('#or-finish').click();
    });

    await test.step('the page says it passed, and the pass is on the record as oral-ctsst', async () => {
      await expect(page.locator('#or-result')).toContainText(/passed|aprob/i, { timeout: 60_000 });
      await expect(page.locator('#or-result')).toContainText('5 / 5');
      expect((await page.evaluate(() => window.__awake)).held, 'the screen may sleep again').toBe(0);
      expect(await ls(page, 'cts_textbook_oral-ctsst_passed'), 'kept in this browser like every required test').toBeTruthy();
      const rec = await record(code);
      expect(rec.textbooks.map((t) => t.textbook), 'the record holds the pass').toContain('oral-ctsst');
    });

    await test.step('another device, restored with the code, has the pass too', async () => {
      const phone = await device('phone', { viewport: { width: 390, height: 844 } });
      await restoreWithCode(phone.page, code);
      await expect.poll(() => ls(phone.page, 'cts_textbook_oral-ctsst_passed'), { timeout: 30_000 }).toBeTruthy();
    });
  });
}

test('a Certificate student sees the oral exam as optional practice', async ({ device, students }) => {
  const { page } = await device('laptop');
  const code = await signUp(page, { ...person('Oral cert'), track: 'cert' });
  students.push(code);
  await page.goto('/CTSOralExam.html?course=st');
  await expect(page.locator('.cts-oral-practice')).toContainText(/optional practice/);
  await expect(page.locator('#or-about')).not.toContainText(/this oral exam is required/);
});
