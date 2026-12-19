import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

process.env.TZ = 'UTC';
const source = fs.readFileSync('public/assets/js/cts-grading.js', 'utf8');
const now = Date.parse('2026-12-19T15:36:00Z');
class Clock extends Date { static now() { return now; } }

function grading(language = 'en-US') {
  const context = { window: {}, document: { readyState: 'complete', addEventListener() {} }, navigator: { language }, Date: Clock, Intl };
  vm.runInNewContext(source, context);
  return context.window.CTSGrading;
}
const reply = (earliest) => ({ status: 425, data: earliest === undefined ? {} : { earliest } });
const render = (g, r, lang) => g.troubleHtml(r, (map) => map[lang]);

test('six minutes: each language renders its own local time and explains both clock starts', () => {
  const g = grading('es-MX');
  const r = reply('2026-12-19T15:42:00Z');
  for (const [lang, time, minutes, unitRule, bookRule] of [
    ['en', '3:42 PM', '6 minutes', '15 minutes after your first answer', '10 minutes after you open it'],
    ['es', '3:42 p.m.', '6 minutos', '15 minutos después de su primera respuesta', '10 minutos después de abrirlo'],
    ['fr', '15:42', '6 minutes', '15 minutes après votre première réponse', '10 minutes après son ouverture']
  ]) {
    const html = render(g, r, lang);
    for (const value of [time, minutes, unitRule, bookRule]) assert.ok(html.includes(value), `${lang}: ${value} in ${html}`);
    assert.match(html, /role="alert"/);
    assert.match(html, /data-cts-retry/);
    assert.match(html, /<time datetime="2026-12-19T15:42:00.000Z"/);
    assert.match(html, /font-weight:\s*400/);
  }
});

test('minutes round up, use singular, and never fall below one', () => {
  const g = grading();
  for (const [timestamp, expected] of [
    ['2026-12-19T15:41:01Z', '6 minutes'],
    ['2026-12-19T15:36:25Z', '1 minute'],
    ['2026-12-19T15:35:57Z', '1 minute']
  ]) assert.ok(render(g, reply(timestamp), 'en').includes(expected));
  assert.match(render(g, reply('2026-12-19T15:36:25Z'), 'es'), /1 minuto\./);
  assert.match(render(g, reply('2026-12-19T15:36:25Z'), 'fr'), /1 minute\./);
});

test('Spanish uses the singular article only for a displayed one o’clock hour', () => {
  const g = grading('es-MX');
  assert.match(render(g, reply('2026-12-19T13:05:00Z'), 'es'), /a la <time[^>]*>1:05/);
  const spain = grading('es-ES');
  assert.match(render(spain, reply('2026-12-19T13:05:00Z'), 'es'), /a las <time[^>]*>13:05/);
});

test('missing or invalid earliest keeps the server error notice', () => {
  const g = grading();
  for (const r of [reply(), reply('not a date')]) {
    assert.equal(g.troubleKey(r), 'serverError');
    assert.ok(render(g, r, 'en').includes(g.S.serverError.en));
  }
});
