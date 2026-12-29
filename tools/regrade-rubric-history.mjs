/* What a staff re-grade needs to know about older rubrics (worker/grading/regrade.js,
 * reason fairer-rubrics-22dec).
 *
 *   node tools/regrade-rubric-history.mjs <assessment-keys clone, full history> [ref] > worker/grading/regrade-history.json
 *
 * For every unit short answer whose rubric has had more than one version, from the
 * keys' own git history and for every course: the version now, its essential points,
 * and, for each older version, which of those points stood there word for word. A
 * point the AI credited on an older rubric can be counted on the new one only then.
 * Point ids only: no rubric text, so the output can sit in this public repo.
 *
 * A stale file is safe: when it does not match the live rubric, the AI grades again.
 */
import { execFileSync } from 'node:child_process';
const [repo, ref = 'HEAD'] = process.argv.slice(2);
const git = (args, input) => execFileSync('git', ['-C', repo, ...args], { input, maxBuffer: 4e9, stdio: ['pipe', 'pipe', 'ignore'] });
const FILE = /^units\/([A-Za-z0-9_]+)\/(\d+)\.json$/;

const now = new Map(git(['ls-tree', '-r', ref, 'units/']).toString().trim().split('\n')
  .map((l) => /^\d+ blob (\w+)\t(.*)$/.exec(l)).filter((m) => m && FILE.test(m[2])).map((m) => [m[2], m[1]]));
const past = new Map([...now].map(([f, oid]) => [f, new Set([oid])]));
for (const l of git(['log', '--raw', '--no-abbrev', '--no-renames', '-m', '--format=', ref, '--', 'units/']).toString().split('\n')) {
  const m = /^:\d+ \d+ (\w+) (\w+) \w+\t(.*)$/.exec(l);
  if (m && past.has(m[3])) for (const oid of [m[1], m[2]]) if (!/^0+$/.test(oid)) past.get(m[3]).add(oid);
}
const oids = [...new Set([...past.values()].flatMap((s) => [...s]))];
const raw = git(['cat-file', '--batch'], oids.join('\n') + '\n');
const units = new Map();
for (let at = 0; at < raw.length;) {
  const eol = raw.indexOf(10, at);
  const [oid, , size] = raw.subarray(at, eol).toString().split(' ');
  if (!Number(size)) throw new Error(`${oid} is not in this clone; it needs the full history`);
  try { units.set(oid, (JSON.parse(raw.subarray(eol + 1, eol + 1 + Number(size)).toString()).sa || []).map((q) => q.rubric)); } catch { units.set(oid, []); }
  at = eol + 1 + Number(size) + 1;
}
const same = (a, b) => !!a && JSON.stringify(a) === JSON.stringify(b);
const out = {};
for (const f of now.keys()) {          // in git's own order, which is fixed
  const [, code, unit] = FILE.exec(f);
  units.get(now.get(f)).forEach((rub, i) => {
    if (!rub || !Number.isInteger(rub.v)) return;
    const essential = rub.points.filter((p) => p.essential);
    const from = {};
    for (const oid of past.get(f)) {
      const old = units.get(oid)[i];
      if (!old || !Number.isInteger(old.v) || old.v === rub.v) continue;
      // the wording only: whether the point was essential then does not change what the AI credited
      const kept = essential.filter((p) => same(old.points.find((x) => x.id === p.id)?.en, p.en)).map((p) => p.id);
      from[old.v] = from[old.v] ? from[old.v].filter((id) => kept.includes(id)) : kept;
    }
    if (Object.keys(from).length) out[`u:${code}/${unit}/sa/${i}`] = { to: rub.v, essential: essential.map((p) => p.id), from };
  });
}
console.log('{\n' + Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n') + '\n}');
