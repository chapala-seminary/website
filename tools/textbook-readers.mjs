/* CTS Spanish translations of the assigned chapters of the full textbooks
 * (Dr. Cook, 10 Oct 2026): Blaikie on Joshua, Findlay on Galatians, Moule
 * on Romans. The Master's textbook exams (src/data/textbooks/staged/) may be
 * installed only when the student can read the assigned chapters in Spanish.
 *
 *   node tools/textbook-readers.mjs            # check (writes nothing)
 *   node tools/textbook-readers.mjs --write    # write public/textbooks/<Book>_Spanish.html
 *   node tools/textbook-readers.mjs --strict   # also fail on a chapter not yet translated
 *
 * Translations: docs/readers/textbooks/<book>/es/<ROMAN>.md, one per
 * assigned chapter, starting with a "## Capítulo ..." heading. The check
 * confirms every Spanish answer of the book's exam is in the Spanish text of
 * the chapter its question cites (or a listed alternate is).
 */
import fs from 'node:fs';
import path from 'node:path';
import { readerEditorialNotice } from './editorial-notices.mjs';
import { resolveKeysRoot } from './grading-keys-lib.mjs';
/* The staged banks are private (docs/answer-exposure-audit.md): assessment-keys/textbooks-src/staged. */
const STAGED = path.join(resolveKeysRoot('.') || '../assessment-keys', 'textbooks-src', 'staged');

const WRITE = process.argv.includes('--write'), STRICT = process.argv.includes('--strict');
const BOOKS = [
  { key: 'joshua', slug: 'joshua', title: 'El libro de Josué', sw: 'Kitabu cha Yoshua', pt: 'O livro de Josué', ta: 'யோசுவாவின் புத்தகம்', ht: 'Liv Jozye a', series: 'The Expositor’s Bible', author: 'William Garden Blaikie', year: '1893', gutenberg: 42319,
    english: 'CTSJoshua_Blaikie_English.html', out: 'public/textbooks/CTSJoshua_Blaikie_Spanish.html', room: 'CTSJoshReadings.html',
    bank: path.join(STAGED, 'joshua-blaikie.bank.v4-balanced.json'),
    groups: [['I', 'II', 'III'], ['X', 'XI'], ['XVIII', 'XIX', 'XX'], ['XXI', 'XXII', 'XXIII', 'XXIV', 'XXV', 'XXVI'], ['XXX', 'XXXI', 'XXXII', 'XXXIII']] },
  { key: 'galatians', slug: 'galatiansfindlay', title: 'La epístola a los Gálatas', sw: 'Waraka kwa Wagalatia', pt: 'A Epístola aos Gálatas', ta: 'கலாத்தியருக்கு எழுதின நிருபம்', ht: 'Lèt pou Galat yo', series: 'The Expositor’s Bible', author: 'George G. Findlay', year: '1888', gutenberg: 42645,
    english: 'CTSGalatians_Findlay_English.html', out: 'public/textbooks/CTSGalatians_Findlay_Spanish.html', room: 'CTSGalatiansReadings.html',
    bank: path.join(STAGED, 'galatians-findlay.bank.v2-balanced.json'),
    groups: [['IV'], ['X'], ['XIV', 'XVI'], ['XXII', 'XXV'], ['XXVI', 'XXVII']] },
  { key: 'romans', slug: 'romansmoule', title: 'La epístola de san Pablo a los Romanos', sw: 'Waraka wa Mtakatifu Paulo kwa Warumi', pt: 'A Epístola de São Paulo aos Romanos', ta: 'பவுல் ரோமருக்கு எழுதின நிருபம்', ht: 'Lèt apòt Pòl pou Women yo', series: 'The Expositor’s Bible', author: 'Handley C. G. Moule', year: '1894', gutenberg: 48858,
    english: 'CTSRomans_Moule_English.html', out: 'public/textbooks/CTSRomans_Moule_Spanish.html', room: 'CTSRomansReadings.html',
    bank: path.join(STAGED, 'romans-moule.bank.v3-balanced.json'),
    groups: [['III', 'VIII'], ['IX', 'XII'], ['XIV', 'XVII'], ['XX', 'XXIV'], ['XXV', 'XXIX']] },
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s)
  .replace(/\\\*/g, '*')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[^*\w])\*([^*\n]+)\*(?![*\w])/g, '$1<em>$2</em>')
  .replace(/^\[(\d+)\]/, '<sup>$1</sup>');
function render(md) {
  const out = []; let title = '';
  for (const block of md.replace(/\r/g, '').split(/\n{2,}/)) {
    const b = block.trim();
    if (!b) continue;
    if (/^## /.test(b)) { title = b.slice(3).trim(); continue; }
    if (/^### /.test(b)) { out.push(`<h3>${inline(b.slice(4).trim())}</h3>`); continue; }
    if (/^>/.test(b)) { out.push(`<blockquote>${b.split('\n').map((l) => inline(l.replace(/^>\s?/, ''))).join('<br>')}</blockquote>`); continue; }
    if (/^\[\d+\]/.test(b)) { out.push(`<p class="fn">${inline(b)}</p>`); continue; }
    out.push(`<p>${b.split('\n').map(inline).join('<br>')}</p>`);
  }
  return { title, html: out.join('\n') };
}
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();

/* Each language's page text. Spanish first (Dr. Cook, 10 Oct 2026); Swahili
   from docs/readers/textbooks/<book>/sw/ when that folder exists. */
const LANGS = {
  es: { suffix: 'Spanish', title: (b) => b.title, chapter: 'Capítulo', toc: 'Capítulos asignados', group: 'grupo', pending: 'En preparación: capítulos',
    kind: 'capítulos asignados en español, CTS', room: '← Sala de lecturas del curso', kicker: 'Libro de texto de maestría · capítulos asignados · traducción de CTS',
    note: (b) => `<b>Nota de CTS.</b> Traducción íntegra y fiel, párrafo por párrafo, de los capítulos asignados para el examen del libro de texto de maestría. Conserva las opiniones y la terminología del autor y de su época, que CTS no necesariamente comparte. Las citas bíblicas siguen la Reina-Valera 1960 cuando el pasaje es claramente el mismo. Los capítulos llevan la numeración de la edición inglesa (Project Gutenberg n.º ${b.gutenberg}).`,
    footer: (b) => `Traducción al español de Chapala Theological Seminary (Seminario Teológico de Chapala), 2026, de la obra original en inglés de ${esc(b.author)}, que es de dominio público. <a href="../${b.room}">Volver a la sala de lecturas</a>` },
  sw: { suffix: 'Swahili', title: (b) => b.sw, chapter: 'Sura', toc: 'Sura zilizoagizwa', group: 'kundi', pending: 'Zinaandaliwa: sura',
    kind: 'sura zilizoagizwa kwa Kiswahili, CTS', room: '← Chumba cha masomo cha kozi', kicker: 'Kitabu cha kiada cha shahada ya uzamili · sura zilizoagizwa · tafsiri ya CTS',
    note: (b) => `<b>Neno la CTS.</b> Tafsiri kamili na aminifu, aya kwa aya, ya sura zilizoagizwa kwa ajili ya mtihani wa kitabu cha kiada cha shahada ya uzamili. Inahifadhi maoni na istilahi za mwandishi na za wakati wake, ambazo CTS haikubaliani nazo lazima. Nukuu za Biblia zinafuata Biblia Takatifu (Union Version) pale kifungu kilipo wazi kuwa kilekile. Sura zinafuata namba za toleo la Kiingereza (Project Gutenberg na. ${b.gutenberg}).`,
    footer: (b) => `Tafsiri ya Kiswahili ya Chapala Theological Seminary (Seminari ya Kitheolojia ya Chapala), 2026, ya kazi asilia ya Kiingereza ya ${esc(b.author)}, ambayo ni mali ya umma. <a href="../${b.room}">Rudi kwenye chumba cha masomo</a>` },
  pt: { suffix: 'Portuguese', title: (b) => b.pt, chapter: 'Capítulo', toc: 'Capítulos indicados', group: 'grupo', pending: 'Em preparação: capítulos',
    kind: 'capítulos indicados em português, CTS', room: '← Sala de leituras do curso', kicker: 'Livro-texto do mestrado · capítulos indicados · tradução do CTS',
    note: (b) => `<b>Nota do CTS.</b> Tradução integral e fiel, parágrafo por parágrafo, dos capítulos indicados para a prova do livro-texto do mestrado. Conserva as opiniões e a terminologia do autor e de sua época, que o CTS não necessariamente compartilha. As citações bíblicas seguem a Almeida Revista e Corrigida quando a passagem é claramente a mesma. Os capítulos seguem a numeração da edição inglesa (Project Gutenberg n.º ${b.gutenberg}). Tradução feita com ajuda de IA e ainda em revisão; em caso de dúvida, compare com o inglês ou o espanhol e escreva para info@chapalaseminary.org.`,
    footer: (b) => `Tradução para o português do Chapala Theological Seminary (Seminário Teológico de Chapala), 2026, da obra original em inglês de ${esc(b.author)}, que é de domínio público. <a href="../${b.room}">Voltar à sala de leituras</a>` },
  ta: { suffix: 'Tamil', title: (b) => b.ta, chapter: 'அதிகாரம்', toc: 'ஒதுக்கப்பட்ட அதிகாரங்கள்', group: 'குழு', pending: 'தயாரிப்பில் உள்ளவை: அதிகாரங்கள்',
    kind: 'தமிழில் ஒதுக்கப்பட்ட அதிகாரங்கள், CTS', room: '← பாடத்தின் வாசிப்பு அறை', kicker: 'முதுநிலைப் பாடநூல் · ஒதுக்கப்பட்ட அதிகாரங்கள் · CTS மொழிபெயர்ப்பு',
    note: (b) => `<b>CTS குறிப்பு.</b> முதுநிலைப் பாடநூல் தேர்வுக்காக ஒதுக்கப்பட்ட அதிகாரங்களின் முழுமையான, உண்மையான, பத்திக்குப் பத்தி மொழிபெயர்ப்பு இது. ஆசிரியரின் கருத்துகளும் அவருடைய காலத்தின் சொற்களும் அப்படியே வைக்கப்பட்டுள்ளன; அவற்றை CTS அவசியமாக ஏற்றுக்கொள்வதில்லை. வேதவசனப் பகுதி தெளிவாக ஒன்றாக இருக்கும் இடங்களில் மேற்கோள்கள் தமிழ் யூனியன் (பழைய) மொழிபெயர்ப்பைப் பின்பற்றுகின்றன. அதிகார எண்கள் ஆங்கிலப் பதிப்பின்படி உள்ளன (Project Gutenberg எண் ${b.gutenberg}). இந்த மொழிபெயர்ப்பு AI உதவியுடன் தயாரிக்கப்பட்டது, இன்னும் சரிபார்க்கப்படுகிறது; சந்தேகம் இருந்தால் ஆங்கிலம் அல்லது ஸ்பானிஷ் பதிப்புடன் ஒப்பிட்டு, info@chapalaseminary.org க்கு எழுதுங்கள்.`,
    footer: (b) => `சாபாலா இறையியல் கல்லூரி (Chapala Theological Seminary), 2026 — ${esc(b.author)} ஆங்கிலத்தில் எழுதிய, பொதுவுடைமையில் உள்ள மூல நூலின் தமிழ் மொழிபெயர்ப்பு. <a href="../${b.room}">வாசிப்பு அறைக்குத் திரும்பு</a>` },
  ht: { suffix: 'HaitianCreole', title: (b) => b.ht, chapter: 'Chapit', toc: 'Chapit ki asiyen yo', group: 'gwoup', pending: 'Ap prepare: chapit',
    kind: 'chapit ki asiyen yo an kreyòl, CTS', room: '← Sal lekti kou a', kicker: 'Liv etid metriz · chapit ki asiyen yo · tradiksyon CTS',
    note: (b) => `<b>Nòt CTS.</b> Tradiksyon konplè e fidèl, paragraf pa paragraf, chapit ki asiyen pou egzamen liv etid metriz la. Li kenbe opinyon ak mo otè a ak mo epòk li, ke CTS pa fòseman dakò avè yo. Sitasyon Bib yo swiv Bib la (1985) lè pasaj la klèman menm nan. Chapit yo swiv nimewo edisyon angle a (Project Gutenberg n° ${b.gutenberg}). Tradiksyon sa a te fèt ak èd IA epi n ap revize l toujou; si yon mo pa klè, konpare ak angle oswa panyòl la, epi ekri nou nan info@chapalaseminary.org.`,
    footer: (b) => `Tradiksyon an kreyòl ayisyen Chapala Theological Seminary (Seminè Teyolojik Chapala) fè an 2026, sou zèv orijinal an angle ${esc(b.author)} ekri, ki nan domèn piblik. <a href="../${b.room}">Retounen nan sal lekti a</a>` },
};
function page(b, parts, missing, lang = 'es') {
  const L = LANGS[lang];
  const groupOf = (ch) => b.groups.findIndex((g) => g.includes(ch)) + 1;
  const toc = `<nav class="toc"><b>${L.toc}</b><ol>${parts.map((p) => `<li><a href="#chapter-${p.ch}">${esc(p.title || L.chapter + ' ' + p.ch)}</a> <span class="grp">· ${L.group} ${groupOf(p.ch)}</span></li>`).join('')}</ol>${missing.length ? `<p class="pending">${L.pending} ${missing.join(', ')}.</p>` : ''}</nav>`;
  const body = parts.map((p) => `<section id="chapter-${p.ch}">\n<h2>${esc(p.title || L.chapter + ' ' + p.ch)}</h2>\n${p.html}\n</section>`).join('\n');
  return `<!DOCTYPE html>
<!-- Written by tools/textbook-readers.mjs from docs/readers/textbooks/${b.key}/${lang}/: edit the translation there, then run node tools/textbook-readers.mjs --write. -->
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(L.title(b))} (${esc(b.author)}) — ${L.kind}</title>
<style>
  :root{--ink:#2b2124; --soft:#6f5b60; --line:#e6dccf; --paper:#fbf8f3; --accent:#7a4a1e; --note:#f3ebe0;}
  *{box-sizing:border-box;}
  body{margin:0; background:var(--paper); color:var(--ink); font-family:Georgia,"Times New Roman",serif; line-height:1.62; font-size:18px; -webkit-text-size-adjust:100%;}
  .wrap{max-width:44rem; margin:0 auto; padding:2rem 1.25rem 4rem;}
  header.doc{border-bottom:2px solid var(--line); padding-bottom:1.1rem; margin-bottom:1.4rem;}
  .kicker{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; font-size:.8rem; letter-spacing:.04em; text-transform:uppercase; color:var(--accent); margin:0;}
  h1{font-size:1.7rem; line-height:1.25; margin:.3rem 0 .4rem;}
  .by{color:var(--soft); font-style:italic; margin:0 0 .6rem;}
  .note{background:var(--note); border-left:3px solid var(--accent); padding:.9rem 1rem; margin:1.4rem 0; font-size:.95rem; line-height:1.55;}
  .toc{font-size:.95rem; margin:1rem 0 1.6rem;} .toc ol{margin:.3rem 0 0 1.2rem; padding:0;} .grp,.pending{color:var(--soft);}
  h2{font-size:1.3rem; margin:2.4rem 0 .4rem; padding-top:.6rem; border-top:2px solid var(--line);}
  h3{font-size:1.08rem; margin:1.6rem 0 .5rem;}
  p{margin:0 0 1rem;} p.fn{font-size:.9rem; color:#4a3f42;}
  blockquote{margin:1.2rem 0; padding:.2rem 0 .2rem 1rem; border-left:3px solid var(--line); color:#333;}
  .back{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; font-size:.9rem;}
  a{color:var(--accent);}
  footer.doc{margin-top:2.4rem; padding-top:1rem; border-top:2px solid var(--line); font-size:.84rem; color:var(--soft); line-height:1.5;}
</style>
</head>
<body>
<div class="wrap">
<p class="back"><a href="../${b.room}">${L.room}</a> · <a href="${b.english}">English edition</a></p>
<header class="doc">
<p class="kicker">${L.kicker}</p>
<h1>${esc(L.title(b))}</h1>
<p class="by">${esc(b.author)} · ${esc(b.series)} · ${esc(b.year)}</p>
</header>
${readerEditorialNotice(b.key, lang)}<div class="note"><p>${L.note(b)}</p></div>
${toc}
${body}
<footer class="doc">${L.footer(b)}</footer>
</div>
</body>
</html>
`;
}

let problems = 0;
for (const b of BOOKS) {
  const dir = `docs/readers/textbooks/${b.key}/es`;
  const chs = b.groups.flat();
  const parts = [], missing = [], texts = {};
  for (const ch of chs) {
    const f = path.join(dir, `${ch}.md`);
    if (!fs.existsSync(f)) { missing.push(ch); continue; }
    const md = fs.readFileSync(f, 'utf8');
    parts.push({ ch, ...render(md) });
    texts[ch] = fold(md);
  }
  if (missing.length && STRICT) problems++;
  const bank = JSON.parse(fs.readFileSync(b.bank, 'utf8'));
  let ok = 0, waiting = 0;
  for (const q of bank.questions) {
    const t = texts[q.source_chapter];
    if (t === undefined) { waiting++; continue; }
    const answers = [q.answer.es, ...(q.accept?.es || [])].map(fold);
    if (answers.some((a) => ` ${t} `.includes(` ${a} `))) ok++;
    else { console.error(`${b.key} ${q.id} (ch. ${q.source_chapter}): no Spanish answer of [${[q.answer.es, ...(q.accept?.es || [])].join(' / ')}] in the translation`); problems++; }
  }
  console.log(`${b.key}: ${chs.length - missing.length} of ${chs.length} chapters translated; ${ok} Spanish answers found${waiting ? `, ${waiting} on chapters not yet translated` : ''}`);
  if (WRITE && parts.length) { fs.writeFileSync(b.out, page(b, parts, missing)); console.log(`  wrote ${b.out}`); }
}
/* Later languages: the site's own textbook key (assessment-keys/textbooks/<slug>.json)
   holds each question's answer in that language and its group ("chapter"). */
const KEYS_ROOT = resolveKeysRoot('.') || '../assessment-keys';
for (const lang of Object.keys(LANGS).filter((l) => l !== 'es')) for (const b of BOOKS) {
  const dir = `docs/readers/textbooks/${b.key}/${lang}`;
  if (!fs.existsSync(dir)) continue;
  const chs = b.groups.flat(), parts = [], missing = [], texts = {};
  for (const ch of chs) {
    const f = path.join(dir, `${ch}.md`);
    if (!fs.existsSync(f)) { missing.push(ch); continue; }
    const md = fs.readFileSync(f, 'utf8');
    parts.push({ ch, ...render(md) });
    texts[ch] = fold(md);
  }
  if (missing.length && STRICT) problems++;
  const keyFile = path.join(KEYS_ROOT, 'textbooks', `${b.slug}.json`);
  let ok = 0, waiting = 0;
  for (const [i, q] of (fs.existsSync(keyFile) ? JSON.parse(fs.readFileSync(keyFile, 'utf8')).test.questions : []).entries()) {
    const group = b.groups[q.chapter - 1] || [];
    if (!q.answer?.[lang]) continue;
    if (group.some((ch) => texts[ch] === undefined)) { waiting++; continue; }
    const t = ' ' + group.map((ch) => texts[ch]).join(' ') + ' ';
    const answers = [q.answer[lang], ...(q.accept?.[lang] || [])].map(fold);
    /* Tamil joins case endings to the word (dropping a final -u or pulli), so an answer may begin a longer word. */
    const taStem = (a) => (a.length > 3 ? a.replace(/[\u0BC1\u0BCD]$/u, '') : a); // அழைப்பு → அழைப்பை, ஐக்கியம் → ஐக்கியமாய்
    if (answers.some((a) => (lang === 'ta' ? t.includes(` ${taStem(a)}`) : t.includes(` ${a} `)))) ok++;
    else { console.error(`${b.key} ${lang} question ${i + 1} (group ${q.chapter}): no answer of [${[q.answer[lang], ...(q.accept?.[lang] || [])].join(' / ')}] in the translation`); problems++; }
  }
  console.log(`${b.key} (${lang}): ${chs.length - missing.length} of ${chs.length} chapters translated; ${ok} answers found${waiting ? `, ${waiting} on chapters not yet translated` : ''}`);
  const out = b.out.replace('_Spanish.html', `_${LANGS[lang].suffix}.html`);
  if (WRITE && parts.length) { fs.writeFileSync(out, page(b, parts, missing, lang)); console.log(`  wrote ${out}`); }
}
if (problems) { console.error(`FAIL: ${problems} problem(s)`); process.exit(1); }
console.log('PASS');
