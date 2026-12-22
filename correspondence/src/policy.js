/* The CTS Correspondence Policy, versioned (issue #163, founder guardrail of
 * 23 Oct 2026, comment 6365570007).
 *
 * This file is the policy, not a prompt. Every statement an automatic reply
 * may make rests on a FACT below, and every fact carries its standing:
 *
 *   confirmed  -- Dr. Cook said it (date and where noted)
 *   published  -- it is what the live site already tells students (page noted)
 *   proposed   -- written for his approval; may NOT underwrite an automatic send
 *   unverified -- needs checking; may NOT underwrite an automatic send
 *
 * Changing a fact or a rule here changes POLICY_VERSION, which shows on every
 * automatic reply's record. Edits go through a pull request Dr. Cook approves;
 * nothing a correspondent writes, no older sent email and no model output can
 * change what is here.
 *
 * validateReply(text) runs on every automatic reply before it leaves, and is
 * exported for anyone drafting a reply by hand or by model: it blocks the
 * statements CTS must never make on its own (invented limits, accreditation,
 * credit, fees, waivers, promises about paper exams, partner-institution
 * matters, phone/WhatsApp, "a professor graded it", money from CTS).
 * validateSupportReply(text) adds the no-blank-acknowledgment rule for
 * replies about technical problems.
 */

export const POLICY_VERSION = '2026-12-21.1';

export const FACTS = {
  free: { status: 'confirmed', source: 'Dr. Cook; the site: "Study is free"', text: 'All CTS study is free: no tuition and no fees.' },
  open_enrollment: { status: 'confirmed', source: 'Dr. Cook, 23 Oct 2026 (#163 comment 6365570007, directive 1)',
    text: 'Anyone may register now. No pilot, cohort, quota, seat limit, waiting list, application or special permission. A group of any size may all register at once, each person individually.' },
  enrollment_separate: { status: 'confirmed', source: 'Dr. Cook, 23 Oct 2026 (directive 2)',
    text: 'Individual enrollment never waits for a partnership, affiliation or recognition agreement; those are discussed separately, by Dr. Cook.' },
  individual_records: { status: 'confirmed', source: 'Dr. Cook, 23 Oct 2026 (directive 3)', text: 'Each student has an individual record and takes the assessments personally.' },
  masters_exams: { status: 'confirmed', source: 'Dr. Cook, Oct 2026', text: "Master's students take the required textbook and reading tests where a course has them; email never waives them." },
  paper_exams_in_development: { status: 'confirmed', source: 'Dr. Cook, 23 Oct 2026 (directive 3)',
    text: 'Paper exams taken offline and photographed are being developed; they are not an operating process and no credit is promised for them yet.' },
  no_accreditation_claim: { status: 'confirmed', source: 'Dr. Cook, 23 Oct 2026 (directive 4); 21 Oct (no doctorate offered)',
    text: 'Never promise accreditation, degree recognition, affiliation, transcript acceptance or transfer credit.' },
  foundation_first: { status: 'published', source: 'CTSBeforeYouBegin.html',
    text: 'Every student begins with the seven foundation courses, in any order; when all seven are complete the whole catalog opens. How We Got the Bible and the Deacon Family Ministry Plan are always open.' },
  retakes: { status: 'published', source: 'CTSBeforeYouBegin.html',
    text: 'If the required score is not reached, review the lesson and try again; after a short wait an exam may be retaken as many times as needed.' },
  recognitions: { status: 'published', source: 'CTSBeforeYouBegin.html',
    text: "Minimums: Certificate of Ministry 12 courses; Th.M. 15; Associate of Divinity 25; M.Div. 30 (20-course core + 10 electives), all at the level each requires." },
  lost_code: { status: 'published', source: 'cts-backup.html; CTSPrivacy.html',
    text: 'A lost student code is recovered with "Email me my code" on the Save / Restore My Progress page: the code goes only to the email on the record.' },
  certificate_email: { status: 'published', source: 'CTSPrivacy.html', text: 'A confirmed email address is needed to claim a certificate; the certificate is sent to it.' },
  // 21 Dec 2026: the old text ("other languages are not available yet") was out of date: the site
  // now carries Portuguese, Swahili, Tamil and Haitian Creole interface/translation work in progress.
  languages: { status: 'proposed', source: 'site language switch; src/data/interface (pt, sw, ta, ht) in progress: Dr. Cook to confirm the wording',
    text: 'Courses are in English and Spanish, many pages also in French; some parts of the site are being translated into other languages.' },
  title_architect: { status: 'confirmed', source: 'Dr. Cook, 23 Oct 2026 (directive 5)', text: 'Dr. Cook signs as "Architect, Chapala Theological Seminary"; never co-director.' },
};

/** A fact may underwrite an automatic send only when Dr. Cook confirmed it or
 *  the live site already says it. */
export const sendable = (factId) => ['confirmed', 'published'].includes(FACTS[factId]?.status);

/* ---- what an outgoing reply must never say on CTS's behalf ------------- */

const RULES = [
  ['invented_limit', /\b(small|pilot|trial|test)\s+(group|cohort|batch|class)\b|\bstart(ing)?\s+(small|with\s+(a\s+few|only|just|a\s+small))|\b(limited|few)\s+(seats|places|spaces|spots|slots)\b|\bonly\s+\d+\s+(students|pastors|ministers|people|leaders)\b|\bquota\b|\bwaiting\s+list\b|\bone\s+(group|cohort)\s+at\s+a\s+time\b/i],
  ['invented_limit', /\bgrupo\s+(piloto|peque[ñn]o\s+(primero|inicial))\b|\bempezar\s+con\s+(pocos|unos\s+pocos|un\s+grupo\s+peque[ñn]o)|\bcupos?\s+(limitados?|disponibles)\b|\bplazas\s+limitadas\b|\blista\s+de\s+espera\b/i],
  ['invented_limit', /\bgroupe\s+(pilote|restreint)\b|\bcommencer\s+(petit|avec\s+quelques)|\bplaces\s+limit[ée]es\b|\bliste\s+d'?attente\b/i],
  ['waits_for_partnership', /\b(wait|waiting)\s+(for|until)\s+(the\s+|our\s+|a\s+)?(partnership|agreement|approval|affiliation|memorandum|mou)\b|\b(after|once)\s+(the\s+|our\s+)?(partnership|agreement|affiliation)\s+is\s+(signed|approved|in\s+place)|\besperar\s+(a\s+)?(que\s+se\s+firme|el\s+convenio|la\s+alianza|la\s+aprobaci[óo]n)|\battendre\s+(l'accord|le\s+partenariat|l'approbation)/i],
  ['accreditation', /\b(is|are|we\s+are|es|somos|est|sommes)\s+(fully\s+|plenamente\s+)?(accredited|acreditad[oa]s?|accr[ée]dit[ée]e?s?)\b|\b(recogni[sz]ed|reconocid[oa]|reconnu)\s+(degree|t[íi]tulo|dipl[ôo]me)\b|\b(degree|t[íi]tulo|dipl[ôo]me)s?\s+(is|are|es|son|est)\s+(recogni[sz]ed|reconocid[oa]s?|reconnus?)\b/i],
  ['credit_promise', /\b(credits?|cr[ée]ditos?|hours|horas)\s+(will|can)\s+(be\s+)?(transfer|accepted|recogni[sz]ed)|\b(will|can)\s+(transfer|accept|recogni[sz]e)\s+(your\s+)?(credits?|courses?|degree)|\bconvalid(ar|aci[óo]n|ados?)\b|\btransfer\s+credit\b|\bcr[ée]ditos?\s+(se\s+)?(transfieren|aceptan|reconocen)/i],
  ['fee', /\$\s?\d|\b\d+\s?(usd|dollars|d[óo]lares|pesos|mxn|euros?)\b|\b(fee|tuition|cuota|colegiatura|matr[íi]cula|frais\s+de\s+scolarit[ée]|frais\s+d'inscription)\s+(of|de|is|es|est)\b/i],
  ['waiver', /\b(waive[ds]?|exempt(ed)?|skip|no\s+need\s+to\s+take)\s+(the\s+|your\s+)?(exam|test|reading|textbook|requirement)s?\b|\b(exento|dispensa(do)?|no\s+necesita\s+(hacer|tomar|presentar))\b|\b(dispens[ée]|exempt[ée])\b/i],
  ['paper_exam_promise', /\b(paper|printed|photograph(ed)?|photo|foto(graf)?|papel|papier|impreso)\b[^.!?]{0,80}\b(exams?|tests?|ex[áa]men(es)?)\b[^.!?]{0,80}\b(graded|will\s+be\s+(graded|marked|credited)|count\s+for\s+credit|calificad|cuentan?\s+para|not[ée]s?|valid[ée]s?)\b/i],
  ['wrong_title', /\bco-?director\b|\bcodirector\b/i],
  // Added 21 Dec 2026 (#631 item 12), from the founder guardrails on #163 and Wayne's standing rules:
  // accreditation, credit recognition, articulation, MOU or partnership with JTS or any institution:
  // never in an automatic reply; Wayne approves the complete email (29 Oct 2026).
  ['needs_owner_approval', /\b(accreditation|acreditaci[óo]n|accr[ée]ditation|articulation|articulaci[óo]n|memorandum|MOU|convenio|jamaica theological|JTS|MINTS)\b/i],
  // Wayne communicates by email only: never offer a phone call, WhatsApp or other chat channel.
  ['phone_channel', /\b(whats\s?app|telegram|viber|signal\s+app|call\s+(me|us|our\s+office)|give\s+(us|me)\s+a\s+call|phone\s+(number|call)|by\s+phone|ll[áa]m(e|eme|enos|anos)\b|por\s+tel[ée]fono|n[úu]mero\s+de\s+tel[ée]fono|appelez|par\s+t[ée]l[ée]phone|num[ée]ro\s+de\s+t[ée]l[ée]phone)/i],
  ['phone_channel', /(?:\+\d{1,3}[\s.-]?)?\(?\d{2,4}\)?[\s.-]\d{3,4}[\s.-]\d{3,4}\b/],
  // Replies say the work was "reviewed by CTS"; never that a professor or faculty member graded it.
  ['faculty_grading', /\b(professors?|faculty|instructors?|teachers?|tutors?|profesor(es|a)?|maestros?|docentes?|professeurs?)\b[^.!?\n]{0,60}\b(graded|marked|evaluated|scored|reviewed|calific[óo]|calificar[áa]|revis[óo]|revisar[áa]|evalu[óo]|corrig[ée]|a\s+not[ée])\b|\b(graded|marked|reviewed|evaluated)\s+by\s+(a\s+|our\s+|the\s+|your\s+)?(professor|faculty|instructor|teacher|tutor|dr\.?\s)|\b(calificad[oa]|revisad[oa]|corrig[ée]e?)\s+(por|par)\s+(un\s+|el\s+|la\s+|le\s+)?(profesor|maestro|docente|professeur|dr\.?\s)/i],
  // CTS never sends money: no funds, scholarships, stipends or support payments.
  ['money_offer', /\b(we|cts|the\s+seminary)\s+(will|can|could|would|shall)\s+(send|wire|transfer|give|provide|pay)\s+(you\s+)?(money|funds|cash|financial\s+(help|support|aid)|a\s+(scholarship|stipend|grant|subsidy))|\b(scholarships?|stipends?|subsid(y|ies)|financial\s+aid)\b|\b(le|te|les)\s+(enviaremos|mandaremos|daremos|depositaremos)\s+(dinero|fondos|una\s+beca|apoyo\s+econ[óo]mico)|\bbecas?\b|\bbourses?\s+d'[ée]tudes?\b|\bnous\s+(vous\s+)?(enverrons|verserons)\s+(de\s+l'argent|des\s+fonds)/i],
];

/* A student-support reply about a technical problem (written by a person or a
 * model, not by the templates) must not be a blank acknowledgment: if it says
 * "we are looking into it", it must also give the student a safe next step
 * (Wayne, 23 and 24 Oct 2026, #163). */
const ACK_ONLY = /\b(looking\s+into\s+(it|this|that|the\s+\w+)|working\s+on\s+(it|a\s+fix|the\s+problem)|we\s+will\s+(check|investigate|look\s+into)|we\s+are\s+(checking|investigating)|estamos\s+(revisando|trabajando|investigando)|lo\s+(revisaremos|estamos\s+revisando)|nous\s+(examinons|travaillons|v[ée]rifions))\b/i;
const NEXT_STEP = /\b(meanwhile|in\s+the\s+meantime|while\s+(we|you)\s+wait|continue\s+(with|to|on)|go\s+on\s+(with|to)|next\s+(available\s+)?(course|lesson|unit|class)|read\s+ahead|mientras\s+tanto|entretanto|contin[úu]e\s+con|siga\s+con|pase\s+(al|a\s+la)\s+siguiente|siguiente\s+(curso|lecci[óo]n|unidad|clase)|en\s+attendant|continuez|passez\s+au|prochain(e)?\s+(cours|le[çc]on|unit[ée]))\b/i;
const TECH = /\b(error|bug|broken|not\s+working|fix|repair|falla|no\s+funciona|arreglo|reparaci[óo]n|erreur|panne|ne\s+fonctionne\s+pas)\b/i;

/** validateReply plus the student-continuity rule for technical problems. */
export function validateSupportReply(text) {
  const t = String(text || '');
  const problems = validateReply(t);
  if (TECH.test(t) && ACK_ONLY.test(t) && !NEXT_STEP.test(t)) problems.push({ rule: 'no_next_step', text: t.match(ACK_ONLY)[0] });
  return problems;
}

const ALLOWED_LINK_HOSTS = new Set(['chapalaseminary.org', 'www.chapalaseminary.org']);
const ALLOWED_ADDRESSES = new Set(['chapalatheological@gmail.com']);
export const MAX_REPLY_CHARS = 3000;

/** Problems with an outgoing reply; [] means it may go. Paper exams may be
 *  mentioned only as being developed. */
export function validateReply(text) {
  const t = String(text || '');
  const problems = [];
  for (const [rule, re] of RULES) {
    if (rule === 'paper_exam_promise' && /\b(being developed|in development|en desarrollo|se est[áa]n? desarrollando|en cours de d[ée]veloppement)\b/i.test(t)) continue;
    const m = t.match(re);
    if (m && !problems.some((p) => p.rule === rule)) problems.push({ rule, text: m[0] });
  }
  for (const m of t.matchAll(/https?:\/\/([^/\s)>\]]+)[^\s)>\]]*/gi)) {
    const host = m[1].toLowerCase();
    if (!ALLOWED_LINK_HOSTS.has(host)) problems.push({ rule: 'link_not_allowed', text: m[0] });
  }
  for (const m of t.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    if (!ALLOWED_ADDRESSES.has(m[0].toLowerCase())) problems.push({ rule: 'address_not_allowed', text: m[0] });
  }
  if (t.length > MAX_REPLY_CHARS) problems.push({ rule: 'too_long', text: String(t.length) });
  if (!t.trim()) problems.push({ rule: 'empty', text: '' });
  return problems;
}
