/* Unit names for the course landing pages (src/pages/[landing].astro). */
import fs from 'node:fs';
import { parse } from 'node-html-parser';
import { DICTIONARY_LANGUAGES } from './languages.mjs';

export type UnitName = { n: number; href: string; en: string; es: string } & Record<string, string | number>;

/* A title as plain text: markup such as <em> and entities such as &amp; must
   not appear literally (the page escapes the text again). */
export const plainTitle = (t: string) => parse(t).text.replace(/\s+/g, ' ').trim();

const json = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));

/* Christian Ethics is ten hand-written pages, with no lesson files. Each unit's
   name is the heading of its page ("Pastoral & Christian Ethics — Unit 3:
   Name"), in every language where the page itself gets that heading: French
   from _review/french, the later languages from src/data/interface/static. A
   language without a heading is left out, and the page then shows the English. */
export function ethicsUnits(): UnitName[] {
  const later = DICTIONARY_LANGUAGES.map((l: string) => {
    const file = `src/data/interface/static/${l}/CTSEthics.json`;
    const pairs: [string, string][] = fs.existsSync(file) ? json(file).pairs : [];
    return [l, new Map(pairs.map(([en, t]) => [plainTitle(en), t]))] as const;
  });
  return fs.readdirSync('public').filter((f) => /^ethics_unit\d+\.html$/i.test(f)).sort().map((href) => {
    const n = Number(/(\d+)/.exec(href)![1]);
    const h1 = parse(fs.readFileSync(`public/${href}`, 'utf8')).querySelector('h1');
    const heading = (l: string) => h1?.querySelector(`.lang-${l}`)?.innerHTML || '';
    const name = (t?: string) => new RegExp(`(?:^|\\D)${n}\\s*:\\s*(.+)$`).exec(plainTitle(t || ''))?.[1] || '';
    const en = plainTitle(heading('en'));
    const french = `_review/french/Ethics/Ethics-unit${n}`;
    const id = fs.existsSync(`${french}-source.json`)
      && json(`${french}-source.json`).blocks.find((b: any) => plainTitle(b.en || '') === en)?.id;
    const fr = id && json(`${french}-fr.json`).blocks.find((b: any) => b.id === id)?.fr;
    const others = [['fr', name(fr)], ...later.map(([l, map]) => [l, name(map.get(en))])].filter(([, t]) => t);
    return { n, href, en: name(heading('en')) || `Unit ${n}`, es: name(heading('es')) || `Unidad ${n}`, ...Object.fromEntries(others) };
  });
}
