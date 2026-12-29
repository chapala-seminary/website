#!/usr/bin/env node
/* A course's printable files for a study group without internet, made from the
 * site's own lessons and exams (docs/offline-coordinator.md):
 *   - the lesson book: every unit's lesson and its discussion questions, with no exam questions
 *   - the exam packet, for the coordinator only: the /coord/exam papers, no answers
 *
 *   ASSESSMENT_KEYS=... node tools/private-units.mjs
 *   node tools/offline-book.mjs --course ots --lang pt --out /some/folder
 *
 * The keys are read only to stamp each paper with its exam version; no answer
 * is printed. Do not commit or publish the output.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildUnitKeyRows } from './grading-keys-lib.mjs';
import { examBody } from '../worker/exam-paper.js';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const slug = arg('course', 'ots'), lang = arg('lang', 'pt'), out = arg('out');
if (!out) { console.error('FAIL: --out <folder> is required'); process.exit(1); }
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const cat = read('worker/catalog.json').courses[slug];
if (!cat) { console.error(`FAIL: no course "${slug}"`); process.exit(1); }
const course = { slug, ...cat };
const WORDS = {
  pt: {
    school: 'Seminário Teológico de Chapala', book: 'Caderno de lições', packet: 'Exames impressos — somente para o coordenador',
    units: 'unidades', unit: 'Unidade', contents: 'Conteúdo', talk: 'Perguntas para estudo e conversa em grupo',
    note: 'Tradução do CTS para o português, feita a partir da edição em inglês. Em caso de dúvida, vale o texto em inglês em chapalaseminary.org. O seminário é gratuito.',
    useTitle: 'Como usar este caderno',
    use: ['Estudem uma unidade por semana. Leiam a lição inteira e procurem na Bíblia os textos citados.',
      'Conversem em grupo sobre as perguntas no final de cada unidade. Elas servem para o estudo e não valem nota.',
      'Depois do estudo, cada aluno faz o exame da unidade sozinho, em papel, na presença do coordenador.',
      'O exame tem 20 perguntas de múltipla escolha. No percurso do Certificado, é preciso acertar 18 para passar. Quem não passar pode estudar de novo e repetir o exame.'],
    ruleTitle: 'Instruções para o coordenador',
    rule: ['Guarde estes exames consigo. Não os entregue antes do dia do exame.',
      'Para gastar menos papel, imprima uma folha de respostas por aluno. As folhas de perguntas podem ser usadas de novo, se ninguém escrever nelas.',
      'Cada aluno responde sozinho, sem Bíblia, sem caderno, sem telefone e sem ajuda.',
      'O aluno escreve o nome, o código do aluno e uma letra para cada pergunta na folha de respostas.',
      'Se o senhor também é aluno, peça a outro responsável que supervisione o seu exame.',
      'Assine a folha somente se o aluno fez o exame sozinho.',
      'Na página do coordenador (chapalaseminary.org/coord), digite a versão do exame e as 20 letras, na ordem. Para uma pergunta em branco, digite X. O site corrige o exame.',
      'Guarde todas as folhas de respostas. Não corrija os exames à mão; este pacote não contém as respostas.',
      'Este exame em papel vale somente para o percurso do Certificado.',
      'Se o site disser que a versão mudou, peça ao seminário o exame atual: info@chapalaseminary.org'],
  },
};
WORDS.en = {
  school: 'Chapala Theological Seminary', packet: 'Paper exams — for the coordinator only', units: 'units', unit: 'Unit',
  ruleTitle: 'Instructions for the coordinator',
  rule: ['Keep these exams in a safe place. Do not give them out before the day of the exam.',
    'To save paper, print one answer sheet for each student. The question pages can be used again if no one writes on them.',
    'Each student works alone, with no Bible, notes, telephone or help from anyone.',
    'The student writes his or her name, student code and one letter for each question on the answer sheet.',
    'Each exam has 20 multiple-choice questions. On the Certificate track, 18 correct answers are needed to pass. A student who does not pass may study again and repeat the exam.',
    'If you are also a student in this course, ask another responsible person to supervise your exam.',
    'Sign the answer sheet only if the student did the exam alone.',
    'On the coordinator page (chapalaseminary.org/coord), enter the exam version and the 20 letters, in order. For a blank answer, enter X. The website grades the exam.',
    'Keep all the answer sheets. Do not grade the exams by hand; this packet does not contain the answers.',
    'These paper exams count only for the Certificate track.',
    'If the website says the version has changed, ask the seminary for the current exam: info@chapalaseminary.org'],
};
const w = WORDS[lang];
if (!w) { console.error(`FAIL: no words for "${lang}" yet; add them to WORDS`); process.exit(1); }
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const name = course.title[lang];

function lesson(n) {
  const l = read(`src/content/lessons/${course.pages}/${n}.json`);
  const at = new Map(l.blocks.map((b) => [b.id, b.text]));
  const html = l.template.replace(/<!--cts:(\w+):(\w+)-->/g, (_, id, lg) => {
    if (lg !== 'en') return '';
    const t = at.get(id)?.[lang];
    if (!t) throw new Error(`${course.pages} unit ${n}: ${id} has no ${lang} text`);
    return t;
  });
  const u = read(`src/content/units-public/${course.pages}/${n}.json`);
  const talk = (u.sa || []).map((q) => { const t = (q.prompt || q.stem)?.[lang]; if (!t) throw new Error(`unit ${n}: a question has no ${lang} text`); return `<li>${t}</li>`; }).join('');
  return `<section class="unit" data-unit="${n}">${html}<div class="talk"><h2>${w.talk}</h2><ol>${talk}</ol></div></section>`;
}
const CSS = `@page{size:A4;margin:18mm 18mm 20mm}
body{font-family:Georgia,"Liberation Serif",serif;font-size:11.5pt;line-height:1.5;color:#1d1d1d;margin:0}
.cover{text-align:center;padding-top:55mm;break-after:page}.cover h1{font-size:28pt;line-height:1.2;margin:8mm 0 4mm;border:0}
.kicker{font-size:12pt;color:#6b4a1e}.sub{font-size:14pt;font-style:italic}.note{font-size:10pt;color:#444;margin:45mm 12mm 0}
.front{break-after:page}.toc{list-style:none;padding:0}.toc li{margin:0 0 2.5mm}
.unit,.exam{break-before:page}h1{font-size:19pt;line-height:1.25;margin:0 0 4mm;color:#5a1a2c}
h2{font-size:14.5pt;margin:7mm 0 2.5mm;break-after:avoid;color:#5a1a2c}h3{font-size:12.5pt;margin:5mm 0 2mm;break-after:avoid}
p{margin:0 0 3mm;orphans:3;widows:3}ul,ol{margin:0 0 3mm;padding-left:7mm}li{margin-bottom:1.5mm}
blockquote{margin:3mm 7mm;font-style:italic}table{border-collapse:collapse;font-size:10pt;margin:3mm 0}td,th{border:1px solid #999;padding:1.5mm 2mm;vertical-align:top}
figure{margin:5mm 0;break-inside:avoid}svg,img{max-width:100%;height:auto}.talk{border-top:1px solid #999;margin-top:8mm}.talk li{margin-bottom:3mm;break-inside:avoid}
.exam{font-size:10.5pt;line-height:1.35}.exam>ol>li{break-inside:avoid;margin-bottom:8px!important}.exam>ol{columns:2;column-gap:8mm}.exam h1{font-size:16pt}.answer-sheet{break-before:page}`;
const wrap = (title, body) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;
const cover = (sub, note) => `<section class="cover"><div class="kicker">${w.school}${lang === 'en' ? '' : '<br>Chapala Theological Seminary'}</div><h1>${esc(name)}</h1><p class="sub">${sub}</p><p>${course.units.length} ${w.units}</p><p class="note">${note}</p></section>`;
const list = (t, items) => `<h2>${t}</h2><ol>${items.map((x) => `<li>${x}</li>`).join('')}</ol>`;

const rows = buildUnitKeyRows({ root: '.' });
const exams = [];
for (const n of course.units) {
  const pre = `u:${course.pages}/${n}/mc/`;
  const qids = [...rows.keys()].filter((q) => q.startsWith(pre)).sort((a, b) => a.slice(pre.length) - b.slice(pre.length));
  const keys = new Map(qids.map((q) => [q, { key: JSON.parse(rows.get(q).data) }]));
  for (const [q, k] of keys) if (!k.key.prompt?.[lang] || k.key.options?.[lang]?.length !== k.key.options.en.length) throw new Error(`${q}: no complete ${lang} text`);
  exams.push(`<section class="exam">${await examBody(course, n, lang, { qids: { mc: qids } }, keys)}</section>`);
}

const { chromium } = await import('playwright');
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const print = async (file, title, html, tidy) => {
  const tab = await browser.newPage();
  await tab.setContent(html, { waitUntil: 'load' });
  if (tidy) await tab.evaluate(tidy);
  fs.mkdirSync(out, { recursive: true });
  await tab.pdf({ path: path.join(out, file), format: 'A4', preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font-size:8pt;color:#666;text-align:center;font-family:Arial,sans-serif">${esc(title)} · <span class="pageNumber"></span> / <span class="totalPages"></span></div>` });
  await tab.close();
  console.log(`wrote ${path.join(out, file)}`);
};
if (w.book) { const body = course.units.map(lesson).join('');
await print(`CTS_${lang.toUpperCase()}_${slug}_book.pdf`, `${name} · ${w.school}`,
  wrap(name, `${cover(w.book, w.note)}<section class="front">${list(w.useTitle, w.use)}<h2>${w.contents}</h2><ul class="toc"></ul></section>${body}`), () => {
    // What only works on the web page, the other languages' halves, and the exam card.
    document.querySelectorAll('.block-es,.lang-es,#howToAnswer,button,script').forEach((e) => e.remove());
    document.querySelectorAll('#questionsContainer').forEach((e) => (e.closest('.card') || e).remove());
    document.querySelectorAll('.unit h1,.unit h2,.unit h3').forEach((h) => {
      const t = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
      for (let x; (x = t.nextNode());) if (x.data.trim()) { x.data = x.data.replace(/^[^\p{L}\p{N}"“]+/u, ''); break; }
    });
    const toc = document.querySelector('.toc');
    document.querySelectorAll('.unit h1').forEach((h) => { const li = document.createElement('li'); li.textContent = h.textContent.replace(/^.*?—\s*/, ''); toc.append(li); });
  });
}
await print(`CTS_${lang.toUpperCase()}_${slug}_exams.pdf`, `${name} · ${w.packet}`,
  wrap(name, `${cover(w.packet, '')}<section class="front">${list(w.ruleTitle, w.rule)}</section>${exams.join('')}`));
await browser.close();
