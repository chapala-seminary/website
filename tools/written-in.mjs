/* The languages a course is written in, when not all seven: its catalog card's
 * `languages` (src/content.config.ts), e.g. Systematic Theology II: Contextual, English only.
 * In any other language its pages show the English with the usual notice, so
 * the checks that every text is translated leave it out. */
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../src/content/courses');
const written = new Map(fs.readdirSync(DIR).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))).filter((c) => c.languages).map((c) => [c.code, c.languages]));

/** True when the course (its card's code) is meant to have text in `lang`. */
export const writtenIn = (course, lang) => !written.has(course) || written.get(course).includes(lang);
/** The course a content file belongs to: its `course`, a unit's page prefix, or a card's own code. */
export const courseOf = (data) => data.pagePrefix ?? data.course ?? data.code;
