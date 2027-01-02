/* "Good news about your CTS course": the fairer-grading notice
 * (Dr. Cook approved the English wording in chat, 21 Dec 2026).
 *
 * A one-time note to master's students (Th.M., M.Div., JTS) who failed a unit
 * and then went quiet, after two changes to written-answer grading:
 *   - master's students pass a unit's short answers with 8 of 10 met (was 9);
 *   - a re-grade that only raises past answers and attempts (partly -> met,
 *     failed -> passed) for OT Survey, NT Survey and the 16 Dec grader-bug cases.
 *
 * It is meant to go out ONCE, after both of those are on production. Until a
 * person switches it on (FAIR_GRADING_NOTICE_MODE = "send") it sends nothing;
 * /staff/fair-grading still shows who would receive it, as counts only, and
 * the note itself in every language.
 *
 * WHO RECEIVES IT
 *   - has an email that can be sent to; not the tester account; not merged into
 *     another record; has not asked to stop notes (contact_opt_out_at);
 *   - is on a master's track now (students.track thm / mdiv / jts);
 *   - has failed a unit on a master's track (a real attempt, not the shadow
 *     trial), and that unit is still not passed -- or that unit has since been
 *     passed by the re-grade (Version A, below);
 *   - has done nothing on the site for QUIET_DAYS days: no attempt started or
 *     submitted and no unit saved from the browser. Credit the server writes
 *     on its own (the re-grade) is NOT activity, or the re-grade would hide the
 *     very students it helped;
 *   - has never received this note (one outreach row, kind 'fair_grading',
 *     ever), and has not had it fail MAX_FAILED_SENDS times.
 *
 * VERSION A (a unit now passed) or B (the others)
 *   A unit counts as "passed through the re-grade" when the server credited it
 *   (unit_progress.source 'server') on or after FAIR_GRADING_REGRADE_SINCE, the
 *   student had a master's attempt on it submitted more than REGRADE_GAP_HOURS
 *   before that credit, and no attempt on it was submitted in those hours. In
 *   other words, the credit was not earned by a fresh submission. This reads
 *   the record as the re-grade leaves it, whatever route it takes (re-settling
 *   attempts, or writing the credit), so no list has to be kept by hand. The
 *   note names the earliest such unit.
 *
 * The "continue" link goes to the first unit of that course (Version A) or of
 * the course they last failed in (Version B) that they have not passed, in
 * their language; the site catalog if there is none.
 *
 * Sent only by a person pressing the button on /staff/fair-grading, at most
 * BATCH at a time and DAILY_CAP in a UTC day (the email allowance is shared with
 * completion notices and the daily notes).
 *
 * Translations: the English is Dr. Cook's. Spanish, French, Swahili, Portuguese,
 * Tamil and Haitian Creole are machine drafts (TRANSLATION_STATUS), shown on the
 * staff page for review before sending.
 */
import { emailConfigured, emailLogOnly, sendEmail } from './email.js';
import { MAX_FAILED_SENDS, sendable } from './email-address.js';
import catalog from './catalog.json';

export const KIND = 'fair_grading';
export const QUIET_DAYS = 7;
export const REGRADE_GAP_HOURS = 6;
export const DEFAULT_REGRADE_SINCE = '2026-12-21T00:00:00.000Z';
export const BATCH = 50;
export const DAILY_CAP = 50;
export const LANGS = ['en', 'es', 'fr', 'sw', 'pt', 'ta', 'ht', 'id'];
export const MASTERS_TRACKS = ['thm', 'mth', 'mdiv', 'jts'];
export const TRANSLATION_STATUS = { en: 'approved', es: 'machine', fr: 'machine', sw: 'machine', pt: 'machine', ta: 'machine', ht: 'machine', id: 'machine' };
const TESTER_EMAIL = 'tester@chapalaseminary.org';
const HOUR = 3600000, DAY = 86400000;

const origin = (env) => (env.SITE_ORIGIN || 'https://chapalaseminary.org').replace(/\/+$/, '');
export const noticeLanguage = (lang) => (LANGS.includes(lang) ? lang : 'en');
export const regradeSince = (env) => {
  const v = String(env.FAIR_GRADING_REGRADE_SINCE || '').trim();
  return v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : DEFAULT_REGRADE_SINCE;
};
const firstName = (name) => {
  const w = String(name || '').trim().split(/\s+/)[0] || '';
  return /^[\p{L}][\p{L}'’.-]{0,29}$/u.test(w) ? w : '';
};

/* "u:CTSNT/3" -> { slug: 'nt', unit: 3 } */
const BY_PAGES = Object.fromEntries(Object.entries(catalog.courses).map(([slug, c]) => [c.pages, slug]));
export function unitOfScope(scope) {
  const m = /^u:([^/]+)\/(\d+)$/.exec(String(scope || ''));
  const slug = m && BY_PAGES[m[1]];
  return slug ? { slug, unit: +m[2] } : null;
}
const scopeOf = (slug, unit) => `u:${catalog.courses[slug].pages}/${unit}`;

/* Course names. The catalog has en/es/fr/pt; the two courses the re-grade
 * covers are named here in sw/ta/ht as their own lesson pages name them
 * (src/content/lessons/CTS|CTSNT, block b002). Any other course reads its
 * English name in those three languages. */
const MORE_TITLES = {
  ots: { sw: 'Utangulizi wa Agano la Kale', ta: 'பழைய ஏற்பாட்டு கண்ணோட்டம்', ht: 'Apèsi sou Ansyen Testaman', id: 'Survei Perjanjian Lama' },
  nt: { sw: 'Utangulizi wa Agano Jipya', ta: 'புதிய ஏற்பாட்டு கண்ணோட்டம்', ht: 'Apèsi sou Nouvo Testaman', id: 'Survei Perjanjian Baru' },
};
export function courseName(slug, lang) {
  const c = catalog.courses[slug];
  if (!c) return slug;
  return MORE_TITLES[slug]?.[lang] || c.title?.[lang] || c.title?.en || slug;
}

/* A page in the student's language, with the explicit choice (?cts_lang=) so a
 * device that remembers another language still opens this one. */
export function siteLink(site, page, lang) {
  lang = noticeLanguage(lang);
  if (lang === 'en') return `${site}/${page}`;
  const [path, hash] = page.split('#');
  return `${site}/${lang}/${path}?cts_lang=${lang}${hash ? '#' + hash : ''}`;
}
/* The first unit of a course not yet passed, as a page name; null when all are. */
export function nextUnitPage(slug, passedUnits) {
  const c = catalog.courses[slug];
  if (!c) return null;
  const next = c.units.find((u) => !passedUnits.has(u));
  return next === undefined ? null : `${c.pages}Unit${next}.html`;
}

/* ---- the note ------------------------------------------------------------- */

const T = {
  en: {
    subject: 'Good news about your CTS course',
    dear: (n) => `Dear ${n || 'student'},`,
    intro: 'We have reviewed how written answers are graded at Chapala Theological Seminary. Some questions were asking for more than they should, and some correct answers were marked as not met. We have fixed this.',
    a: (course, unit) => `Your earlier answers have been reviewed again, and ${course}, Unit ${unit} is now passed. You can continue where you left off.`,
    b: 'Master’s students now pass a unit with 8 of 10 written answers fully correct, and the grading accepts correct answers written in your own words.',
    go: 'Your progress is saved. Continue here:',
    close: 'We are glad you are studying with us.',
    sign: 'Chapala Theological Seminary',
    stop: (host, url) => `You are receiving this because you registered at ${host}. To stop notes about your progress: ${url}`,
  },
  es: {
    subject: 'Buenas noticias sobre su curso del Seminario Teológico de Chapala',
    dear: (n) => (n ? `Estimado/a ${n}:` : 'Estimado/a estudiante:'),
    intro: 'Hemos revisado cómo se califican las respuestas escritas en el Seminario Teológico de Chapala. Algunas preguntas pedían más de lo que debían, y algunas respuestas correctas se marcaron como no logradas. Ya lo hemos corregido.',
    a: (course, unit) => `Sus respuestas anteriores han sido revisadas de nuevo, y ${course}, Unidad ${unit}, ya está aprobada. Puede continuar donde se quedó.`,
    b: 'Los estudiantes de maestría ahora aprueban una unidad con 8 de 10 respuestas escritas completamente correctas, y la calificación acepta respuestas correctas escritas con sus propias palabras.',
    go: 'Su progreso está guardado. Continúe aquí:',
    close: 'Nos alegra que estudie con nosotros.',
    sign: 'Seminario Teológico de Chapala',
    stop: (host, url) => `Recibe este mensaje porque se inscribió en ${host}. Para no recibir más mensajes sobre su progreso: ${url}`,
  },
  // French typography: a no-break space before « : ».
  fr: {
    subject: 'Bonne nouvelle concernant votre cours au Séminaire théologique de Chapala',
    dear: (n) => (n ? `Bonjour ${n},` : 'Bonjour,'),
    intro: 'Nous avons revu la manière dont les réponses écrites sont notées au Séminaire théologique de Chapala. Certaines questions demandaient plus qu’elles n’auraient dû, et certaines réponses correctes ont été marquées comme non satisfaisantes. Nous avons corrigé cela.',
    a: (course, unit) => `Vos réponses précédentes ont été réexaminées, et ${course}, unité ${unit}, est maintenant validée. Vous pouvez reprendre là où vous en étiez.`,
    b: 'Les étudiants de master valident désormais une unité avec 8 réponses écrites sur 10 entièrement correctes, et la correction accepte les réponses correctes formulées avec vos propres mots.',
    go: 'Votre progression est enregistrée. Continuez ici\u00a0:',
    close: 'Nous sommes heureux que vous étudiiez avec nous.',
    sign: 'Séminaire théologique de Chapala',
    stop: (host, url) => `Vous recevez ce message parce que vous avez créé un dossier d’étudiant sur ${host}. Pour ne plus recevoir de messages sur votre progression\u00a0: ${url}`,
  },
  sw: {
    subject: 'Habari njema kuhusu kozi yako katika Seminari ya Kitheolojia ya Chapala',
    dear: (n) => `Mpendwa ${n || 'mwanafunzi'},`,
    intro: 'Tumepitia upya jinsi majibu ya maandishi yanavyosahihishwa katika Seminari ya Kitheolojia ya Chapala. Baadhi ya maswali yalidai zaidi ya yalivyopaswa, na baadhi ya majibu sahihi yaliwekwa alama kwamba hayakukidhi kiwango. Tumerekebisha jambo hili.',
    a: (course, unit) => `Majibu yako ya awali yamepitiwa tena, na sasa umefaulu ${course}, Sehemu ya ${unit}. Unaweza kuendelea pale ulipoishia.`,
    b: 'Wanafunzi wa shahada ya uzamili sasa wanafaulu sehemu kwa kupata majibu 8 kati ya 10 ya maandishi yaliyo sahihi kabisa, na usahihishaji unakubali majibu sahihi yaliyoandikwa kwa maneno yako mwenyewe.',
    go: 'Maendeleo yako yamehifadhiwa. Endelea hapa:',
    close: 'Tunafurahi kwamba unasoma pamoja nasi.',
    sign: 'Seminari ya Kitheolojia ya Chapala',
    stop: (host, url) => `Unapokea ujumbe huu kwa sababu ulijiandikisha kwenye ${host}. Ili kuacha kupokea jumbe kuhusu maendeleo yako: ${url}`,
  },
  pt: {
    subject: 'Boas notícias sobre seu curso no Seminário Teológico de Chapala',
    dear: (n) => (n ? `Olá, ${n},` : 'Olá, estudante,'),
    intro: 'Revisamos a forma como as respostas escritas são corrigidas no Seminário Teológico de Chapala. Algumas perguntas pediam mais do que deveriam, e algumas respostas corretas foram marcadas como não atendidas. Já corrigimos isso.',
    a: (course, unit) => `Suas respostas anteriores foram revisadas novamente, e ${course}, Unidade ${unit}, agora está aprovada. Você pode continuar de onde parou.`,
    b: 'Os estudantes de mestrado agora são aprovados em uma unidade com 8 de 10 respostas escritas totalmente corretas, e a correção aceita respostas corretas escritas com suas próprias palavras.',
    go: 'Seu progresso está salvo. Continue aqui:',
    close: 'Ficamos felizes por você estudar conosco.',
    sign: 'Seminário Teológico de Chapala',
    stop: (host, url) => `Você recebeu esta mensagem porque se inscreveu em ${host}. Para deixar de receber mensagens sobre seu progresso: ${url}`,
  },
  ta: {
    subject: 'உங்கள் சப்பாலா இறையியல் கல்லூரி பாடநெறி பற்றிய நல்ல செய்தி',
    dear: (n) => `அன்புள்ள ${n || 'மாணவரே'},`,
    intro: 'சப்பாலா இறையியல் கல்லூரியில் எழுத்துப் பதில்கள் எவ்வாறு மதிப்பிடப்படுகின்றன என்பதை நாங்கள் மறுபரிசீலனை செய்தோம். சில கேள்விகள் தேவைக்கு அதிகமாகக் கேட்டன; சில சரியான பதில்கள் "பூர்த்தி செய்யவில்லை" என்று குறிக்கப்பட்டன. இதை நாங்கள் சரிசெய்துவிட்டோம்.',
    a: (course, unit) => `உங்கள் முந்தைய பதில்கள் மீண்டும் மதிப்பாய்வு செய்யப்பட்டன; இப்போது ${course}, அலகு ${unit} இல் நீங்கள் தேர்ச்சி பெற்றுள்ளீர்கள். நீங்கள் நிறுத்திய இடத்திலிருந்து தொடரலாம்.`,
    b: 'முதுநிலை மாணவர்கள் இப்போது 10 எழுத்துப் பதில்களில் 8 முழுமையாகச் சரியாக இருந்தால் ஒரு அலகில் தேர்ச்சி பெறுவார்கள்; உங்கள் சொந்த வார்த்தைகளில் எழுதப்பட்ட சரியான பதில்களையும் மதிப்பீடு ஏற்றுக்கொள்கிறது.',
    go: 'உங்கள் முன்னேற்றம் சேமிக்கப்பட்டுள்ளது. இங்கே தொடருங்கள்:',
    close: 'நீங்கள் எங்களுடன் படிப்பதில் நாங்கள் மகிழ்ச்சியடைகிறோம்.',
    sign: 'சப்பாலா இறையியல் கல்லூரி',
    stop: (host, url) => `${host} இல் நீங்கள் பதிவு செய்ததால் இந்தச் செய்தியைப் பெறுகிறீர்கள். உங்கள் முன்னேற்றம் பற்றிய குறிப்புகளை நிறுத்த: ${url}`,
  },
  ht: {
    subject: 'Bon nouvèl sou kou ou nan Seminè Teyolojik Chapala',
    dear: (n) => `Bonjou ${n || 'etidyan'},`,
    intro: 'Nou te revize jan yo korije repons ekri yo nan Seminè Teyolojik Chapala. Kèk kesyon te mande plis pase sa yo te dwe mande, epi kèk bon repons te make kòm pa satisfè. Nou korije sa.',
    a: (course, unit) => `Yo revize repons ou te bay anvan yo ankò, epi kounye a ou pase ${course}, Inite ${unit}. Ou ka kontinye kote ou te rive a.`,
    b: 'Kounye a, etidyan nan nivo metriz pase yon inite avèk 8 repons ekri sou 10 ki totalman kòrèk, epi korije a aksepte bon repons ou ekri ak pwòp mo pa w.',
    go: 'Pwogrè ou sove. Kontinye isit la:',
    close: 'Nou kontan dèske w ap etidye avèk nou.',
    sign: 'Seminè Teyolojik Chapala',
    stop: (host, url) => `Ou resevwa mesaj sa a paske ou te enskri sou ${host}. Pou sispann resevwa nòt sou pwogrè ou: ${url}`,
  },
  id: {
    subject: 'Kabar baik tentang kursus CTS Anda',
    dear: (n) => `Kepada ${n || 'mahasiswa'},`,
    intro: 'Kami telah meninjau cara jawaban tertulis dinilai di Chapala Theological Seminary. Beberapa pertanyaan meminta lebih daripada yang seharusnya, dan beberapa jawaban yang benar ditandai sebagai belum terpenuhi. Kami telah memperbaikinya.',
    a: (course, unit) => `Jawaban Anda sebelumnya telah ditinjau ulang, dan ${course}, Unit ${unit} sekarang telah dinyatakan lulus. Anda dapat melanjutkan dari tempat Anda berhenti.`,
    b: 'Mahasiswa program master sekarang lulus satu unit dengan 8 dari 10 jawaban tertulis yang sepenuhnya benar, dan penilaian menerima jawaban benar yang ditulis dengan kata-kata Anda sendiri.',
    go: 'Kemajuan Anda telah disimpan. Lanjutkan di sini:',
    close: 'Kami senang Anda belajar bersama kami.',
    sign: 'Chapala Theological Seminary',
    stop: (host, url) => `Anda menerima pesan ini karena Anda mendaftar di ${host}. Untuk berhenti menerima catatan tentang kemajuan Anda: ${url}`,
  },
};

/** The note. version 'A' needs { course: slug, unit }. */
export function fairGradingEmail({ name, lang, version, course, unit }, { link, stopUrl, site }) {
  lang = noticeLanguage(lang);
  const t = T[lang];
  const host = site.replace(/^https?:\/\//, '');
  const middle = version === 'A' ? t.a(courseName(course, lang), unit) : t.b;
  const lines = [t.dear(firstName(name)), '', t.intro, '', middle, '', t.go, `  ${link}`, '', t.close, t.sign, '', '--', t.stop(host, stopUrl)];
  return { subject: t.subject, text: lines.join('\n') };
}

/* ---- who receives it -------------------------------------------------------- */

/* The students who might receive it; the same filter in every query below. */
const POOL = `SELECT s.id FROM students s
  WHERE s.merged_into IS NULL AND s.contact_opt_out_at IS NULL
    AND s.email IS NOT NULL AND trim(s.email) <> '' AND lower(trim(s.email)) <> ?
    AND lower(COALESCE(s.track, '')) IN (${MASTERS_TRACKS.map(() => '?').join(', ')})
    AND NOT EXISTS (SELECT 1 FROM outreach o WHERE o.student_id = s.id AND o.kind = '${KIND}' AND o.status IN ('sent', 'sending'))
    AND (SELECT COUNT(*) FROM outreach o WHERE o.student_id = s.id AND o.kind = '${KIND}' AND o.status = 'failed') < ?`;
const poolArgs = () => [TESTER_EMAIL, ...MASTERS_TRACKS, MAX_FAILED_SENDS];

/** Who would receive it now, and which version. Pure reading. */
export async function recipients(env, asOf = new Date()) {
  const since = regradeSince(env);
  const quietBefore = new Date(asOf.getTime() - QUIET_DAYS * DAY).toISOString();
  const all = async (sql, ...b) => (await env.DB.prepare(sql).bind(...b).all()).results ?? [];
  const students = await all(
    `SELECT s.id, s.name, s.email, s.lang, MAX(s.created_at,
        COALESCE((SELECT MAX(a.started_at) FROM attempts a WHERE a.student_id = s.id), ''),
        COALESCE((SELECT MAX(a.submitted_at) FROM attempts a WHERE a.student_id = s.id), ''),
        COALESCE((SELECT MAX(u.completed_at) FROM unit_progress u WHERE u.student_id = s.id AND u.source <> 'server'), '')) AS last_active
     FROM students s WHERE s.id IN (${POOL})`, ...poolArgs());
  const quiet = students.filter((s) => s.last_active <= quietBefore && sendable(s.email));
  if (!quiet.length) return [];
  const attempts = await all(
    `SELECT student_id, scope, status, track, submitted_at FROM attempts
     WHERE shadow = 0 AND scope LIKE 'u:%' AND student_id IN (${POOL}) ORDER BY submitted_at`, ...poolArgs());
  const units = await all(
    `SELECT student_id, course, unit, completed_at, source FROM unit_progress WHERE student_id IN (${POOL})`, ...poolArgs());
  const byStudent = (rows) => { const m = new Map(); for (const r of rows) { if (!m.has(r.student_id)) m.set(r.student_id, []); m.get(r.student_id).push(r); } return m; };
  const attBy = byStudent(attempts), unitBy = byStudent(units);
  const masters = (track) => MASTERS_TRACKS.includes(String(track || '').toLowerCase());
  const gap = REGRADE_GAP_HOURS * HOUR;

  const out = [];
  for (const st of quiet) {
    const atts = attBy.get(st.id) || [];
    const done = unitBy.get(st.id) || [];
    const passed = new Map();             // slug -> Set(unit)
    for (const u of done) { if (!passed.has(u.course)) passed.set(u.course, new Set()); passed.get(u.course).add(u.unit); }
    const isPassed = (slug, unit) => !!passed.get(slug)?.has(unit);

    // units passed through the re-grade: server credit, after `since`, not from a fresh submission
    const rescued = [];
    for (const u of done) {
      if (u.source !== 'server' || !(u.completed_at >= since) || !catalog.courses[u.course]) continue;
      const at = Date.parse(u.completed_at);
      const on = atts.filter((a) => a.scope === scopeOf(u.course, u.unit) && a.submitted_at);
      const earlier = on.filter((a) => masters(a.track) && Date.parse(a.submitted_at) < at - gap);
      const fresh = on.some((a) => { const s = Date.parse(a.submitted_at); return s >= at - gap && s <= at; });
      if (earlier.length && !fresh) rescued.push({ slug: u.course, unit: u.unit, first: earlier[0].submitted_at });
    }
    rescued.sort((x, y) => (x.first < y.first ? -1 : x.first > y.first ? 1 : 0));

    // units failed on a master's track and still not passed
    const stillFailed = [];
    for (const a of atts) {
      if (a.status !== 'failed' || !masters(a.track)) continue;
      const u = unitOfScope(a.scope);
      if (u && !isPassed(u.slug, u.unit)) stillFailed.push({ ...u, at: a.submitted_at || '' });
    }
    if (!rescued.length && !stillFailed.length) continue;

    const lang = noticeLanguage(st.lang);
    let version, course, unit;
    if (rescued.length) ({ slug: course, unit } = rescued[0]), version = 'A';
    else { const last = stillFailed[stillFailed.length - 1]; course = last.slug; unit = last.unit; version = 'B'; }
    const page = nextUnitPage(course, passed.get(course) || new Set()) || 'index.html#catalog';
    out.push({ id: st.id, name: st.name, email: String(st.email).trim().toLowerCase(), lang, version, course, unit, page, last_active: st.last_active });
  }
  // Version A first; then whoever has been away longest
  out.sort((x, y) => (x.version !== y.version ? (x.version < y.version ? -1 : 1) : x.last_active < y.last_active ? -1 : x.last_active > y.last_active ? 1 : 0));
  return out;
}

/** Counts only: by version, by course (the course the note names or links to) and by language. */
export function summary(list) {
  const out = { total: list.length, byVersion: { A: 0, B: 0 }, byCourse: {}, byLanguage: {}, byVersionLanguage: { A: {}, B: {} } };
  for (const r of list) {
    out.byVersion[r.version]++;
    const c = `${r.version} · ${courseName(r.course, 'en')}`;
    out.byCourse[c] = (out.byCourse[c] || 0) + 1;
    out.byLanguage[r.lang] = (out.byLanguage[r.lang] || 0) + 1;
    out.byVersionLanguage[r.version][r.lang] = (out.byVersionLanguage[r.version][r.lang] || 0) + 1;
  }
  return out;
}

/* ---- sending ------------------------------------------------------------------ */

async function contactToken(env, studentId) {
  const have = await env.DB.prepare('SELECT token FROM contact_tokens WHERE student_id = ?').bind(studentId).first();
  if (have) return have.token;
  const b = crypto.getRandomValues(new Uint8Array(18));
  const token = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await env.DB.prepare('INSERT INTO contact_tokens (token, student_id) VALUES (?, ?) ON CONFLICT(student_id) DO NOTHING').bind(token, studentId).run();
  return (await env.DB.prepare('SELECT token FROM contact_tokens WHERE student_id = ?').bind(studentId).first()).token;
}

const on = (env) => env.FAIR_GRADING_NOTICE_MODE === 'send';

/** Send to the next `limit` (at most BATCH, and DAILY_CAP a day). Only in "send" mode. */
export async function runFairGradingNotice(env, { asOf = new Date(), limit = BATCH } = {}) {
  const list = await recipients(env, asOf);
  if (!on(env)) return { mode: 'off', waiting: list.length, results: [] };
  if (!emailConfigured(env)) return { mode: 'send', waiting: list.length, error: 'email is not configured', results: [] };
  const t = asOf.toISOString(), day = t.slice(0, 10);
  const today = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM outreach WHERE kind = '${KIND}' AND status IN ('sent', 'sending') AND substr(sent_at, 1, 10) = ?`)
    .bind(day).first())?.n || 0;
  const take = Math.max(0, Math.min(BATCH, Number(limit) || BATCH, DAILY_CAP - today));
  const site = origin(env);
  const results = [];
  for (const st of list.slice(0, take)) {
    // Claim the student first: two presses at once cannot both write to them.
    const claim = await env.DB.prepare(
      `INSERT INTO outreach (student_id, kind, status, error, sent_at) SELECT ?, '${KIND}', 'sending', NULL, ?
       WHERE NOT EXISTS (SELECT 1 FROM outreach WHERE student_id = ? AND kind = '${KIND}' AND status IN ('sent', 'sending'))`)
      .bind(st.id, t, st.id).run();
    if (!claim?.meta?.changes) continue;
    const rowId = claim.meta.last_row_id;
    let status = 'sent', error = null, msg = null;
    try {
      msg = fairGradingEmail(st, { link: siteLink(site, st.page, st.lang), stopUrl: `${site}/stop-notes/${await contactToken(env, st.id)}`, site });
      await sendEmail(env, { to: st.email, ...msg });
    } catch (e) {
      status = 'failed'; error = String(e && e.message || e).slice(0, 300);
    }
    await env.DB.prepare('UPDATE outreach SET status = ?, error = ? WHERE id = ?').bind(status, error, rowId).run();
    results.push({ version: st.version, lang: st.lang, course: st.course, status, ...(error ? { error } : {}),
      ...(emailLogOnly(env) ? { student: st.name, email: st.email, ...(msg ? { message: msg } : {}) } : {}) });
  }
  return { mode: 'send', sentToday: today + results.filter((r) => r.status === 'sent').length, dailyCap: DAILY_CAP,
    waiting: list.length - results.filter((r) => r.status === 'sent').length, results };
}

/* A made-up student, for samples: no real record is read. */
const SAMPLE = { name: 'María López', course: 'ots', unit: 3, page: 'CTSUnit4.html' };
export function sampleEmail(site, lang, version) {
  return fairGradingEmail({ ...SAMPLE, lang, version: version === 'A' ? 'A' : 'B' },
    { link: siteLink(site, SAMPLE.page, lang), stopUrl: `${site}/stop-notes/sample`, site });
}

/** The exact note (made-up student), to the signed-in staff member. */
export async function sendSample(env, to, lang, version) {
  if (!emailConfigured(env)) return { status: 'skipped', why: 'email is not configured' };
  lang = noticeLanguage(lang);
  const msg = sampleEmail(origin(env), lang, version);
  await sendEmail(env, { to, subject: `[SAMPLE] ${msg.subject}`, text: msg.text });
  return { status: 'sent', to, lang, version: version === 'A' ? 'A' : 'B' };
}

/* ---- the staff page ------------------------------------------------------------ */

const LANG_NAMES = { en: 'English', es: 'Spanish', fr: 'French', sw: 'Swahili', pt: 'Portuguese', ta: 'Tamil', ht: 'Haitian Creole', id: 'Indonesian' };

export async function fairGradingPage(env, user, { esc, html, STYLE }, flash = '') {
  const list = await recipients(env);
  const s = summary(list);
  const sent = (await env.DB.prepare(`SELECT status, COUNT(*) n FROM outreach WHERE kind = '${KIND}' GROUP BY status`).all()).results ?? [];
  const site = origin(env);
  const table = (obj, label) => {
    const rows = Object.entries(obj).sort((a, b) => b[1] - a[1]);
    return rows.length ? `<table><tr><th>${label}</th><th>Students</th></tr>${rows.map(([k, n]) => `<tr><td>${esc(k)}</td><td>${n}</td></tr>`).join('')}</table>` : '<p>none</p>';
  };
  const langLabel = (o) => Object.fromEntries(Object.entries(o).map(([k, n]) => [LANG_NAMES[k] || k, n]));
  const ex = (lang) => ['A', 'B'].map((v) => { const m = sampleEmail(site, lang, v);
    return `<h3>${esc(LANG_NAMES[lang])}, Version ${v}${TRANSLATION_STATUS[lang] === 'machine' ? ' <small>(machine translation, not yet reviewed)</small>' : ''}</h3><pre>Subject: ${esc(m.subject)}\n\n${esc(m.text)}</pre>`; }).join('');
  return html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>CTS fairer-grading notice</title><style>${STYLE}</style></head><body>
<h1>"Good news about your CTS course" (fairer grading)</h1>
<p>Signed in as ${esc(user)}. <a href="/staff/students">Back to the roster</a> · <a href="/staff/notes">Notes to students</a></p>
${flash ? `<p><b>${esc(flash)}</b></p>` : ''}
<p>A one-time note to master's students who failed a unit and have done nothing on the site for ${QUIET_DAYS} days. <b>Send it only after the 8-of-10 rule is on this site and the re-grade has run.</b> Version A names a unit the re-grade passed (credit written by the server on or after ${esc(regradeSince(env).slice(0, 16).replace('T', ' '))} UTC, not from a new submission); Version B explains the new rule. Each student gets it once, ever.</p>
<p><b>Would receive it now: ${s.total}</b> (Version A ${s.byVersion.A}, Version B ${s.byVersion.B}). Sent so far: ${sent.map((r) => `${r.n} ${esc(r.status)}`).join(', ') || 'none'}. Names and addresses are not shown here.</p>
<h2>By language</h2>${table(langLabel(s.byLanguage), 'Language')}
<h2>By version and course</h2>${table(s.byCourse, 'Version · course')}
<form method="post" action="/staff/fair-grading/sample"><p>Send me a sample (made-up student, to ${esc(user)}):
${LANGS.map((l) => `<button name="sample" value="${l}-A">${LANG_NAMES[l]} A</button> <button name="sample" value="${l}-B">${LANG_NAMES[l]} B</button>`).join(' ')}</p></form>
${on(env) ? `<form method="post" action="/staff/fair-grading/send"><p><button name="limit" value="${BATCH}">Send to the next ${Math.min(BATCH, s.total)}</button> <small>At most ${BATCH} at a time and ${DAILY_CAP} a day, to stay within the daily email allowance.</small></p></form>`
     : `<p>Sending to students is OFF on this site (FAIR_GRADING_NOTICE_MODE is not "send"). The preview and samples still work.</p>`}
<h2>What the note says</h2>${LANGS.map(ex).join('')}
</body></html>`);
}
