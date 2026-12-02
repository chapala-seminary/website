// Public prompts/options only. Never read assessment-keys from a page build.
import fs from 'node:fs';
import path from 'node:path';

export const SINGLE_PT_PACKET = 'src/data/interface/questions/pt/WiseSpeak.json';
const fail = (where, why) => { throw new Error(`${where}: ${why}`); };
export function exactFields(value, fields, where) {
  const keys = value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value) : null;
  if (!keys || keys.length !== fields.length || keys.some(key => !fields.includes(key)))
    fail(where, 'unexpected or missing fields');
}
export function nonempty(value, where) {
  if (typeof value !== 'string' || !value.trim()) fail(where, 'expected nonempty text');
}
export function same(value, expected, where) {
  if (JSON.stringify(value) !== JSON.stringify(expected)) fail(where, 'source or position changed');
}
export function questionSource(section) {
  return {
    scope: section.scope,
    mc: section.mc.map(q => ({ stem: q.stem.en, options: q.options.en })),
    fill: section.fill.map(q => ({ prompt: q.prompt.en })),
    sa: section.sa.map(q => ({ prompt: q.prompt.en })),
  };
}

export function applyQuestionPacket(sections, packet) {
  exactFields(packet, ['course', 'lang', 'status', 'sections'], SINGLE_PT_PACKET);
  same(packet.course, 'wisespeak', 'course'); same(packet.lang, 'pt', 'language');
  same(packet.status, 'draft-awaiting-wayne', 'review status');
  if (!Array.isArray(packet.sections)) fail(SINGLE_PT_PACKET, 'expected sections array');
  const targets = sections.filter(s => s.course === packet.course);
  same(packet.sections?.length, targets.length, 'section count');
  targets.forEach((section, n) => {
    const p = packet.sections[n], where = `${SINGLE_PT_PACKET} ${section.scope}`;
    exactFields(p, ['scope', 'source', 'mc', 'fill', 'sa'], where);
    same(p.scope, section.scope, where); same(p.source, questionSource(section), where);
    for (const kind of ['mc', 'fill', 'sa']) {
      if (!Array.isArray(p[kind])) fail(where, `missing ${kind} array`);
      same(p[kind].length, section[kind].length, `${where}/${kind}`);
      section[kind].forEach((q, i) => {
        const t = p[kind][i], id = `${section.scope}/${kind}/${i}`;
        exactFields(t, kind === 'mc' ? ['qid', 'stem', 'options'] : ['qid', 'prompt'], id);
        same(t.qid, id, id);
        if (kind === 'mc') {
          nonempty(t.stem, id);
          if (!Array.isArray(t.options)) fail(id, 'missing options array');
          same(t.options.length, q.options.en.length, id);
          t.options.forEach(v => nonempty(v, id));
        } else nonempty(t.prompt, id);
      });
    }
  });
  // Validate the entire packet before adding anything. Do not mutate shared maps.
  return sections.map(section => {
    if (section.course !== packet.course) return section;
    const p = packet.sections[targets.indexOf(section)];
    return { ...section,
      mc: section.mc.map((q, i) => ({ ...q, stem: { ...q.stem, pt: p.mc[i].stem }, options: { ...q.options, pt: p.mc[i].options } })),
      fill: section.fill.map((q, i) => ({ ...q, prompt: { ...q.prompt, pt: p.fill[i].prompt } })),
      sa: section.sa.map((q, i) => ({ ...q, prompt: { ...q.prompt, pt: p.sa[i].prompt } })),
    };
  });
}

export function translatedSingleQuestions(sections, root) {
  if (!sections.some(s => s.course === 'wisespeak')) return sections;
  const file = path.join(root, SINGLE_PT_PACKET);
  return fs.existsSync(file) ? applyQuestionPacket(sections, JSON.parse(fs.readFileSync(file, 'utf8'))) : sections;
}
