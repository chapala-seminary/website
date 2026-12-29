/* Technical-problem notes (issue #163; Wayne, 23 and 24 Oct 2026).
 *
 * When a student writes that something on the site is broken, the console
 * already opens the case as a technical escalation and sends it to a person.
 * This module gives that person a head start, without writing to the student:
 *
 *   - what the student told us, pulled out of the message: course, unit, which
 *     part of the test, device, browser, the error they saw, the page address;
 *   - what is still missing, so one reply can ask for all of it at once;
 *   - what to check before answering (reproduce on beta with a test account,
 *     the request's status, the answer key, the attempt), never a guess;
 *   - the student's safe next step while the fix is pending (the 24 Oct
 *     continuity directive), what they should NOT do, and when work resumes;
 *   - other open cases that report the same problem, so it is fixed once.
 *
 * Rules only; no model, no network, nothing sent. The note is for staff, in
 * English. Whatever the note says, the case stays escalated until a person
 * closes it with evidence that the fix was checked (ingest.js staffUpdate).
 */
import { COURSES } from './courses.js';
import { detectLanguage } from './templates.js';

export const DIAGNOSIS_VERSION = '2026-12-23.1';

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase();
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* ---- course and unit ------------------------------------------------------ */

const COURSE_WORD = "(?:course|class|curso|clase|cours|kozi|kou|somo|materia)";
const LINK_WORD = "(?:\\s+(?:of|on|in|the|de|del|de la|sur|du|des|la|le|em|do|da|ya|sou))*";

/* One matcher per title. A long or several-word title is matched anywhere;
   a short one-word title ("Acts", "Psalms", Creole "Women" for Romans) only
   right beside a word for "course", so ordinary words are not read as a course. */
const TITLE_MATCHERS = COURSES.flatMap((c) => c.titles.map((t) => {
  const f = fold(t).trim();
  const words = f.split(/\s+/).length;
  const body = escRe(f).replace(/\s+/g, '\\s+');
  const re = f.length >= 8 || words > 1
    ? new RegExp(`(^|[^\\p{L}\\p{N}])${body}(?=$|[^\\p{L}\\p{N}])`, 'u')
    : new RegExp(`(^|[^\\p{L}\\p{N}])(?:${COURSE_WORD}${LINK_WORD}\\s+${body}|${body}\\s+${COURSE_WORD})(?=$|[^\\p{L}\\p{N}])`, 'u');
  return { code: c.code, len: f.length, re };
})).sort((a, b) => b.len - a.len);

const CODES = COURSES.map((c) => c.code).sort((a, b) => b.length - a.length);
const byCode = Object.fromEntries(COURSES.map((c) => [c.code, c]));

/** A course code from a page address or a code the student typed:
 *  'CTSEvangelismUnit6.html' -> { code: 'CTSEvangelism', unit: 6 }. The bare
 *  word 'CTS' is the seminary's name, so Old Testament Survey ('CTS') counts
 *  only in a unit address such as 'CTSUnit3.html'. */
function codeFrom(text) {
  for (const m of String(text).matchAll(/\b(CTS[A-Za-z0-9_]*|ethics_unit\d+)\b/g)) {
    const tok = m[1];
    for (const code of CODES) {
      if (!tok.toLowerCase().startsWith(code.toLowerCase())) continue;
      const rest = tok.slice(code.length);
      if (code === 'CTS' && !/^Unit\d/i.test(rest)) continue;
      // the rest must be a page suffix, not the middle of another word
      if (rest && !/^(Unit\d+|Course|Masters|Certificate|MDivCertificate|ThMCertificate|Final|Exam|Paper|Readings?|Reader)$/i.test(rest)) continue;
      const u = rest.match(/^Unit(\d{1,2})/i);
      return { code, unit: u ? Number(u[1]) : null };
    }
  }
  return null;
}

const UNIT_WORD = '(?:unit|unidad|unite|unidade|inite|lesson|leccion|lecon|licao|leson|somo|module|modulo)';

export function unitFrom(text) {
  const m = fold(text).match(new RegExp(`\\b${UNIT_WORD}\\s*(?:no\\.?|n[°º.]?|#|num(?:ero|ber)?\\.?)?\\s*(\\d{1,2})\\b`));
  return m ? Number(m[1]) : null;
}

export function courseFrom(text) {
  const byAddr = codeFrom(text);
  if (byAddr) return byAddr;
  const f = fold(text);
  for (const m of TITLE_MATCHERS) if (m.re.test(f)) return { code: m.code, unit: null };
  return null;
}

/* ---- device, browser, part of the test, the problem ---------------------- */

const DEVICE = [
  ['tablet', /\b(tablet|tableta|tablette|ipad)\b/],
  ['phone', /\b(phone|smartphone|cell ?phone|mobile|iphone|android|celular|movil|telefono|portable|telephone|telefone|simu|selile|telefon)\b/],
  ['computer', /\b(computer|laptop|desktop|pc|computadora|ordenador|ordinateur|computador|kompyuta|odinate|notebook|macbook|chromebook)\b/],
];
const SYSTEM = [['iPhone/iPad', /\b(iphone|ipad|ios)\b/], ['Android', /\bandroid\b/], ['Windows', /\bwindows\b/], ['Mac', /\b(mac|macbook|macos)\b/], ['Chromebook', /\bchromebook\b/]];
const BROWSER = [['Samsung Internet', /\bsamsung internet\b/], ['Chrome', /\bchrome\b/], ['Safari', /\bsafari\b/], ['Firefox', /\bfirefox\b/], ['Edge', /\b(edge|microsoft edge)\b/], ['Opera', /\bopera\b/], ['Brave', /\bbrave\b/]];

export const PARTS = {
  short_answer: /\b(short[- ]answers?|respuestas? cortas?|reponses? courtes?|respostas? curtas?|preguntas? abiertas?|written answers?)\b/,
  multiple_choice: /\b(multiple[- ]choice|opcion(es)? multiples?|choix multiples?|multipla escolha|seleccion multiple)\b/,
  fill_in: /\b(fill[- ]in|fill in the blanks?|blanks|completar|rellenar|espacios en blanco|texte a trous|preencher)\b/,
  oral_exam: /\b(oral (exam|examination)?|examen oral|examen oral|exame oral)\b/,
  final_exam: /\b(final exam|examen final|exame final|synthesis exam)\b/,
  reading_test: /\b(reading test|readings test|textbook test|prueba de lecturas?|examen de lecturas?|test de lecture|prueba del libro)\b/,
  ministry_paper: /\b(ministry paper|paper|ensayo|trabajo (ministerial|escrito)|travail ecrit|monografia)\b/,
  unit_exam: /\b(exam|examen|exame|test|quiz|prueba|evaluacion|verificacion|verification|verificacao|mtihani)\b/,
};

/* Order matters: the most specific kind wins. */
export const PROBLEMS = [
  ['progress_lost', /\b(lost (all )?(my )?(progress|answers|work)|progress (is |was )?(gone|lost|missing|disappeared|reset)|(my )?answers (disappeared|were lost|are gone)|perdi (todo )?(mi|el) (progreso|avance|trabajo)|se (me )?borr(o|aron)|(mis )?respuestas (se borraron|desaparecieron)|desde cero|start(ed)? (all )?over|j'ai perdu|progression (perdue|effacee)|perdi (o )?meu progresso)\b/],
  ['grading_failed', /\b(verification (error|failed|fails)|error de verificacion|verificacion (da|dio|falla|fallo) error|la verificacion|erreur de verification|erro de verificacao|(grading|grader) (error|failed|fails|doesn'?t work)|not (being )?graded|no (me )?(califica|calificó|califico)|(score|grade|nota|calificacion) (is |es |de )?(wrong|0|zero|cero|incorrecta))\b/],
  ['submit_failed', /\b((can'?t|cannot|unable to|won'?t|doesn'?t) (let me )?(submit|send)|(no puedo|no me deja) (enviar|mandar|entregar)|no se (envia|envian|manda)|(submit|send|enviar) (button )?(does nothing|doesn'?t work|no funciona|no hace nada)|impossible (de|d') (soumettre|envoyer)|nao consigo enviar)\b/],
  ['certificate_missing', /\b((certificate|certificado|certificat|diploma)\b.{0,60}\b(not|no|never|didn'?t|hasn'?t|n'est pas|nao)\b.{0,30}\b(appear|arrive|receive|show|download|generate|aparece|llega|recib|descarg|genera|arrive|recu|telecharg|chegou)|(not|no|never) (received|recibi) (my |mi )?(certificate|certificado))/],
  ['page_not_loading', /\b(blank (page|screen)|page (is )?(blank|not found|won'?t load)|won'?t (load|open)|(can'?t|cannot) (open|load)|doesn'?t (load|open)|no (carga|abre|se abre)|pagina en blanco|pantalla en blanco|page (blanche|introuvable)|ne (s'ouvre|charge) pas|nao (abre|carrega)|404)\b/],
  ['media', /\b(video|audio|sound|sonido)\b.{0,40}\b(not|no|won'?t|doesn'?t|ne|nao)\b|\b(no|can'?t) (play|reproduce|se reproduce)/],
  ['login', /\b(log ?in|sign ?in|iniciar sesion|entrar|connexion|student code|codigo (de estudiante)?|code etudiant)\b/],
];

const PROBLEM_TEXT = {
  progress_lost: 'saved progress missing',
  grading_failed: 'grading or verification failed',
  submit_failed: 'cannot submit',
  certificate_missing: 'certificate not received',
  page_not_loading: 'page does not load',
  media: 'audio or video does not play',
  login: 'cannot sign in or code not accepted',
  unclear: 'not clear from the message',
};
const PART_TEXT = {
  short_answer: 'short answers', multiple_choice: 'multiple choice', fill_in: 'fill-in blanks', oral_exam: 'oral exam',
  final_exam: 'final exam', reading_test: 'reading or textbook test', ministry_paper: 'ministry paper', unit_exam: 'unit exam',
};

const first = (list, f) => (list.find(([, re]) => re.test(f)) || [null])[0];

/** HTTP status a student quoted, e.g. 'Error 500' or '409 Conflict'. */
export function httpStatus(text) {
  const t = String(text);
  const m = t.match(/\b(?:error|erreur|erro|code|c[óo]digo|status|estado|http)\s*[:#]?\s*([45]\d\d)\b/i)
    || t.match(/\b([45]\d\d)\s*(?:error|internal|server|conflict|not found|forbidden|bad request|too many)/i);
  return m ? Number(m[1]) : null;
}

/** The first quoted error text, as the student copied it. */
export function quotedError(text) {
  const m = String(text).match(/["“«]\s*([^"”»\n]{4,140}?)\s*["”»]/);
  return m ? clip(m[1], 140) : '';
}

export function pageAddresses(text) {
  return [...new Set([...String(text).matchAll(/\b(?:https?:\/\/)?(?:beta\.)?chapalaseminary\.org\/[^\s<>"')\]]*/gi)].map((m) => m[0].replace(/[.,;:]+$/, '')))].slice(0, 3);
}

/** Everything the message says about the problem. Missing parts are null. */
export function technicalDetails(text, subject = '') {
  const all = `${subject}\n${text}`;
  const f = fold(all);
  const course = courseFrom(all);
  const unit = (course && course.unit) || unitFrom(all);
  const part = first(Object.entries(PARTS), f);
  const problem = first(PROBLEMS, f) || 'unclear';
  return {
    course: course ? course.code : null,
    course_title: course ? byCode[course.code].en : null,
    unit: unit || null,
    part,
    problem,
    device: first(DEVICE, f),
    system: first(SYSTEM, f),
    browser: first(BROWSER, f),
    http_status: httpStatus(all),
    error_text: quotedError(text),
    pages: pageAddresses(all),
    language: detectLanguage(text) || null,
  };
}

/** A follow-up ("still not working") usually repeats nothing: keep what the
 *  case already knew and fill in what the new message adds. A new problem
 *  kind replaces 'unclear', never a known one. */
export function mergeDetails(prior, next) {
  if (!prior) return next;
  const out = { ...prior };
  for (const [k, v] of Object.entries(next)) {
    if (k === 'problem') { if (prior.problem === 'unclear' || !prior.problem) out.problem = v; continue; }
    if (k === 'pages') { out.pages = [...new Set([...(prior.pages || []), ...v])].slice(0, 3); continue; }
    if (v != null && v !== '' && (prior[k] == null || prior[k] === '')) out[k] = v;
  }
  // a course named later replaces nothing, but a unit belongs to its course
  if (next.course && prior.course && next.course !== prior.course) { out.course = next.course; out.course_title = next.course_title; out.unit = next.unit; }
  return out;
}

/** 'CTSEvangelism|6|grading_failed': the same problem in the same place.
 *  Empty when the course or the problem is unknown: too vague to group. */
export function signature(d) {
  if (!d || !d.course || !d.problem || d.problem === 'unclear') return '';
  return `${d.course}|${d.unit || ''}|${d.problem}`;
}

/* ---- the note ------------------------------------------------------------ */

const CHECK = {
  common: 'Try the same step on beta.chapalaseminary.org with a test student account (never the student\'s own code), on the same kind of device and browser if known.',
  grading_failed: [
    'Before answering, find out what the site actually did: did the grading request reach the site, what did it answer, is there an answer key for this course, unit and language, and how many attempts are recorded?',
    'An HTTP 409 or 500 is a general error; it does not by itself mean the verification service is down. Say only what the check shows.',
  ],
  submit_failed: [
    'Check whether the answers reached the site (request status, whether an attempt is recorded) before saying anything about them.',
    'Do not tell the student their answers were saved unless that was checked.',
  ],
  progress_lost: [
    'Progress is kept in the browser on the student\'s device, and on the site\'s record only for what was sent there. Ask whether they changed device or browser, used private browsing, or cleared browsing data.',
    'Check the student\'s record on the site for what is recorded. Do not promise to restore anything until it is found.',
  ],
  certificate_missing: ['Check the student\'s record on the site: is the course recorded as complete, and on which track? A certificate follows the record; do not issue one by hand from an email.'],
  page_not_loading: ['Open the page address the student gave (or the course\'s unit page) on a phone-sized screen and on a computer. Note whether it fails for everyone or only for them.'],
  media: ['Open the lesson and play the audio or video; check whether the file plays on a phone-sized screen.'],
  login: ['Check the student code against the record (by a person with access), not in email. Never send a code to an address other than the one on the record.'],
  unclear: ['The message does not say what went wrong. Ask the student what they were doing and what they saw, before any check.'],
};

const DO_NOT = {
  grading_failed: 'Ask the student not to submit the same test again and again: one more try after the fix is enough, so no duplicate attempts are recorded.',
  submit_failed: 'Ask the student not to submit the same test again and again, and not to close the page or clear the browser while the case is open, so no answers are lost or doubled.',
  progress_lost: 'Ask the student not to clear browsing data, switch browser or use private browsing until this is solved.',
  page_not_loading: '',
  certificate_missing: 'Ask the student not to retake a course they have finished in order to get the certificate.',
  media: '',
  login: 'Ask the student not to register again with a new code; a second code splits their record.',
  unclear: '',
};

const ASK = {
  course: 'which course', unit: 'which unit or lesson', device: 'which device (phone, tablet or computer)',
  browser: 'which browser (Chrome, Safari, ...)', error: 'the exact words of the error, or a screenshot',
};

/** The note for staff. related: other open case ids with the same problem. */
export function diagnosisNote(d, related = []) {
  const known = [];
  if (d.course) known.push(`Course: ${d.course_title} (${d.course})${d.unit ? `, unit ${d.unit}` : ''}.`);
  else if (d.unit) known.push(`Unit or lesson ${d.unit} (course not named).`);
  known.push(`Problem: ${PROBLEM_TEXT[d.problem]}${d.part ? `, in the ${PART_TEXT[d.part]}` : ''}.`);
  const dev = [d.device, d.system, d.browser].filter(Boolean).join(', ');
  if (dev) known.push(`Device: ${dev}.`);
  if (d.http_status) known.push(`Error code the student quoted: ${d.http_status} (a general error code; it does not say which part failed).`);
  if (d.error_text) known.push(`Error text the student quoted: "${d.error_text}".`);
  if (d.pages && d.pages.length) known.push(`Page: ${d.pages.join(', ')}.`);
  if (d.language) known.push(`The student writes in ${({ en: 'English', es: 'Spanish', fr: 'French', pt: 'Portuguese', sw: 'Swahili' })[d.language] || d.language}; answer in that language.`);

  const missing = [];
  if (!d.course) missing.push(ASK.course);
  if (!d.unit && !['certificate_missing', 'login'].includes(d.problem)) missing.push(ASK.unit);
  if (!d.device && d.problem !== 'certificate_missing') missing.push(ASK.device);
  if (!d.browser && ['page_not_loading', 'media', 'submit_failed', 'progress_lost'].includes(d.problem)) missing.push(ASK.browser);
  if (!d.error_text && !d.http_status && ['grading_failed', 'submit_failed', 'page_not_loading', 'unclear'].includes(d.problem)) missing.push(ASK.error);

  const checks = [...(d.problem === 'unclear' ? [] : [CHECK.common]), ...[].concat(CHECK[d.problem] || [])];

  const next = d.course
    ? `While the fix is pending, the student can go on with ${d.unit ? `the next unit of ${d.course_title} if it is open, ` : ''}another open lesson or course, or read ahead in the lesson text. Do not say the blocked test is passed or waived.`
    : 'While the fix is pending, the student can go on with another open lesson or course, or read ahead. Do not say the blocked test is passed or waived.';

  const reply = [
    'Say what is known and what is not yet known, and who is looking at it. Give no repair date.',
    next,
    ...(DO_NOT[d.problem] ? [DO_NOT[d.problem]] : []),
    'Say that this case stays open and that CTS will write again when the fix has been checked, and whether the student needs to do anything then.',
    ...(missing.length ? [`Ask, in the same reply: ${missing.join('; ')}.`] : []),
  ];

  return {
    version: DIAGNOSIS_VERSION,
    signature: signature(d),
    known,
    missing,
    checks,
    reply,
    related: related.slice(0, 20),
    resume_when: 'Work resumes when the fix is checked on the live site; then a person writes to the student.',
  };
}

/** One line for the dashboard and the digest. */
export function diagnosisLine(d, relatedCount = 0) {
  if (!d) return '';
  const where = d.course ? `${d.course_title}${d.unit ? ` unit ${d.unit}` : ''}` : 'course not named';
  const same = relatedCount ? ` · same problem in ${relatedCount} other open case${relatedCount === 1 ? '' : 's'}` : '';
  return `${where}: ${PROBLEM_TEXT[d.problem]}${same}`;
}
