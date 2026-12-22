import { MAX_FAILED_SENDS, sendable } from './email-address.js';
/* One reminder before the legacy browser-credit window closes (Dr. Cook, 9 Dec 2026).
 *
 * Students who registered before the switch to server grading
 * (LEGACY_SYNC_COHORT_BEFORE) may still hold work in the browser they used.
 * /api/sync takes it as legacy credit only until LEGACY_SYNC_UNTIL
 * (worker/grading/mode.js). The ones whose record has not changed since the
 * switch are written to once, in their language, and asked to open the site
 * on that device before the window closes. The server cannot see a browser,
 * so it cannot tell which of them hold work; the note says so plainly.
 *
 * Sent by the daily run (worker/outreach.js runOutreach), ahead of the other
 * notes, under the same daily cap, sender, reply address and "stop" link, and
 * recorded in the outreach table as kind 'legacy_reminder', so it never goes
 * twice. Nothing is sent once the window has closed, or when either date is
 * missing. The wording is the one Dr. Cook approved; change it only with him.
 */
export const LEGACY_REMINDER = 'legacy_reminder';
const TESTER_EMAIL = 'tester@chapalaseminary.org';

const time = (v) => { const t = Date.parse(v || ''); return Number.isNaN(t) ? null : t; };

/* The window the reminder is for, or null when there is nothing to remind of. */
export function legacyWindow(env, asOf = new Date()) {
  const before = time(env && env.LEGACY_SYNC_COHORT_BEFORE), until = time(env && env.LEGACY_SYNC_UNTIL);
  if (before === null || until === null || asOf.getTime() >= until) return null;
  return { before: new Date(before).toISOString(), until: new Date(until) };
}

/* Who is written to: pure reading, so the staff preview can show it. */
export async function legacyReminderCandidates(env, asOf = new Date()) {
  const w = legacyWindow(env, asOf);
  if (!w) return [];
  const rows = (await env.DB.prepare(
    `SELECT s.id AS student_id, s.name, s.email, s.lang
     FROM students s
     WHERE s.merged_into IS NULL AND s.email IS NOT NULL AND s.email <> '' AND s.contact_opt_out_at IS NULL
       AND lower(s.email) <> ? AND s.created_at < ? AND s.updated_at < ?
       AND NOT EXISTS (SELECT 1 FROM outreach o WHERE o.student_id = s.id AND o.kind = ? AND o.status = 'sent')
       AND (SELECT COUNT(*) FROM outreach o WHERE o.student_id = s.id AND o.kind = ? AND o.status = 'failed') < ?
     ORDER BY s.created_at, s.id`)
    .bind(TESTER_EMAIL, w.before, w.before, LEGACY_REMINDER, LEGACY_REMINDER, MAX_FAILED_SENDS).all()).results ?? [];
  return rows.filter((st) => sendable(st.email)).map((st) => ({ kind: LEGACY_REMINDER, st, until: w.until }));
}

/* The day the window closes, as the seminary's own calendar has it (Ajijic). */
function closingDay(until, lang) {
  const locale = { en: 'en-US', es: 'es-MX', fr: 'fr-FR' }[lang];
  return new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', timeZone: 'America/Mexico_City' }).format(until);
}

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

/* The note. English, Spanish or French -- the languages the site had before
 * the switch; any other language reads the English. */
export function legacyNote(st, { stopUrl, site, until }) {
  const lang = ['es', 'fr'].includes(st.lang) ? st.lang : 'en';
  const host = site.replace(/^https?:\/\//, '');
  const day = closingDay(until, lang);
  const n = firstName(st.name);
  const text = {
    en: [
      `Dear ${n},`, '',
      'You registered with Chapala Theological Seminary earlier this year. If you completed any lessons or tests before October 20, that work was saved on the phone or computer you used, not yet on our server.', '',
      `To keep credit for it, please open ${host} on that same device before ${day}. Your saved work will be recorded automatically. After that date we will no longer be able to credit it.`, '',
      'If you have not started yet, you have nothing to lose and you are welcome to begin at any time. All courses remain free.', '',
      'If you have any difficulty, reply to this email and we will help.', '',
      'Chapala Theological Seminary',
      '', '--', `You are receiving this because you registered at ${host}. To stop notes about your progress: ${stopUrl}`,
    ],
    es: [
      `Estimado/a ${n}:`, '',
      'Usted se inscribió en el Seminario Teológico de Chapala a principios de este año. Si completó lecciones o exámenes antes del 20 de octubre, ese trabajo quedó guardado en el teléfono o la computadora que usó, y todavía no en nuestro servidor.', '',
      `Para conservar ese crédito, por favor abra ${host} en ese mismo dispositivo antes del ${day}. Su trabajo guardado se registrará automáticamente. Después de esa fecha ya no podremos acreditarlo.`, '',
      'Si aún no ha comenzado, no pierde nada y puede empezar cuando guste. Todos los cursos siguen siendo gratuitos.', '',
      'Si tiene alguna dificultad, responda a este correo y le ayudaremos.', '',
      'Seminario Teológico de Chapala',
      '', '--', `Recibe este mensaje porque se inscribió en ${host}. Para no recibir más mensajes sobre su progreso: ${stopUrl}`,
    ],
    // French typography: a no-break space before « : ».
    fr: [
      `Bonjour ${n},`, '',
      'Vous vous êtes inscrit(e) au Séminaire théologique de Chapala plus tôt cette année. Si vous avez terminé des leçons ou des examens avant le 20 octobre, ce travail a été enregistré sur le téléphone ou l’ordinateur que vous avez utilisé, et pas encore sur notre serveur.', '',
      `Pour en conserver le crédit, veuillez ouvrir ${host} sur ce même appareil avant le ${day}. Votre travail enregistré sera pris en compte automatiquement. Après cette date, nous ne pourrons plus le créditer.`, '',
      'Si vous n’avez pas encore commencé, vous n’avez rien à perdre et vous pouvez commencer quand vous le souhaitez. Tous les cours restent gratuits.', '',
      'En cas de difficulté, répondez à ce message et nous vous aiderons.', '',
      'Séminaire théologique de Chapala',
      '', '--', `Vous recevez ce message parce que vous avez créé un dossier d’étudiant sur ${host}. Pour ne plus recevoir de messages sur votre progression : ${stopUrl}`,
    ],
  }[lang];
  const subject = {
    en: `Please open Chapala Theological Seminary before ${day}`,
    es: `Por favor abra el Seminario Teológico de Chapala antes del ${day}`,
    fr: `Veuillez ouvrir le Séminaire théologique de Chapala avant le ${day}`,
  }[lang];
  return { subject, text: text.join('\n') };
}
