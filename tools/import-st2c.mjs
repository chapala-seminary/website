/* Systematic Theology II: Contextual (CTSST2C, 12 units, Dr. Cook,
 * 23 Dec 2026): the course JTS students take in the place of Systematic
 * Theology II. Offered on the JTS track only, and in English only for now (the
 * card says both: src/content.config.ts `track` and `languages`), so the other
 * languages show the English with the usual notice.
 *
 *   node tools/import-st2c.mjs <sources> <assessment-keys> [--write]
 *
 * One command for the whole course, to run again after any correction: it
 * rewrites every file it owns and then every generated file that follows
 * (private units, catalog, certificate names, room notices, CMS, baseline).
 * Sources, never in this repository:
 *   units/U<n>-en-lesson.md, U<n>-en-exam.md   as tools/import-electives.mjs parses them
 *   textbook/intro.md, excerpt-1..5.md, test-*.json   (8 questions an excerpt)
 *   readings/reading-1..5.md, test-1..5.json          (8 questions a reading)
 *   course/paper-topics.md                            the six topics of the paper
 * Every answer goes to <assessment-keys> (units/, textbooks/, readings/) and
 * nowhere else.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseLesson, parseExam } from './import-electives.mjs';

const PREFIX = 'CTSST2C', SLUG = 'st2c', UNITS = 12;
/* The names of its other parts. The pages are held where the JTS track is closed (worker/jts-gate.js). */
const BOOK = 'theologyincontext', BOOK_PAGE = 'CTSTextbookTheologyInContext', READINGS = 'contextreadings', ROOM = `${PREFIX}Readings`, PAPER = 'st2cpaper';
const TITLE = 'Systematic Theology II: Contextual';
const ABOUT = 'Christian doctrine studied beside the questions of the Caribbean, Africa and Latin America: suffering and justice, the spirit world, liberation and Black theology, and a biblical response.';
/* In the other languages the card shows the English until it is translated. */
const inEnglish = (s) => ({ en: s, es: s, fr: s });
const CARD = {
  code: PREFIX, entry: `${PREFIX}Unit1.html`, engine: true, group: 'theology-doctrine-and-discipleship', order: 21,
  title: inEnglish(TITLE), description: inEnglish(ABOUT), track: 'jts', languages: ['en'],
};
const FROM = '2027-01-01T06:00:00Z';   // every course oral (Dr. Cook, 12 Dec 2026); the two tests and the paper as Systematic Theology II's
const PROF = '<strong>Professor:</strong> Dr. Wayne Cook | <strong>Director:</strong> Dr. Ted Rogers';
const EXAM_INTRO = 'This exam has three parts: 20 multiple-choice questions, 10 fill-in-the-blank questions and 10 short-answer questions. All three are required on this track.';

/* ---- the unit ------------------------------------------------------------ */
function lessonFile(n, L) {
  const blocks = [];
  const hole = (type, text) => {
    const id = 'b' + String(blocks.length + 1).padStart(3, '0');
    blocks.push({ id, type, text: { en: text } });
    return `<!--cts:${id}:en-->`;
  };
  // No language class on the text: the page in another language then shows the English, never an empty lesson.
  const body = (it) => it.type === 'heading' ? `<h${it.level}>${hole('heading', it.text)}</h${it.level}>`
    : `<p${it.type === 'scripture' ? ' class="scripture" style="font-style:italic;"' : ''}>${hole(it.type, it.text)}</p>`;
  const template = `<div class="container">
<div class="card">
    <h1>${hole('title', `${TITLE} — Unit ${n}: ${L.title}`)}</h1>
    <p>${hole('prose', PROF)}</p>
</div>
<div class="card">
${L.items.map(body).join('\n')}
</div>
<div class="card">
    <h2>${hole('heading', `Unit ${n} Exam`)}</h2>
    <p>${hole('prose', EXAM_INTRO)}</p>
    <div id="questionsContainer"></div>
    <div style="margin-top:20px;">
        <button id="submitExamBtn" class="small">${hole('label', 'Submit Exam &amp; Check Pass')}</button>
        <button id="resetExamBtn" class="small" style="background:#8a1f1f;">${hole('label', 'Reset')}</button>
        <div id="examResult" style="margin-top:15px; font-weight:bold;"></div>
        <div id="mcBankedNotice" style="margin-top:10px; font-size:0.9rem; color:#1f6b3b; display:none;"></div>
    </div>
</div>
</div>
${fs.existsSync(`src/body/rooms/${PREFIX}Readings.html`) ? '\n<!--cts-part:honours-->\n' : ''}`;
  return { course: PREFIX, unit: n, sourceLang: 'en', langs: ['en'], template, blocks };
}

/* A short answer must not pass by repeating its question (tools/import-st2.mjs keeps the same rule). */
const norm = (x) => ` ${String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `;
const inPrompt = (form, prompt) => !!norm(form).trim() && norm(prompt).includes(norm(form).trim());
function saKeys(q, where, notes) {
  const hits = (groups) => groups.filter((g) => g.some((f) => inPrompt(f, q.prompt))).length;
  let groups = q.keywords;
  if (hits(groups) >= 3) groups = groups.map((g) => { const kept = g.filter((f) => !inPrompt(f, q.prompt)); return kept.length ? kept : g; });
  const left = hits(groups), key = { keywords: { en: groups.map((g) => (g.length === 1 ? g[0] : g)) }, model: { en: q.model } };
  if (left >= 3) { if (left < groups.length) key.minHits = left + 1; else notes.push(`${where}: the question passes as its own answer; change its keywords`); }
  return key;
}
function unitFiles(n, L, E, unitTitles, notes) {
  const pub = {
    course: SLUG, pagePrefix: PREFIX, unit: n, totalUnits: UNITS,
    title: `CTS ${TITLE} — Unit ${n}: ${L.title}`,
    bodyClass: 'lang-en', styles: [], scripts: ['cts-lang.js', 'cts-track.js', 'cts-curriculum.js'],
    prevHref: n === 1 ? null : `${PREFIX}Unit${n - 1}.html`,
    nextHref: n === UNITS ? `${PREFIX}Certificate.html` : `${PREFIX}Unit${n + 1}.html`,
    filePrefix: PREFIX, unitTitles: { en: unitTitles, es: unitTitles },
    sourceLang: 'en', langs: ['en'],
    mc: E.mc.map((q) => ({ stem: { en: q.stem }, options: { en: q.options } })),
    sa: E.sa.map((q) => ({ prompt: { en: q.prompt } })),
    fill: E.fill.map((q) => ({ prompt: { en: q.prompt } })),
  };
  const keys = {
    source: `st2c U${n}`,
    mc: E.key.map((k) => ({ answer: k })),
    sa: E.sa.map((q, i) => saKeys(q, `U${n} short answer ${i + 1}`, notes)),
    fill: E.fill.map((q) => ({ answer: { en: q.acc[0] }, ...(q.acc.length > 1 ? { accept: { en: q.acc.slice(1) } } : {}) })),
  };
  return { pub, keys };
}

/* The certificate page, from Systematic Theology II's: the same 12 units. */
export function certificate(unitTitles) {
  let h = fs.readFileSync('public/CTSST2Certificate.html', 'utf8');
  const rep = (a, b) => { if (!h.includes(a)) throw new Error(`public/CTSST2Certificate.html changed: "${a.slice(0, 50)}"`); h = h.split(a).join(b); };
  const old = JSON.parse(fs.readFileSync('src/content/courses/CTSST2.json', 'utf8')).title;
  rep(old.en, TITLE); rep(old.es, TITLE); rep(old.fr, TITLE);
  rep("const COURSE = 'st2';", `const COURSE = '${SLUG}';`);
  rep('CTSST2Unit', `${PREFIX}Unit`);
  rep('bilingual self-study course', 'self-study course'); rep('curso bilig&uuml;e de autoestudio', 'curso de autoestudio');
  rep('A 12-unit bilingual course (English NKJV / Spanish RVG)', 'A 12-unit course (NKJV)');
  rep('Un curso biling&uuml;e de 12 unidades (Ingl&eacute;s NKJV / Espa&ntilde;ol RVG)', 'Un curso de 12 unidades (NKJV)');
  for (const l of ['En', 'Es']) {
    const line = new RegExp(`const unitTitles${l} = \\[[^\\]]*\\];`);
    if (line.test(h)) h = h.replace(line, () => `const unitTitles${l} = ${JSON.stringify(unitTitles)};`);
    else if (l === 'En') throw new Error('public/CTSST2Certificate.html has no unitTitlesEn');
  }
  return h;
}

/* ---- Markdown to HTML, for the textbook and the readings ------------------- */
export function inline(s) {
  return s.trim().replace(/&(?!amp;|lt;|gt;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\*\*((?:[^*]|\*[^*]+\*)+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*(?=\S)([^*]+?)\*(?!\w)/g, '$1<em>$2</em>').replace(/\s+/g, ' ');
}
/* Blocks: { h: level, text } | { p } | { ul: [] } | { ol: [] } | { rule }. One paragraph or item a line. */
function blocks(text) {
  const out = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const l = raw.trim(); let m;
    if (!l) { out.push(null); continue; }
    if ((m = /^(#{1,4})\s+(.*)$/.exec(l))) out.push({ h: m[1].length, text: inline(m[2]) });
    else if (/^-{3,}$/.test(l)) out.push({ rule: true });
    else if ((m = /^([-*]|\d+\.)\s+(.*)$/.exec(l))) {
      const kind = /\d/.test(m[1]) ? 'ol' : 'ul', last = out.filter(Boolean).at(-1);
      if (last?.[kind]) last[kind].push(inline(m[2])); else out.push({ [kind]: [inline(m[2])] });
    } else out.push({ p: inline(l.replace(/^>\s*/, '')) });
  }
  return out.filter(Boolean);
}
const flow = (b) => b.p ? `<p>${b.p}</p>` : b.ul ? `<ul>${b.ul.map((x) => `<li>${x}</li>`).join('')}</ul>` : b.ol ? `<ol>${b.ol.map((x) => `<li>${x}</li>`).join('')}</ol>` : '';

/* Forty questions, eight a part; the public half and the private half. */
function bank(files, group, parts, where, notes) {
  const qs = files.flatMap((f) => { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return (j.questions || j).map((q) => ({ ...q, part: q.excerpt ?? q.reading ?? j.reading })); })
    .sort((a, b) => a.part - b.part);
  for (let p = 1; p <= parts; p++) { const n = qs.filter((q) => q.part === p).length; if (n !== 8) throw new Error(`${where} ${p}: ${n} questions, not 8`); }
  if (qs.length !== parts * 8) throw new Error(`${where}: a question on a part that is not there`);
  qs.forEach((q, i) => { if (String(q.prompt).split('____').length !== 2 || !q.answer) throw new Error(`${where} question ${i + 1}: one blank and an answer, please`); });
  /* The grader ignores capitals, accents, punctuation and a leading article (public/assets/js/cts-fill.js), so an
     alternate that differs only there is dropped. At most five answers in all (tools/verify-textbooks.mjs). */
  const bare = (x) => norm(x).trim().replace(/^(?:a|an|the) /, '');
  const accept = (q, i) => {
    const seen = new Set([bare(q.answer)]), out = (q.accept || []).map((x) => x.trim()).filter((x) => bare(x) && !seen.has(bare(x)) && seen.add(bare(x)));
    if (out.length > 4) notes.push(`${where}, question ${i + 1}: ${out.length} alternates; only the first four are kept`);
    return out.slice(0, 4);
  };
  const draw = parts * 4, pub = { draw, pass: Math.ceil(draw * 0.9), [group === 'chapter' ? 'perChapter' : 'perReading']: 4,
    questions: qs.map((q) => ({ prompt: { en: q.prompt }, [group]: q.part })) };
  return { pub, keys: { questions: qs.map((q, i) => { const alt = accept(q, i); return { prompt: { en: q.prompt }, answer: { en: q.answer }, ...(alt.length ? { accept: { en: alt } } : {}), [group]: q.part }; }) } };
}

/* ---- the textbook: Augustine's Enchiridion --------------------------------- */
function textbook(dir, notes) {
  const read = (f) => blocks(fs.readFileSync(path.join(dir, f), 'utf8'));
  const part = (list, n, strip) => {
    const title = list.find((b) => b.h === 1).text.replace(strip, '');
    let sub = 0;
    // every h2 is an assigned excerpt (tools/exam-review.mjs counts them), so the introduction to the book is an h3
    return (n ? `<h2 id="en-${n}">${n}. ${title}</h2>` : `<h3 id="en-0">${title}</h3>`) + list.filter((b) => b.h !== 1 && !b.rule)
      .map((b) => (b.h === 2 ? `<h3 id="en-${n}-${++sub}">${b.text}</h3>` : b.h ? `<h4>${b.text}</h4>` : flow(b))).join('');
  };
  const body = [part(read('intro.md'), 0, ''), ...[1, 2, 3, 4, 5].map((n) => part(read(`excerpt-${n}.md`), n, /^Textbook Excerpt \d+:\s*/))].join('');
  const tests = fs.readdirSync(dir).filter((f) => /^test.*\.json$/.test(f)).sort().map((f) => path.join(dir, f));
  const { pub, keys } = bank(tests, 'chapter', 5, 'textbook excerpt', notes);
  const numbers = fs.readdirSync('src/content/textbooks').filter((f) => f !== `${BOOK}.json`).map((f) => JSON.parse(fs.readFileSync(`src/content/textbooks/${f}`, 'utf8')).number);
  // its number stays the same on a new import, unless another book has taken it
  const own = `src/content/textbooks/${BOOK}.json`, kept = fs.existsSync(own) ? JSON.parse(fs.readFileSync(own, 'utf8')).number : null;
  return { keys, book: {
    slug: BOOK, page: BOOK_PAGE, course: PREFIX, number: kept && !numbers.includes(kept) ? kept : Math.max(...numbers) + 1,
    title: inEnglish('Augustine, Enchiridion on Faith, Hope and Love (assigned excerpts)'),
    subtitle: inEnglish('Five assigned excerpts on creation and evil, sin and grace, Christ the Mediator, the Church, and the last things'),
    credits: inEnglish('Augustine of Hippo (354–430) · translated by J. F. Shaw (1873) · Notes compiled by AI under the supervision of Chapala Theological Seminary'),
    edition: 'J. F. Shaw translation, 1873 / CTS edition 2026', files: { excerpts: true }, requiredFrom: FROM, keys: 'private', langs: ['en'],
    body: { en: body }, test: pub } };
}

/* ---- the reading room ------------------------------------------------------- */
function reading(file, n) {
  const list = blocks(fs.readFileSync(file, 'utf8'));
  // the digest begins under "Digest", or where its title is given a second time
  const at = list.findIndex((b, i) => (b.h === 2 && /^(?:the )?digest$/i.test(b.text)) || (i > 0 && b.h === 1));
  const head = list.slice(0, Math.max(at, 0)), card = head.findIndex((b) => b.h && /^card(?: summary)?$/i.test(b.text));
  if (at < 0 || card < 0) throw new Error(`${file}: needs "Card summary" and "Digest" headings`);
  const facts = {};
  for (const line of head.flatMap((b) => b.ul || (b.p ? [b.p] : []))) { const m = /^<strong>([^<:]+):<\/strong>\s*(.*)$/.exec(line); if (m) facts[m[1].toLowerCase()] = m[2]; }
  const first = head[0].text.replace(/^Reading \d+\s*[:·.]\s*/, ''), second = head.find((b) => b.h === 2 && b !== head[card] && b.text !== 'Sources')?.text;
  const rest = list.slice(at + 1), rule = rest.findIndex((b) => b.rule);
  const work = facts.title || second || first;
  const r = {
    n, label: second ? `Reading ${n} · ${first}` : `Reading ${n}`, title: second || first, caption: facts.summary || head[card + 1].p, author: facts.author || (facts.byline || '').replace(/^A CTS digest of /, ''),
    byline: facts.byline || `A CTS digest of ${facts.author}, <em>${work}</em>`,
    chips: (facts.chips || facts.topics || '').split(/\s*[·;]\s*/).filter(Boolean),
    links: [...JSON.stringify(head).split('Used for checking')[0].matchAll(/https?:[^\s"<)\\]+/g)].map((m) => m[0]).filter((x, i, all) => all.indexOf(x) === i),
    work,
  };
  if (!r.caption || !r.author || !r.links.length || rule < 0) throw new Error(`${file}: needs a card summary, an author, a link to the full work, and a "---" before its source note`);
  // what the digest says of itself before it starts: its line of introduction, its source, its topics
  const body = rest.slice(0, rule);
  let sub = 'A Chapala Theological Seminary reading', m;
  while (body[0]?.p && !/^<strong>A word before/i.test(body[0].p)) {
    if ((m = /^<em>([^<]*)<\/em>$/.exec(body[0].p))) sub = m[1];
    else if (/^A CTS digest of /.test(body[0].p)) r.byline = body[0].p;
    else if ((m = /^Topics:\s*(.*)$/.exec(body[0].p))) r.chips = m[1].split(/\s*\|\s*/);
    else break;
    body.shift();
  }
  let html = `<header class="dg-doc">\n<h1>${r.title}</h1>\n<p class="dg-sub">${sub}</p>\n<p class="dg-src">${r.byline}</p>\n<ul class="dg-chips">\n${r.chips.map((c) => `<li>${c}</li>`).join('\n')}\n</ul>\n</header>\n`;
  body.forEach((b, i) => {
    const m = b.h && /^(\d+)\.\s+(.*)$/.exec(b.text);
    if (b.h) html += m ? `<h2><span class="dg-n">${m[1]}.</span>${m[2]}</h2>\n` : `<h2>${b.text}</h2>\n`;
    else if (i === 0 && /^<strong>A word before/i.test(b.p || '')) html += `<div class="dg-note">\n${b.p}\n</div>\n`;
    else if (b.ol && i === body.length - 1) html += `<div class="dg-reflect">\n${flow(b)}\n</div>\n`;
    else html += flow(b) + '\n';
  });
  r.digest = html + `<footer class="dg-doc">\n${rest.slice(rule + 1).map(flow).join('\n')}\n</footer>`;
  return r;
}
/* The room on the Worship room's markup, as tools/build-elective-readings.mjs makes one. The interface is in
   English and Spanish as on every room; the digests are marked English, so other languages show them as such. */
function room(list) {
  const MODEL = fs.readFileSync('src/body/rooms/CTSWorshipReadings.html', 'utf8');
  const cut = (from, to, where) => {
    const a = MODEL.indexOf(from), b = to == null ? MODEL.length : MODEL.indexOf(to, a + from.length);
    if (a < 0 || b < 0) throw new Error(`the model room CTSWorshipReadings.html changed: no ${where}`);
    return MODEL.slice(a, to == null ? b : b + to.length);
  };
  const honors = cut('<div class="notice">\n    <span class="lang-en block"><strong>Honors option:</strong>', '\n  </div>', 'honors notice');
  const counter = cut('<div class="counter">', '</div>', 'counter');
  const summary = cut('<details class="digest-inline"><summary>', '<div class="dg-scroll">', 'digest summary');
  const pick = cut('<label class="pick">', '</label>', 'select box');
  const tail = cut('  <div class="notice">\n    <span class="lang-en block"><strong>Honor attestation:</strong>', null, 'attestation notice and script');
  const en = (t) => `<span class="lang-en">${t}</span>`;
  const cards = list.map((r) => `    <article class="reading">
      <div class="num">${en(r.label)}</div>
      <h3>${en(r.title)}</h3>
      <div class="byline">${en(r.byline)}</div>
      <p class="lang-en">${r.caption}</p>
      <div class="actions">
        ${summary}<div class="lang-en block dg-block">
${r.digest}
</div></div></details>
        ${pick}
      </div>
    </article>`).join('\n\n');
  return `${honors}

  <div class="notice">
    <span class="lang-en block"><strong>On this site:</strong> Each of the five readings is a Chapala Theological Seminary digest, in English. Every one opens on this page, with nothing to download. Each card names the work its digest is made from.</span>
  </div>

  ${counter}

  <div class="grid" id="cts-readings">

${cards}

  </div>
<!-- CTS-ATTEST: the honours-reading attestation, written by tools/reading-rooms.mjs; edit there -->
<!-- /CTS-ATTEST -->

<!-- CTS-SHELF: the public-domain shelf, written by tools/reading-rooms.mjs from src/data/reading-shelf.json; edit there -->
<!-- /CTS-SHELF -->

${tail}`;
}
const shelfEntry = (id, locus, name, byline, caption, links) => ({ id: String(id), titleEn: name.replace(/<[^>]+>/g, ''), titleEs: name.replace(/<[^>]+>/g, ''),
  locusEn: locus, locusEs: locus, locusFr: locus, nameEn: name, nameEs: name, nameFr: name, byline, captionEn: caption, captionEs: caption, captionFr: caption, links: links.map((href) => ({ href })) });

/* ---- the paper --------------------------------------------------------------- */
function paper(file) {
  const text = fs.readFileSync(file, 'utf8');
  const topics = [...text.matchAll(/^\d+\.\s+`([a-z]+)`\s+(.*)$/gm)].map((m) => { const en = m[2].replace(/\*\*/g, '').trim(); return { id: m[1], en, es: en }; });
  if (topics.length !== 6) throw new Error(`${file}: ${topics.length} topics, not 6`);
  const like = JSON.parse(fs.readFileSync('src/content/papers/st2paper.json', 'utf8'));   // the same rubric, lengths and pass mark
  const title = inEnglish(`${TITLE}: Ministry Assignment`);
  return { ...like, slug: PAPER, course: PREFIX, page: `${PREFIX}Paper`, title, requiredFrom: FROM, topics };
}

function main() {
  const argv = process.argv.slice(2), args = argv.filter((a) => !a.startsWith('--'));
  const WRITE = argv.includes('--write');
  if (args.length !== 2) { console.error('usage: node tools/import-st2c.mjs <sources> <assessment-keys> [--write]'); process.exit(2); }
  const [SRC, KEYS] = args.map((a) => path.resolve(a)), notes = [];
  const source = (n, what) => fs.readFileSync(path.join(SRC, 'units', `U${n}-en-${what}.md`), 'utf8');
  const units = Array.from({ length: UNITS }, (_, i) => ({ L: parseLesson(source(i + 1, 'lesson'), `U${i + 1} lesson`), E: parseExam(source(i + 1, 'exam'), `U${i + 1} exam`) }));
  const unitTitles = units.map((u, i) => `Unit ${i + 1} - ${u.L.title}`);
  const tb = textbook(path.join(SRC, 'textbook'), notes);
  const readings = Array.from({ length: 5 }, (_, i) => reading(path.join(SRC, 'readings', `reading-${i + 1}.md`), i + 1));
  const rd = bank(readings.map((r) => path.join(SRC, 'readings', `test-${r.n}.json`)), 'reading', 5, 'reading', notes);
  const task = paper(path.join(SRC, 'course', 'paper-topics.md'));
  const files = units.map(({ L, E }, i) => unitFiles(i + 1, L, E, unitTitles, notes));
  console.log(`${PREFIX}: ${UNITS} units, textbook (40 questions), 5 readings (40 questions), paper (${task.topics.length} topics) read${WRITE ? '' : '; nothing written, add --write'}`);
  for (const x of notes) console.log(`  - ${x}`);
  if (!WRITE) return;

  if (!fs.existsSync(path.join(KEYS, 'units'))) { console.error(`${KEYS} is not an assessment-keys checkout (no units/)`); process.exit(2); }
  const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const put = (f, o, indent = 1) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o, null, indent) + '\n'); };
  const change = (f, edit, indent) => { const o = json(f); edit(o); put(f, o, indent); };

  put(`src/content/courses/${PREFIX}.json`, CARD, 2);
  put(`public/${PREFIX}Certificate.html`, certificate(unitTitles));
  put(`src/content/textbooks/${BOOK}.json`, tb.book);
  put(path.join(KEYS, 'textbooks', `${BOOK}.json`), { slug: BOOK, test: tb.keys });
  put(`src/content/readings/${READINGS}.json`, { slug: READINGS, page: ROOM, course: PREFIX, kind: 'reading', title: inEnglish(`${TITLE}: Required Readings`),
    room: inEnglish(`the five readings in the ${TITLE} Reading Room`), requiredFrom: FROM, source: { file: `assessment-keys/readings/${READINGS}.json`, course: TITLE }, langs: ['en'], test: rd.pub, keys: 'private' });
  put(path.join(KEYS, 'readings', `${READINGS}.json`), { slug: READINGS, test: rd.keys });
  put(`src/content/papers/${PAPER}.json`, task);
  put(`src/body/rooms/${ROOM}.html`, room(readings));
  change('src/data/rooms.json', (o) => { o.rooms[ROOM] = { course: PREFIX, title: `CTS ${TITLE} — Supplemental Reading Room`, kind: 'room', heading: o.rooms.CTSWorshipReadings.heading, tagline: inEnglish(TITLE) }; });
  change('src/data/reading-shelf.json', (o) => {
    o.rooms[ROOM] = { shelfEn: 'Full Texts of the Books Behind This Room', shelfEs: 'Textos completos de los libros de esta sala', source: 'Public-domain works behind the course textbook and the digests (Dec 2026).', entries: [
      shelfEntry(1, 'Full text · Textbook', 'Augustine, <em>Enchiridion on Faith, Hope and Love</em>', 'Augustine of Hippo · translated by J. F. Shaw', 'The whole handbook from which the five textbook excerpts are taken.', ['https://www.ccel.org/ccel/schaff/npnf103.iv.ii.html']),
      ...readings.map((r, i) => shelfEntry(i + 2, `Full text · Reading ${r.n}`, `<em>${r.work}</em>`, r.author, `The whole work behind Reading ${r.n}.`, r.links))] };
  });
  // the order of the schedule is by name; the paper is dated only while src/data/paper-pilot.json lists it
  change('src/data/paper-pilot.json', (o) => { if (!o.papers.includes(PAPER)) o.papers = [...o.papers, PAPER].sort((a, b) => (a < b ? -1 : 1)); });
  change('src/data/required-from.json', (o) => {
    for (const slug of [`oral-${PREFIX.toLowerCase()}`, BOOK, READINGS, PAPER]) o[slug] ??= FROM;
    const sorted = Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1));
    for (const [k, v] of sorted) { delete o[k]; o[k] = v; }
  }, 2);
  units.forEach(({ L }, i) => {
    const n = i + 1, { pub, keys } = files[i], pf = `src/content/units-public/${PREFIX}/${n}.json`, kf = path.join(KEYS, 'units', PREFIX, `${n}.json`);
    // a rubric written since the last import is kept, but only for the same question
    if (fs.existsSync(kf) && fs.existsSync(pf)) {
      const old = json(kf), was = json(pf);
      keys.sa.forEach((q, j) => { if (old.sa?.[j]?.rubric && was.sa?.[j]?.prompt.en === pub.sa[j].prompt.en) q.rubric = old.sa[j].rubric; });
    }
    put(`src/content/lessons/${PREFIX}/${n}.json`, lessonFile(n, L));
    put(pf, pub); put(kf, keys);
  });

  /* What follows from these files, in the order each needs the one before. */
  for (const step of [['private-units.mjs'], ['gen-worker-catalog.mjs'], ['build-cert-names.mjs'], ['room-test-notices.mjs', '--write'], ['reading-rooms.mjs'], ['add-certificate-french.mjs'], ['build-cms-config.mjs'], ['content-baseline.mjs', '--write']]) {
    const out = execFileSync(process.execPath, [`tools/${step[0]}`, ...step.slice(1)], { encoding: 'utf8', env: { ...process.env, ASSESSMENT_KEYS: KEYS }, maxBuffer: 1 << 26 });
    console.log(`${step[0]}: ${out.trim().split('\n').at(-1).slice(0, 160)}`);
  }
  // content-baseline.mjs writes one line; the private repository keeps the file one entry a line
  const base = path.join(KEYS, 'content-baseline.json');
  fs.writeFileSync(base, JSON.stringify(json(base), null, 1));
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main();
