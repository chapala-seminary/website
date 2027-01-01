#!/usr/bin/env node
/* The whole assigned chapters of a public-domain textbook whose book page
 * carries only five short passages (files: {excerpts: true}); first
 * 1 Peter, then John, Acts, and Ruth and Esther (Dr. Cook, 24 to 29 Dec 2026).
 *
 *   node tools/whole-chapter-books.mjs           # check: sources, pages and links agree
 *   node tools/whole-chapter-books.mjs --write   # write the pages and the book page's opening section
 *
 * Sources: docs/readers/textbooks/<key>/<lang>/<CHAPTER>.md ("## title", then
 * paragraphs; "> " lines are verse). The English 1 Peter has every chapter of
 * that letter; everything else has the assigned chapters. John's chapters are
 * named by volume (1-VII, 2-IX), since both volumes number from I; Acts the
 * same, and Ruth (1-) and Esther (2-). A passage left out of a chapter is
 * marked there in brackets, and the page's note says so (cut: true). Pages:
 * public/textbooks/<file>_<Language>.html, linked from body.<lang> of
 * src/content/textbooks/<slug>.json.
 *
 * The textbook test is unchanged: its forty questions are on the five
 * passages, which stay on the book page and stand word for word in the
 * chapters. The check confirms that, paragraph counts against the English,
 * and (when assessment-keys is at hand) that every answer is in the chapters.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { resolveKeysRoot } from './grading-keys-lib.mjs';

const WRITE = process.argv.includes('--write');
const LANGS = ['en', 'es', 'fr', 'sw', 'pt', 'ta', 'ht'];
const SUFFIX = { en: 'English', es: 'Spanish', fr: 'French', sw: 'Swahili', pt: 'Portuguese', ta: 'Tamil', ht: 'HaitianCreole' };
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII'];
const BOOKS = [{
  key: '1peter', slug: 'firstpeter', file: 'CTS1Peter_Lumby', author: 'J. Rawson Lumby', year: '1893', gutenberg: 42273,
  assigned: ['I', 'IV', 'VI', 'VIII', 'IX', 'X', 'XI', 'XIV', 'XVI', 'XVIII'],
  title: { en: 'The Epistles of St. Peter: the First Epistle', es: 'Las epístolas de San Pedro: la primera epístola', fr: 'Les épîtres de saint Pierre : la première épître', sw: 'Nyaraka za Mtume Petro: Waraka wa Kwanza', pt: 'As epístolas de São Pedro: a primeira epístola', ta: 'பேதுருவின் நிருபங்கள்: முதலாம் நிருபம்', ht: 'Lèt apòt Pyè yo: premye lèt la' },
  // the author's name as the opening sentence of the book page has it
  of: { en: 'Lumby’s commentary', es: 'del comentario de Lumby', fr: 'du commentaire de Lumby', sw: 'za ufafanuzi wa Lumby', pt: 'do comentário de Lumby', ta: 'லம்பியின் விளக்கவுரையில்', ht: 'nan kòmantè Lumby a' },
  english: ROMAN, about: 'whole',
}, {
  key: 'john', slug: 'john', file: 'CTSJohn_Dods', author: 'Marcus Dods', year: '1891', gutenberg: '33151, 33288',
  assigned: ['1-I', '1-VII', '1-XII', '1-XIV', '1-XVII', '1-XXIII', '2-IX', '2-XIV', '2-XXI', '2-XXIII'],
  title: { en: 'The Gospel of St. John', es: 'El Evangelio de San Juan', fr: 'L’Évangile de saint Jean', sw: 'Injili ya Yohana', pt: 'O Evangelho de São João', ta: 'யோவான் எழுதின சுவிசேஷம்', ht: 'Levanjil Jan an' },
  of: { en: 'Dods’s commentary', es: 'del comentario de Dods', fr: 'du commentaire de Dods', sw: 'za ufafanuzi wa Dods', pt: 'do comentário de Dods', ta: 'டாட்ஸின் விளக்கவுரையில்', ht: 'nan kòmantè Dods la' },
  volumes: { en: 'Volume', es: 'Tomo', fr: 'Tome', sw: 'Juzuu ya', pt: 'Volume', ta: 'தொகுதி', ht: 'Volim' },
}, {
  key: 'actsstokes', slug: 'actsstokes', file: 'CTSActs_Stokes', author: 'G. T. Stokes', year: '1891–92', gutenberg: '42258, 42303',
  assigned: ['1-VII', '1-XI', '1-XV', '2-II', '2-VI', '2-IX', '2-X', '2-XIV'],
  title: { en: 'The Acts of the Apostles', es: 'Los Hechos de los Apóstoles', fr: 'Les Actes des Apôtres', sw: 'Matendo ya Mitume', pt: 'Os Atos dos Apóstolos', ta: 'அப்போஸ்தலர் நடபடிகள்', ht: 'Travay Apot yo' },
  of: { en: 'Stokes’s commentary', es: 'del comentario de Stokes', fr: 'du commentaire de Stokes', sw: 'za ufafanuzi wa Stokes', pt: 'do comentário de Stokes', ta: 'ஸ்டோக்ஸின் விளக்கவுரையில்', ht: 'nan kòmantè Stokes la' },
  volumes: { en: 'Volume', es: 'Tomo', fr: 'Tome', sw: 'Juzuu ya', pt: 'Volume', ta: 'தொகுதி', ht: 'Volim' },
}, {
  key: 'ruthesther', slug: 'ruthesther', file: 'CTSRuthEsther_Watson_Adeney', author: 'Robert A. Watson; Walter F. Adeney', year: '1889, 1893', gutenberg: '39727, 39956',
  assigned: ['1-I', '1-II', '1-III', '1-IV', '1-V', '2-XXXIII', '2-XXXIV', '2-XXXV'],
  title: { en: 'Ruth and Esther', es: 'Rut y Ester', fr: 'Ruth et Esther', sw: 'Ruthu na Esta', pt: 'Rute e Ester', ta: 'ரூத், எஸ்தர்', ht: 'Rit ak Estè' },
  of: { en: 'Watson’s commentary on Ruth and Adeney’s on Esther', es: 'de los comentarios de Watson (Rut) y Adeney (Ester)', fr: 'des commentaires de Watson (Ruth) et d’Adeney (Esther)', sw: 'za ufafanuzi wa Watson (Ruthu) na Adeney (Esta)', pt: 'dos comentários de Watson (Rute) e Adeney (Ester)', ta: 'வாட்சன் (ரூத்), அடேனி (எஸ்தர்) ஆகியோரின் விளக்கவுரைகளில்', ht: 'nan kòmantè Watson (Rit) ak Adeney (Estè)' },
  parts: { en: ['Ruth', 'Esther'], es: ['Rut', 'Ester'], fr: ['Ruth', 'Esther'], sw: ['Ruthu', 'Esta'], pt: ['Rute', 'Ester'], ta: ['ரூத்', 'எஸ்தர்'], ht: ['Rit', 'Estè'] },
  cut: true,
}];

/* The pages say how many chapters there are: ten, or eight. */
const EIGHT = { en: [/\bten\b/g, 'eight'], es: [/\bdiez\b/g, 'ocho'], fr: [/\bdix\b/g, 'huit'], sw: [/\bsura kumi\b/g, 'sura nane'], pt: [/\bdez\b/g, 'oito'], ta: [/பத்து/g, 'எட்டு'], ht: [/\bdis chapit\b/g, 'uit chapit'] };
/* Said in the note of a book with passages left out (cut). */
const CUT = {
  en: 'A few passages in the Esther chapters are left out; each place is marked in brackets.',
  es: 'En los capítulos de Ester se omiten algunos pasajes; cada lugar está señalado entre corchetes.',
  fr: 'Quelques passages des chapitres sur Esther sont omis ; chaque endroit est signalé entre crochets.',
  sw: 'Vifungu vichache katika sura za Esta vimeachwa; kila mahali pameonyeshwa kwa mabano.',
  pt: 'Alguns trechos dos capítulos de Ester foram omitidos; cada lugar está assinalado entre colchetes.',
  ta: 'எஸ்தர் அதிகாரங்களில் சில பகுதிகள் விடப்பட்டுள்ளன; ஒவ்வொரு இடமும் அடைப்புக்குறிக்குள் குறிக்கப்பட்டுள்ளது.',
  ht: 'Gen kèk pasaj nan chapit sou Estè yo ki retire; chak kote make ant kwochè.',
};

const COPY = {
  en: { back: '← The textbook page', chapters: 'Chapters', star: 'Assigned for the Master’s textbook',
    kicker: 'Master’s textbook · the whole commentary on this letter',
    note: (b) => `<b>CTS note.</b> The author’s complete English text, in the public domain (Project Gutenberg no. ${b.gutenberg}). A few printing slips in Bible references and names have been corrected. The ten chapters marked ★ are the assigned reading. The opinions are the author’s and belong to his time; CTS does not necessarily share them.`,
    h: 'The assigned chapters, complete', p: (b) => `Read the ten assigned chapters of ${b.of.en} in full:`, a: 'the whole commentary on 1 Peter, with the ten assigned chapters marked ★', after: 'The five passages below come from those chapters. The textbook test asks about these five passages.' },
  es: { back: '← Página del libro de texto', chapters: 'Capítulos asignados', kicker: 'Libro de texto de maestría · capítulos asignados completos',
    note: (b) => `<b>Nota del STC.</b> Traducción completa, párrafo por párrafo, de los diez capítulos asignados. Se hizo con ayuda de IA y todavía no la ha revisado un hablante nativo; si algo no está claro, compare con el inglés y escriba a info@chapalaseminary.org. Las opiniones son del autor y de su época, y el STC no necesariamente las comparte. Los capítulos llevan la numeración de la edición inglesa (Project Gutenberg n.º ${b.gutenberg}).`,
    h: 'Los capítulos asignados, completos', p: (b) => `Lea completos los diez capítulos asignados ${b.of.es}:`, a: 'los diez capítulos en español', after: 'Los cinco pasajes que siguen están tomados de esos capítulos. El examen del libro pregunta sobre estos cinco pasajes.' },
  fr: { back: '← Page du manuel', chapters: 'Chapitres assignés', kicker: 'Manuel de master · chapitres assignés en entier',
    note: (b) => `<b>Note du STC.</b> Traduction complète, paragraphe par paragraphe, des dix chapitres assignés. Elle a été faite avec l’aide de l’IA et n’a pas encore été relue par un francophone ; si un passage n’est pas clair, comparez avec l’anglais et écrivez à info@chapalaseminary.org. Les opinions sont celles de l’auteur et de son époque ; le STC ne les partage pas nécessairement. Les chapitres portent la numérotation de l’édition anglaise (Project Gutenberg nº ${b.gutenberg}).`,
    h: 'Les chapitres assignés, en entier', p: (b) => `Lisez en entier les dix chapitres assignés ${b.of.fr} :`, a: 'les dix chapitres en français', after: 'Les cinq passages ci-dessous sont tirés de ces chapitres. L’examen du manuel porte sur ces cinq passages.' },
  sw: { back: '← Ukurasa wa kitabu cha kiada', chapters: 'Sura zilizoagizwa', kicker: 'Kitabu cha kiada cha shahada ya uzamili · sura kamili zilizoagizwa',
    note: (b) => `<b>Neno la CTS.</b> Tafsiri kamili, aya kwa aya, ya sura kumi zilizoagizwa. Ilifanywa kwa msaada wa akili bandia (AI) na bado haijakaguliwa na mzungumzaji wa Kiswahili; kama jambo halieleweki, linganisha na Kiingereza na uandike kwa info@chapalaseminary.org. Maoni ni ya mwandishi na ya wakati wake, na CTS haikubaliani nayo lazima. Sura zinafuata namba za toleo la Kiingereza (Project Gutenberg na. ${b.gutenberg}).`,
    h: 'Sura zilizoagizwa, kamili', p: (b) => `Soma kwa ukamilifu sura kumi zilizoagizwa ${b.of.sw}:`, a: 'sura kumi kwa Kiswahili', after: 'Vifungu vitano vilivyo hapa chini vimetoka katika sura hizo. Mtihani wa kitabu unauliza kuhusu vifungu hivi vitano.' },
  pt: { back: '← Página do livro-texto', chapters: 'Capítulos indicados', kicker: 'Livro-texto do mestrado · capítulos indicados completos',
    note: (b) => `<b>Nota do CTS.</b> Tradução completa, parágrafo por parágrafo, dos dez capítulos indicados. Foi feita com ajuda de IA e ainda não foi revisada por um falante nativo; se algo não estiver claro, compare com o inglês e escreva para info@chapalaseminary.org. As opiniões são do autor e de sua época, e o CTS não necessariamente as compartilha. Os capítulos seguem a numeração da edição inglesa (Project Gutenberg n.º ${b.gutenberg}).`,
    h: 'Os capítulos indicados, completos', p: (b) => `Leia por inteiro os dez capítulos indicados ${b.of.pt}:`, a: 'os dez capítulos em português', after: 'Os cinco trechos abaixo foram tirados desses capítulos. A prova do livro-texto pergunta sobre estes cinco trechos.' },
  ta: { back: '← பாடநூல் பக்கம்', chapters: 'ஒதுக்கப்பட்ட அதிகாரங்கள்', kicker: 'முதுநிலைப் பாடநூல் · முழுமையான ஒதுக்கப்பட்ட அதிகாரங்கள்',
    note: (b) => `<b>CTS குறிப்பு.</b> ஒதுக்கப்பட்ட பத்து அதிகாரங்களின் முழுமையான, பத்திக்குப் பத்தி மொழிபெயர்ப்பு இது. இது AI உதவியுடன் செய்யப்பட்டது; தமிழைத் தாய்மொழியாகக் கொண்ட ஒருவர் இதை இன்னும் சரிபார்க்கவில்லை. ஏதாவது தெளிவாக இல்லாவிட்டால் ஆங்கிலத்துடன் ஒப்பிட்டு, info@chapalaseminary.org க்கு எழுதுங்கள். கருத்துகள் ஆசிரியருடையவை, அவருடைய காலத்துக்குரியவை; CTS அவற்றை அவசியமாக ஏற்றுக்கொள்வதில்லை. அதிகார எண்கள் ஆங்கிலப் பதிப்பின்படி உள்ளன (Project Gutenberg எண் ${b.gutenberg}).`,
    h: 'ஒதுக்கப்பட்ட அதிகாரங்கள், முழுமையாக', p: (b) => `${b.of.ta} ஒதுக்கப்பட்ட பத்து அதிகாரங்களை முழுமையாக வாசியுங்கள்:`, a: 'தமிழில் பத்து அதிகாரங்கள்', after: 'கீழே உள்ள ஐந்து பகுதிகள் அந்த அதிகாரங்களிலிருந்து எடுக்கப்பட்டவை. பாடநூல் தேர்வு இந்த ஐந்து பகுதிகளைப் பற்றியே கேட்கிறது.' },
  ht: { back: '← Paj liv etid la', chapters: 'Chapit yo bay pou li', kicker: 'Liv etid metriz · chapit yo bay pou li, konplè',
    note: (b) => `<b>Nòt CTS.</b> Tradiksyon konplè, paragraf pa paragraf, dis chapit yo bay pou li yo. Li fèt ak èd entèlijans atifisyèl (IA) epi yon moun ki pale kreyòl kòm lang manman poko revize l; si yon bagay pa klè, konpare ak angle a epi ekri info@chapalaseminary.org. Opinyon yo se pou otè a ak epòk li; CTS pa fòseman dakò ak yo. Chapit yo swiv nimewo edisyon angle a (Project Gutenberg n° ${b.gutenberg}).`,
    h: 'Chapit yo bay pou li, konplè', p: (b) => `Li dis chapit yo bay pou li ${b.of.ht}, nèt:`, a: 'dis chapit yo an kreyòl', after: 'Senk pasaj ki anba yo soti nan chapit sa yo. Egzamen sou liv la poze kesyon sou senk pasaj sa yo.' },
};

/* The words for one book: its number of chapters, and "complete" only where nothing is left out. */
function words(b, lang) {
  const n = (s) => (b.assigned.length === 8 ? s.replace(...EIGHT[lang]) : s);
  const c = COPY[lang], whole = (s) => (b.cut ? s.split(/[,،]/)[0] : s);
  if (![8, 10].includes(b.assigned.length)) throw new Error(`${b.key}: no wording for ${b.assigned.length} chapters`);
  return { ...c, kicker: b.cut ? c.kicker.split(' · ')[0] : c.kicker, h: whole(c.h), a: n(c.a), p: (x) => n(c.p(x)), note: (x) => n(c.note(x)) + (b.cut ? ` ${CUT[lang]}` : '') };
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>');
const blocks = (md) => md.replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
const render = (b) => (b.startsWith('>')
  ? `<blockquote>${b.split('\n').map((l) => inline(l.replace(/^>\s?/, ''))).join('<br>')}</blockquote>`
  : `<p>${inline(b.replace(/\n/g, ' '))}</p>`);
const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);

let problems = 0;
const bad = (m) => { problems++; console.error('  ✗ ' + m); };
/* Write, or in a check say that the file on disk is not what the sources give. */
const put = (file, text) => {
  if (WRITE) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  else if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) bad(`${file} is out of date: run node tools/whole-chapter-books.mjs --write`);
};

/* English, when only the assigned chapters are here and not the whole book. */
const selection = (b) => `<b>CTS note.</b> The author’s own English text of the ${b.assigned.length === 8 ? 'eight' : 'ten'} assigned chapters, ${b.cut ? 'in' : 'complete and in'} the public domain (Project Gutenberg nos. ${b.gutenberg}). The opinions are the author’s and belong to his time; CTS does not necessarily share them.${b.cut ? ` ${CUT.en}` : ''}`;

function page(b, lang, chapters) {
  const second = (ch) => (ch.startsWith('1-') ? 0 : 1), named = b.volumes || b.parts;
  const volume = (ch) => (b.parts ? b.parts[lang][second(ch)] : `${b.volumes[lang]} ${['I', 'II'][second(ch)]}`);
  const vol = (ch) => (named ? `<p class="kicker">${volume(ch)}</p>\n` : '');
  const c = words(b, lang), star = (ch) => (lang === 'en' && b.english && b.assigned.includes(ch) ? ' ★' : '');
  const others = lang === 'en' ? '' : ` · <a href="${b.file}_English.html" lang="en">English</a>`;
  return `<!DOCTYPE html>
<!-- Written by tools/whole-chapter-books.mjs from docs/readers/textbooks/${b.key}/${lang}/: edit there, then run it with --write. -->
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(b.title[lang])} (${esc(b.author)}) — CTS</title>
<style>
  :root{--ink:#2b2124; --soft:#6f5b60; --line:#e6dccf; --paper:#fbf8f3; --accent:#7a4a1e; --note:#f3ebe0;}
  *{box-sizing:border-box;}
  body{margin:0; background:var(--paper); color:var(--ink); font-family:Georgia,"Times New Roman",serif; line-height:1.62; font-size:18px; -webkit-text-size-adjust:100%;}
  .wrap{max-width:44rem; margin:0 auto; padding:2rem 1.25rem 4rem;}
  header.doc{border-bottom:2px solid var(--line); padding-bottom:1.1rem; margin-bottom:1.4rem;}
  .kicker,.back{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; font-size:.9rem;}
  .kicker{color:var(--accent); margin:0;}
  h1{font-size:1.7rem; line-height:1.25; margin:.3rem 0 .4rem;}
  .by{color:var(--soft); font-style:italic; margin:0 0 .6rem;}
  .note{background:var(--note); border-left:3px solid var(--accent); padding:.9rem 1rem; margin:1.4rem 0; font-size:.95rem; line-height:1.55;}
  .note p{margin:0;}
  .toc{font-size:.95rem; margin:1rem 0 1.6rem;} .toc ul{margin:.3rem 0 0; padding:0; list-style:none;} .toc li{margin:.45rem 0;}
  h2{font-size:1.3rem; margin:2.4rem 0 .4rem; padding-top:.6rem; border-top:2px solid var(--line);}
  p{margin:0 0 1rem;}
  blockquote{margin:1.2rem 0; padding:.2rem 0 .2rem 1rem; border-left:3px solid var(--line);}
  a{color:var(--accent); overflow-wrap:anywhere;}
</style>
</head>
<body>
<div class="wrap">
<p class="back"><a href="${lang === 'en' ? '/' : `/${lang}/`}${b.page}.html">${c.back}</a>${others}</p>
<header class="doc">
<p class="kicker">${lang === 'en' && !b.about ? `Master’s textbook · the assigned chapters${b.cut ? '' : ', complete'}` : c.kicker}</p>
<h1>${esc(b.title[lang])}</h1>
<p class="by">${esc(b.author)} · The Expositor’s Bible · ${b.year}</p>
</header>
<div class="note"><p>${lang === 'en' && !b.about ? selection(b) : c.note(b)}</p></div>
<nav class="toc"><b>${c.chapters}</b><ul>${chapters.map((x) => `<li><a href="#chapter-${x.ch}">${inline(x.title)}</a>${named ? ` <span class="by">(${volume(x.ch)})</span>` : ''}${star(x.ch)}</li>`).join('')}</ul></nav>
${chapters.map((x) => `<section id="chapter-${x.ch}">\n${vol(x.ch)}<h2>${inline(x.title)}${star(x.ch)}</h2>\n${x.paras.map(render).join('\n')}\n</section>`).join('\n')}
</div>
</body>
</html>
`;
}

const MARK = /^<h2 id="[a-z]{2}-chapters">[\s\S]*?<\/p><p>[\s\S]*?<\/p>/;
const keysRoot = resolveKeysRoot('.');
for (const b of BOOKS) {
  const recFile = `src/content/textbooks/${b.slug}.json`;
  const rec = JSON.parse(fs.readFileSync(recFile, 'utf8'));
  b.page = rec.page;
  const read = (lang, ch) => {
    const f = `docs/readers/textbooks/${b.key}/${lang}/${ch}.md`;
    if (!fs.existsSync(f)) { bad(`${f} is missing`); return null; }
    const [title, ...paras] = blocks(fs.readFileSync(f, 'utf8'));
    if (!title.startsWith('## ')) bad(`${f} does not begin with its title`);
    return { ch, title: title.slice(3).trim(), paras };
  };
  const english = new Map();
  const keyFile = keysRoot && path.join(keysRoot, 'textbooks', `${b.slug}.json`);
  const key = keyFile && fs.existsSync(keyFile) ? JSON.parse(fs.readFileSync(keyFile, 'utf8')).test.questions : null;
  for (const lang of LANGS) {
    const list = (lang === 'en' && b.english || b.assigned).map((ch) => read(lang, ch)).filter(Boolean);
    if (lang === 'en') list.forEach((x) => english.set(x.ch, x));
    else for (const x of list) {
      const e = english.get(x.ch);
      if (e.paras.length !== x.paras.length) bad(`${b.key} ${lang} ${x.ch}: ${x.paras.length} paragraphs, the English has ${e.paras.length}`);
      e.paras.forEach((p, i) => { if (x.paras[i] && p.startsWith('>') !== x.paras[i].startsWith('>')) bad(`${b.key} ${lang} ${x.ch}: paragraph ${i + 1} is ${p.startsWith('>') ? 'not ' : ''}set as verse`); });
    }
    const text = ` ${fold(list.filter((x) => b.assigned.includes(x.ch)).flatMap((x) => x.paras).join(' '))} `;
    if (key) for (const [i, q] of key.entries()) {
      const answers = [q.answer[lang], ...(q.accept?.[lang] || [])].filter(Boolean).map(fold);
      /* the chapter may have the word in another form: "exterior" for "exteriores", a Tamil case ending */
      /* Tamil: a noun in -ம் takes -த்த- before a case ending (மாய்மாலம் -> மாய்மாலத்தின்), so its stem drops the -ம் */
      const stem = (a) => (lang === 'ta' ? a.replace(/ம்$/u, '').replace(/[\u0BC1\u0BCD]$/u, '') : a.length > 7 ? a.replace(/e?s$/, '') : a);
      if (!answers.some((a) => text.includes(` ${stem(a)}`))) bad(`${b.key} ${lang}: the answer to question ${i + 1} is not in the assigned chapters`);
    }
    const out = `textbooks/${b.file}_${SUFFIX[lang]}.html`;
    put(path.join('public', out), page(b, lang, list));
    const c = words(b, lang), body = rec.body[lang].replace(MARK, '');
    // Heading ids as on the passages: one id for every language but Spanish. An id found in one
    // language only leaves an empty hidden copy on the others' pages (language-content.ts).
    // data-cts-whole-chapters: tools/exam-review.mjs keeps its explanations to the five passages
    rec.body[lang] = `<h2 id="${lang === 'es' ? 'es' : 'en'}-chapters">${c.h}</h2><p>${c.p(b)} <a href="/${out}" data-cts-whole-chapters>${lang === 'en' && !b.about ? `the ${b.assigned.length === 8 ? 'eight' : 'ten'} chapters in English` : c.a}</a>.</p><p>${c.after}</p>${body}`;
    console.log(`${b.key} ${lang}: ${list.length} chapters${key ? ', test answers checked' : ''}`);
  }
  for (const s of Object.values(rec.tr?.body || {})) s.from = sha(rec.body.en);
  put(recFile, JSON.stringify(rec, null, 2) + '\n');
}
if (problems) { console.error(`FAIL: ${problems} problem(s)`); process.exit(1); }
console.log(WRITE ? 'written' : 'PASS');
