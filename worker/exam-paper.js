/* The printed unit exam (docs/offline-coordinator.md): its words, its version and
   its page. worker/coord.js serves it at /coord/exam; tools/offline-book.mjs
   prints the same paper ahead of time, so it carries the same version. */
/* Printed on the exam and stored with the sheet. The coordinator signs it on
   the paper; the person who types the sheet confirms it. Credit is refused
   until that confirmation is present. */
export const OWN_WORK = 'I confirm that this learner completed this exam as their own work.';

export const LETTERS = 'ABCDEFGHIJ';
export const LANGS = { en: 'English', es: 'Español', fr: 'Français', pt: 'Português' };
/* The words around the questions on a printed exam. A language without its own
   set prints them in English. The statement stored with a sheet stays OWN_WORK. */
export const EXAM_WORDS = {
  en: { unit: 'Unit', version: 'Exam version', name: 'Name', code: 'Student code', sheet: 'Answer sheet',
    how: 'Write the letter of the one best answer for each question on the answer sheet below.',
    own: OWN_WORK, sign: 'Coordinator signature', date: 'Date' },
  pt: { unit: 'Unidade', version: 'Versão do exame', name: 'Nome', code: 'Código do aluno', sheet: 'Folha de respostas',
    how: 'Escreva na folha de respostas, no final, a letra da única melhor resposta para cada pergunta.',
    own: 'Confirmo que este aluno fez este exame sozinho, como trabalho próprio.', sign: 'Assinatura do coordenador', date: 'Data' },
};
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* The named characters some questions are written with; on paper they must be the letters themselves. */
const NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', mdash: '—', ndash: '–', hellip: '…', rarr: '→', iquest: '¿', iexcl: '¡', laquo: '«', raquo: '»',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', ecirc: 'ê', ocirc: 'ô',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ' };
export const plain = (s) => String(s ?? '').replace(/<[^>]*>/g, '').replace(/&(\w+);/g, (m, n) => NAMED[n] ?? m);

/* Crockford base32 without I, L, O, U -- the same alphabet as worker/api.js. */
export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/* The exam version printed on a paper exam: a short code from each question's
   position, its right option and how many options it has -- what grading a sheet
   depends on. It tells nothing about the answers. When a key changes after a
   paper was printed, the version changes, and that paper's sheet is refused
   before any attempt is made (ChatGPT's review of #148, 20 Oct 2026): it is
   never graded against keys it was not printed from. */
export async function examVersion(scope, keys) {
  const parts = scope.qids.mc.map((qid) => {
    const k = keys.get(qid)?.key || {};
    // Every language's question and choices, not just the answer: a reworded
    // choice can change what a printed letter means (ChatGPT review, 20 Oct).
    return JSON.stringify({ qid, prompt: k.prompt ?? null, options: k.options ?? null, answer: k.answer ?? null });
  });
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('\n'))));
  return [...digest.slice(0, 6)].map((b) => ALPHABET[b % 32]).join('');
}

export const title = (course, lang = 'en') => course?.title?.[lang] || course?.title?.en || course?.slug || '';


/* One unit's printed exam. Also used by tools/offline-book.mjs, so a packet
   printed ahead of time is the same paper, with the same version. */
export async function examBody(course, unit, lang, scope, keys) {
  const w = EXAM_WORDS[lang] || EXAM_WORDS.en;
  const pick = (o) => (o && (o[lang] ?? o.en)) ?? '';
  const items = scope.qids.mc.map((qid) => {
    const k = keys.get(qid)?.key || {};
    const opts = (pick(k.options) || []).map((o, j) => `<li><b>${LETTERS[j]}.</b> ${esc(plain(o))}</li>`).join('');
    return `<li style="margin-bottom:12px"><p style="margin:0 0 4px">${esc(plain(pick(k.prompt)))}</p><ul style="list-style:none;padding-left:8px;margin:0">${opts}</ul></li>`;
  }).join('');
  const n = scope.qids.mc.length;
  const version = await examVersion(scope, keys);
  const grid = Array.from({ length: n }, (_, i) => `<td style="border:1px solid #999;padding:6px 8px">${i + 1}. ____</td>${(i + 1) % 5 === 0 ? '</tr><tr>' : ''}`).join('');
  const who = `<p>${w.name}: ______________________________ &nbsp; ${w.code}: ______________________</p>`;
  return `<h1>${esc(title(course, lang))} — ${w.unit} ${unit}</h1>
<p>${w.version}: <b class="exam-version">${version}</b></p>
${who}
<p>${w.how}</p>
<ol>${items}</ol>
<div class="answer-sheet"><h2>${w.sheet} — ${w.unit} ${unit} — ${w.version.toLowerCase()} ${version}</h2>
${who}
<table style="width:auto"><tr>${grid}</tr></table>
<p style="margin-top:16px">${esc(w.own)}</p>
<p>${w.sign}: ______________________________ &nbsp; ${w.date}: ______________</p></div>`;
}
