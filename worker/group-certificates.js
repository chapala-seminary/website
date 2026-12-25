/* Course certificates for study-group learners who have no email
 * (docs/offline-coordinator.md; Wayne Cook, 25 Dec 2026).
 *
 * The rule for earning one is the website's own (worker/api.js courseAward);
 * nothing is waived but the learner's verified email. Staff issue it at
 * /staff/groups. It goes on the same register, with its own verification code,
 * in the learner's own name. The notice goes to the coordinator of the
 * learner's group, who prints the certificate from /coord and hands it over.
 *
 * Not for a learner with a verified email (they claim their own on the website)
 * or above the Certificate level.
 */
import { courseAward, registerAward } from './api.js';
import { loadStudent } from './grading/attempts.js';
import { officialTitle, courseTitle } from './award-names.js';
import { sendEmail } from './email.js';
import { mailName } from './email-address.js';
import { LANGS, esc } from './exam-paper.js';

const LEVEL = 'course';
const langOf = (s) => (LANGS[s?.lang] ? s.lang : 'en');
const verifyPath = (lang, code) => `${['fr', 'pt'].includes(lang) ? `/${lang}` : ''}/verify/${encodeURIComponent(code)}`;

/** The certificate on the register for this learner and course, or null. */
export async function groupCertificate(env, course, studentId) {
  return await env.DB.prepare(
    `SELECT c.verify_code, c.student_name, c.issued_at, s.lang, s.email_verified_at,
            (SELECT completed_at FROM course_completions d WHERE d.student_id = c.student_id AND d.code = ?3) AS completed_at
     FROM certificates c JOIN students s ON s.id = c.student_id
     WHERE c.student_id = ?1 AND c.level = 'course' AND c.course = ?2 AND c.revoked_at IS NULL`)
    .bind(studentId, course.slug, course.code).first();
}

/** Staff issue one: { code, emailed } or { error, status }. Pressing it again
 *  returns the same certificate and sends the coordinator's notice again. */
export async function issueGroupCertificate(env, { group, course, member, origin }) {
  const student = await loadStudent(env, member.student_id);
  if (!student) return { error: 'No such learner.', status: 404 };
  if (student.email_verified_at)
    return { error: `${student.name} has a confirmed email, so they claim their own certificate on the website.`, status: 409 };
  const award = await courseAward(env, student, course.slug);
  if (award.unknown) return { error: 'This group\'s course is not on the site.', status: 503 };
  if (award.why) return { error: `Not issued. The record does not show this course as complete: ${award.why}.`, status: 409 };
  if (award.awardLevel !== 'cert')
    return { error: `${student.name} is not on the Certificate track. This page issues only Certificate-level course certificates.`, status: 409 };
  const title = officialTitle(LEVEL, award.course, award.awardLevel);
  const { verifyCode: code } = await registerAward(env, student, { level: LEVEL, course: award.course, title });
  let emailed = false;
  try {
    await sendEmail(env, { to: group.coordinator_email, ...coordinatorEmail({ student, course: award.course, group, code, origin, member }) });
    emailed = true;
  } catch (e) { console.error('group certificate email failed', e && e.message); }
  return { code, emailed, name: student.name };
}

function coordinatorEmail({ student, course, group, code, origin, member }) {
  const lang = langOf(student);
  const name = mailName(student.name) || student.name;
  const title = courseTitle(course, lang);
  const print = `${origin}/coord/members/${member.id}/certificate`;
  const check = origin + verifyPath(lang, code);
  return {
    en: { subject: `Certificate ready: ${name}`, text: `Dear coordinator of ${group.name},\n\n${name} has completed ${title}. The certificate is registered.\n\n  Verification code: ${code}\n  Anyone can check it at ${check}\n\nPlease print it and give it to ${name}. Sign in and open:\n${print}\n\nChapala Theological Seminary` },
    es: { subject: `Certificado listo: ${name}`, text: `Estimado coordinador de ${group.name}:\n\n${name} ha completado ${title}. El certificado está registrado.\n\n  Código de verificación: ${code}\n  Cualquiera puede comprobarlo en ${check}\n\nPor favor, imprímalo y entrégueselo a ${name}. Inicie sesión y abra:\n${print}\n\nSeminario Teológico de Chapala` },
    fr: { subject: `Certificat prêt : ${name}`, text: `Cher coordinateur de ${group.name},\n\n${name} a terminé le cours ${title}. Le certificat est enregistré.\n\n  Code de vérification : ${code}\n  Chacun peut le vérifier sur ${check}\n\nVeuillez l’imprimer et le remettre à ${name}. Connectez-vous et ouvrez :\n${print}\n\nSéminaire théologique de Chapala` },
    pt: { subject: `Certificado pronto: ${name}`, text: `Prezado coordenador de ${group.name},\n\n${name} concluiu o curso ${title}. O certificado está registrado.\n\n  Código de verificação: ${code}\n  Qualquer pessoa pode verificá-lo em ${check}\n\nPor favor, imprima-o e entregue-o a ${name}. Entre com o seu e-mail e abra:\n${print}\n\nSeminário Teológico de Chapala` },
  }[lang];
}

/* ---- the certificate the coordinator prints -------------------------------------- */

const WORDS = {
  en: { school: 'Chapala Theological Seminary', band: 'Certificate Track', head: 'Certificate of Completion', to: 'This certificate is awarded to', for: 'for the successful completion of the course',
    units: 'units', date: 'Date of completion', check: 'Verification', professor: 'Professor', director: 'Director, Chapala Theological Seminary', print: 'Print', back: 'Back to the group' },
  es: { school: 'Seminario Teológico de Chapala', band: 'Vía Certificado', head: 'Certificado de Terminación', to: 'Este certificado se otorga a', for: 'por haber completado con éxito el curso',
    units: 'unidades', date: 'Fecha de terminación', check: 'Verificación', professor: 'Profesor', director: 'Director, Seminario Teológico de Chapala', print: 'Imprimir', back: 'Volver al grupo' },
  fr: { school: 'Séminaire théologique de Chapala', band: 'Parcours Certificat', head: 'Certificat de réussite', to: 'Ce certificat est décerné à', for: 'pour avoir terminé avec succès le cours',
    units: 'unités', date: 'Date d’achèvement', check: 'Vérification', professor: 'Professeur', director: 'Directeur, Séminaire théologique de Chapala', print: 'Imprimer', back: 'Retour au groupe' },
  pt: { school: 'Seminário Teológico de Chapala', band: 'Percurso do Certificado', head: 'Certificado de Conclusão', to: 'Este certificado é concedido a', for: 'pela conclusão com êxito do curso',
    units: 'unidades', date: 'Data de conclusão', check: 'Verificação', professor: 'Professor', director: 'Diretor, Seminário Teológico de Chapala', print: 'Imprimir', back: 'Voltar ao grupo' },
};
const dateIn = (iso, lang) => new Intl.DateTimeFormat({ en: 'en-US', es: 'es-MX', fr: 'fr-FR', pt: 'pt-BR' }[lang],
  { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

/* The two signatures, as the public certificate page carries them. Without them
   the lines print blank, to be signed by hand. */
async function signatures(env, origin) {
  try {
    const r = await env.ASSETS.fetch(new Request(`${origin}/CTSOTSCertificate.html`));
    if (!r.ok) return [];
    return [...(await r.text()).matchAll(/<img class="cts-sig"[^>]*?src="(data:image\/png;base64,[A-Za-z0-9+/=]+)"/g)].slice(0, 2).map((m) => m[1]);
  } catch { return []; }
}

export async function certificatePage(env, { course, cert, origin }) {
  const lang = langOf(cert), w = WORDS[lang];
  const sigs = await signatures(env, origin);
  const sig = (i, name, role) => `<div class="sig"><div class="line">${sigs[i] ? `<img alt="" src="${sigs[i]}">` : ''}</div><b>${name}</b><br><i>${role}</i></div>`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(cert.student_name)} — ${esc(courseTitle(course.slug, lang))}</title><style>
@page{size:landscape;margin:10mm}*{box-sizing:border-box}
body{margin:0;padding:16px;background:#eef1f7;color:#1f2433;font-family:Georgia,"Times New Roman",serif}
.bar{max-width:1000px;margin:0 auto 12px;display:flex;justify-content:space-between;font-family:system-ui,sans-serif}
.cert{max-width:1000px;margin:auto;padding:44px 56px 30px;background:#fbf7ec;border:3px solid #a88a45;outline:1px solid #a88a45;outline-offset:-12px;text-align:center;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.school{font-size:.95rem;letter-spacing:.14em;text-transform:uppercase;color:#7d6530;font-weight:700}
h1{font-size:2.5rem;margin:14px 0 10px;color:#2c3e6b;font-weight:400}.band{display:inline-block;background:#3f5a8a;color:#fff;padding:5px 18px;font-size:.85rem;letter-spacing:.08em}
.small{font-style:italic;margin:26px 0 0}.name{font-size:2.6rem;line-height:1.2;color:#2c3e6b;margin:10px auto;padding:0 20px 6px;border-bottom:1px solid #a88a45;display:inline-block;min-width:50%;overflow-wrap:anywhere}
.course{font-size:1.9rem;font-weight:700;color:#2c3e6b;margin:10px 0 2px}.sigs{display:flex;justify-content:space-around;gap:24px;margin:30px 0 20px;font-size:.92rem}
.sig{min-width:220px}.line{height:52px;border-bottom:1.5px solid #1f2433;margin-bottom:6px;display:flex;align-items:flex-end;justify-content:center}.line img{max-height:50px;max-width:220px}
.foot{font-size:.85rem;border-top:1px solid #d9caa0;padding-top:10px}.foot b{font-family:ui-monospace,"Courier New",monospace}
@media print{body{padding:0;background:#fff}.bar{display:none}.cert{max-width:none;break-inside:avoid}}
@media (max-width:640px){.cert{padding:28px 18px}h1{font-size:1.7rem}.name{font-size:1.8rem}.course{font-size:1.4rem}.sigs{flex-direction:column;align-items:center}}
</style></head><body>
<div class="bar"><a href="/coord">${w.back}</a><a href="javascript:print()">${w.print}</a></div>
<main class="cert"><div class="school">${w.school}</div><h1>${w.head}</h1>
<div class="band">${w.band}</div>
<p class="small">${w.to}</p><div class="name">${esc(cert.student_name)}</div>
<p class="small" style="margin-top:12px">${w.for}</p><div class="course">${esc(courseTitle(course.slug, lang))}</div>
<div>${(course.units || []).length} ${w.units}</div>
<div class="sigs">${sig(0, 'Dr. Wayne Cook', w.professor)}${sig(1, 'Dr. Ted Rogers', w.director)}</div>
<div class="foot">${w.date}: ${esc(dateIn(cert.completed_at || cert.issued_at, lang))}<br>
${w.check}: <b class="verify-code">${esc(cert.verify_code)}</b> · ${esc(origin.replace(/^https?:\/\//, '') + verifyPath(lang, cert.verify_code))}</div>
</main></body></html>`;
}
