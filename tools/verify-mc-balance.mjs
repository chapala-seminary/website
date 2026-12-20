#!/usr/bin/env node
/* Multiple-choice answer-key balance (the 5/5/5/5 standard).
 *
 *   node tools/verify-mc-balance.mjs            report only, always exits 0
 *   node tools/verify-mc-balance.mjs --strict   exit 1 if any unit fails
 *
 * Reads the merged unit files in src/content/units/<Prefix>/<n>.json, which
 * exist only when the private assessment keys are present (see
 * tools/private-units.mjs). For every unit with 20 multiple-choice questions it
 * checks that each of the four answer positions (A-D) is the right answer
 * exactly 5 times, and that the keys do not follow a repeating pattern
 * (A-B-C-D-A-B-C-D..., or the same letter 4+ times in a row).
 * Units with another number of questions are counted but not judged.
 * Prints unit names and letter counts only, never the answers themselves.
 * Asked for by Dr. Cook, 17 Dec 2026 (issue #626).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const UNITS = path.join(ROOT, 'src/content/units');
const strict = process.argv.includes('--strict');

if (!fs.existsSync(UNITS)) {
  console.log('verify-mc-balance: no merged units (private assessment keys not present); nothing to check.');
  process.exit(0);
}

const LETTERS = 'ABCD';
let judged = 0, other = 0;
const problems = [];
for (const course of fs.readdirSync(UNITS).sort((a, b) => a.localeCompare(b))) {
  const dir = path.join(UNITS, course);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10))) {
    let unit;
    try { unit = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
    const mc = unit.mc || [];
    if (!mc.length) continue;
    const keys = mc.map((q) => q.answer);
    if (keys.some((k) => !Number.isInteger(k))) continue; // keys not merged here
    if (mc.length !== 20) { other++; continue; }
    judged++;
    const name = `${course} unit ${path.basename(f, '.json')}`;
    const counts = [0, 0, 0, 0];
    for (const k of keys) if (k >= 0 && k < 4) counts[k]++;
    const why = [];
    if (counts.some((c) => c !== 5)) why.push(`counts ${LETTERS.split('').map((l, i) => `${l}${counts[i]}`).join(' ')}`);
    let cycle = 0, best = 0;
    for (let i = 1; i < keys.length; i++) { cycle = keys[i] === (keys[i - 1] + 1) % 4 ? cycle + 1 : 0; best = Math.max(best, cycle); }
    if (best >= 7) why.push('A-B-C-D cycle');
    let run = 1;
    for (let i = 1; i < keys.length; i++) { run = keys[i] === keys[i - 1] ? run + 1 : 1; if (run >= 4) { why.push('same letter 4+ times in a row'); break; } }
    if (why.length) problems.push(`${name}: ${why.join('; ')}`);
  }
}

console.log(`verify-mc-balance: ${judged} twenty-question units checked${other ? ` (${other} units with another number of questions not judged)` : ''}.`);
if (!problems.length) { console.log('All balanced.'); process.exit(0); }
console.log(`${problems.length} unit(s) out of balance:`);
for (const p of problems) console.log(`  ${p}`);
process.exit(strict ? 1 : 0);
