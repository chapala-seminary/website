// Server export only: this module must never be imported by the page build.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { exactFields, nonempty, same, questionSource } from './single-question-translations.mjs';

export function gradingSourceDigest(section, rubrics) {
  const english = q => Object.fromEntries(Object.entries(q).map(([k, v]) =>
    [k, v && typeof v === 'object' && !Array.isArray(v) ? v.en ?? null : v]));
  const source = { source: questionSource(section),
    mc: section.mc.map(english), fill: section.fill.map(english), sa: section.sa.map(english),
    // Bind the complete canonical rubric, retaining its exact IDs and version.
    rubrics: rubrics[section.scope] ?? null,
    pt: { mc: section.mc.map(q => [q.stem.pt, q.options.pt]),
      fill: section.fill.map(q => q.prompt.pt), sa: section.sa.map(q => q.prompt.pt) },
  };
  return createHash('sha256').update(JSON.stringify(source)).digest('hex');
}

export function applyPrivateSinglePacket(sections, rubrics, packet) {
  const where = 'private singles/wisespeak.json';
  exactFields(packet, ['course', 'lang', 'status', 'sections'], where);
  same(packet.course, 'wisespeak', where); same(packet.lang, 'pt', where);
  same(packet.status, 'draft-awaiting-wayne', where);
  if (!Array.isArray(packet.sections)) throw new Error(`${where}: expected sections array`);
  const targets = sections.filter(s => s.course === packet.course);
  same(packet.sections?.length, targets.length, `${where} section count`);
  targets.forEach((section, n) => {
    const p = packet.sections[n];
    exactFields(p, ['scope', 'sourceDigest', 'mc', 'fill', 'sa'], where);
    same(p.scope, section.scope, where);
    // A private packet without matching public PT wording cannot be exported.
    if (section.mc.some(q => !q.stem.pt) || section.fill.some(q => !q.prompt.pt) || section.sa.some(q => !q.prompt.pt))
      throw new Error(`${where}: missing public Portuguese prompts`);
    same(p.sourceDigest, gradingSourceDigest(section, rubrics), `${where} ${section.scope}`);
    for (const kind of ['mc', 'fill', 'sa']) {
      if (!Array.isArray(p[kind])) throw new Error(`${where}: missing ${kind} array`);
      same(p[kind].length, section[kind].length, `${where}/${kind}`);
      p[kind].forEach((q, i) => {
        const id = `${section.scope}/${kind}/${i}`;
        exactFields(q, kind === 'mc' ? ['qid', 'why'] : kind === 'fill' ? ['qid', 'answer', 'accept'] : ['qid', 'model', 'keywords'], id);
        same(q.qid, id, id);
        if (kind === 'mc') nonempty(q.why, id);
        if (kind === 'fill') nonempty(q.answer, id);
        if (kind === 'sa') nonempty(q.model, id);
        if (kind !== 'mc') {
          const list = kind === 'fill' ? q.accept : q.keywords;
          if (!Array.isArray(list)) throw new Error(`${id}: expected text array`);
          list.forEach(v => nonempty(v, id));
        }
      });
    }
  });
  return sections.map(section => {
    if (section.course !== packet.course) return section;
    const p = packet.sections[targets.indexOf(section)];
    return { ...section,
      mc: section.mc.map((q, i) => ({ ...q, why: { ...q.why, pt: p.mc[i].why } })),
      fill: section.fill.map((q, i) => ({ ...q, answer: { ...q.answer, pt: p.fill[i].answer }, accept: { ...q.accept, pt: p.fill[i].accept } })),
      sa: section.sa.map((q, i) => ({ ...q, model: { ...q.model, pt: p.sa[i].model }, keywords: { ...q.keywords, pt: p.sa[i].keywords } })),
    };
  });
}

export function privateSingleTranslations(sections, rubrics, keysRoot) {
  if (!keysRoot) return sections;
  const file = path.join(keysRoot, 'singles/wisespeak.json');
  return fs.existsSync(file) ? applyPrivateSinglePacket(sections, rubrics, JSON.parse(fs.readFileSync(file, 'utf8'))) : sections;
}
