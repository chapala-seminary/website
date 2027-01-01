/* Who must pass a course's ministry paper, in the words its page shows
 * (src/pages/[paper].astro). The date is the catalog's own `requiredFrom`
 * (worker/catalog.json assessments), the one worker/awards.js applies: from
 * that moment every master's-level completion of the course (M.Div., Th.M.,
 * JTS) needs the paper; Certificate and Associate never do; a completion the
 * record already held keeps the level it was recorded at.
 * test/paper-required.test.mjs checks these words against that rule. */
const HT_MONTHS = ['janvye', 'fevriye', 'mas', 'avril', 'me', 'jen', 'jiyè', 'out', 'septanm', 'oktòb', 'novanm', 'desanm'];
const LOCALES = { en: 'en-US', es: 'es-MX', fr: 'fr-FR', pt: 'pt-BR', sw: 'sw-KE', ta: 'ta-IN', id: 'id-ID' };
// The dates are set as midnight in Mexico City.
const ZONE = { timeZone: 'America/Mexico_City' };

export function paperDate(requiredFrom, lang) {
  const at = new Date(requiredFrom);
  if (Number.isNaN(at.getTime())) throw new Error(`paper requiredFrom is not a date: ${requiredFrom}`);
  if (lang === 'ht') {
    const part = (options) => at.toLocaleDateString('en-US', { ...options, ...ZONE });
    return `${part({ day: 'numeric' })} ${HT_MONTHS[Number(part({ month: 'numeric' })) - 1]} ${part({ year: 'numeric' })}`;
  }
  const text = at.toLocaleDateString(LOCALES[lang], { year: 'numeric', month: 'long', day: 'numeric', ...ZONE });
  return lang === 'fr' ? text.replace(/^1 /, '1er ') : text;
}

const REQUIRED = {
  en: (d) => `From ${d}, M.Div. and Th.M. students must pass this paper to complete the course. Certificate and Associate students do not need it. A course already complete in your record before that date stays complete, at the level recorded.`,
  es: (d) => `A partir del ${d}, los estudiantes de M.Div. y Th.M. deben aprobar este trabajo para completar el curso. Los estudiantes de Certificado y Asociado no lo necesitan. Un curso que ya estaba completo en su registro antes de esa fecha sigue completo, en el nivel registrado.`,
  fr: (d) => `À partir du ${d}, les étudiants de M.Div. et de Th.M. doivent réussir ce travail pour terminer le cours. Les étudiants du Certificat et du diplôme associé n’en ont pas besoin. Un cours déjà terminé dans votre dossier avant cette date reste terminé, au niveau enregistré.`,
  pt: (d) => `A partir de ${d}, os alunos do M.Div. e do Th.M. devem ser aprovados neste trabalho para concluir o curso. Os alunos do Certificado e do Associado não precisam dele. Um curso que já constava como concluído no seu registro antes dessa data continua concluído, no nível registrado.`,
  sw: (d) => `Kuanzia ${d}, wanafunzi wa M.Div. na Th.M. lazima wafaulu kazi hii ili kukamilisha kozi. Wanafunzi wa Cheti na wa Shahada ya Mshiriki hawaihitaji. Kozi iliyokuwa tayari imekamilika kwenye rekodi yako kabla ya tarehe hiyo inabaki imekamilika, katika kiwango kilichorekodiwa.`,
  ta: (d) => `${d} முதல், M.Div., Th.M. மாணவர்கள் பாடநெறியை நிறைவு செய்ய இந்த ஒப்படைப்பில் தேர்ச்சி பெற வேண்டும். சான்றிதழ், இணைப் பட்டயம் (Associate) மாணவர்களுக்கு இது தேவையில்லை. அந்தத் தேதிக்கு முன்பே உங்கள் பதிவில் நிறைவு பெற்றிருந்த பாடநெறி, பதிவான நிலையிலேயே நிறைவு பெற்றதாக இருக்கும்.`,
  ht: (d) => `Apati ${d}, etidyan M.Div. ak Th.M. dwe reyisi travay sa a pou yo fini kou a. Etidyan Sètifika ak Asosye pa bezwen li. Yon kou ki te deja fini nan dosye ou anvan dat sa a rete fini, nan nivo ki anrejistre a.`,
  id: (d) => `Mulai ${d}, mahasiswa M.Div. dan Th.M. harus lulus makalah ini untuk menyelesaikan kursus. Mahasiswa Sertifikat dan Associate tidak memerlukannya. Kursus yang sudah selesai dalam catatan Anda sebelum tanggal itu tetap selesai, pada tingkat yang dicatat.`,
};
const UNDATED = {
  en: 'This paper is not required on any track yet.',
  es: 'Este trabajo todavía no es obligatorio en ningún trayecto.',
  fr: 'Ce travail n’est encore obligatoire dans aucun parcours.',
  pt: 'Este trabalho ainda não é obrigatório em nenhuma trilha.',
  sw: 'Kazi hii bado si ya lazima katika programu yoyote.',
  ta: 'இந்த ஒப்படைப்பு இன்னும் எந்தப் பாதையிலும் கட்டாயம் அல்ல.',
  ht: 'Travay sa a poko obligatwa nan okenn pwogram.',
  id: 'Makalah ini belum diwajibkan pada jalur mana pun.',
};
/** The sentence for a paper's `requiredFrom`, in every language. */
export const paperRequirement = (requiredFrom) => Object.fromEntries(Object.keys(UNDATED).map((lang) =>
  [lang, requiredFrom == null ? UNDATED[lang] : REQUIRED[lang](paperDate(requiredFrom, lang))]));

/* Shown only where the JTS track is open (worker/jts-gate.js). */
export const PAPER_JTS = {
  en: 'JTS Transfer Associate students must pass it too.',
  es: 'Los estudiantes del Asociado de Transferencia JTS también deben aprobarlo.',
  fr: 'Les étudiants du parcours Associé de transfert JTS doivent aussi le réussir.',
  pt: 'Os alunos do Associado de Transferência JTS também devem ser aprovados nele.',
  sw: 'Wanafunzi wa Shahada ya Mshiriki ya Uhamisho ya JTS lazima waifaulu pia.',
  ta: 'JTS மாற்று இணைப் பட்டய (JTS Transfer Associate) மாணவர்களும் இதில் தேர்ச்சி பெற வேண்டும்.',
  ht: 'Etidyan Asosye Transfè JTS yo dwe reyisi l tou.',
  id: 'Mahasiswa JTS Transfer Associate juga harus lulus makalah ini.',
};
