#!/usr/bin/env node
// Optional local-only audit. Emits counts, never answers, prompts, rubrics,
// key hashes, grading explanations or student information.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

function readPrivateJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { throw new Error('Cannot read private assessment JSON; file contents withheld.'); }
}

export function privateFieldCounts(value) {
  const counts = {};
  const present = v => typeof v === 'string' ? !!v.trim() : Array.isArray(v) && v.length > 0 && v.every(present);
  function visit(node, category = 'other') {
    if (!node || typeof node !== 'object') return;
    if (present(node.en)) {
      const bucket = counts[category] ||= {total: 0, portuguesePresent: 0, portugueseMissing: 0};
      bucket.total++;
      bucket[present(node.pt) ? 'portuguesePresent' : 'portugueseMissing']++;
    }
    for (const [key, child] of Object.entries(node)) visit(child, ['why', 'answer', 'accept', 'model', 'keywords', 'rubric'].includes(key) ? key : category);
  }
  visit(value);
  return counts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.env.ASSESSMENT_KEYS) throw new Error('Set ASSESSMENT_KEYS to the private checkout; no default scan is allowed.');
  const root = fs.realpathSync(process.env.ASSESSMENT_KEYS);
  const website = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const records = [];
  for (const collection of ['units', 'textbooks', 'readings', 'finals']) {
    const visit = relative => {
      for (const item of fs.readdirSync(path.join(root, relative), {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
        const file = path.join(relative, item.name);
        if (item.isDirectory()) visit(file);
        else if (item.name.endsWith('.json')) {
          const privateData = readPrivateJson(path.join(root, file));
          const publicFile = path.join(website, 'src/content', file.replace(/^units\//, 'units-public/'));
          if (!fs.existsSync(publicFile)) continue;
          const publicData = JSON.parse(fs.readFileSync(publicFile, 'utf8'));
          const parity = {};
          for (const kind of ['mc', 'fill', 'sa']) if (publicData[kind] || privateData[kind]) {
            parity[kind] = (publicData[kind]?.length || 0) === (privateData[kind]?.length || 0) ? 'same-count-order-not-semantically-verified' : 'count-mismatch';
          }
          if (publicData.test?.questions) parity.test = publicData.test.questions.length === privateData.test?.questions?.length ? 'same-count-order-not-semantically-verified' : 'count-mismatch';
          records.push({publicPath: path.relative(website, publicFile), fields: privateFieldCounts(privateData), parity});
        }
      }
    };
    visit(collection);
  }
  // Single-page PT grading is a private PT-only overlay, not an EN/PT map.
  // Report it explicitly; never export its source fingerprints or grading text.
  const single = path.join(root, 'singles/wisespeak.json');
  if (fs.existsSync(single)) {
    const packet = readPrivateJson(single);
    const pub = JSON.parse(fs.readFileSync(path.join(website,'src/data/interface/questions/pt/WiseSpeak.json'),'utf8'));
    const fields = {}, parity = {};
    for (const kind of ['mc','fill','sa']) {
      const privateQs=packet.sections.flatMap(s=>s[kind]),publicQs=pub.sections.flatMap(s=>s[kind]);
      parity[kind]=JSON.stringify(privateQs.map(q=>q.qid))===JSON.stringify(publicQs.map(q=>q.qid))?'same-ids-order-not-semantically-verified':'id-or-order-mismatch';
      for (const key of kind==='mc'?['why']:kind==='fill'?['answer','accept']:['model','keywords']) {
        const present=q=>typeof q[key]==='string'?!!q[key].trim():Array.isArray(q[key])&&(key==='accept'||q[key].length>0)&&q[key].every(v=>typeof v==='string'&&!!v.trim());
        const count=privateQs.filter(present).length;
        fields[key]={total:privateQs.length,portuguesePresent:count,portugueseMissing:privateQs.length-count};
      }
    }
    records.push({publicPath:'src/data/interface/questions/pt/WiseSpeak.json',fields,parity});
  }
  process.stdout.write(JSON.stringify({schemaVersion: 1,
    privateCommit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
    limitations: ['Counts do not certify meaning, option alignment, IDs or grading acceptance.', 'Rubric fallback may be intentional; faculty must decide required language coverage.', 'No private text or key hash is exported.'], records}, null, 2) + '\n');
}
