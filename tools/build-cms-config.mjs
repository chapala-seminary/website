/* The CMS configuration, generated from the content it edits.
 *
 * WHY THIS IS GENERATED AND NOT WRITTEN BY HAND
 *
 * Sveltia -- like Decap before it -- writes back only the fields its config
 * declares. A field the config does not mention is DROPPED from the file when
 * a teacher presses save. So a hand-written config is a standing invitation to
 * lose data: add a field to the schema, forget to add it to the config, and the
 * next person who fixes a typo silently deletes it from that unit. Generating
 * the config from the data closes that gap, and tools/verify-cms-config.mjs
 * fails the build if the two ever drift apart.
 *
 * It also means adding a language is still adding a key. The per-language
 * fields below come from each lesson's own `langs`, so converting a course to
 * French regenerates a French field in the editor with no config edit.
 *
 *   node tools/build-cms-config.mjs          # writes public/admin/config.yml
 *   node tools/build-cms-config.mjs --check  # prints it, writes nothing
 */
import fs from 'node:fs';
import path from 'node:path';

const LESSONS = 'src/content/lessons';
const UNITS = 'src/content/units';
const COURSES = 'src/content/courses';
const OUT = 'public/admin/config.yml';

const REPO = 'chapala-seminary/website';
const BRANCH = 'main';

/* A language's English name, for the editor's field labels. Unknown codes fall
   back to the code itself rather than guessing. */
const LANG_NAME = { en: 'English', es: 'Spanish', fr: 'French', pt: 'Portuguese', sw: 'Swahili', ta: 'Tamil', ht: 'Haitian Creole', id: 'Indonesian' };
const langLabel = (l) => LANG_NAME[l] ?? l;

const yaml = (v, indent = 0) => {
  const pad = ' '.repeat(indent);
  if (Array.isArray(v))
    return v.map((x) => `${pad}- ` + yaml(x, indent + 2).replace(/^\s+/, '')).join('\n');
  if (v && typeof v === 'object')
    return Object.entries(v).map(([k, val]) => {
      if (val === undefined) return null;
      if (Array.isArray(val) || (val && typeof val === 'object'))
        return `${pad}${k}:\n${yaml(val, indent + 2)}`;
      return `${pad}${k}: ${yaml(val)}`;
    }).filter(Boolean).join('\n');
  if (typeof v === 'string')
    return /^[\w./ -]+$/.test(v) && !/^(true|false|null|yes|no|on|off|\d)/i.test(v)
      ? v : JSON.stringify(v);
  return String(v);
};

/* Every block type the lesson model has, as the editor sees it. The `name` of
   each type matches the block's own `type`, which is how a variable-type list
   knows which form to show. */
const TYPE_LABEL = {
  masthead: 'Page heading', title: 'Unit title', subtitle: 'Unit subtitle',
  heading: 'Section heading', prose: 'Paragraph', scripture: 'Scripture quotation',
  'list-item': 'List item', caption: 'Caption', label: 'Label', other: 'Text',
};

const blockTypes = (langs) => {
  const text = {
    label: 'Text', name: 'text', widget: 'object',
    fields: langs.map((l) => ({
      label: langLabel(l), name: l, widget: 'text', required: false,
    })),
  };

  /* Provenance. `from` is a hash and no person should ever type one, so it is
     hidden and carried through untouched. `status` is a small dropdown,
     because the one thing a person can usefully say about a translation is who
     wrote it -- and marking a fixed machine translation as corrected is what
     stops the next automatic pass from treating it as disposable. */
  const tr = {
    label: 'Translation status', name: 'tr', widget: 'object', required: false,
    collapsed: true,
    hint: 'Edit the English and every translation of this block is marked out of date automatically.',
    /* Every language, not just the non-source ones. A lesson has one source
       language, but a BLOCK can have been translated the other way -- two
       CTSWR headings were written in Spanish and their English supplied
       later, so they carry provenance for English. Declaring only the
       translations would have had a teacher's save delete it. */
    fields: langs.map((l) => ({
      label: langLabel(l), name: l, widget: 'object', required: false,
      fields: [
        { label: 'Written by', name: 'status', widget: 'select', required: false,
          options: [
            { label: 'A person', value: 'human' },
            { label: 'Translated automatically', value: 'machine' },
            { label: 'Automatic, then corrected', value: 'machine-edited' },
          ] },
        { label: 'Source hash', name: 'from', widget: 'hidden' },
      ],
    })),
  };

  return Object.entries(TYPE_LABEL).map(([name, label]) => ({
    name, label, widget: 'object',
    fields: [
      { label: 'Block id', name: 'id', widget: 'hidden' },
      /* Set on text the page never gave a language -- a diagram label. Hidden
         and carried through, or a save would drop it and the block would look
         like an untranslated paragraph again. */
      { label: 'Never had a language', name: 'unmarked', widget: 'hidden' },
      text, tr,
    ],
  }));
};

/* The lesson itself. `create: false` and `delete: false` are deliberate: a
   unit comes into existence when a course is converted, and a teacher who can
   delete one from a web form will eventually delete one. */
const lessonCollection = (course, langs) => ({
  name: `lessons_${course}`,
  label: course.replace(/^CTS/, '') || course,
  label_singular: 'Unit',
  folder: `${LESSONS}/${course}`,
  extension: 'json',
  format: 'json',
  create: false,
  delete: false,
  identifier_field: 'unit',
  summary: 'Unit {{fields.unit}}',
  sortable_fields: ['unit'],
  filter: { field: 'course', value: course },
  fields: [
    { label: 'Course', name: 'course', widget: 'hidden' },
    { label: 'Unit number', name: 'unit', widget: 'number', value_type: 'int' },
    { label: 'Written in', name: 'sourceLang', widget: 'hidden' },
    { label: 'Languages', name: 'langs', widget: 'hidden' },
    /* The page's markup with a hole where each block's text was. Generated,
       never edited, never shown -- but it must be declared, or Sveltia drops
       it on save and the lesson has no page left to render into. */
    { label: 'Page template', name: 'template', widget: 'hidden' },
    { label: 'Lesson', name: 'blocks', widget: 'list',
      label_singular: 'Block',
      summary: '{{fields.text.' + langs[0] + '}}',
      types: blockTypes(langs) },
  ],
});

/* The questions. Most of these fields are plumbing -- which page follows which,
   what the body class is -- and a teacher must neither see them nor lose them.
   Hidden carries them through untouched. */
const bilingual = (label, widget = 'string', langs = ['en', 'es']) => ({
  label, name: undefined, widget: 'object',
  fields: langs.map(l => ({ label: langLabel(l), name: l, widget, ...(l !== 'en' && l !== 'es' ? { required: false } : {}) })),
});
const named = (name, label, widget, langs) => ({ ...bilingual(label, widget, langs), name });

const questionReview = langs => ({
  ...blockTypes(langs)[0].fields.find(field => field.name === 'tr'),
  hint: 'After correcting a translation or its answer keys, mark it as human or machine-edited. Source hashes are carried through unchanged; stale work still needs source review.',
});

const unitsCollection = (langs) => ({
  name: 'units',
  label: 'Exam questions',
  label_singular: 'Unit',
  folder: UNITS,
  extension: 'json',
  format: 'json',
  create: false,
  delete: false,
  nested: { depth: 2 },
  identifier_field: 'title',
  summary: '{{title}}',
  fields: [
    { label: 'Course key', name: 'course', widget: 'hidden' },
    { label: 'Page prefix', name: 'pagePrefix', widget: 'hidden' },
    { label: 'Unit number', name: 'unit', widget: 'hidden' },
    { label: 'Units in this course', name: 'totalUnits', widget: 'hidden' },
    { label: 'Page title', name: 'title', widget: 'string' },
    { label: 'Body class', name: 'bodyClass', widget: 'hidden' },
    { label: 'Stylesheets', name: 'styles', widget: 'hidden' },
    { label: 'Scripts', name: 'scripts', widget: 'hidden' },
    { label: 'Previous page', name: 'prevHref', widget: 'hidden' },
    { label: 'Next page', name: 'nextHref', widget: 'hidden' },
    { label: 'File prefix', name: 'filePrefix', widget: 'hidden' },
    { label: 'Unit titles', name: 'unitTitles', widget: 'hidden' },
    { label: 'Written in (source)', name: 'sourceLang', widget: 'hidden', required: false },
    { label: 'Languages', name: 'langs', widget: 'hidden', required: false },
    { label: 'Multiple choice', name: 'mc', widget: 'list', label_singular: 'Question',
      summary: '{{fields.stem.en}}',
      fields: [
        questionReview(langs),
        named('stem', 'Question', 'text', langs),
        { label: 'Options', name: 'options', widget: 'object', fields: [
          ...langs.map(l => ({ label: langLabel(l), name: l, widget: 'list', ...(l !== 'en' && l !== 'es' ? { required: false } : {}), field: { label: 'Option', name: 'option', widget: 'string' } })),
        ] },
        { label: 'Correct option (0 = the first)', name: 'answer', widget: 'number', value_type: 'int', min: 0 },
        { ...named('why', 'Explanation', 'text', langs), required: false },
      ] },
    { label: 'Short answer', name: 'sa', widget: 'list', label_singular: 'Question',
      summary: '{{fields.prompt.en}}',
      fields: [
        questionReview(langs),
        named('prompt', 'Question', 'text', langs),
        { label: 'Keywords', name: 'keywords', widget: 'hidden', required: false },
        { ...named('model', 'Model answer', 'text', langs), required: false },
        { label: 'Keywords needed to pass', name: 'minHits', widget: 'number', value_type: 'int', min: 1, required: false },
        /* The AI grader's rubric (docs/ai-grading.md section 3). English only.
           Declared so a save does not drop it. */
        { label: 'Grading rubric', name: 'rubric', widget: 'object', required: false, collapsed: true,
          hint: 'The 2-4 points a correct answer must make. Change a point and raise the version by one.',
          fields: [
            { label: 'Version', name: 'v', widget: 'number', value_type: 'int', min: 1, default: 1 },
            { label: 'Points', name: 'points', widget: 'list', label_singular: 'Point', min: 2, max: 4,
              summary: '{{fields.en}}',
              fields: [
                { label: 'Id (a, b, c or d)', name: 'id', widget: 'string' },
                { label: 'Essential (a correct answer must make it)', name: 'essential', widget: 'boolean', default: false },
                { label: 'Point (English)', name: 'en', widget: 'string' },
              ] },
          ] },
      ] },
    /* Ten per unit where present (the build refuses any other number), so
       adding or deleting one here fails the build until it is ten again. */
    { label: 'Fill in the blank', name: 'fill', widget: 'list', label_singular: 'Question',
      required: false,
      summary: '{{fields.prompt.en}}',
      hint: 'Write the gap as four underscores: ____ (one gap per sentence).',
      fields: [
        questionReview(langs),
        named('prompt', 'Sentence with a gap', 'text', langs),
        named('answer', 'Answer', 'string', langs),
        { label: 'Other accepted answers', name: 'accept', widget: 'object', required: false,
          collapsed: true,
          hint: 'Other wordings that are also right. Capitals and punctuation are already ignored, so they need no entry here.',
          fields: [
            ...langs.map(l => ({ label: langLabel(l), name: l, widget: 'list', required: false, field: { label: 'Answer', name: 'answer', widget: 'string' } })),
          ] },
      ] },
  ],
});

/* The catalog's languages come from the cards themselves: a title in a new
   language must be editable, or the next save deletes it. */
const courseLangs = () => {
  const found = new Set(['en', 'es']);
  for (const f of fs.readdirSync(COURSES).filter(f => f.endsWith('.json'))) {
    const card = JSON.parse(fs.readFileSync(path.join(COURSES, f), 'utf8'));
    for (const l of Object.keys(card.title || {})) found.add(l);
  }
  return [...found];
};

const coursesCollection = (langs = courseLangs()) => ({
  name: 'courses',
  label: 'Course catalog',
  label_singular: 'Course',
  folder: COURSES,
  extension: 'json',
  format: 'json',
  create: true,
  identifier_field: 'code',
  summary: '{{fields.title.en}}',
  fields: [
    { label: 'Course code', name: 'code', widget: 'string' },
    { label: 'Entry page', name: 'entry', widget: 'string',
      pattern: ['^[A-Za-z0-9_]+\\.html$', 'must be a page in the site root, e.g. CTSActsUnit1.html'] },
    { label: 'Runs on the exam engine', name: 'engine', widget: 'boolean' },
    { label: 'Group', name: 'group', widget: 'string' },
    { label: 'Order within the group', name: 'order', widget: 'number', value_type: 'int', min: 1 },
    named('title', 'Title', undefined, langs),
    named('description', 'Description', 'text', langs),
    { label: 'Offered on one track only', name: 'track', widget: 'hidden', required: false },
    { label: 'Languages, when not all', name: 'languages', widget: 'hidden', required: false },
  ],
});

const converted = fs.existsSync(LESSONS)
  ? fs.readdirSync(LESSONS).filter((d) => fs.statSync(path.join(LESSONS, d)).isDirectory())
  : [];

/* A course's languages come from its own lessons, not from a list here. */
const langsOf = (course) => {
  const files = fs.readdirSync(path.join(LESSONS, course)).filter(f => /^\d+\.json$/.test(f));
  return [...new Set(files.flatMap(f => JSON.parse(fs.readFileSync(path.join(LESSONS, course, f), 'utf8')).langs))];
};

const config = {
  backend: {
    name: 'github',
    repo: REPO,
    branch: BRANCH,
    /* Sign-in goes through a sveltia-cms-auth Worker of our own, so no third
       party ever holds a token for this repository. On localhost the CMS
       offers "Work with Local Repository" instead and none of this is used. */
    base_url: 'https://auth.chapalaseminary.org',
  },
  site_url: 'https://chapalaseminary.org',
  display_url: 'https://chapalaseminary.org',
  media_folder: 'public/assets/img',
  public_folder: '/assets/img',
  publish_mode: 'editorial_workflow',
  collections: [
    ...converted.map((c) => lessonCollection(c, langsOf(c))),
    unitsCollection([...new Set(['en', 'es', ...converted.flatMap(langsOf)])]),
    coursesCollection(),
  ],
};

const header = `# GENERATED by tools/build-cms-config.mjs -- do not edit by hand.
#
# Sveltia writes back only the fields this file declares; anything it does not
# mention is dropped when a teacher presses save. So this is generated from the
# content itself and checked by tools/verify-cms-config.mjs, which fails if a
# field exists in the data and not here.
#
# ${converted.length ? `Lesson collections: ${converted.join(', ')}` : 'No course has been converted yet.'}
# Regenerate with: node tools/build-cms-config.mjs
`;

const out = header + '\n' + yaml(config) + '\n';
if (process.argv.includes('--check')) { process.stdout.write(out); process.exit(0); }
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, out);
console.log(`wrote ${OUT}: ${config.collections.length} collections (${converted.length} converted course(s))`);
