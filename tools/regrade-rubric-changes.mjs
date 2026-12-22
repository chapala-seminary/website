/* The rubric changes a staff re-grade may act on (worker/grading/regrade.js).
 *
 *   node tools/regrade-rubric-changes.mjs <assessment-keys clone> <PAGES>:<commit> ...
 *
 * For each short answer whose rubric a keys commit changed, prints the rubric
 * version before and after, the essential points before, the points no longer
 * essential (or removed), any newly essential, and the essential points whose
 * wording changed. Point ids only: no rubric text, so the output can sit in
 * this public repo. Paste it under a reason in worker/grading/regrade-changes.json.
 */
import { execFileSync } from 'node:child_process';
const [repo, ...pairs] = process.argv.slice(2);
const show = (ref) => { try { return JSON.parse(execFileSync('git', ['-C', repo, 'show', ref], { stdio: ['ignore', 'pipe', 'ignore'] })); } catch { return null; } };
const out = {};
for (const p of pairs) {
  const [code, sha] = p.split(':');
  const files = execFileSync('git', ['-C', repo, 'diff', '--name-only', `${sha}~1`, sha, '--', `units/${code}/`]).toString().trim().split('\n').filter((f) => /\/\d+\.json$/.test(f));
  for (const f of files) {
    const unit = f.match(/(\d+)\.json$/)[1];
    const a = show(`${sha}~1:${f}`), b = show(`${sha}:${f}`);
    if (!a || !b) continue;
    (b.sa || []).forEach((q, i) => {
      const ra = a.sa?.[i]?.rubric, rb = q.rubric;
      if (!ra || !rb || JSON.stringify(ra) === JSON.stringify(rb)) return;
      const ea = new Map(ra.points.map((x) => [x.id, !!x.essential])), eb = new Map(rb.points.map((x) => [x.id, !!x.essential]));
      out[`u:${code}/${unit}/sa/${i}`] = {
        from: ra.v, to: rb.v,
        essentialBefore: [...ea].filter(([, e]) => e).map(([id]) => id),
        demoted: [...ea].filter(([id, e]) => e && eb.get(id) !== true).map(([id]) => id),
        promoted: [...eb].filter(([id, e]) => e && !ea.get(id)).map(([id]) => id),
        reworded: rb.points.filter((x) => x.essential && JSON.stringify(ra.points.find((y) => y.id === x.id)) !== JSON.stringify(x)).map((x) => x.id),
      };
    });
  }
}
console.log(JSON.stringify(out, null, 1));
