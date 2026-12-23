import { loadThmStudyPlan } from './study-plans.js';
/* Keeping students going (Wayne, 27 Sept 2026).
 *
 * "If a student goes about three weeks without making progress, we can
 * identify that and send a short, personal note of encouragement, also asking
 * whether they have encountered a problem with the website or courses. The
 * idea is not to pressure students, but to let them know that there are real
 * people behind the seminary who notice their progress and care whether they
 * succeed."
 *
 * Once a day (wrangler.jsonc, triggers.crons) the Worker looks for:
 *
 *   quiet        no unit passed and no course completed for 21 days (7 days for
 *                a student with only one or two units passed), program
 *                not finished. One note per quiet spell: a student who stays
 *                quiet after it is not written to again until they have made
 *                some progress and gone quiet a second time. The weekly
 *                summary lists anyone still quiet six weeks after a note, for
 *                Wayne to write to himself if he wants to.
 *   not_started  registered 2 days ago or more, not one unit passed. Once.
 *
 * and, right after registration rather than in the daily run, a welcome
 * note (sendWelcome, below; WELCOME_MODE).
 *
 * and writes to each in the language they read the site in (both languages
 * when it is not known). Every note says how to stop them; the link leads to
 * a page with a button, because mail scanners open links on their own and a
 * link that acted on its own would unsubscribe students nobody asked about.
 *
 * On Mondays it also sends the seminary a summary of the week (digest()).
 *
 * Nobody is written to who has no email, who asked not to be, whose program is
 * finished, or who is the placeholder account tester mode creates. At most
 * DAILY_CAP notes go out in a day: the sending service allows 100 emails a day
 * on its free plan, and completion notices must still get through.
 *
 * Config (wrangler.jsonc vars):
 *   OUTREACH_MODE      "send" writes to students; anything else (or unset)
 *                      writes to nobody -- the run still works out who it
 *                      would write to, for the staff page's preview.
 *   OUTREACH_FROM      sender, e.g. "Wayne Cook at Chapala Theological Seminary <...>" (no
 *                      comma: an unquoted comma splits an address in two);
 *                      falls back to EMAIL_FROM
 *   OUTREACH_REPLY_TO  where a student's reply goes; falls back to EMAIL_REPLY_TO
 *   SITE_ORIGIN        links in the notes; falls back to https://chapalaseminary.org
 *   DIGEST_MODE        "send" emails the Monday summary; anything else (or
 *                      unset) does not. Beta's is off: its summary of test
 *                      students went to the same inbox as the live one and
 *                      was taken for it (Wayne, 5 Oct 2026). /staff/digest
 *                      still shows any site's summary on request.
 */
import { emailConfigured, emailLogOnly, sendEmail } from './email.js';
import { MAX_FAILED_SENDS, mailName, sendable } from './email-address.js';
import { LEGACY_REMINDER, legacyNote, legacyReminderCandidates } from './legacy-reminder.js';
import { degreeShortfall, studentLevel } from './awards.js';
import catalog from './catalog.json';

export const QUIET_DAYS = 21;
export const NOT_STARTED_DAYS = 2;          // was 7; most starters begin within 3 days of registering (Dr. Cook, 14 Dec 2026)
export const EARLY_UNITS = 2;               // passed this many units or fewer, and no course done...
export const EARLY_QUIET_DAYS = 7;          // ...a quiet spell this long is enough for the check-in note (Dr. Cook, 5 Dec 2026)
export const FOLLOW_UP_DAYS = 42;          // still quiet this long after a note: listed for Wayne
const DAILY_CAP = 40;
const DAY = 86400000;
const TESTER_EMAIL = 'tester@chapalaseminary.org';

const origin = (env) => (env.SITE_ORIGIN || 'https://chapalaseminary.org').replace(/\/+$/, '');

/* The program a student is working toward, as a degree level awards.js knows. */
export function programLevel(track, goal) {
  const t = String(track || '').toLowerCase();
  if (t === 'mdiv') return 'mdiv';
  if (t === 'thm' || t === 'mth') return 'thm';
  if (t === 'jts') return 'jts';
  if (String(goal || '').toLowerCase() === 'assoc' || t === 'associate') return 'associate';
  return 'certificate';
}
// The program names, in each language, live with the award names.
export { PROGRAM_NAMES } from './award-names.js';
import { PROGRAM_NAMES } from './award-names.js';
import { gradingDigestLine } from './grading/review.js';

/* "1peter 3" (student_activity.last_unit) -> the course's name and the page to
 * go on with: the next unit, or the course's first page if that was the last. */
export function whereTheyWere(lastUnit, lang) {
  const m = /^(\S+) (\d+)$/.exec(String(lastUnit || ''));
  const c = m && catalog.courses[m[1]];
  if (!c) return null;
  const n = +m[2];
  const name = c.title?.[['es', 'fr', 'pt'].includes(lang) ? lang : 'en'] || catalog.completions[c.code]?.name?.replace(/\s*\|\s*$/, '') || m[1];
  const next = c.units.find((u) => u > n);
  return { course: name, unit: n, page: `${c.pages}Unit${next ?? c.units[0]}.html`, finished: next === undefined };
}

// a name that cannot be printed (mailName) is greeted as "student"
const STUDENT = { en: 'student', es: 'estudiante', fr: 'cher étudiant', pt: 'estudante', ht: 'etidyan' };
const firstName = (name, lang) => mailName(name).split(/\s+/)[0] || STUDENT[lang] || STUDENT.en;

/* A link into the site in the student's language: the language route, and
 * the explicit choice (?cts_lang=) so a device that remembers another
 * language still opens it in this one (public/cts-lang.js). */
function siteLink(site, page, lang) {
  if (lang !== 'es' && lang !== 'fr' && lang !== 'pt' && lang !== 'ht') return `${site}/${page}`;
  const [path, hash] = page.split('#');
  return `${site}/${lang}/${path}?cts_lang=${lang}${hash ? '#' + hash : ''}`;
}

/* The notes themselves. Plain text, short, in the student's language; both
 * languages, English first, when the language is not known. */
export function note(kind, st, { stopUrl, site }) {
  const lang = ['es', 'fr', 'pt', 'ht'].includes(st.lang) ? st.lang : 'en';
  const where = whereTheyWere(st.last_unit, lang);
  const goPage = where && !where.finished ? where.page : 'index.html#catalog';
  const go = siteLink(site, goPage, lang);
  const first = siteLink(site, 'CTSNTUnit1.html', lang);
  const stLink = siteLink(site, 'CTSSTUnit1.html', lang);
  const n = firstName(st.name, st.lang);
  const en = kind === 'quiet' ? [
    `Dear ${n},`,
    '',
    where
      ? `It has been a little while since your last unit (${where.course}, Unit ${where.unit}), so I wanted to check in with you.`
      : 'It has been a little while since you last made progress in your courses, so I wanted to check in with you.',
    'There is no deadline and no pressure. Whenever you are ready, you can pick up exactly where you left off:',
    '',
    `  ${go}`,
    '',
    'If something on the website got in your way -- a page that would not open, a test that would not grade, a course that stayed locked -- please reply to this email and tell me. We read every reply, and it helps us fix the site for everyone.',
  ] : [
    `Dear ${n},`,
    '',
    'Thank you for registering with Chapala Theological Seminary. I wanted to make sure you were able to get started.',
    'Most students begin with New Testament Survey, one of the seven foundation courses:',
    '',
    `  ${first}`, '', 'If you love doctrine, you may prefer to begin with Systematic Theology:', '', `  ${stLink}`,
    '',
    'If something got in your way -- the site would not load, a course was locked, you were not sure where to begin -- please reply to this email and tell me. We read every reply.',
  ];
  const es = kind === 'quiet' ? [
    `Estimado/a ${n}:`,
    '',
    where
      ? `Ha pasado un tiempo desde su última unidad (${where.course}, Unidad ${where.unit}), y quería saber cómo está.`
      : 'Ha pasado un tiempo desde su último avance en los cursos, y quería saber cómo está.',
    'No hay fecha límite ni prisa. Cuando esté listo/a, puede continuar exactamente donde se quedó:',
    '',
    `  ${go}`,
    '',
    'Si algo en el sitio le impidió avanzar -- una página que no abría, un examen que no se calificaba, un curso que seguía bloqueado --, por favor responda a este correo y cuéntenos. Leemos cada respuesta, y nos ayuda a mejorar el sitio para todos.',
  ] : [
    `Estimado/a ${n}:`,
    '',
    'Gracias por inscribirse en el Seminario Teológico de Chapala. Quería asegurarme de que pudo comenzar.',
    'La mayoría de los estudiantes empiezan con Panorama del Nuevo Testamento, uno de los siete cursos de fundamento:',
    '',
    `  ${first}`, '', 'Si le apasiona la doctrina, quizá prefiera empezar con Teología Sistemática:', '', `  ${stLink}`,
    '',
    'Si algo le impidió comenzar -- el sitio no cargaba, un curso estaba bloqueado, no sabía por dónde empezar --, por favor responda a este correo y cuéntenos. Leemos cada respuesta.',
  ];
  // French typography: a no-break space before « : », a narrow one before « ? ».
  const fr = kind === 'quiet' ? [
    `Bonjour ${n},`,
    '',
    where
      ? `Un peu de temps s’est écoulé depuis votre dernière unité (${where.course}, unité ${where.unit}). Je voulais prendre de vos nouvelles.`
      : 'Un peu de temps s’est écoulé depuis vos derniers progrès dans les cours. Je voulais prendre de vos nouvelles.',
    'Il n’y a ni date limite ni pression. Quand vous le souhaiterez, vous pourrez reprendre là où vous en étiez :',
    '',
    `  ${go}`,
    '',
    'Si quelque chose sur le site a freiné vos progrès — une page qui ne s’ouvre pas, un examen qui n’est pas corrigé, un cours qui reste verrouillé —, répondez simplement à ce message. Nous lisons chaque réponse, et cela nous aide à améliorer le site pour tous.',
  ] : [
    `Bonjour ${n},`,
    '',
    'Merci de votre inscription au Séminaire théologique de Chapala. Je voulais m’assurer que vous avez pu commencer.',
    'La plupart des étudiants commencent par le Survol du Nouveau Testament, l’un des sept cours fondamentaux :',
    '',
    `  ${first}`, '', 'Si vous aimez la doctrine, vous préférerez peut-être commencer par la Théologie systématique :', '', `  ${stLink}`,
    '',
    'Si vous avez rencontré une difficulté — site inaccessible, cours verrouillé, doute sur le point de départ —, répondez simplement à ce message. Nous lisons chaque réponse.',
  ];
  const pt = kind === 'quiet' ? [
    `Olá, ${n},`, '',
    where ? `Faz algum tempo desde sua última unidade (${where.course}, Unidade ${where.unit}), por isso gostaria de saber como você está.`
      : 'Faz algum tempo desde seu último progresso nos cursos, por isso gostaria de saber como você está.',
    'Não há prazo nem pressão. Quando estiver pronto, você pode continuar de onde parou:', '', `  ${go}`, '',
    'Se algo no site dificultou seus estudos — uma página que não abria, um exame que não era corrigido, um curso que continuava bloqueado — responda a este e-mail e conte-nos. Lemos todas as respostas, e isso nos ajuda a melhorar o site para todos.',
  ] : [
    `Olá, ${n},`, '',
    'Obrigado por se inscrever no Seminário Teológico de Chapala. Gostaria de saber se você conseguiu começar.',
    'A maioria dos estudantes começa com Panorama do Novo Testamento, um dos sete cursos fundamentais:', '', `  ${first}`, '', 'Se você ama a doutrina, talvez prefira começar com Teologia Sistemática:', '', `  ${stLink}`, '',
    'Se algo impediu você de começar — o site não carregava, um curso estava bloqueado, você não sabia por onde começar — responda a este e-mail e conte-nos. Lemos todas as respostas.',
  ];
  const host = site.replace(/^https?:\/\//, '');
  const sign = { en: ['', 'With warm regards,', 'Wayne Cook', 'Chapala Theological Seminary'],
                 es: ['', 'Con un cordial saludo,', 'Wayne Cook', 'Seminario Teológico de Chapala'],
                 pt: ['', 'Atenciosamente,', 'Wayne Cook', 'Seminário Teológico de Chapala'],
                 ht: ['', 'Avèk tout amitye,', 'Wayne Cook', 'Seminè Teyolojik Chapala'],
                 fr: ['', 'Bien cordialement,', 'Wayne Cook', 'Séminaire théologique de Chapala'] };
  const stop = {
    ht: ['', '--', `Ou resevwa mesaj sa a paske ou te enskri sou ${host}. Pou sispann resevwa nòt sou pwogrè ou: ${stopUrl}`],
    pt: ['', '--', `Você recebeu esta mensagem porque se inscreveu em ${host}. Para deixar de receber mensagens sobre seu progresso: ${stopUrl}`],
    en: ['', '--', `You are receiving this because you registered at ${host}. To stop notes about your progress: ${stopUrl}`],
    es: ['', '--', `Recibe este mensaje porque se inscribió en ${host}. Para no recibir más mensajes sobre su progreso: ${stopUrl}`],
    fr: ['', '--', `Vous recevez ce message parce que vous avez créé un dossier d’étudiant sur ${host}. Pour ne plus recevoir de messages sur votre progression : ${stopUrl}`],
  };
  const subject = kind === 'quiet'
    ? { ht: 'Kijan etid ou yo ap mache?', pt: 'Como vão seus estudos?', en: 'How is your study going?', es: '¿Cómo van sus estudios?', fr: 'Comment avancent vos études ?' }
    : { ht: 'Kòmanse nan Seminè Teyolojik Chapala', pt: 'Começando no Seminário Teológico de Chapala', en: 'Getting started at Chapala Theological Seminary', es: 'Para comenzar en el Seminario Teológico de Chapala', fr: 'Commencer vos études au Séminaire théologique de Chapala' };
  const ht = kind === 'quiet' ? [
    `Bonjou ${n},`, '',
    where ? `Kèk tan pase depi dènye inite ou (${where.course}, Inite ${where.unit}), kidonk mwen te vle konnen kijan ou ye.`
      : 'Kèk tan pase depi dènye pwogrè ou nan kou yo, kidonk mwen te vle konnen kijan ou ye.',
    'Pa gen dat limit ni presyon. Lè ou pare, ou ka kontinye kote ou te rive a:', '', `  ${go}`, '',
    'Si yon bagay sou sit la te anpeche w avanse — yon paj ki pa t louvri, yon egzamen ki pa t korije, yon kou ki te rete fèmen — tanpri reponn imèl sa a epi di nou sa. Nou li chak repons, epi sa ede nou amelyore sit la pou tout moun.',
  ] : [
    `Bonjou ${n},`, '',
    'Mèsi paske ou enskri nan Seminè Teyolojik Chapala. Mwen te vle asire m ke ou te ka kòmanse.',
    'Pifò etidyan kòmanse ak Apèsi sou Nouvo Testaman an, youn nan sèt kou fondasyon yo:', '', `  ${first}`, '', 'Si ou renmen doktrin, ou ka prefere kòmanse ak Teyoloji Sistematik:', '', `  ${stLink}`, '',
    'Si yon bagay te anpeche w kòmanse — sit la pa t chaje, yon kou te fèmen, ou pa t konnen ki kote pou kòmanse — tanpri reponn imèl sa a epi di nou sa. Nou li chak repons.',
  ];
  const body = { en, es, fr, pt, ht }[lang];
  return { subject: subject[lang], text: [...body, ...sign[lang], ...stop[lang]].join('\n') };
}

/* Who would be written to today, and why. Pure reading: nothing is sent or
 * recorded here, so the staff page can show it as a preview. */
export async function candidates(env, asOf = new Date()) {
  const t = asOf.getTime();
  const iso = (ms) => new Date(ms).toISOString();
  const rows = (await env.DB.prepare(
    // Only notes that actually went out count. A failed send (status 'failed') must not
    // stop the next day's run from trying that student again -- but after MAX_FAILED_SENDS
    // failures the address is taken as bad and that note is not tried again.
    `SELECT a.*, (SELECT MAX(o.sent_at) FROM outreach o WHERE o.student_id = a.student_id AND o.kind = 'quiet' AND o.status = 'sent') AS last_quiet_note,
            (SELECT COUNT(*) FROM outreach o WHERE o.student_id = a.student_id AND o.kind = 'not_started' AND o.status = 'sent') AS not_started_notes,
            (SELECT COUNT(*) FROM outreach o WHERE o.student_id = a.student_id AND o.kind = 'not_started' AND o.status = 'failed') AS not_started_failed,
            (SELECT COUNT(*) FROM outreach o WHERE o.student_id = a.student_id AND o.kind = 'quiet' AND o.status = 'failed' AND o.sent_at >= a.last_progress_at) AS quiet_failed
     FROM student_activity a
     WHERE a.email IS NOT NULL AND a.email <> '' AND a.contact_opt_out_at IS NULL AND lower(a.email) <> ?
       AND a.last_progress_at <= ?`)
    .bind(TESTER_EMAIL, iso(t - NOT_STARTED_DAYS * DAY)).all()).results ?? [];
  const out = [];
  for (const st of rows) {
    if (!sendable(st.email)) continue;
    const started = st.units_passed > 0 || st.courses_done > 0;
    if (!started) {
      if (st.not_started_notes === 0 && st.not_started_failed < MAX_FAILED_SENDS && st.created_at <= iso(t - NOT_STARTED_DAYS * DAY)) out.push({ kind: 'not_started', st });
      continue;
    }
    // Students who stop after their first unit or two are the ones most likely to drop out; past Units 2-3
    // most finish the course (retention check, 19 Nov 2026). They hear from us after a week, not three.
    const early = st.units_passed <= EARLY_UNITS && !(st.courses_done > 0);
    if (st.last_progress_at > iso(t - (early ? EARLY_QUIET_DAYS : QUIET_DAYS) * DAY)) continue;
    if (st.last_quiet_note && st.last_quiet_note >= st.last_progress_at) continue;
    if (st.quiet_failed >= MAX_FAILED_SENDS) continue;      // already written to this spell
    const done = (await env.DB.prepare('SELECT code, track FROM course_completions WHERE student_id = ?')
      .bind(st.student_id).all()).results ?? [];
    const plan = programLevel(st.track, st.goal) === 'thm' ? await loadThmStudyPlan(env, st.student_id) : null;
    if (degreeShortfall(programLevel(st.track, st.goal), done, studentLevel(st.track, st.goal), plan?.substitutions) === null) continue;   // program finished
    out.push({ kind: 'quiet', st });
  }
  return out;
}

async function contactToken(env, studentId) {
  const have = await env.DB.prepare('SELECT token FROM contact_tokens WHERE student_id = ?').bind(studentId).first();
  if (have) return have.token;
  const b = crypto.getRandomValues(new Uint8Array(18));
  const token = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await env.DB.prepare('INSERT INTO contact_tokens (token, student_id) VALUES (?, ?) ON CONFLICT(student_id) DO NOTHING')
    .bind(token, studentId).run();
  return (await env.DB.prepare('SELECT token FROM contact_tokens WHERE student_id = ?').bind(studentId).first()).token;
}

/* ---- the welcome note (Wayne, 12 Nov 2026) --------------------------------
 *
 * "I wanted automatic email ... including welcome and thanks for registering."
 *
 * One note, once, right after a student registers with an email address: thank
 * you, how to begin, how the site works. Sent from the same address as the
 * notes above (OUTREACH_FROM, replies to OUTREACH_REPLY_TO) and with the same
 * "stop" link; recorded in the outreach table as kind 'welcome', so the weekly
 * summary lists it and it never goes twice.
 *
 * It never carries the student code: the address is not verified at
 * registration, and a code sent to a mistyped address would hand someone else
 * the student's record (worker/api.js register()).
 *
 * Config: WELCOME_MODE "send" sends it; anything else (or unset) sends nothing.
 */
export function welcomeNote(st, { stopUrl, site }) {
  const lang = ['es', 'fr', 'pt', 'ht'].includes(st.lang) ? st.lang : 'en';
  const first = siteLink(site, 'CTSNTUnit1.html', lang);
  const stLink = siteLink(site, 'CTSSTUnit1.html', lang);
  const catalogLink = siteLink(site, 'index.html#catalog', lang);
  const n = firstName(st.name, st.lang);
  const body = {
    ht: [
      `Bonjou ${n},`, '',
      'Byenveni nan Seminè Teyolojik Chapala, epi mèsi paske ou enskri. Nou kontan wè w la.', '',
      'Tout kou yo gratis epi ou etidye nan ritm pa ou: pa gen dat limit ni frè. Pifò etidyan kòmanse ak Apèsi sou Nouvo Testaman an, youn nan sèt kou fondasyon yo:', '',
      `  ${first}`, '', 'Si ou renmen doktrin, ou ka prefere kòmanse ak Teyoloji Sistematik:', '', `  ${stLink}`, '', `Tout kou yo la: ${catalogLink}`, '',
      'Lè ou te enskri, sit la te montre w yon kòd etidyan. Tanpri ekri l epi kenbe l sekrè, tankou yon modpas: se avè l ou jwenn pwogrè ou ankò sou yon lòt aparèy oswa navigatè. Si ou pèdi l, ou ka mande sit la voye l nan adrès imèl sa a.', '',
      'Si ou gen yon kesyon, oswa si yon bagay sou sit la bloke w, senpleman reponn imèl sa a. Nou li chak repons.',
    ],
    pt: [
      `Olá, ${n},`, '',
      'Boas-vindas ao Seminário Teológico de Chapala e obrigado por se inscrever. Ficamos felizes em receber você.', '',
      'Todos os cursos são gratuitos e você estuda no seu próprio ritmo: não há prazos nem taxas. A maioria dos estudantes começa com Panorama do Novo Testamento, um dos sete cursos fundamentais:', '',
      `  ${first}`, '', 'Se você ama a doutrina, talvez prefira começar com Teologia Sistemática:', '', `  ${stLink}`, '', `Todos os cursos estão aqui: ${catalogLink}`, '',
      'Ao se inscrever, o site mostrou seu código de estudante. Anote-o e mantenha-o em segredo, como uma senha: ele permite recuperar seu progresso em outro dispositivo ou navegador. Se o perder, você pode pedir ao site que o envie para este endereço de e-mail.', '',
      'Se tiver alguma dúvida ou se algo no site dificultar seus estudos, basta responder a este e-mail. Lemos todas as respostas.',
    ],
    en: [
      `Dear ${n},`,
      '',
      'Welcome to Chapala Theological Seminary, and thank you for registering. We are glad you are here.',
      '',
      'Every course is free and you study at your own pace: there are no deadlines and no fees. Most students begin with New Testament Survey, one of the seven foundation courses:',
      '',
      `  ${first}`, '', 'If you love doctrine, you may prefer to begin with Systematic Theology:', '', `  ${stLink}`,
      '',
      `All the courses are listed here: ${catalogLink}`,
      '',
      'When you registered, the site showed you a student code. Please write it down and keep it private, like a password: it is how you get your progress back on another device or browser. If you lose it, you can ask the site to email it to this address.',
      '',
      'If you have a question, or something on the website gets in your way, just reply to this email. We read every reply.',
    ],
    es: [
      `Estimado/a ${n}:`,
      '',
      'Bienvenido/a al Seminario Teológico de Chapala, y gracias por inscribirse. Nos alegra tenerle con nosotros.',
      '',
      'Todos los cursos son gratuitos y usted estudia a su propio ritmo: no hay fechas límite ni costos. La mayoría de los estudiantes empiezan con Panorama del Nuevo Testamento, uno de los siete cursos de fundamento:',
      '',
      `  ${first}`, '', 'Si le apasiona la doctrina, quizá prefiera empezar con Teología Sistemática:', '', `  ${stLink}`,
      '',
      `Todos los cursos están aquí: ${catalogLink}`,
      '',
      'Al inscribirse, el sitio le mostró un código de estudiante. Por favor anótelo y manténgalo privado, como una contraseña: con él recupera su progreso en otro dispositivo o navegador. Si lo pierde, puede pedir al sitio que se lo envíe a este correo.',
      '',
      'Si tiene alguna pregunta, o algo en el sitio le impide avanzar, simplemente responda a este correo. Leemos cada respuesta.',
    ],
    // French typography: a no-break space before « : », a narrow one before « ? ».
    fr: [
      `Bonjour ${n},`,
      '',
      'Bienvenue au Séminaire théologique de Chapala, et merci de votre inscription. Nous sommes heureux de vous compter parmi nous.',
      '',
      'Tous les cours sont gratuits et vous étudiez à votre rythme : il n’y a ni date limite ni frais. La plupart des étudiants commencent par le Survol du Nouveau Testament, l’un des sept cours fondamentaux :',
      '',
      `  ${first}`, '', 'Si vous aimez la doctrine, vous préférerez peut-être commencer par la Théologie systématique :', '', `  ${stLink}`,
      '',
      `Tous les cours sont présentés ici : ${catalogLink}`,
      '',
      'Lors de votre inscription, le site vous a montré un code d’étudiant. Notez-le et gardez-le pour vous, comme un mot de passe : il vous permet de retrouver votre progression sur un autre appareil ou navigateur. Si vous le perdez, vous pouvez demander au site de vous l’envoyer à cette adresse.',
      '',
      'Si vous avez une question, ou si quelque chose sur le site vous bloque, répondez simplement à ce message. Nous lisons chaque réponse.',
    ],
  };
  const host = site.replace(/^https?:\/\//, '');
  const sign = { en: ['', 'With warm regards,', 'Wayne Cook', 'Chapala Theological Seminary'],
                 es: ['', 'Con un cordial saludo,', 'Wayne Cook', 'Seminario Teológico de Chapala'],
                 pt: ['', 'Atenciosamente,', 'Wayne Cook', 'Seminário Teológico de Chapala'],
                 ht: ['', 'Avèk tout amitye,', 'Wayne Cook', 'Seminè Teyolojik Chapala'],
                 fr: ['', 'Bien cordialement,', 'Wayne Cook', 'Séminaire théologique de Chapala'] };
  const stop = {
    ht: ['', '--', `Ou resevwa mesaj sa a paske ou te enskri sou ${host}. Pou sispann resevwa nòt sou pwogrè ou: ${stopUrl}`],
    pt: ['', '--', `Você recebeu esta mensagem porque se inscreveu em ${host}. Para deixar de receber mensagens sobre seu progresso: ${stopUrl}`],
    en: ['', '--', `You are receiving this because you registered at ${host}. To stop notes about your progress: ${stopUrl}`],
    es: ['', '--', `Recibe este mensaje porque se inscribió en ${host}. Para no recibir más mensajes sobre su progreso: ${stopUrl}`],
    fr: ['', '--', `Vous recevez ce message parce que vous avez créé un dossier d’étudiant sur ${host}. Pour ne plus recevoir de messages sur votre progression : ${stopUrl}`],
  };
  const subject = { ht: 'Byenveni nan Seminè Teyolojik Chapala', pt: 'Boas-vindas ao Seminário Teológico de Chapala', en: 'Welcome to Chapala Theological Seminary', es: 'Bienvenido/a al Seminario Teológico de Chapala', fr: 'Bienvenue au Séminaire théologique de Chapala' };
  return { subject: subject[lang], text: [...body[lang], ...sign[lang], ...stop[lang]].join('\n') };
}

/* Sends the welcome note to a student who has just registered, at most once.
 * Never throws: a failed send is recorded (status 'failed') and registration
 * is not affected. Returns what it did, for tests. */
export async function sendWelcome(env, studentId, { asOf = new Date() } = {}) {
  try {
    if (env.WELCOME_MODE !== 'send') return { status: 'off' };
    const st = await env.DB.prepare('SELECT id, name, email, lang, contact_opt_out_at, merged_into FROM students WHERE id = ?').bind(studentId).first();
    if (!st || st.merged_into || st.contact_opt_out_at) return { status: 'skipped' };
    const email = String(st.email || '').trim();
    if (!sendable(email) || email.toLowerCase() === TESTER_EMAIL) return { status: 'skipped' };
    const sent = await env.DB.prepare("SELECT 1 FROM outreach WHERE student_id = ? AND kind = 'welcome' AND status = 'sent' LIMIT 1").bind(st.id).first();
    if (sent) return { status: 'already' };
    const site = origin(env);
    let status = 'sent', error = null, msg = null;
    try {
      if (!emailConfigured(env)) throw new Error('email is not configured');
      msg = welcomeNote(st, { stopUrl: `${site}/stop-notes/${await contactToken(env, st.id)}`, site });
      await sendEmail({ ...env, EMAIL_FROM: env.OUTREACH_FROM || env.EMAIL_FROM,
                        EMAIL_REPLY_TO: env.OUTREACH_REPLY_TO || env.EMAIL_REPLY_TO }, { to: email, ...msg });
    } catch (e) {
      status = 'failed'; error = String(e && e.message || e).slice(0, 300);
    }
    await env.DB.prepare('INSERT INTO outreach (student_id, kind, status, error, sent_at) VALUES (?, ?, ?, ?, ?)')
      .bind(st.id, 'welcome', status, error, asOf.toISOString()).run();
    return { status, ...(error ? { error } : {}), ...(emailLogOnly(env) && msg ? { message: msg } : {}) };
  } catch (e) {
    console.error('welcome note error', e && e.stack || e);
    return { status: 'error' };
  }
}

/* The daily run. Returns what it did (or, when not sending, would do). */
export async function runOutreach(env, { asOf = new Date(), send = env.OUTREACH_MODE === 'send' } = {}) {
  // The legacy-credit reminder has a closing date, so it goes ahead of the other notes (worker/legacy-reminder.js).
  const list = [...await legacyReminderCandidates(env, asOf), ...await candidates(env, asOf)];
  const site = origin(env);
  const results = [];
  for (const { kind, st, until } of list.slice(0, DAILY_CAP)) {
    const r = { kind, student: st.name, email: st.email, lang: st.lang || 'en' };
    if (!send) { results.push({ ...r, status: 'preview' }); continue; }
    const stopUrl = `${site}/stop-notes/${await contactToken(env, st.student_id)}`;
    let status = 'sent', error = null, msg = null;
    try {
      if (!emailConfigured(env)) throw new Error('email is not configured');
      msg = kind === LEGACY_REMINDER ? legacyNote(st, { stopUrl, site, until }) : note(kind, st, { stopUrl, site });
      await sendEmail({ ...env, EMAIL_FROM: env.OUTREACH_FROM || env.EMAIL_FROM,
                        EMAIL_REPLY_TO: env.OUTREACH_REPLY_TO || env.EMAIL_REPLY_TO }, { to: st.email, ...msg });
    } catch (e) {
      status = 'failed'; error = String(e && e.message || e).slice(0, 300);
    }
    await env.DB.prepare('INSERT INTO outreach (student_id, kind, status, error, sent_at) VALUES (?, ?, ?, ?, ?)')
      .bind(st.student_id, kind, status, error, asOf.toISOString()).run();
    // The test configuration sends nothing; it is shown what would have gone.
    const shown = emailLogOnly(env) && msg ? { message: msg } : {};
    results.push({ ...r, status, ...(error ? { error } : {}), ...shown });
  }
  return { considered: list.length, capped: Math.max(0, list.length - DAILY_CAP), results };
}

/* The seminary's weekly summary: who was written to, who is still quiet after
 * a note, who registered, what was finished, what failed. */
export async function digest(env, asOf = new Date()) {
  const since = new Date(asOf.getTime() - 7 * DAY).toISOString();
  const q = async (sql, ...b) => (await env.DB.prepare(sql).bind(...b).all()).results ?? [];
  const notes = await q(`SELECT o.kind, o.status, o.error, o.sent_at, s.name, s.email, s.lang FROM outreach o
    JOIN students s ON s.id = o.student_id WHERE o.sent_at >= ? ORDER BY o.sent_at`, since);
  const stillQuiet = await q(`SELECT a.name, a.email, a.last_progress_at, a.last_contacted_at FROM student_activity a
    WHERE a.contact_opt_out_at IS NULL AND a.last_contacted_at IS NOT NULL AND a.last_contacted_at >= a.last_progress_at
      AND a.last_contacted_at <= ? ORDER BY a.last_progress_at`,
    new Date(asOf.getTime() - (FOLLOW_UP_DAYS - QUIET_DAYS) * DAY).toISOString());
  const joined = await q(`SELECT name, email, country, track, goal, lang FROM students WHERE created_at >= ? AND merged_into IS NULL AND lower(COALESCE(email, '')) <> ? ORDER BY created_at`, since, TESTER_EMAIL);
  const finished = await q(`SELECT s.name, c.code FROM course_completions c JOIN students s ON s.id = c.student_id
    WHERE c.completed_at >= ? ORDER BY s.name, c.code`, since);
  const failedNotices = await q(`SELECT n.kind, n.code, n.error, s.name FROM notifications n JOIN students s ON s.id = n.student_id
    WHERE n.status = 'failed'`);
  const [{ n: total } = { n: 0 }] = await q(`SELECT COUNT(*) AS n FROM students WHERE merged_into IS NULL AND lower(COALESCE(email, '')) <> ?`, TESTER_EMAIL);
  const [{ n: active } = { n: 0 }] = await q(`SELECT COUNT(*) AS n FROM student_activity WHERE last_progress_at >= ? AND lower(COALESCE(email, '')) <> ?`,
    new Date(asOf.getTime() - QUIET_DAYS * DAY).toISOString(), TESTER_EMAIL);

  const day = (s) => String(s || '').slice(0, 10);
  const courseName = (code) => (catalog.completions[code]?.name || code).replace(/\s*\|\s*$/, '');
  const byStudent = {};
  for (const f of finished) (byStudent[f.name] ??= []).push(courseName(f.code));
  const gradingLine = await gradingDigestLine(env, asOf);
  const KIND = { quiet: 'quiet 3 weeks', not_started: 'not started after a week', confirm_invite: 'please confirm your registration', welcome: 'welcome on registering', legacy_reminder: 'open the site before browser credit closes', fair_grading: 'fairer grading (one-time)' };
  const lines = [
    `The week to ${day(asOf.toISOString())}`,
    `${total} students; ${active} made progress in the last ${QUIET_DAYS} days.`,
    ...(gradingLine ? [gradingLine] : []),
    '',
    `NOTES SENT TO STUDENTS (${notes.length})`,
    ...(notes.length ? notes.map((n) => `  ${day(n.sent_at)}  ${n.name} <${n.email}>  ${KIND[n.kind] || n.kind}, ${n.lang || 'English (default)'}` +
      (n.status === 'sent' ? '' : `  -- NOT SENT: ${n.error}`)) : ['  none']),
    '',
    `STILL QUIET ${FOLLOW_UP_DAYS / 7} WEEKS AFTER A NOTE (${stillQuiet.length}) -- worth a personal word`,
    ...(stillQuiet.length ? stillQuiet.map((s) => `  ${s.name} <${s.email}>  last progress ${day(s.last_progress_at)}, note ${day(s.last_contacted_at)}`) : ['  none']),
    '',
    `NEW STUDENTS (${joined.length})`,
    ...(joined.length ? joined.map((s) => `  ${s.name} <${s.email || 'no email'}>  ${PROGRAM_NAMES[programLevel(s.track, s.goal)].en}, ${s.country || 'country not given'}`) : ['  none']),
    '',
    `COURSES COMPLETED (${finished.length})`,
    ...(finished.length ? Object.entries(byStudent).map(([n, cs]) => `  ${n}: ${cs.join(', ')}`) : ['  none']),
    ...(failedNotices.length ? ['', `NOTICES THAT FAILED TO SEND (${failedNotices.length})`,
      ...failedNotices.map((f) => `  ${f.name}: ${f.kind} ${f.code} -- ${f.error}`)] : []),
    '',
    `The full roster: ${origin(env)}/staff/students`,
  ];
  return { subject: `CTS weekly summary: ${notes.length} notes, ${joined.length} new, ${finished.length} completions`, text: lines.join('\n') };
}

export async function sendDigest(env, asOf = new Date()) {
  const to = env.NOTIFY_TO || env.EMAIL_REPLY_TO;
  if (!to || !emailConfigured(env)) return { status: 'skipped', why: 'email is not configured' };
  const msg = await digest(env, asOf);
  await sendEmail(env, { to, ...msg });
  return { status: 'sent', subject: msg.subject };
}

/* What the log keeps of a daily run: how many notes, never to whom. Who was
 * written to is in the outreach table and on the staff pages. */
export function outreachCounts({ considered, capped, results }) {
  const n = {};
  for (const r of results) n[r.status] = (n[r.status] || 0) + 1;
  return { considered, capped, ...n };
}

/* The Worker's scheduled run: notes every day, the summary on Mondays. */
export async function scheduled(event, env) {
  const asOf = new Date(event.scheduledTime || Date.now());
  try { console.log('outreach', JSON.stringify(outreachCounts(await runOutreach(env, { asOf })))); }
  catch (e) { console.error('outreach error', e && e.stack || e); }
  if (asOf.getUTCDay() === 1 && env.DIGEST_MODE === 'send') {
    try { console.log('digest', JSON.stringify(await sendDigest(env, asOf))); }
    catch (e) { console.error('digest error', e && e.stack || e); }
  }
}

/* ---- "don't write to me about my progress" --------------------------------- */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function page(title, body, lang = 'en') {
  return new Response(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)}</title>
<style>body{font-family:Georgia,serif;background:#f6f1f4;color:#3a2233;margin:0;padding:40px 16px}
main{max-width:560px;margin:0 auto;background:#fff;border:1px solid #e7d8e4;border-radius:10px;padding:28px}
h1{color:#4A1E3A;font-size:1.4rem;margin:0 0 12px}p{line-height:1.6}
button{background:#4A1E3A;color:#fff;border:0;border-radius:24px;padding:11px 22px;font:bold 1rem Georgia,serif;cursor:pointer}
.es{margin-top:22px;padding-top:18px;border-top:1px solid #eee}</style></head>
<body><main>${body}</main></body></html>`, {
    status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });
}

/* French students read one language only (12 Oct decision); everyone else
 * keeps the English page with its Spanish block, as before. A link nobody
 * recognises cannot say whose language it is, so that page adds French. */
const STOP_FR = {
  done: ['Messages arrêtés', `<h1>C’est fait</h1><p>Vous ne recevrez plus de messages sur votre progression. Vos cours et votre dossier ne changent pas.</p>`],
  ask: ['Ne plus recevoir de messages sur votre progression', `<form method="post">
<h1>Ne plus recevoir de messages sur votre progression ?</h1><p>Le séminaire ne vous écrira plus au sujet de l’avancement de vos cours. Vos cours et votre dossier ne sont pas touchés.</p>
<p><button type="submit">Arrêter les messages</button></p></form>`],
};

export async function stopNotes(request, env, token) {
  const row = /^[A-Za-z0-9_-]{8,64}$/.test(token)
    // a link sent to a record since merged stops notes on the record it joined
    ? await env.DB.prepare(`SELECT s.id, s.contact_opt_out_at, s.lang FROM contact_tokens t JOIN students m ON m.id = t.student_id
        JOIN students s ON s.id = COALESCE(m.merged_into, m.id) WHERE t.token = ?`)
      .bind(token).first()
    : null;
  const fr = (key) => page(STOP_FR[key][0], STOP_FR[key][1], 'fr');
  if (!row) return page('Link not recognised', `<h1>This link is not recognised</h1>
<p>It may have been copied incompletely. To stop notes about your progress, reply to any note and say so.</p>
<div class="es"><h1>Enlace no reconocido</h1><p>Puede que se haya copiado incompleto. Para no recibir más mensajes sobre su progreso, responda a cualquiera de ellos y díganoslo.</p></div>
<div class="es" lang="fr"><h1>Lien non reconnu</h1><p>Il a peut-être été copié de façon incomplète. Pour ne plus recevoir de messages sur votre progression, répondez à l’un d’eux et dites-le-nous.</p></div>`);
  if (request.method === 'POST' || row.contact_opt_out_at) {
    if (!row.contact_opt_out_at)
      await env.DB.prepare('UPDATE students SET contact_opt_out_at = ? WHERE id = ?').bind(new Date().toISOString(), row.id).run();
    if (row.lang === 'fr') return fr('done');
    return page('Notes stopped', `<h1>Done</h1><p>You will not receive any more notes about your progress. Your courses and your record are unchanged.</p>
<div class="es"><h1>Listo</h1><p>No recibirá más mensajes sobre su progreso. Sus cursos y su registro no cambian.</p></div>`);
  }
  if (row.lang === 'fr') return fr('ask');
  return page('Stop notes about your progress', `<form method="post">
<h1>Stop notes about your progress?</h1><p>The seminary will not write to you again about how your courses are going. Your courses and your record are not affected.</p>
<p><button type="submit">Stop the notes · Detener los mensajes</button></p>
<div class="es"><h1>¿Dejar de recibir mensajes sobre su progreso?</h1><p>El seminario no volverá a escribirle sobre cómo van sus cursos. Sus cursos y su registro no se ven afectados.</p></div></form>`);
}
