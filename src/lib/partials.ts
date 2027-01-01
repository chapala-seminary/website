/* Markup that is the same on every lesson page.
 *
 * A partial is named in a template as <!--cts-part:NAME--> and resolved here
 * when the page is rendered. THIS FILE IS THE SINGLE PLACE THE MARKUP LIVES:
 * edit it here and all 434 pages change together. It was created by
 * tools/lift-honours-partial.mjs, which is kept only so the lift can be
 * re-checked; from here on the file is edited by hand.
 *
 * Why a partial and not an Astro component: the lesson body is handed to the
 * layout as one HTML string and injected with set:html, so a component cannot
 * be placed inside it without cutting the string up. The template already had
 * a mechanism for "something goes here" -- the holes that lesson text fills --
 * and this is the same mechanism with a different kind of filling.
 *
 * WHEN YOU ADD A PARTIAL
 *
 * Add a function to PARTIALS below, put <!--cts-part:your-name--> in the
 * templates that want it, and run `node tools/verify-partials.mjs`. An
 * unknown name stops the build rather than rendering a page with a gap.
 */

import FURTHER_VIDEO from '../data/further-video.json' with { type: 'json' };

export interface PartialContext {
  course: string;
  unit: number;
  langs: string[];
}

/* Each course's reading room. Nearly all are <course>Readings.html, but CTS
   points at CTSOTSReadings.html, so the mapping is written out rather than
   computed -- a rule with one exception is a rule waiting to be got wrong. */
export const READING_ROOM: Record<string, string> = {
  CTS: "CTSOTSReadings.html",
  CTS1Peter: "CTS1PeterReadings.html",
  CTSAL: "CTSALReadings.html",
  CTSActs: "CTSActsReadings.html",
  CTSApol: "CTSApolReadings.html",
  CTSBible: "CTSBibleReadings.html",
  CTSBibleCharacters: "CTSBibleCharactersReadings.html",
  CTSBibleCharacters2: "CTSBibleCharacters2Readings.html",
  CTSCE: "CTSCEReadings.html",
  CTSCG: "CTSCGReadings.html",
  CTSCH: "CTSCHReadings.html",
  CTSCS: "CTSCSReadings.html",
  CTSCults: "CTSCultsReadings.html",
  CTSDP: "CTSDPReadings.html",
  CTSDeaconFamilyMinistry: "CTSDeaconFamilyMinistryReadings.html",
  CTSEvanPreach: "CTSEvanPreachReadings.html",
  CTSEvangelism: "CTSEvangelismReadings.html",
  CTSGalatians: "CTSGalatiansReadings.html",
  CTSGenesis: "CTSGenesisReadings.html",
  CTSHS: "CTSHSReadings.html",
  CTSHermeneutics: "CTSHermeneuticsReadings.html",
  CTSJohn: "CTSJohnReadings.html",
  CTSJosh: "CTSJoshReadings.html",
  CTSLA: "CTSLAReadings.html",
  CTSLOC: "CTSLOCReadings.html",
  CTSMatt: "CTSMattReadings.html",
  CTSMissions: "CTSMissionsReadings.html",
  CTSNT: "CTSNTReadings.html",
  CTSPM: "CTSPMReadings.html",
  CTSPT: "CTSPTReadings.html",
  CTSParables: "CTSParablesReadings.html",
  CTSPent: "CTSPentReadings.html",
  CTSPentecostal: "CTSPentecostalReadings.html",
  CTSPsalms: "CTSPsalmsReadings.html",
  CTSRE: "CTSREReadings.html",
  CTSRadical: "CTSRadicalReadings.html",
  CTSRev: "CTSRevReadings.html",
  CTSRomans: "CTSRomansReadings.html",
  CTSST: "CTSSTReadings.html",
  CTSWR: "CTSWRReadings.html",
  CTSWorship: "CTSWorshipReadings.html",
  CTSElecWes3: "CTSElecWes3Readings.html",
  CTSElecBap2: "CTSElecBap2Readings.html",
  CTSElecWes2: "CTSElecWes2Readings.html",
  CTSElecWes4: "CTSElecWes4Readings.html",
  CTSElecRef1: "CTSElecRef1Readings.html",
  CTSElecRef3: "CTSElecRef3Readings.html",
  CTSElecRef4: "CTSElecRef4Readings.html",
  CTSElecRef5: "CTSElecRef5Readings.html",
  CTSElecBap1: "CTSElecBap1Readings.html",
  CTSElecBap3: "CTSElecBap3Readings.html",
  CTSElecBap5: "CTSElecBap5Readings.html",
  CTSElecBap4: "CTSElecBap4Readings.html",
  CTSElecRef2: "CTSElecRef2Readings.html",
  CTSElecWes1: "CTSElecWes1Readings.html",
  CTSElecWes5: "CTSElecWes5Readings.html",
  CTSElecPC4: "CTSElecPC4Readings.html",
  CTSElecPC1: "CTSElecPC1Readings.html",
  CTSElecPC2: "CTSElecPC2Readings.html",
  CTSElecPC3: "CTSElecPC3Readings.html",
  CTSElecPC5: "CTSElecPC5Readings.html",
  CTSIslam: "CTSIslamReadings.html",
  CTSElecAng1: "CTSElecAng1Readings.html",
  CTSElecAng2: "CTSElecAng2Readings.html",
  CTSElecAng3: "CTSElecAng3Readings.html",
  CTSElecAng5: "CTSElecAng5Readings.html",
  CTSElecAng4: "CTSElecAng4Readings.html",
  CTSST2: "CTSST2Readings.html",
  CTSST2C: "CTSST2CReadings.html",
};

/* The honours-readings box. It showed English and Spanish together, English
   first and larger; a Spanish reader took it for English (Dr. Cook's beta
   pass, 30 Sept 2026). It now follows the page's language switch, like the
   rest of the unit, and shows both only in the "Both" view. Its French is
   added on French pages (src/lib/french-interface.ts): a third language here
   would change the lesson text the prose baseline records. */
export function courseReadingsBox(href: string, course: string): string {
  const required = course === "CTSWR" ? "CTSWRRequired.html" : href;
  return `<div style="max-width:820px;margin:30px auto 18px;padding:18px 20px;background:#5a1f1f;border:3px solid #b08324;border-radius:12px;text-align:center;font-family:Georgia,serif;color:#f0e0b8;" data-cts-rrbox="1" data-cts-chrome>`
  + `<div style="font-size:19px;font-weight:700;margin-bottom:8px;">📖 <span class="lang-en">Course Readings — Required and Honors</span><span class="lang-es">Lecturas del curso — obligatorias y con honores</span></div>`
  + `<div style="font-size:14px;line-height:1.5;margin-bottom:14px;">`
  + `<span class="lang-en"><b>Certificate and Associate:</b> honors is optional. Read any three of the five selections for honors; no separate required-reading exam is needed.</span>`
  + `<span class="lang-es"><b>Certificado y Asociado:</b> los honores son opcionales. Lea tres de las cinco selecciones para obtener honores; no necesita un examen separado de lecturas obligatorias.</span>`
  + `</div>`
  + `<p style="font-size:14px;line-height:1.5"><span class="lang-en"><b>M.Div. and Th.M.:</b> all five assigned readings are part of the course, and you must pass the separate test on them. Honors remains optional and does not replace the test.</span><span class="lang-es"><b>M.Div. y Th.M.:</b> las cinco lecturas asignadas forman parte del curso, y debe aprobar el examen separado sobre ellas. Los honores siguen siendo opcionales y no sustituyen el examen.</span></p>`
  + (course === "CTSWR" ? `<p><a href="${required}" style="color:inherit"><span class="lang-en">Master’s assigned readings (all five)</span><span class="lang-es">Lecturas asignadas de maestría (las cinco)</span></a> · <a href="CTSWRRequiredTest.html" style="color:inherit"><span class="lang-en">Required-reading exam</span><span class="lang-es">Examen de lecturas obligatorias</span></a></p>` : "")
  + (course === "CTSWR" ? `<p><span class="lang-en">World Religions has a separate set of five master’s assigned readings, linked above; the honors selections below are optional.</span><span class="lang-es">Religiones del Mundo tiene un conjunto separado de cinco lecturas asignadas de maestría, enlazado arriba; las selecciones para honores de abajo son opcionales.</span></p>` : "")
  + `<a href="${href}" style="display:inline-block;background:#b08324;color:#3a1a1a;font-weight:700;text-decoration:none;padding:12px 28px;border-radius:26px;font-size:16px;line-height:1.25;">`
  + `<span class="lang-en">Open Course Readings &rarr;</span><span class="lang-es">Abrir las lecturas del curso &rarr;</span>`
  + `</a>`
  + `</div>`;
}

/* An optional "Further study video" for the unit: a free Thirdmill seminary
   lesson chosen for it (src/data/further-video.json, where the sources and
   the guardrails for choosing are written down). It sits inside the readings
   box because that box is where a unit already offers optional further study,
   and every check that treats the box as page furniture then covers it too.
   The main page carries English and Spanish, like the rest of the box; a
   language page (ctx.langs is [language, source]) also gets that language's
   label, so nothing falls back to English. A link not in the reader's
   language says so. */
const VIDEO_LABEL: Record<string, string> = {
  en: 'Further study video (optional, free):',
  es: 'Video para estudio adicional (opcional, gratuito):',
  fr: 'Vidéo pour approfondir (facultative, gratuite) :',
  pt: 'Vídeo para estudo adicional (opcional, gratuito):',
  sw: 'Video ya kujifunza zaidi (si lazima, bure):',
  ta: 'மேலதிகப் படிப்புக்கான காணொளி (விருப்பத்தேர்வு, இலவசம்):',
  ht: 'Videyo pou etidye plis (si ou vle, gratis):',
  id: 'Video studi lanjutan (opsional, gratis):',
};
const VIDEO_LESSON: Record<string, string> = {
  en: 'lesson', es: 'lección', fr: 'leçon', pt: 'lição', sw: 'somo', ta: 'பாடம்', ht: 'leson', id: 'pelajaran',
};
const VIDEO_IN_ENGLISH: Record<string, string> = {
  es: '(en inglés)', fr: '(en anglais)', pt: '(em inglês)', sw: '(kwa Kiingereza)', ta: '(ஆங்கிலத்தில்)', ht: '(an angle)', id: '(dalam bahasa Inggris)',
};
const VIDEO_NOTE: Record<string, string> = {
  en: 'Thirdmill teaches from a Reformed perspective, one of several held by faithful Christians. Weigh it, like every teacher, against Scripture.',
  es: 'Thirdmill enseña desde una perspectiva reformada, una de varias que sostienen cristianos fieles. Evalúela, como a todo maestro, a la luz de las Escrituras.',
  fr: 'Thirdmill enseigne selon une perspective réformée, l’une de celles que tiennent des chrétiens fidèles. Comme pour tout enseignant, pesez-la à la lumière de l’Écriture.',
  pt: 'Thirdmill ensina a partir de uma perspectiva reformada, uma entre várias sustentadas por cristãos fiéis. Avalie-a, como a todo mestre, à luz das Escrituras.',
  sw: 'Thirdmill hufundisha kwa mtazamo wa Kireformed, mmoja kati ya mitazamo kadhaa ya Wakristo waaminifu. Upime, kama kila mwalimu, kwa Maandiko.',
  ta: 'Thirdmill சீர்திருத்த (Reformed) கண்ணோட்டத்தில் கற்பிக்கிறது; உண்மையுள்ள கிறிஸ்தவர்கள் கொண்டுள்ள பல கண்ணோட்டங்களில் இதுவும் ஒன்று. எந்த ஆசிரியரையும் போல, இதையும் வேதவசனத்தின் வெளிச்சத்தில் சோதித்துப் பாருங்கள்.',
  ht: 'Thirdmill anseye nan yon pèspektiv refòme, youn nan plizyè pèspektiv kretyen fidèl genyen. Peze l, tankou tout pwofesè, ak Ekriti a.',
  id: 'Thirdmill mengajar dari perspektif Reformed, salah satu dari beberapa pandangan yang dipegang oleh orang Kristen yang setia. Timbanglah itu, seperti setiap guru, terhadap Kitab Suci.',
};
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function furtherVideo({ course, unit, langs }: PartialContext): string {
  const pick = (FURTHER_VIDEO.units as Record<string, Record<string, { series: string; lesson: number; en: string; es: string | null }>>)[course]?.[String(unit)];
  if (!pick) return '';
  const series = (FURTHER_VIDEO.series as Record<string, { en: string; es: string }>)[pick.series];
  if (!series) throw new Error(`${course} unit ${unit}: further-video series ${pick.series} is not described`);
  const shown = ['en', 'es'];
  if (langs.length === 2 && !shown.includes(langs[0]) && VIDEO_LABEL[langs[0]]) shown.push(langs[0]);
  const span = (lang: string) => {
    const spanish = lang === 'es' && pick.es;
    const href = spanish ? pick.es! : pick.en;
    const name = spanish ? series.es : series.en;
    const english = lang !== 'en' && !spanish ? ` ${VIDEO_IN_ENGLISH[lang]}` : '';
    return `<span class="lang-${lang}">🎬 <b>${VIDEO_LABEL[lang]}</b> <a href="${escapeHtml(href)}" target="_blank" rel="noopener" style="color:#f0e0b8">Thirdmill — ${escapeHtml(name)}, ${VIDEO_LESSON[lang]} ${pick.lesson}</a>${english}. ${VIDEO_NOTE[lang]}</span>`;
  };
  return `<p data-cts-video="${escapeHtml(pick.series)}" style="font-size:14px;line-height:1.5;margin:14px 0 0;">${shown.map(span).join('')}</p>`;
}

export const honoursBox = (ctx: PartialContext): string => {
  const { course } = ctx;
  const href = READING_ROOM[course];
  if (!href) throw new Error(`no reading room is recorded for ${course}, so the honours box cannot be rendered`);
  const video = furtherVideo(ctx);
  const box = courseReadingsBox(href, course);
  return video ? box.replace(/<\/div>$/, `${video}</div>`) : box;
};

export const PARTIALS: Record<string, (ctx: PartialContext) => string> = {
  honours: honoursBox,
};
