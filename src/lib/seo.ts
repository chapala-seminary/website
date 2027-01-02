/* Titles, descriptions and JSON-LD for search and assistants.
 *
 * Facts come from the catalog, docs/curriculum.md and the About page.
 * Nothing here invents an accreditation, a student count or a street address.
 */
import fs from 'node:fs';
const catalog = JSON.parse(fs.readFileSync('worker/catalog.json', 'utf8'));

/* Same lists as worker/awards.js and docs/curriculum.md. A drift here is a
   landing-page label, not an award rule — do not edit one without the other. */
export const FOUNDATION = ['CTSOTS', 'CTSNT', 'CTSST', 'CTSEVANGELISM', 'CTSPM', 'CTSCH', 'WISESPEAK'];
export const MDIV_CORE = [
  ...FOUNDATION,
  'CTSHERMENEUTICS', 'CTSLA', 'CTSGENESIS', 'CTSPSALMS', 'CTSMATT', 'CTSROMANS', 'CTSACTS',
  'CTSAPOL', 'COUNSELING', 'CTSAL', 'CTSWORSHIP', 'CTSCE', 'CTSMISSIONS',
];
/* The JTS Transfer Associate (Dr. Cook, 2 Dec 2026): worker/awards.js JTS_REQUIRED
   and JTS_ELECTIVES. Twenty-three fixed courses (9 Dec 2026), no elective pool. */
export const JTS_REQUIRED = ['CTSOTS', 'CTSNT', 'CTSST', 'CTSHERMENEUTICS', 'CTSCH', 'CTSAL', 'CTSCS', 'CTSAPOL', 'WISESPEAK', 'CTSCE', 'CTSMISSIONS', 'CTSEVANGELISM', 'CTSWORSHIP', 'CTSPM', 'COUNSELING', 'ETHICS', 'CTSBIBLE', 'CTSROMANS', 'CTSJOHN', 'CTSHS', 'CTSST2C', 'CTSLA', 'CTSGENESIS'];
export const JTS_ELECTIVE_POOL: string[] = [];
const JTS_ELECTIVES = 0;
const DEGREE_COUNTS = { certificate: 12, associate: 25, thm: 15, mdiv: 30, jts: JTS_REQUIRED.length + JTS_ELECTIVES } as const;

export const SITE = 'https://chapalaseminary.org';
export const SITE_NAME = {
  en: 'Chapala Theological Seminary',
  es: 'Seminario Teológico de Chapala',
  fr: 'Séminaire théologique de Chapala',
} as const;
export const SITE_SHORT = { en: 'CTS', es: 'STC', fr: 'STC' } as const;
export const LANGUAGES = ['en', 'es', 'fr'] as const;
export type Lang = (typeof LANGUAGES)[number];

export const PARENT_ORG = {
  '@type': 'Organization',
  name: 'Common Ground Fellowship at Little Chapel',
  address: {
    '@type': 'PostalAddress',
    addressLocality: 'Ajijic',
    addressRegion: 'Jalisco',
    addressCountry: 'MX',
  },
};

/* Course authors named on the About page. Everyone else is Dr. Cook. */
export const AUTHORS: Record<string, { en: string; es: string; fr: string }> = {
  CTSPENT: {
    en: 'Dr. Ted Rogers',
    es: 'Dr. Ted Rogers',
    fr: 'M. Ted Rogers',
  },
  CTSCE: {
    en: 'Andi Cook',
    es: 'Andi Cook',
    fr: 'Andi Cook',
  },
  CTSRE: {
    en: 'Glenda Rogers',
    es: 'Glenda Rogers',
    fr: 'Glenda Rogers',
  },
};
export const DEFAULT_AUTHOR = {
  en: 'Dr. Wayne Cook',
  es: 'Dr. Wayne Cook',
  fr: 'M. Wayne Cook',
};

export const OPEN_BEFORE_FOUNDATION = ['CTSBIBLE', 'CTSDEACONFAMILYMINISTRY'];

const SINGLE_CODES: Record<string, string> = {
  CTS_WiseSpeak_Preaching: 'WISESPEAK',
  CTSCounseling: 'COUNSELING',
  CTS_Narrative_Preaching: 'STORYTEL',
  ethics_unit01: 'ETHICS',
};

export function clip(s: string, max: number) {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return (at > 40 ? cut.slice(0, at) : cut).trimEnd() + '…';
}

export function landingFile(entry: string) {
  return entry.replace(/Unit\d+\.html$/, '.html').replace(/\.html$/i, '') + 'Course.html';
}

export function pagePrefix(entry: string) {
  return entry.replace(/Unit\d+\.html$/, '').replace(/\.html$/i, '');
}

export function completionCode(course: { code: string; entry: string }) {
  const prefix = pagePrefix(course.entry);
  for (const c of Object.values(catalog.courses) as { pages: string; code: string }[])
    if (c.pages === prefix) return c.code;
  if (SINGLE_CODES[course.code]) return SINGLE_CODES[course.code];
  const up = course.code.toUpperCase();
  if ((catalog.completions as Record<string, unknown>)[up]) return up;
  return up;
}

export function courseStatus(code: string): 'foundation' | 'mdiv-core' | 'elective' {
  if (FOUNDATION.includes(code)) return 'foundation';
  if (MDIV_CORE.includes(code)) return 'mdiv-core';
  return 'elective';
}

export function tracksFor(code: string) {
  // A course offered on one track only counts toward that one award (worker/awards.js onlyTrack).
  // Its pages are never served where the track is closed (worker/jts-gate.js).
  if ((catalog.completions as Record<string, { track?: string }>)[code]?.track === 'jts')
    return [{ id: 'jts', en: 'JTS Transfer Associate', es: 'Asociado de Transferencia JTS', fr: 'Associé de transfert JTS' }];
  const out: { id: string; en: string; es: string; fr: string }[] = [
    { id: 'certificate', en: 'Certificate of Ministry', es: 'Certificado de Ministerio', fr: 'Certificat de ministère' },
    { id: 'associate', en: 'Associate of Divinity', es: 'Asociado en Divinidad', fr: 'Diplôme associé en théologie' },
    { id: 'thm', en: 'Master of Theology (Th.M.)', es: 'Maestría en Teología (Th.M.)', fr: 'Master en théologie (Th.M.)' },
  ];
  if (MDIV_CORE.includes(code) || courseStatus(code) === 'elective' || FOUNDATION.includes(code))
    out.push({ id: 'mdiv', en: 'Master of Divinity (M.Div.)', es: 'Maestría en Divinidad (M.Div.)', fr: 'Master en théologie pastorale (M.Div.)' });
  /* The JTS Transfer Associate is not named in a course's public data until the
     JTS agreement is signed (Dr. Cook, 8 Dec 2026): the track is open on the
     test site only (worker/jts-gate.js). */
  return out;
}

export function authorOf(code: string) {
  return AUTHORS[code] || DEFAULT_AUTHOR;
}

export function localePath(file: string, lang: Lang) {
  const name = file === 'index.html' || file === '' ? (lang === 'en' ? '' : 'index.html') : file;
  return `${lang === 'en' ? '/' : `/${lang}/`}${name}`;
}

export function localeUrl(file: string, lang: Lang) {
  const path = localePath(file, lang);
  return path === '/' ? `${SITE}/` : `${SITE}${path}`;
}

type Copy = { title: string; description: string };
const pageCopy = (title: string, description: string): Copy => ({ title, description });

/* The home page's description for the dictionary languages (Swahili,
   Portuguese, Tamil), which PAGE_META does not cover; tools/inject-seo.mjs
   writes it into /sw/, /pt/ and /ta/index.html. */
export const HOME_DESCRIPTION_MORE: Record<'sw' | 'pt' | 'ta' | 'ht', string> = {
  sw: 'Kozi za bure za Biblia na theolojia kwa Kiingereza na Kihispania, zenye tafsiri za Kifaransa, Kiswahili, Kireno na Kitamil. Soma kwa simu yako.',
  pt: 'Cursos gratuitos de Bíblia e teologia em inglês e espanhol, com traduções em francês, suaíli, português e tâmil. Estude no celular e ganhe um certificado.',
  ht: 'Kou Bib ak teyoloji gratis an anglè ak an panyòl, ak tradiksyon an franse, swahili, pòtigè, tamoul ak kreyòl. Etidye sou telefòn ou epi resevwa yon sètifika.',
  id: 'Kursus Alkitab dan teologi gratis dalam bahasa Inggris dan Spanyol, dengan terjemahan bahasa Prancis, Swahili, Portugis, Tamil, Kreol Haiti dan Indonesia. Belajar lewat ponsel dan raih sertifikat.',
  ta: 'ஆங்கிலம், ஸ்பானிய மொழிகளில் இலவச வேதாகம, இறையியல் பாடநெறிகள்; பிரெஞ்சு, சுவாஹிலி, போர்த்துகீசியம், தமிழ் மொழிபெயர்ப்புகளுடன். கைபேசியில் படியுங்கள்.',
};

export const PAGE_META: Record<string, Record<Lang, Copy>> = {
  'index.html': {
    en: pageCopy('Free Online Seminary | CTS', 'Free Bible and theology courses in English and Spanish, with French, Swahili, Portuguese and Tamil translations. Study on your phone; earn a certificate.'),
    es: pageCopy('Seminario teológico gratis | STC', 'Cursos bíblicos y teológicos gratis en español e inglés, con traducciones al francés, suajili, portugués y tamil. Estudie en su teléfono.'),
    fr: pageCopy('Séminaire en ligne gratuit | STC', 'Cours de Bible et de théologie gratuits en anglais et en espagnol, traduits en français, swahili, portugais et tamoul. Étudiez à votre rythme.'),
  },
  'CTSAbout.html': {
    en: {
      title: 'About this free seminary | CTS',
      description: 'Chapala Theological Seminary is a free online seminary, a ministry of Common Ground Fellowship at Little Chapel, Ajijic. Faculty and how to reach us.',
    },
    es: {
      title: 'Acerca del seminario gratis | STC',
      description: 'El Seminario Teológico de Chapala es un seminario en línea gratuito, ministerio de Common Ground Fellowship en Little Chapel, Ajijic.',
    },
    fr: {
      title: 'À propos du séminaire | STC',
      description: 'Le Séminaire théologique de Chapala est un séminaire en ligne gratuit, ministère de Common Ground Fellowship à Little Chapel, Ajijic.',
    },
  },
  'CTSCatalog.html': {
    en: {
      title: '72 free Bible courses | CTS',
      description: 'Browse 72 free Bible and theology courses in English, Spanish, and French. Foundation courses, M.Div. core, and electives.',
    },
    es: {
      title: '72 cursos bíblicos gratis | STC',
      description: '72 cursos bíblicos y teológicos gratis en español, inglés y francés. Fundamento, núcleo del M.Div. y electivos.',
    },
    fr: {
      title: '72 cours de Bible gratuits | STC',
      description: '72 cours de Bible et de théologie gratuits en français, en anglais et en espagnol. Fondements et cours à option.',
    },
  },
  'FreeTheologyCourses.html': {
    en: pageCopy('Free Theology Courses with Certificate | CTS', 'Free online Bible and theology courses with a certificate for each course you complete. No tuition, no certificate fee. Study on your phone at your own pace.'),
    es: pageCopy('Cursos de teología gratis con certificado | STC', 'Cursos de Biblia y teología gratis en línea, con certificado por cada curso completado. Sin colegiatura. Estudie en su teléfono, a su ritmo.'),
    fr: pageCopy('Cours de théologie gratuits avec certificat | STC', 'Cours de Bible et de théologie gratuits en ligne, avec un certificat pour chaque cours terminé. Sans frais. Étudiez à votre rythme.'),
  },
  'CTSBeforeYouBegin.html': {
    en: {
      title: 'Programs and how to start | CTS',
      description: 'Four ministry tracks: Certificate (12), Associate (25), Th.M. (15), M.Div. (30). Seven foundation courses come first. Not an accredited degree.',
    },
    es: {
      title: 'Programas y cómo empezar | STC',
      description: 'Cuatro trayectos: Certificado (12), Asociado (25), Th.M. (15), M.Div. (30). Empiece por siete cursos de fundamento. No es un grado oficial.',
    },
    fr: {
      title: 'Parcours et comment commencer | STC',
      description: 'Quatre parcours : certificat (12), associé (25), Th.M. (15), M.Div. (30). Sept cours de fondement d’abord. Pas un diplôme officiel.',
    },
  },
  'CTSPrivacy.html': {
    en: {
      title: 'Your information | CTS',
      description: 'What the seminary keeps, how a private student code works, and how to see or delete your record. Codes never belong in a URL.',
    },
    es: {
      title: 'Su información | STC',
      description: 'Qué guarda el seminario, cómo funciona el código de estudiante y cómo ver o borrar su registro. El código no va en la dirección.',
    },
    fr: {
      title: 'Vos informations | STC',
      description: 'Ce que le séminaire conserve, comment fonctionne le code étudiant, et comment voir ou effacer votre dossier.',
    },
  },
  'CTSResources.html': {
    en: {
      title: 'Study resources | CTS',
      description: 'Reading rooms, honors readings, and study helps for Chapala Theological Seminary courses.',
    },
    es: {
      title: 'Recursos de estudio | STC',
      description: 'Salas de lectura, lecturas para honores y ayudas de estudio de los cursos del seminario.',
    },
    fr: {
      title: 'Ressources d’étude | STC',
      description: 'Salles de lecture, lectures pour la mention et aides pour les cours du séminaire.',
    },
  },
};

/* A title that names a course and then what the page is ("· Unit 3", "— Free
   course"): the course name is shortened so the ending always fits. Clipping
   the whole string cut the ending off long elective titles, and every unit
   of those courses then had the same title (Bing, Dec 2026, issue #631). */
export function fitTitle(name: string, ending: string, max = 60) {
  return clip(name, Math.max(20, max - ending.length)) + ending;
}

export function courseLandingMeta(title: { en: string; es: string; fr?: string }, description: { en: string; es: string; fr?: string }, lang: Lang): Copy {
  const t = title[lang] || title.en;
  const d = description[lang] || description.en;
  const suffix = lang === 'es' ? ' — Curso gratis' : lang === 'fr' ? ' — Cours gratuit' : ' — Free course';
  const extra = lang === 'es'
    ? ' Curso de autoestudio gratis del Seminario Teológico de Chapala.'
    : lang === 'fr'
      ? ' Cours gratuit en autoformation du Séminaire théologique de Chapala.'
      : ' Free self-study course at Chapala Theological Seminary.';
  return { title: fitTitle(t, suffix), description: fullDescription(d.replace(/\.$/, '') + '.' + extra, lang) };
}

/* heading: the unit page's own heading in its language, e.g. "New Testament
   Survey — Unit 3: Mark: The Action of the Suffering Servant". */
export function unitMeta(courseTitle: string, unit: number, heading: string, lang: Lang): Copy {
  const unitWord = UNIT_WORD[lang] || UNIT_WORD.en;
  const title = fitTitle(courseTitle, ` · ${unitWord} ${unit}`);
  const named = heading && heading !== courseTitle ? heading : `${courseTitle}, ${unitWord.toLowerCase()} ${unit}`;
  return { title, description: describe(named, lang, 'lesson') };
}

export const UNIT_WORD: Record<string, string> = {
  en: 'Unit', es: 'Unidad', fr: 'Unité', pt: 'Unidade', sw: 'Sehemu', ta: 'அலகு', ht: 'Inite', id: 'Unit',
};

/* What every page is, in each language the site is built in: the second
   sentence of a description, after the page's own heading. */
export const LESSON_TAGLINE: Record<string, string> = {
  en: 'A free self-study lesson from Chapala Theological Seminary, a bilingual online seminary you can study on your phone.',
  es: 'Lección de autoestudio gratis del Seminario Teológico de Chapala, un seminario en línea bilingüe que puede estudiar en su teléfono.',
  fr: 'Leçon gratuite en autoformation du Séminaire théologique de Chapala, un séminaire en ligne à suivre sur votre téléphone.',
  pt: 'Lição gratuita de autoestudo do Seminário Teológico de Chapala, um seminário on-line bilíngue que você pode estudar no celular.',
  sw: 'Somo la bure la kujisomea kutoka Seminari ya Kitheolojia ya Chapala, seminari ya mtandaoni unayoweza kusoma kwenye simu yako.',
  ta: 'சப்பாலா இறையியல் கல்லூரியின் இலவச சுயகல்விப் பாடம்; உங்கள் கைபேசியிலேயே படிக்கக்கூடிய இணைய இறையியல் கல்லூரி.',
  ht: 'Yon leson gratis pou etidye poukont ou nan Seminè Teyolojik Chapala, yon seminè sou entènèt ou ka etidye sou telefòn ou.',
  id: 'Pelajaran mandiri gratis dari Chapala Theological Seminary, seminari daring dwibahasa yang dapat Anda pelajari melalui ponsel.',
};
export const PAGE_TAGLINE: Record<string, string> = {
  en: 'Free study material from Chapala Theological Seminary, a bilingual online seminary you can study on your phone.',
  es: 'Material de estudio gratis del Seminario Teológico de Chapala, un seminario en línea bilingüe que puede estudiar en su teléfono.',
  fr: 'Matériel d’étude gratuit du Séminaire théologique de Chapala, un séminaire en ligne à suivre sur votre téléphone.',
  pt: 'Material de estudo gratuito do Seminário Teológico de Chapala, um seminário on-line bilíngue que você pode estudar no celular.',
  sw: 'Masomo ya bure kutoka Seminari ya Kitheolojia ya Chapala, seminari ya mtandaoni unayoweza kusoma kwenye simu yako.',
  ta: 'சப்பாலா இறையியல் கல்லூரியின் இலவசப் பாடப்பொருள்; உங்கள் கைபேசியிலேயே படிக்கக்கூடிய இணைய இறையியல் கல்லூரி.',
  ht: 'Materyèl etid gratis nan Seminè Teyolojik Chapala, yon seminè sou entènèt ou ka etidye sou telefòn ou.',
  id: 'Materi studi gratis dari Chapala Theological Seminary, seminari daring dwibahasa yang dapat Anda pelajari melalui ponsel.',
};
const LESSON_SHORT: Record<string, string> = {
  en: 'A free self-study lesson from Chapala Theological Seminary.',
  es: 'Lección gratis del Seminario Teológico de Chapala.',
  fr: 'Leçon gratuite du Séminaire théologique de Chapala.',
  pt: 'Lição gratuita do Seminário Teológico de Chapala.',
  sw: 'Somo la bure kutoka Seminari ya Kitheolojia ya Chapala.',
  ta: 'சப்பாலா இறையியல் கல்லூரியின் இலவசப் பாடம்.',
  ht: 'Yon leson gratis nan Seminè Teyolojik Chapala.',
  id: 'Pelajaran mandiri gratis dari Chapala Theological Seminary.',
};
const PAGE_SHORT: Record<string, string> = {
  en: 'Free from Chapala Theological Seminary.',
  es: 'Gratis, del Seminario Teológico de Chapala.',
  fr: 'Gratuit, du Séminaire théologique de Chapala.',
  pt: 'Gratuito, do Seminário Teológico de Chapala.',
  sw: 'Bure, kutoka Seminari ya Kitheolojia ya Chapala.',
  ta: 'சப்பாலா இறையியல் கல்லூரியிலிருந்து இலவசமாக.',
  ht: 'Gratis, nan Seminè Teyolojik Chapala.',
  id: 'Gratis dari Chapala Theological Seminary.',
};
/* A description from what the page is (its heading) and what the seminary
   is, in the page's language: the long sentence about the seminary when it
   fits, the short one when it does not. */
export function describe(lead: string, lang: string, kind: 'lesson' | 'page') {
  let end = lead.length;
  while (end > 0 && ' \t\n.:;,…|·—-'.includes(lead[end - 1])) end--;
  const l = lead.slice(0, end);
  const long = (kind === 'lesson' ? LESSON_TAGLINE : PAGE_TAGLINE)[lang] || PAGE_TAGLINE.en;
  const short = (kind === 'lesson' ? LESSON_SHORT : PAGE_SHORT)[lang] || PAGE_SHORT.en;
  const more = DESCRIPTION_MORE[lang] || DESCRIPTION_MORE.en;
  if (!l) return fullDescription(`${long} ${more}`, lang);
  const options = [`${l}. ${long}`, `${l}. ${short} ${more}`, `${l}. ${long} ${more}`, `${l}. ${short}`];
  const fits = options.find((d) => d.length >= DESCRIPTION_MIN && d.length <= DESCRIPTION_MAX);
  if (fits) return fits;
  if (options.every((d) => d.length < DESCRIPTION_MIN)) return fullDescription(`${l}. ${long} ${more}`, lang);
  if (l.length < 80) return clip(`${l}. ${long}`, DESCRIPTION_MAX);
  return `${clip(l, DESCRIPTION_MAX - short.length - 2).replace(/…$/, '')}… ${short}`;
}

/* A short last sentence, used only when a description would still be under
   DESCRIPTION_MIN characters. */
const DESCRIPTION_MORE: Record<string, string> = {
  en: 'Study at your own pace.', es: 'Estudie a su propio ritmo.', fr: 'Étudiez à votre rythme.',
  pt: 'Estude no seu ritmo.', sw: 'Soma kwa kasi yako mwenyewe.', ta: 'உங்கள் வேகத்தில் படியுங்கள்.', ht: 'Etidye nan pwòp ritm ou.', id: 'Belajarlah dengan kecepatan Anda sendiri.',
};
/* The language a page is in, added to a title only when another page in a
   different language would otherwise have exactly the same title. */
export const LANGUAGE_LABEL: Record<string, string> = {
  en: 'English', es: 'Español', fr: 'Français', pt: 'Português', sw: 'Kiswahili', ta: 'தமிழ்', ht: 'Kreyòl', id: 'Bahasa Indonesia',
};
export const VERSION_WORD: Record<string, string> = {
  en: 'Version', es: 'Versión', fr: 'Version', pt: 'Versão', sw: 'Toleo', ta: 'பதிப்பு', ht: 'Vèsyon', id: 'Versi',
};
/* Bing asks for descriptions of about 110 to 160 characters; the seo check
   (tools/verify-seo-meta.mjs) holds every indexable page to this range. */
export const DESCRIPTION_MIN = 110;
export const DESCRIPTION_MAX = 160;

export function fullDescription(text: string, lang: string) {
  let d = clip(text, DESCRIPTION_MAX);
  if (d.length < DESCRIPTION_MIN) d = clip(`${d} ${DESCRIPTION_MORE[lang] || DESCRIPTION_MORE.en}`, DESCRIPTION_MAX);
  return d;
}

export function organizationJsonLd(lang: Lang) {
  return {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: SITE_NAME[lang],
    alternateName: lang === 'en' ? SITE_NAME.es : SITE_NAME.en,
    url: localeUrl('index.html', lang),
    logo: `${SITE}/cts-share.png`,
    image: `${SITE}/cts-share.png`,
    email: 'info@chapalaseminary.org',
    description: PAGE_META['index.html'][lang].description,
    areaServed: 'Worldwide',
    inLanguage: ['en', 'es', 'fr', 'pt', 'sw', 'ta', 'ht', 'id'],
    foundingDate: '2026',
    isAccessibleForFree: true,
    parentOrganization: PARENT_ORG,
    founder: { '@type': 'Person', name: 'Wayne Cook', honorificPrefix: 'Dr.', honorificSuffix: 'Th.D.' },
    member: [
      { '@type': 'Person', name: 'Ted Rogers', honorificPrefix: 'Dr.', honorificSuffix: 'Ph.D.', jobTitle: 'Director' },
      { '@type': 'Person', name: 'Wayne Cook', honorificPrefix: 'Dr.', honorificSuffix: 'Th.D.', jobTitle: 'Faculty and course author' },
    ],
  };
}

export function websiteJsonLd(lang: Lang) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME[lang],
    alternateName: SITE_SHORT[lang],
    url: localeUrl('index.html', lang),
    inLanguage: lang,
    publisher: { '@type': 'EducationalOrganization', name: SITE_NAME[lang], url: SITE + '/' },
  };
}

export function courseJsonLd(opts: {
  lang: Lang;
  name: string;
  description: string;
  url: string;
  startUrl: string;
  languages: string[];
  author: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: opts.name,
    description: opts.description,
    url: opts.url,
    inLanguage: opts.languages,
    isAccessibleForFree: true,
    provider: { '@type': 'EducationalOrganization', name: SITE_NAME[opts.lang], url: SITE + '/', parentOrganization: PARENT_ORG },
    author: { '@type': 'Person', name: opts.author },
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD', availability: 'https://schema.org/InStock', url: opts.url },
    hasCourseInstance: {
      '@type': 'CourseInstance',
      courseMode: 'online',
      url: opts.startUrl,
    },
  };
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

export function programsJsonLd(lang: Lang) {
  const names = {
    certificate: { en: 'Certificate of Ministry', es: 'Certificado de Ministerio', fr: 'Certificat de ministère' },
    associate: { en: 'Associate of Divinity', es: 'Asociado en Divinidad', fr: 'Diplôme associé en théologie' },
    thm: { en: 'Master of Theology', es: 'Maestría en Teología', fr: 'Master en théologie' },
    mdiv: { en: 'Master of Divinity', es: 'Maestría en Divinidad', fr: 'Master en théologie pastorale' },
    jts: { en: 'JTS Transfer Associate', es: 'Asociado de Transferencia JTS', fr: 'Associé de transfert JTS' },
  } as const;
  const note = {
    en: 'Internal ministry recognition of Chapala Theological Seminary. Not an official academic degree. The seminary is not accredited.',
    es: 'Reconocimiento interno de ministerio del Seminario Teológico de Chapala. No es un grado académico oficial. El seminario no está acreditado.',
    fr: 'Reconnaissance interne de ministère du Séminaire théologique de Chapala. Ce n’est pas un diplôme officiel. Le séminaire n’est pas accrédité.',
  }[lang];
  return Object.entries(DEGREE_COUNTS).map(([id, courses]) => ({
    '@context': 'https://schema.org',
    '@type': 'EducationalOccupationalProgram',
    name: names[id as keyof typeof names][lang],
    description: note,
    url: localeUrl('CTSBeforeYouBegin.html', lang),
    provider: { '@type': 'EducationalOrganization', name: SITE_NAME[lang], url: SITE + '/', parentOrganization: PARENT_ORG },
    educationalProgramMode: 'online',
    timeToComplete: `P${courses}C`,
    numberOfCredits: courses,
    occupationalCategory: '21-2011',
    isAccessibleForFree: true,
  }));
}

export function facultyJsonLd() {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Person',
      name: 'Wayne Cook',
      honorificPrefix: 'Dr.',
      honorificSuffix: 'Th.D.',
      jobTitle: 'Faculty and course author',
      worksFor: { '@type': 'EducationalOrganization', name: SITE_NAME.en, url: SITE + '/' },
      alumniOf: { '@type': 'CollegeOrUniversity', name: 'New Orleans Baptist Theological Seminary' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'Person',
      name: 'Ted Rogers',
      honorificPrefix: 'Dr.',
      honorificSuffix: 'Ph.D.',
      jobTitle: 'Director',
      worksFor: { '@type': 'EducationalOrganization', name: SITE_NAME.en, url: SITE + '/' },
    },
  ];
}

export function isCertificatePage(file: string) {
  return /Certificate\.html$/i.test(file);
}

export function isPrivatePage(file: string) {
  return /^(cts-backup|cts-confirm-email|CTS_ARCHIVE_INDEX|START_HERE)\.html$/i.test(file)
    || /^CTSCertificateOf\w+\.html$/i.test(file) // the Certificate of Ministry page shows a student's name
    || isCertificatePage(file);
}

export function statusLabel(status: ReturnType<typeof courseStatus>, lang: Lang) {
  if (status === 'foundation') return { en: 'Foundation course', es: 'Curso de fundamento', fr: 'Cours de fondement' }[lang];
  if (status === 'mdiv-core') return { en: 'M.Div. core course', es: 'Curso del núcleo del M.Div.', fr: 'Cours du tronc du M.Div.' }[lang];
  return { en: 'Elective course', es: 'Curso electivo', fr: 'Cours à option' }[lang];
}
