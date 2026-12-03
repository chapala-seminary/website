// One fixed beta probe only. Never print codes, names, answers or query output.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const account = '119b0919229edb3185b69f1c6bd04b66';
export const database = 'ae98d4cb-2d74-4bc4-a0a0-f01c22e95a7b';
export const start = '2026-12-02T21:50:27.000Z';
export const end = '2026-12-02T22:00:00.000Z';
const slugs = ['elecpctworeadings', 'elecpcthreereadings', 'elecpcfourreadings', 'elecpcfivereadings'];
const scopes = slugs.flatMap(s => ['wayne-20261130', 'sw-pc-20261201'].map(r => `rd:${s}@${r}`));
const quoted = s => `'${s.replaceAll("'", "''")}'`;
const namePrefix = 'Synthetic CTS Swahili release ';
// D1 limits GLOB patterns to 50 bytes; match the same literal prefix separately.
const own = `substr(name, 1, ${namePrefix.length}) = ${quoted(namePrefix)}
  AND substr(name, ${namePrefix.length + 1}) GLOB '????????-????-????-????-????????????'
  AND email IS NULL AND track = 'mdiv' AND merged_into IS NULL
  AND created_at >= ${quoted(start)} AND created_at < ${quoted(end)}`;
const ownIds = `SELECT id FROM students WHERE ${own}`;
const children = ['thm_study_plans', 'unit_progress', 'course_completions', 'textbook_results',
  'certificates', 'email_challenges', 'notifications', 'outreach', 'contact_tokens', 'assignments'];
const required = ['students', 'attempts', 'answer_grades', 'calibration', 'grade_queue', 'appeals', ...children];

export function assertBetaConfig(config, env = {}) {
  const beta = config.env?.beta, db = beta?.d1_databases;
  assert.equal(config.account_id, account, 'CTS account required');
  assert.equal(beta?.account_id, account, 'CTS beta account required');
  assert.equal(db?.length, 1, 'Exactly one beta database required');
  assert.equal(db[0].binding, 'DB');
  assert.equal(db[0].database_name, 'chapala-students-beta');
  assert.equal(db[0].database_id, database, 'Pinned beta database required');
  if (env.CLOUDFLARE_ACCOUNT_ID) assert.equal(env.CLOUDFLARE_ACCOUNT_ID, account);
  if (env.GITHUB_ACTIONS === 'true') assert.equal(env.GITHUB_REF, 'refs/heads/beta');
}

async function count(query, sql) {
  const rows = await query(sql);
  assert.equal(rows.length, 1, 'Expected one aggregate result');
  assert.ok(Number.isSafeInteger(rows[0].n) && rows[0].n >= 0, 'Invalid aggregate count');
  return rows[0].n;
}

async function orphanCounts(query) {
  const absent = 'NOT EXISTS (SELECT 1 FROM students s WHERE s.id = student_id)';
  const attempts = await count(query, `SELECT COUNT(*) AS n FROM attempts WHERE ${absent}
    AND track = 'mdiv' AND lang IN ('en','sw') AND scope IN (${scopes.map(quoted).join(',')})
    AND started_at >= ${quoted(start)} AND started_at < ${quoted(end)}`);
  const grades = await count(query, `SELECT COUNT(*) AS n FROM answer_grades WHERE ${absent}
    AND kind = 'fill' AND lang IN ('en','sw') AND (${scopes.map(s => `qid LIKE ${quoted(s + '/fill/%')}`).join(' OR ')})
    AND created_at >= ${quoted(start)} AND created_at < ${quoted(end)}`);
  return { attempts, grades };
}

async function storedVerdicts(query) {
  const rows = await query(`SELECT qid, lang, verdict, graded_by, COUNT(*) AS n FROM answer_grades
    WHERE student_id IN (${ownIds}) GROUP BY qid, lang, verdict, graded_by ORDER BY qid, lang, verdict, graded_by`);
  const graded = {}, unexpected = [];
  for (const row of rows) {
    assert.ok(Number.isSafeInteger(row.n) && row.n > 0);
    const verdict = ['right', 'wrong', 'met', 'partly', 'not_met', 'pending'].includes(row.verdict) ? row.verdict : 'other';
    graded[verdict] = (graded[verdict] || 0) + row.n;
    if (verdict === 'right') continue;
    const scope = scopes.find(s => typeof row.qid === 'string' && row.qid.startsWith(s + '/fill/'));
    const number = scope ? row.qid.slice((scope + '/fill/').length) : '';
    const question = /^\d+$/.test(number) && Number(number) < 40 ? Number(number) : null;
    const slug = scope?.slice(3, scope.indexOf('@'));
    unexpected.push({ course: slug ? slugs.indexOf(slug) + 2 : null,
      release: scope?.endsWith('@wayne-20261130') ? 'previous' : scope ? 'current' : 'other', question,
      language: ['en', 'sw'].includes(row.lang) ? row.lang : 'other', verdict,
      source: ['exact', 'cache', 'override', 'rule', 'ai', 'human'].includes(row.graded_by) ? row.graded_by : 'other',
      count: row.n });
  }
  return { graded, unexpected };
}

export async function cleanupProbe(query, { apply = false, report = () => {}, onStage = () => {} } = {}) {
  onStage('schema');
  const tables = new Set((await query(`SELECT name FROM sqlite_master WHERE type = 'table'
    AND name IN (${[...required, 'honors_readings'].map(quoted).join(',')})`)).map(r => r.name));
  assert.ok(required.every(t => tables.has(t)), 'Cleanup schema is incomplete; no writes');
  onStage('owned-count');
  const matched = await count(query, `SELECT COUNT(*) AS n FROM students WHERE ${own}`);
  assert.ok(matched <= 6, 'More than six matching records; no writes');
  onStage('merged-aliases');
  assert.equal(await count(query, `SELECT COUNT(*) AS n FROM students WHERE merged_into IN (${ownIds})`),
    0, 'A merged alias needs review; no writes');
  onStage('orphan-check');
  const beforeOrphans = await orphanCounts(query);
  assert.deepEqual(beforeOrphans, { attempts: 0, grades: 0 }, 'Unowned orphan rows need review; no writes');
  // Preserve non-identifying evidence before deleting disposable probe grades.
  // Every emitted string is a fixed label; question indexes are public.
  onStage('verdict-report');
  report(await storedVerdicts(query));
  if (!apply) return { matched, applied: false, ...beforeOrphans };

  // Keep the parent records until all dependent deletes succeed. A failed run
  // can safely select those same parents again. No identifiers leave the DB.
  if (matched) {
    onStage('dependent-delete');
    const gradeIds = `SELECT id FROM answer_grades WHERE student_id IN (${ownIds})`;
    await query(`DELETE FROM calibration WHERE grade_id IN (${gradeIds})`);
    await query(`DELETE FROM grade_queue WHERE grade_id IN (${gradeIds})`);
    await query(`DELETE FROM appeals WHERE student_id IN (${ownIds}) OR grade_id IN (${gradeIds})`);
    await query(`DELETE FROM answer_grades WHERE student_id IN (${ownIds})`);
    await query(`DELETE FROM attempts WHERE student_id IN (${ownIds})`);
    for (const table of [...children, ...(tables.has('honors_readings') ? ['honors_readings'] : [])])
      await query(`DELETE FROM ${table} WHERE student_id IN (${ownIds})`);
    onStage('parent-delete');
    await query(`DELETE FROM students WHERE ${own}`);
  }
  onStage('verify-cleanup');
  assert.equal(await count(query, `SELECT COUNT(*) AS n FROM students WHERE ${own}`), 0);
  const afterOrphans = await orphanCounts(query);
  assert.deepEqual(afterOrphans, { attempts: 0, grades: 0 }, 'Cleanup left probe-window orphan rows');
  return { matched, applied: true, remaining: 0, ...afterOrphans };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  let failureStage = 'arguments', failureKind = 'guard';
  try {
    assert.ok(process.argv.length === 3 && ['--inspect', '--apply'].includes(process.argv[2]));
    failureStage = 'config';
    const config = JSON.parse(fs.readFileSync('wrangler.jsonc', 'utf8').replace(/^[ \t]*\/\/.*$/gm, ''));
    failureStage = 'beta-identity';
    assertBetaConfig(config, process.env);
    failureStage = 'credential';
    assert.ok(process.env.CLOUDFLARE_API_TOKEN, 'Existing CTS beta credential required');
    const query = async sql => {
      let raw;
      try {
        raw = execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute',
          'chapala-students-beta', '--remote', '--env', 'beta', '--config', 'wrangler.jsonc', '--json', '--command', sql],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000,
          env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: account, WRANGLER_SEND_METRICS: 'false' } });
      } catch { failureKind = 'command'; throw Error('Pinned beta query failed; captured output withheld'); }
      let response;
      try { response = JSON.parse(raw); }
      catch { failureKind = 'json'; throw Error('Pinned beta response was not JSON; captured output withheld'); }
      // The REST query result's success flag is optional. Wrangler already
      // rejects a failed API envelope; reject any explicit non-true flag here.
      const row = Array.isArray(response) && response.length === 1 ? response[0] : null;
      const flagValid = row?.success === undefined || row.success === true;
      // DELETE can return metadata only; every SELECT must return its rowset.
      const rowsValid = Array.isArray(row?.results) || (/^DELETE\b/.test(sql) && row?.results === undefined);
      if (!row || typeof row !== 'object' || Array.isArray(row) || !flagValid || !rowsValid) {
        failureKind = 'response-shape';
        throw Error('Pinned beta response shape was invalid; captured output withheld');
      }
      return row.results ?? [];
    };
    const result = await cleanupProbe(query, { apply: process.argv[2] === '--apply',
      onStage: stage => { failureStage = stage; },
      report: counts => console.log('Original probe stored verdicts (no identifiers or answers): ' + JSON.stringify(counts)) });
    console.log('Own Swahili beta probe cleanup (counts only): ' + JSON.stringify(result));
  } catch {
    // Never print a child-process error: it may contain command output.
    console.error(`FAIL: fixed-scope beta cleanup at ${failureStage}; ${failureKind}; no private diagnostics emitted.`);
    process.exitCode = 1;
  }
}
