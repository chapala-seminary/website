import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

/* The point of putting questions in a collection: these invariants are checked
   at build time. A malformed unit fails the build instead of reaching a
   student, which is what every hand-written engine used to risk. */

const bilingual = z.object({ en: z.string(), es: z.string() }).catchall(z.string());
/* A unit's questions are in English and Spanish, unless the unit says it is in
   English only (langs: ["en"], tools/import-st2c.mjs). The language is optional
   in these four so that the unit can decide; `units` below requires it. */
const words = z.object({ en: z.string(), es: z.string().optional() }).catchall(z.string());
const wordList = z.object({ en: z.array(z.string()).min(2), es: z.array(z.string()).min(2).optional() }).catchall(z.array(z.string()).min(2));
const translationState = z.record(z.string(), z.object({
  status: z.enum(['human', 'machine', 'machine-edited']), from: z.string().length(12),
}));
/* Provenance of a record's whole-field translations (a textbook's body,
   subtitle, credits): field -> language -> state, `from` hashing the field's
   English (src/lib/lesson.ts hash). Questions keep their own `tr`. */
const fieldTranslations = z.record(z.string(), translationState);

const completeQuestionLanguages = (question: Record<string, any>, ctx: any) => {
  const fields = ['stem', 'prompt', 'options', 'why', 'answer', 'accept', 'keywords', 'model']
    .filter(key => question[key] && typeof question[key] === 'object' && question[key].en != null);
  const languages = new Set(fields.flatMap(key => Object.keys(question[key])));
  for (const lang of languages) if (!['en', 'es'].includes(lang)) for (const key of fields)
    if (question[key][lang] == null) ctx.addIssue({ code: 'custom',
      message: `${lang} question has no ${key}; prompts and keys must be translated together` });
};

const multipleChoice = z
  .object({
    stem: words,
    options: wordList,
    answer: z.number().int().nonnegative(),
    why: words.optional(),
    tr: translationState.optional(),
  })
  .refine((q) => q.answer < q.options.en.length, {
    message: 'answer index falls outside the option list',
  })
  .refine((q) => Object.values(q.options).every(options => options.length === q.options.en.length), {
    message: 'translated option lists are different lengths',
  }).superRefine(completeQuestionLanguages);

// a keyword entry is one word/phrase, or a group of synonyms for one concept
const keyword = z.union([z.string(), z.array(z.string()).min(1)]);

const shortAnswer = z.object({
  prompt: words,
  keywords: z.object({ en: z.array(keyword), es: z.array(keyword).optional() }).catchall(z.array(keyword)).optional(),
  model: z.object({ en: z.string().optional(), es: z.string().optional() }).catchall(z.string()).optional(),
  minHits: z.number().int().positive().optional(),
  // AI-grading rubric, English only (docs/ai-grading.md section 3)
  rubric: z.object({
    v: z.number().int().positive(),
    points: z.array(z.object({ id: z.string(), essential: z.boolean(), en: z.string() })),
  }).optional(),
  tr: translationState.optional(),
}).superRefine(completeQuestionLanguages);

/* Fill in the blank: a sentence with one gap, written `____`, and the word or
   short phrase that fills it. Required on the Associate, Th.M. and M.Div.
   tracks (Wayne's rule, 25 Sept 2026). Graded by comparing the student's
   words with `answer`, or with any `accept` variant, after the engine's
   normalise(): lower case, punctuation removed, spaces collapsed, accents
   kept. `accept` is for other right answers -- "Christ" for "Jesus Christ" --
   not for misspellings. */
const BLANK = '____';
const oneBlank = (s: string) => s.split(BLANK).length === 2;
const fillIn = z.object({
  prompt: words.refine((p) => Object.values(p).every(oneBlank), {
    message: `a fill-in prompt must contain exactly one blank, written ${BLANK}, in each language`,
  }),
  answer: z.object({ en: z.string().min(1), es: z.string().min(1).optional() }).catchall(z.string().min(1)),
  accept: z.object({ en: z.array(z.string().min(1)).optional(),
                     es: z.array(z.string().min(1)).optional() }).catchall(z.array(z.string().min(1))).optional(),
  tr: translationState.optional(),
}).superRefine(completeQuestionLanguages);

const units = defineCollection({
  // id comes from the file path; without this the loader would adopt a data
  // field as the id and silently collapse every unit of a course into one
  loader: glob({
    pattern: '**/*.json',
    base: './src/content/units',
    generateId: ({ entry }) => entry.replace(/\.json$/, ''),
  }),
  schema: z.object({
    course: z.string(),
    pagePrefix: z.string(),
    unit: z.number().int().nonnegative(),
    totalUnits: z.number().int().positive(),
    title: z.string().min(1),
    bodyClass: z.string(),
    styles: z.array(z.string()),
    scripts: z.array(z.string()),
    prevHref: z.string().nullable(),
    nextHref: z.string().nullable(),
    filePrefix: z.string(),
    unitTitles: z.object({ en: z.array(z.string()), es: z.array(z.string()) }).optional(),
    mc: z.array(multipleChoice),
    sa: z.array(shortAnswer),
    // optional until every course has them; a unit that has them has ten
    fill: z.array(fillIn).length(10, 'a unit with fill-ins has exactly ten').optional(),
    // only on a unit that is not in English and Spanish: what the engine falls back to, and what the unit has
    sourceLang: z.literal('en').optional(),
    langs: z.array(z.string()).min(1).optional(),
  }).superRefine((u, ctx) => {
    if (u.langs && !u.langs.includes('es')) return;
    for (const kind of ['mc', 'sa', 'fill'] as const) (u[kind] ?? []).forEach((q: Record<string, any>, i) => {
      for (const key of ['stem', 'options', 'why', 'prompt', 'keywords', 'answer']) {
        const v = q[key];
        if (v && typeof v === 'object' && v.es == null) ctx.addIssue({ code: 'custom', path: [kind, i, key], message: `${kind} ${i + 1} has no Spanish ${key}` });
      }
    });
  }),
});

/* The 44 course cards on the front page were hand-written HTML. They are now
   a collection, which is what Stage 3's CMS will edit. The schema is what stops
   a card linking somewhere that does not exist, or landing in a group with no
   heading -- both of which a hand-edited catalog invites. */
const courses = defineCollection({
  loader: glob({
    pattern: '*.json',
    base: './src/content/courses',
    generateId: ({ entry }) => entry.replace(/\.json$/, ''),
  }),
  schema: z.object({
    code: z.string().min(1),
    entry: z.string().regex(/^[A-Za-z0-9_]+\.html$/, 'entry must be a page in the site root'),
    engine: z.boolean(),          // false for the four standalone course pages
    group: z.string().min(1),
    order: z.number().int().positive(),
    title: bilingual,
    description: bilingual,
    /* Offered on one track only (Dr. Cook, 23 Dec 2026: "Systematic Theology II: Contextual"
       for the JTS track). Such a course is not in the public catalog, the site
       map, the Study Library or the course counts; the Worker answers for its
       pages with the front page where the track is closed (worker/jts-gate.js);
       and it counts toward no other award (worker/awards.js). */
    track: z.literal('jts').optional(),
    /* The languages the course is written in, when not all seven. A language
       not named here shows the English with the usual notice. */
    languages: z.array(z.string()).min(1).optional(),
  }),
});

/* The lesson itself, as data. Until now it was 451 files of hand-written HTML
   and a teacher who wanted to change one sentence had to find it among the
   <span>s. src/lib/lesson.ts explains the model; this is the part that makes
   the build refuse a malformed lesson.

   `translated` is the check worth having: every language a lesson claims must
   actually be present in every block that has the source language, or a page
   ships half in English to a Spanish reader. The hand-written files could
   drop a <span class="lang-es"> and nothing noticed. */
/* The lesson files are UTF-8, so a curly quote is a curly quote. The pages
   were written as HTML, where it had to be spelled &ldquo;, and an editor
   opening a paragraph in the CMS should not have to read that. &amp;, &lt;
   and &gt; stay: the field carries inline markup, so in it those three mean
   something other than themselves.

   A build failure rather than a cleanup script, because the CMS writes to
   these files too -- and a rule nothing enforces comes back. */
const ENTITY = /&(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#[xX][0-9a-fA-F]+);/g;
const STRUCTURAL = /^&(?:amp|lt|gt|AMP|LT|GT);$/;

const plainText = z.string().superRefine((v, ctx) => {
  const found = [...new Set((v.match(ENTITY) ?? []).filter((e) => !STRUCTURAL.test(e)))];
  if (found.length) ctx.addIssue({ code: 'custom',
    message: `HTML entities belong in HTML, not in a UTF-8 lesson: ${found.join(' ')}`
      + ' — run: node tools/decode-entities.mjs <Course>' });
  /* The same mistake one step removed: a character written as a JSON escape
     inside the text, so the page shows "serm\\u00f3n" instead of "sermón".
     Ten blocks in three lessons reached students that way (found 26 Sept). */
  const escaped = v.match(/\\u[0-9a-fA-F]{4}/g);
  if (escaped) ctx.addIssue({ code: 'custom',
    message: `the text has ${escaped.length} escape code(s) such as ${escaped[0]} where the character itself belongs` });
});

const text = z.record(z.string(), plainText);

const tr = z.record(z.string(), z.object({
  status: z.enum(['human', 'machine', 'machine-edited']),
  from: z.string().length(12),        // hash of the source text it was made from
}));

const block = z.object({
  id: z.string().min(1),
  type: z.enum(['masthead', 'title', 'subtitle', 'heading', 'prose', 'scripture',
                'list-item', 'caption', 'label', 'other']),
  text,
  tr: tr.optional(),
  /* true when the page never marked this text with a language: a diagram
     label, a caption written with inline styles. Not an untranslated
     paragraph. */
  unmarked: z.boolean().optional(),
});

const lessons = defineCollection({
  loader: glob({
    pattern: '**/[0-9]*.json',
    base: './src/content/lessons',
    generateId: ({ entry }) => entry.replace(/\.json$/, ''),
  }),
  schema: z.object({
    course: z.string().min(1),
    unit: z.number().int().nonnegative(),
    sourceLang: z.string().min(2),
    langs: z.array(z.string().min(2)).min(1),
    /* The page's markup with a hole where each translated fragment was.
       Generated, never hand-edited, never shown to anyone. */
    template: z.string().min(1),
    blocks: z.array(block).min(1),
  })
    .refine((l) => l.langs.includes(l.sourceLang), {
      message: 'the source language is not in the lesson\'s language list',
    })
    .refine((l) => new Set(l.blocks.map((b) => b.id)).size === l.blocks.length, {
      message: 'two blocks share an id, so an edit to one would land on the other',
    })
    .superRefine((l, ctx) => {
      /* A block must say something in some language. Which languages it has
         is not fixed: a few paragraphs exist in English with no Spanish, and
         a few the other way round. That asymmetry is in the pages as written
         -- the reader has always seen nothing there in the other language --
         and inventing the missing half here would be worse than recording the
         gap. tools/lesson-status.mjs counts both kinds. */
      for (const b of l.blocks)
        if (!Object.values(b.text).some((t) => t != null && t !== '')) ctx.addIssue({ code: 'custom',
          message: `block ${b.id} has no text in any language` });

      /* Every hole must have text and every text a hole -- PER LANGUAGE.
         Checking only that a block has some hole somewhere passes a lesson
         whose English hole has gone while its Spanish one remains, and that
         page loses its English with nothing to say so. */
      const holes = new Map();
      for (const m of l.template.matchAll(/<!--cts:([A-Za-z0-9_-]+):([A-Za-z-]+)-->/g)) {
        if (!holes.has(m[1])) holes.set(m[1], new Set());
        holes.get(m[1]).add(m[2]);
      }
      const byId = new Map(l.blocks.map((b) => [b.id, b]));
      for (const [h, langs] of holes) {
        const b = byId.get(h);
        if (!b) { ctx.addIssue({ code: 'custom',
          message: `the template has a hole for block ${h}, which does not exist` }); continue; }
        for (const lang of langs) if (b.text[lang] == null) ctx.addIssue({ code: 'custom',
          message: `block ${h} has a hole for ${lang} and no ${lang} text` });
      }
      for (const b of l.blocks) {
        const langs = holes.get(b.id);
        if (!langs) { ctx.addIssue({ code: 'custom',
          message: `block ${b.id} has no hole in the template, so its text would never reach the page` }); continue; }
        // New language pages project extra translations into the source slot.
        // Original EN/ES slots remain mandatory so legacy loss checks hold.
        for (const lang of Object.keys(b.text)) if (!langs.has(lang) &&
          !(!['en', 'es', l.sourceLang].includes(lang) && l.langs.includes(lang) && langs.has(l.sourceLang))) ctx.addIssue({ code: 'custom',
          message: `block ${b.id} has ${lang} text and no ${lang} hole, so that language would vanish from the page` });
      }
    }),
});

/* The Master's textbooks (Dr. Cook's October 2026 delivery): nine books, each
   in English and Spanish, read on the site and tested on a separate page. The
   body is the book's own text as HTML, converted from the Word file by
   tools/import-textbooks.mjs, never typed here; the Word file is the master
   (src/data/textbooks/). The test is forty fill-in-the-blank questions, of
   which the page draws `draw` at random and asks for `pass` right, graded by
   the same fillRight() as every unit's fill-ins. */
/* Every question of a bank is in English and Spanish, unless the bank says otherwise (langs). */
const needsSpanish = (b: { langs?: string[]; test: { questions: any[] } }, ctx: any) => {
  if (b.langs && !b.langs.includes('es')) return;
  b.test.questions.forEach((q, i) => {
    if (q.prompt.es == null || (q.answer && q.answer.es == null)) ctx.addIssue({ code: 'custom', message: `question ${i + 1} has no Spanish` });
  });
};
const textbookFillFields = {
  prompt: words.refine((p) => Object.values(p).every(oneBlank), {
    message: `a textbook question must contain exactly one blank, written ${BLANK}, in each language`,
  }),
  // Textbook answers live in the private assessment-keys checkout. Public
  // textbook JSON keeps prompt (and chapter); answer/accept are optional so
  // the public files can omit them. Reading banks still require answers here.
  answer: z.object({ en: z.string().min(1), es: z.string().min(1).optional() }).catchall(z.string().min(1)).optional(),
  accept: z.object({ en: z.array(z.string().min(1)).optional(),
                     es: z.array(z.string().min(1)).optional() }).catchall(z.array(z.string().min(1))).optional(),
  // the reading the question is on, in a bank drawn by reading (tools/import-readings.mjs)
  group: z.number().int().positive().optional(),
  tr: translationState.optional(),
};
// Reject choices in these banks: a textbook or reading exam is a typed fill.
const textbookFill = z.object({ ...textbookFillFields, chapter: z.number().int().min(1).optional() }).strict()
  .superRefine(completeQuestionLanguages);
/* A required-reading question may name the reading (1 to 5) it is on, so that
   every attempt draws the same number from each reading (test.perReading).
   `answer` is optional here, as for textbooks: a private bank (the file says
   keys: "private", tools/import-readings.mjs) keeps answer, accept and tr in
   the assessment-keys checkout. The readings collection below still requires
   an answer on every question of a bank that is not private. */
const readingFill = z.object({
  ...textbookFillFields,
  reading: z.number().int().min(1).optional(),
}).strict()
  .superRefine(completeQuestionLanguages);const bookHtml = z.string().min(1).superRefine((v, ctx) => {
  const found = [...new Set((v.match(ENTITY) ?? []).filter((e) => !STRUCTURAL.test(e)))];
  if (found.length) ctx.addIssue({ code: 'custom', message: `HTML entities in a UTF-8 textbook: ${found.join(' ')}` });
  if (/<(script|style|iframe|img)\b/i.test(v)) ctx.addIssue({ code: 'custom', message: 'a textbook body carries text only: no scripts, styles, frames or images' });
});
const textbooks = defineCollection({
  loader: glob({
    pattern: '*.json',
    base: './src/content/textbooks',
    generateId: ({ entry }) => entry.replace(/\.json$/, ''),
  }),
  schema: z.object({
    slug: z.string().regex(/^[a-z]+$/),
    page: z.string().regex(/^CTSTextbook[A-Za-z]+$/, 'the page name: CTSTextbookX, giving CTSTextbookX.html and CTSTextbookXTest.html'),
    course: z.string().min(1),        // the catalog card (src/content/courses/<course>.json) the book belongs to
    number: z.number().int().positive(),
    title: bilingual,
    subtitle: bilingual.optional(),
    credits: bilingual.optional(),
    edition: z.string().min(1),
    // Original CTS books use Word/PDF masters. Public-domain commentaries
    // use existing complete on-site HTML (full English, assigned Spanish).
    files: z.union([
      z.object({ pdf: bilingual, docx: bilingual, sha256: bilingual }),
      z.object({ html: bilingual }),
      // Assigned excerpts only: the readings are the page body itself.
      z.object({ excerpts: z.literal(true) }),
    ]),
    // Null means students may take the new textbook test, but NO master's
    // course completion is held by it. Omitted means old mandatory textbook.
    requiredFrom: z.string().refine((v) => /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v)),
      { message: 'requiredFrom must be an ISO date/time' }).nullable().optional(),
    /* An earlier textbook of the course, replaced by the one named here (its
       slug). Its test stays open, and a pass on it counts as a pass on the
       new book's test, so no student loses credit (Dr. Cook, 17 Oct 2026:
       Christian Education, Trumbull -> Jones). It is no longer a requirement
       of its own: tools/gen-worker-catalog.mjs, worker/awards.js. */
    countsAs: z.string().regex(/^[a-z]+$/).optional(),
    // a further language (fr) is the English markup with its words translated
    body: z.object({ en: bookHtml, es: bookHtml.optional() }).catchall(bookHtml),
    // only on a book that is not in English and Spanish (a course in English only): what it has
    langs: z.array(z.string()).min(1).optional(),
    tr: fieldTranslations.optional(),
    /* "private": a new bank (the electives' textbooks, tools/build-elective-textbook.mjs)
       whose questions' French stamps (tr) are in assessment-keys with the
       answers, since a stamp hashes the answer. The older textbooks keep
       their question stamps public. */
    keys: z.literal('private').optional(),
    test: z.object({
      draw: z.number().int().positive(),
      pass: z.number().int().positive(),
      perChapter: z.number().int().positive().optional(),
      revision: z.string().min(1).optional(),
      resetWaitOnRevision: z.boolean().optional(),
      questions: z.array(textbookFill).min(20),
    }).refine((t) => t.pass <= t.draw && t.draw <= t.questions.length, {
      message: 'pass <= draw <= number of questions',
    }).superRefine((t, ctx) => {
      if (!t.perChapter) return;
      const counts = new Map<number, number>();
      for (const q of t.questions) {
        if (!q.chapter) { ctx.addIssue({ code: 'custom', message: 'balanced textbook question needs chapter group' }); return; }
        counts.set(q.chapter, (counts.get(q.chapter) ?? 0) + 1);
      }
      if (counts.size * t.perChapter !== t.draw) ctx.addIssue({ code: 'custom', message: 'textbook group count does not match draw' });
      for (const [g, n] of counts) if (n < t.perChapter) ctx.addIssue({ code: 'custom', message: `textbook group ${g} has too few questions` });
    }),
  }).superRefine((b, ctx) => {
    needsSpanish(b, ctx);
    if (!b.body.es && (!b.langs || b.langs.includes('es'))) ctx.addIssue({ code: 'custom', message: 'the book has no Spanish body' });
    if (b.keys !== 'private') return;
    b.test.questions.forEach((q, i) => {
      for (const f of ['answer', 'accept', 'tr'] as const) if (q[f] !== undefined) ctx.addIssue({ code: 'custom',
        message: `question ${i + 1} carries "${f}" in a private textbook bank; it belongs only in assessment-keys/textbooks/${b.slug}.json` });
    });
  }),
});

/* The required-reading tests (Dr. Cook's "CTS Add-ons", 4 Oct 2026): a forty-
   question bank for Genesis Intensive and one for World Religions, bound to
   the course the way a textbook test is -- the same draw, pass mark, grader,
   record and master's rule -- but on the readings, not a book: the student
   reads the room (or the Required Readings page) and takes the test on a
   page of its own. Made by tools/import-readings.mjs from Dr. Cook's bank
   and the accepted alternates in src/data/readings/. */
const readings = defineCollection({
  loader: glob({
    pattern: '*.json',
    base: './src/content/readings',
    generateId: ({ entry }) => entry.replace(/\.json$/, ''),
  }),
  schema: z.object({
    slug: z.string().regex(/^[a-z]+readings$/, 'the slug ends in "readings", so it cannot be mistaken for a textbook in the one map both share'),
    page: z.string().regex(/^CTS[A-Za-z0-9]+$/, 'the page the readings are on: CTSX, giving CTSX.html and CTSXTest.html'),
    course: z.string().min(1),        // the catalog card (src/content/courses/<course>.json)
    kind: z.literal('reading'),
    title: bilingual,
    room: bilingual,                  // what the student reads first, in a sentence
    tr: fieldTranslations.optional(),
    /* When the test begins to count toward a master's completion (the
       Master's five-reading tests, 9 Oct 2026): null until Robert activates
       it, then the moment he did. Absent on Genesis and World Religions,
       whose tests have counted since 4 Oct 2026. */
    requiredFrom: z.string().refine((v) => /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v)),
      { message: 'requiredFrom is an ISO date and time, e.g. 2026-11-01T00:00:00Z' }).nullable().optional(),
    source: z.object({ file: z.string(), course: z.string() }),
    // "private": the answers are in the assessment-keys checkout (tools/import-readings.mjs)
    keys: z.literal('private').optional(),
    keyRevision: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/).optional(),
    langs: z.array(z.string()).min(1).optional(),   // as a textbook's
    test: z.object({
      draw: z.number().int().positive(),
      pass: z.number().int().positive(),
      perReading: z.number().int().positive().optional(),
      perGroup: z.number().int().positive().optional(),
      revision: z.string().min(1).optional(),
      resetWaitOnRevision: z.boolean().optional(),
      questions: z.array(readingFill).min(20),
    }).refine((t) => t.pass <= t.draw && t.draw <= t.questions.length, {
      message: 'pass <= draw <= number of questions',
    }).superRefine((t, ctx) => {
      if (t.perGroup) {
        if (!t.revision) ctx.addIssue({ code: 'custom', message: 'a grouped bank needs a revision' });
        const groups = new Map<number, number>();
        for (const q of t.questions) {
          if (!q.group) ctx.addIssue({ code: 'custom', message: 'a grouped question needs a group' });
          else groups.set(q.group, (groups.get(q.group) ?? 0) + 1);
        }
        if (groups.size * t.perGroup !== t.draw) ctx.addIssue({ code: 'custom', message: 'group counts do not match draw' });
        for (const count of groups.values()) if (count < t.perGroup) ctx.addIssue({ code: 'custom', message: 'group too small' });
      } else if (t.questions.some(q => q.group)) ctx.addIssue({ code: 'custom', message: 'group without perGroup' });
      if (!t.perReading) return;
      const counts = new Map<number, number>();
      for (const q of t.questions) {
        if (!q.reading) { ctx.addIssue({ code: 'custom', message: 'a test drawn by reading needs every question to name its reading' }); return; }
        counts.set(q.reading, (counts.get(q.reading) ?? 0) + 1);
      }
      if (counts.size * t.perReading !== t.draw) ctx.addIssue({ code: 'custom', message: `${counts.size} readings x ${t.perReading} is not the draw of ${t.draw}` });
      for (const [r, c] of counts) if (c < t.perReading) ctx.addIssue({ code: 'custom', message: `reading ${r} has ${c} questions, fewer than the ${t.perReading} drawn from it` });
    }),
  }).superRefine((r, ctx) => {
    /* A public bank holds every answer; a private one (keys: "private")
       holds none of answer, accept or tr -- those are in the private
       assessment-keys checkout, joined at build time. */
    needsSpanish(r, ctx);
    r.test.questions.forEach((q, i) => {
      if (r.keys === 'private') {
        for (const f of ['answer', 'accept', 'tr'] as const) if (q[f] !== undefined) ctx.addIssue({ code: 'custom',
          message: `question ${i + 1} carries "${f}" in a private reading bank; it belongs only in assessment-keys/readings/${r.slug}.json` });
      } else if (!q.answer) ctx.addIssue({ code: 'custom', message: `question ${i + 1} has no answer; a bank whose keys are private says keys: "private"` });
    });
  }),
});

/* The master's final synthesis exams and ministry papers (Dr. Cook, 2 Nov
   2026). A final's public file holds its prompts only: answers, model answers
   and rubrics are in the private assessment-keys checkout (finals/<slug>.json),
   so `.strict()` refuses any other field here. A paper's file is its topics
   and the rubric printed on the course's master's page. Neither is a
   requirement until dated. A final is never one: requiredFrom is null. A
   paper's is null, or the moment tools/activate-required.mjs recorded for a
   pilot paper (tools/gen-worker-catalog.mjs checks it; #318, Dr. Cook 12 Nov 2026). */
const finalPrompt = z.object({ prompt: bilingual, reading: z.number().int().positive().optional(), part: z.number().int().positive().optional() }).strict();
const finals = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/finals', generateId: ({ entry }) => entry.replace(/\.json$/, '') }),
  schema: z.object({
    slug: z.string().regex(/^[a-z0-9]+final$/, 'the slug ends in "final"'),
    course: z.string().min(1),
    page: z.string().regex(/^CTS[A-Za-z0-9]+Final$/, 'the page is CTS<Course>Final'),
    title: bilingual,
    requiredFrom: z.null(),
    keys: z.literal('private'),
    pass: z.object({ fill: z.number().int().positive(), sa: z.number().int().positive() }),
    maxChars: z.number().int().min(4000).max(12000),
    /* A final rewritten after its questions were published: the slug of the
       final that replaced it (a new slug, since stored grades are matched by
       question id). Its page stays reachable but is no longer linked; a
       final is never a requirement, so nothing else changes
       (tools/gen-worker-catalog.mjs; readings v2, 11 Dec 2026). */
    replacedBy: z.string().regex(/^[a-z0-9]+final$/).optional(),
    fill: z.array(finalPrompt.refine((q) => Object.values(q.prompt).every(oneBlank), { message: `a fill-in prompt must contain exactly one blank, written ${BLANK}` })).min(1),
    sa: z.array(finalPrompt).min(1),
  }).strict(),
});
const papers = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/papers', generateId: ({ entry }) => entry.replace(/\.json$/, '') }),
  schema: z.object({
    slug: z.string().regex(/^[a-z0-9]+paper$/, 'the slug ends in "paper"'),
    course: z.string().min(1),
    page: z.string().regex(/^CTS[A-Za-z0-9]+Paper$/, 'the page is CTS<Course>Paper'),
    title: bilingual,
    requiredFrom: z.string().refine((v) => /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v)),
      { message: 'requiredFrom is null, or the ISO time tools/activate-required.mjs recorded' }).nullable(),
    pass: z.number().int().min(1).max(100),
    minWords: z.number().int().positive(),
    maxChars: z.number().int().positive().max(25000),
    minNotesWords: z.number().int().positive(),
    maxNotesChars: z.number().int().positive().max(12000),
    formats: z.array(z.enum(['study', 'sermon', 'plan'])).min(1),
    topics: z.array(z.object({ id: z.string().regex(/^[a-z]{2,20}$/), en: z.string().min(1), es: z.string().min(1), fr: z.string().min(1).optional() })).min(1),
    criteria: z.array(z.object({ id: z.string().regex(/^[a-z]{2,20}$/), points: z.number().int().positive(), name: bilingual, look: bilingual }))
      .refine((c) => c.reduce((n, x) => n + x.points, 0) === 100, { message: 'the criteria add up to 100 points' }),
  }).strict(),
});

export const collections = { units, courses, lessons, textbooks, readings, finals, papers };
