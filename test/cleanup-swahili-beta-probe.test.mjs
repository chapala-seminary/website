import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { cleanupProbe, assertBetaConfig, start } from '../tools/cleanup-swahili-beta-probe.mjs';

const related = ['thm_study_plans', 'unit_progress', 'course_completions', 'textbook_results',
  'certificates', 'email_challenges', 'notifications', 'outreach', 'contact_tokens', 'assignments', 'honors_readings'];
const fakeName = i => 'Synthetic CTS Swahili release 00000000-0000-4000-8000-' + String(i).padStart(12, '0');

function fixture(ownCount = 6) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE students (id TEXT PRIMARY KEY, name TEXT, email TEXT, track TEXT, merged_into TEXT, created_at TEXT);
    CREATE TABLE attempts (id TEXT, student_id TEXT, scope TEXT, track TEXT, lang TEXT, started_at TEXT);
    CREATE TABLE answer_grades (id INTEGER, student_id TEXT, qid TEXT, kind TEXT, lang TEXT, created_at TEXT,
      verdict TEXT, graded_by TEXT, answer_text TEXT);
    CREATE TABLE calibration (grade_id INTEGER); CREATE TABLE grade_queue (grade_id INTEGER);
    CREATE TABLE appeals (student_id TEXT, grade_id INTEGER);`);
  for (const t of related) db.exec(`CREATE TABLE ${t} (student_id TEXT)`);
  function seed(id, { name = fakeName(id.length), email = null, track = 'mdiv', created = '2026-12-02T21:53:00.000Z', merged = null } = {}) {
    db.prepare('INSERT INTO students VALUES (?,?,?,?,?,?)').run(id, name, email, track, merged, created);
    const grade = db.prepare('SELECT COUNT(*) AS n FROM answer_grades').get().n + 1;
    db.prepare('INSERT INTO attempts VALUES (?,?,?,?,?,?)').run('attempt-' + id, id,
      'rd:elecpctworeadings@sw-pc-20261201', track, 'sw', created);
    db.prepare('INSERT INTO answer_grades VALUES (?,?,?,?,?,?,?,?,?)').run(grade, id,
      'rd:elecpctworeadings@sw-pc-20261201/fill/0', 'fill', 'sw', created, 'right', 'exact', 'PRIVATE_FIXTURE_ANSWER');
    db.prepare('INSERT INTO calibration VALUES (?)').run(grade);
    db.prepare('INSERT INTO grade_queue VALUES (?)').run(grade);
    db.prepare('INSERT INTO appeals VALUES (?,?)').run(id, grade);
    for (const t of related) db.prepare(`INSERT INTO ${t} VALUES (?)`).run(id);
  }
  for (let i = 0; i < ownCount; i++) seed('own-' + i, { name: fakeName(i) });
  // All controls are invented. A similar name alone is never ownership.
  seed('control', { name: 'Fixture control' });
  seed('email-control', { email: 'fixture@example.invalid' });
  seed('track-control', { track: 'cert' });
  seed('early-control', { created: '2026-12-02T21:49:00.000Z' });
  seed('end-control', { created: '2026-12-02T22:00:00.000Z' });
  seed('merged-control', { merged: 'control' });
  const statements = [];
  const query = async sql => {
    statements.push(sql);
    const stmt = db.prepare(sql);
    if (/^\s*SELECT/i.test(sql)) return stmt.all();
    stmt.run(); return [];
  };
  const snapshotControls = () => [
    db.prepare("SELECT * FROM students WHERE id NOT LIKE 'own-%' ORDER BY id").all(),
    db.prepare("SELECT * FROM attempts WHERE student_id NOT LIKE 'own-%' ORDER BY id").all(),
    db.prepare("SELECT * FROM answer_grades WHERE student_id NOT LIKE 'own-%' ORDER BY id").all(),
    ...related.map(t => db.prepare(`SELECT * FROM ${t} WHERE student_id NOT LIKE 'own-%' ORDER BY student_id`).all()),
  ];
  return { db, query, statements, snapshotControls, seed };
}

test('only the six owned parents and all dependants are removed; controls remain byte-equivalent', async () => {
  const f = fixture();
  try {
    const controls = f.snapshotControls();
    const result = await cleanupProbe(f.query, { apply: true });
    assert.deepEqual(result, { matched: 6, applied: true, remaining: 0, attempts: 0, grades: 0 });
    assert.deepEqual(f.snapshotControls(), controls);
    for (const t of ['students', 'attempts', 'answer_grades', ...related]) {
      const col = t === 'students' ? 'id' : 'student_id';
      assert.equal(f.db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${col} LIKE 'own-%'`).get().n, 0);
    }
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM calibration').get().n, 6);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM grade_queue').get().n, 6);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM appeals').get().n, 6);
    f.statements.length = 0;
    assert.equal((await cleanupProbe(f.query, { apply: true })).matched, 0);
    assert.equal(f.statements.some(s => /^DELETE/.test(s)), false);
  } finally { f.db.close(); }
});

test('inspection and excess candidate count do not write', async () => {
  for (const n of [6, 7]) {
    const f = fixture(n);
    try {
      if (n === 6) assert.equal((await cleanupProbe(f.query)).applied, false);
      else await assert.rejects(cleanupProbe(f.query, { apply: true }), /six/);
      assert.equal(f.statements.some(s => /^DELETE/.test(s)), false);
      assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM students WHERE id LIKE 'own-%'").get().n, n);
    } finally { f.db.close(); }
  }
});

test('cleanup respects D1’s 50-byte pattern limit without broadening ownership', async () => {
  const f = fixture(), native = new DatabaseSync(':memory:');
  try {
    for (const [i, name] of [
      fakeName(20) + 'x', fakeName(21).slice(0, -1),
      fakeName(22).replace('release ', 'releaseX'),
      fakeName(23).replace('Synthetic', 'synthetic'),
      fakeName(24).replace('-4000-', '_4000_'),
    ].entries()) f.seed('near-match-' + i, { name });
    const controls = f.snapshotControls();
    // D1 limits LIKE/GLOB patterns to 50 bytes. Delegate matching to native
    // SQLite so this exercises the real cleanup SQL, including DELETE guards.
    for (const operator of ['glob', 'like']) {
      const match = native.prepare(`SELECT ? ${operator} ? AS matched`);
      f.db.function(operator, (pattern, value) => {
        assert.ok(Buffer.byteLength(pattern, 'utf8') <= 50, 'D1 pattern limit exceeded');
        return match.get(value, pattern).matched;
      });
    }
    assert.deepEqual(await cleanupProbe(f.query, { apply: true }),
      { matched: 6, applied: true, remaining: 0, attempts: 0, grades: 0 });
    assert.deepEqual(f.snapshotControls(), controls);
  } finally { f.db.close(); native.close(); }
});

test('ambiguous orphan rows and merged aliases fail before any delete', async () => {
  for (const kind of ['attempt', 'grade', 'alias']) {
    const f = fixture();
    try {
      if (kind === 'attempt') f.db.prepare('INSERT INTO attempts VALUES (?,?,?,?,?,?)').run('orphan', 'absent',
        'rd:elecpctworeadings@wayne-20261130', 'mdiv', 'en', start);
      if (kind === 'grade') f.db.prepare('INSERT INTO answer_grades VALUES (?,?,?,?,?,?,?,?,?)').run(900, 'absent',
        'rd:elecpctworeadings@wayne-20261130/fill/0', 'fill', 'en', start, 'right', 'exact', 'PRIVATE_FIXTURE_ANSWER');
      if (kind === 'alias') f.seed('alias-control', { name: 'Fixture alias', merged: 'own-0' });
      await assert.rejects(cleanupProbe(f.query, { apply: true }));
      assert.equal(f.statements.some(s => /^DELETE/.test(s)), false);
    } finally { f.db.close(); }
  }
});

test('partial child-delete failure preserves ownership parents and permits safe retry', async () => {
  const f = fixture();
  try {
    const controls = f.snapshotControls();
    await assert.rejects(cleanupProbe(async sql => {
      if (sql.startsWith('DELETE FROM attempts')) throw Error('fixture interruption');
      return f.query(sql);
    }, { apply: true }), /fixture interruption/);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM students WHERE id LIKE 'own-%'").get().n, 6);
    await cleanupProbe(f.query, { apply: true });
    assert.deepEqual(f.snapshotControls(), controls);
  } finally { f.db.close(); }
});

test('missing schema fails before deleting anything', async () => {
  const f = fixture();
  try {
    f.db.exec('DROP TABLE contact_tokens');
    await assert.rejects(cleanupProbe(f.query, { apply: true }), /schema/);
    assert.equal(f.statements.some(s => /^DELETE/.test(s)), false);
  } finally { f.db.close(); }
});

test('verdict evidence is reported before deletes without leaking identities, answers or untrusted strings', async () => {
  const f = fixture();
  try {
    f.db.prepare("UPDATE answer_grades SET verdict='wrong', graded_by='cache' WHERE student_id='own-0'").run();
    let report;
    await cleanupProbe(f.query, { apply: true, report: value => {
      assert.equal(f.statements.some(s => /^DELETE/.test(s)), false);
      report = value;
    } });
    assert.deepEqual(report, { graded: { wrong: 1, right: 5 }, unexpected: [{ course: 2,
      release: 'current', question: 0, language: 'sw', verdict: 'wrong', source: 'cache', count: 1 }] });
    assert.ok(!JSON.stringify(report).includes('own-0'));
    assert.ok(!JSON.stringify(report).includes('PRIVATE_FIXTURE_ANSWER'));
  } finally { f.db.close(); }
  const unknown = fixture();
  try {
    unknown.db.prepare("UPDATE answer_grades SET qid='PRIVATE_IDENTIFIER', lang='PRIVATE_LANGUAGE', verdict='PRIVATE_VERDICT', graded_by='PRIVATE_SOURCE' WHERE student_id='own-0'").run();
    let report;
    await cleanupProbe(unknown.query, { report: value => { report = value; } });
    assert.ok(!JSON.stringify(report).includes('PRIVATE_'));
    assert.deepEqual(report.unexpected[0], { course: null, release: 'other', question: null,
      language: 'other', verdict: 'other', source: 'other', count: 1 });
  } finally { unknown.db.close(); }
});

test('exact beta account/database and CI ref are required', () => {
  const cfg = JSON.parse(fs.readFileSync('wrangler.jsonc', 'utf8').replace(/^[ \t]*\/\/.*$/gm, ''));
  const env = { GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/beta' };
  assertBetaConfig(cfg, env);
  assert.throws(() => assertBetaConfig(cfg, { ...env, GITHUB_REF: 'refs/heads/main' }));
  assert.throws(() => assertBetaConfig(cfg, { CLOUDFLARE_ACCOUNT_ID: 'fixture-other-account' }));
  for (const field of ['account_id', 'database_id']) {
    const wrong = structuredClone(cfg);
    if (field === 'account_id') wrong.env.beta.account_id = 'fixture-other-account';
    else wrong.env.beta.d1_databases[0].database_id = cfg.d1_databases[0].database_id;
    assert.throws(() => assertBetaConfig(wrong, env));
  }
});

test('real beta hook keeps --check read-only, runs cleanup after migrations, propagates migration failures and only warns on cleanup failure', () => {
  for (const mode of ['check', 'migration-failure', 'cleanup-failure', 'success']) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cts-probe-hook-fixture-'));
    try {
      fs.mkdirSync(path.join(dir, 'bin')); fs.mkdirSync(path.join(dir, 'tools'));
      fs.copyFileSync('wrangler.jsonc', path.join(dir, 'wrangler.jsonc'));
      fs.writeFileSync(path.join(dir, 'bin/npx'), `#!${process.execPath}\n` +
        "require('node:fs').writeFileSync('migrations.done','fixture');process.exit(Number(process.env.FIXTURE_MIGRATION_EXIT||0));\n", { mode: 0o755 });
      fs.writeFileSync(path.join(dir, 'tools/cleanup-swahili-beta-probe.mjs'),
        "import fs from 'node:fs';if(!fs.existsSync('migrations.done'))process.exit(92);fs.writeFileSync('cleanup.done','fixture');process.exit(Number(process.env.FIXTURE_CLEANUP_EXIT||0));\n");
      const run = spawnSync(process.execPath, [path.resolve('tools/prepare-beta-migrations.mjs'),
        ...(mode === 'check' ? ['--check'] : [])], { cwd: dir, encoding: 'utf8',
        env: { ...process.env, PATH: path.join(dir, 'bin'), CLOUDFLARE_API_TOKEN: '',
          FIXTURE_MIGRATION_EXIT: mode === 'migration-failure' ? '91' : '0',
          FIXTURE_CLEANUP_EXIT: mode === 'cleanup-failure' ? '94' : '0' } });
      assert.equal(run.status, mode === 'migration-failure' ? 91 : 0);
      if (mode === 'cleanup-failure') assert.match(run.stderr, /cleanup did not complete; release continues/);
      assert.equal(fs.existsSync(path.join(dir, 'migrations.done')), mode !== 'check');
      assert.equal(fs.existsSync(path.join(dir, 'cleanup.done')), ['cleanup-failure', 'success'].includes(mode));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
});

test('CLI inspection parses large configs and accepts the documented optional D1 success field', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cts-probe-parser-fixture-'));
  try {
    const cfg = JSON.parse(fs.readFileSync('wrangler.jsonc', 'utf8').replace(/^[ \t]*\/\/.*$/gm, ''));
    fs.writeFileSync(path.join(dir, 'wrangler.jsonc'), ' \n'.repeat(100000) + JSON.stringify(cfg));
    const bin = path.join(dir, 'node_modules/wrangler/bin'); fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, 'wrangler.js'),
      "const sql=process.argv[process.argv.indexOf('--command')+1];const tables=" +
      JSON.stringify(['students', 'attempts', 'answer_grades', 'calibration', 'grade_queue', 'appeals', ...related]) +
      ";let results;if(sql.includes('sqlite_master'))results=tables.map(name=>({name}));else if(sql.startsWith('SELECT qid'))results=[];else if(sql.includes('COUNT(*) AS n'))results=[{n:0}];else process.exit(97);const row={results};if(process.env.FIXTURE_SUCCESS!=='omit')row.success=process.env.FIXTURE_SUCCESS==='invalid'?'true':process.env.FIXTURE_SUCCESS!=='false';console.log(JSON.stringify([row]));");
    for (const [file, mode, success, expected] of [
      ['tools/cleanup-swahili-beta-probe.mjs', '--inspect', 'true', 0],
      ['tools/cleanup-swahili-beta-probe.mjs', '--inspect', 'omit', 0],
      ['tools/cleanup-swahili-beta-probe.mjs', '--inspect', 'false', 1],
      ['tools/cleanup-swahili-beta-probe.mjs', '--inspect', 'invalid', 1],
      ['tools/prepare-beta-migrations.mjs', '--check', 'true', 0],
    ]) {
      const run = spawnSync(process.execPath, [path.resolve(file), mode], { cwd: dir, encoding: 'utf8', timeout: 5000,
        env: { ...process.env, PATH: bin, GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/beta',
          CLOUDFLARE_ACCOUNT_ID: cfg.account_id, CLOUDFLARE_API_TOKEN: 'fixture-only-not-a-secret', FIXTURE_SUCCESS: success } });
      assert.equal(run.status, expected, `${file}: documented success=${success}`);
      if (expected !== 0) assert.match(run.stderr, /response-shape/);
      assert.equal(run.signal, null);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('actual CLI identifies safe failure stages while withholding all child output', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cts-probe-diagnostics-fixture-'));
  try {
    const cfg = JSON.parse(fs.readFileSync('wrangler.jsonc', 'utf8').replace(/^[ \t]*\/\/.*$/gm, ''));
    fs.writeFileSync(path.join(dir, 'wrangler.jsonc'), JSON.stringify(cfg));
    const bin = path.join(dir, 'node_modules/wrangler/bin'); fs.mkdirSync(bin, { recursive: true });
    for (const [kind, source] of [
      ['command', "console.error('PRIVATE_CHILD_DIAGNOSTIC');process.exit(7)"],
      ['json', "console.log('PRIVATE_CHILD_DIAGNOSTIC')"],
      ['response-shape', "console.log(JSON.stringify({private:'PRIVATE_CHILD_DIAGNOSTIC'}))"],
      ['guard', "console.log(JSON.stringify([{success:true,results:[]}]))"],
    ]) {
      fs.writeFileSync(path.join(bin, 'wrangler.js'), source);
      const run = spawnSync(process.execPath, [path.resolve('tools/cleanup-swahili-beta-probe.mjs'), '--inspect'], {
        cwd: dir, encoding: 'utf8', timeout: 5000,
        env: { ...process.env, GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/beta',
          CLOUDFLARE_ACCOUNT_ID: cfg.account_id, CLOUDFLARE_API_TOKEN: 'fixture-only-not-a-secret' },
      });
      assert.equal(run.status, 1);
      assert.match(run.stderr, new RegExp('at schema; ' + kind + ';'));
      assert.equal((run.stdout + run.stderr).includes('PRIVATE_CHILD_DIAGNOSTIC'), false);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('CLI apply accepts metadata-only DELETE responses but rejects absent SELECT rows and explicit failures', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cts-probe-delete-response-fixture-'));
  try {
    const cfg = JSON.parse(fs.readFileSync('wrangler.jsonc', 'utf8').replace(/^[ \t]*\/\/.*$/gm, ''));
    fs.writeFileSync(path.join(dir, 'wrangler.jsonc'), JSON.stringify(cfg));
    const bin = path.join(dir, 'node_modules/wrangler/bin'); fs.mkdirSync(bin, { recursive: true });
    const source = `const fs=require('node:fs');const sql=process.argv[process.argv.indexOf('--command')+1];
const tables=${JSON.stringify(['students', 'attempts', 'answer_grades', 'calibration', 'grade_queue', 'appeals', ...related])};
const mode=process.env.FIXTURE_RESPONSE;let row;
if(sql.startsWith('DELETE')){
 row={meta:{changes:1}};
 if(mode==='false')row.success=false;
 if(mode==='null')row.results=null;
 if(mode==='rows')row.results=[];
 if(mode==='entry-null')row=null;
 if(mode==='entry-array')row=[];
 if(sql.startsWith('DELETE FROM students')&&['omit','rows'].includes(mode))fs.writeFileSync('parent-deleted','fixture');
}else if(mode==='select-missing'){row={meta:{changes:0}};}
else if(sql.includes('sqlite_master'))row={results:tables.map(name=>({name}))};
else if(sql.startsWith('SELECT qid'))row={results:[]};
else {let n=sql.startsWith("SELECT COUNT(*) AS n FROM students WHERE substr(name,")&&!fs.existsSync('parent-deleted')?1:0;row={results:[{n}]};}
console.log(JSON.stringify([row]));`;
    fs.writeFileSync(path.join(bin, 'wrangler.js'), source);
    for (const mode of ['omit', 'rows', 'false', 'null', 'entry-null', 'entry-array', 'select-missing']) {
      fs.rmSync(path.join(dir, 'parent-deleted'), { force: true });
      const run = spawnSync(process.execPath, [path.resolve('tools/cleanup-swahili-beta-probe.mjs'), '--apply'], {
        cwd: dir, encoding: 'utf8', timeout: 5000,
        env: { ...process.env, GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/beta',
          CLOUDFLARE_ACCOUNT_ID: cfg.account_id, CLOUDFLARE_API_TOKEN: 'fixture-only-not-a-secret', FIXTURE_RESPONSE: mode },
      });
      const valid = ['omit', 'rows'].includes(mode);
      assert.equal(run.status, valid ? 0 : 1, `DELETE response ${mode}`);
      assert.equal(fs.existsSync(path.join(dir, 'parent-deleted')), valid);
      if (!valid) assert.match(run.stderr, /response-shape/);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('cleanup operates against the actual complete migration schema and preserves a control', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    for (const file of fs.readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      db.exec(fs.readFileSync(path.join('migrations', file), 'utf8'));
    const created = '2026-12-02T21:53:00.000Z';
    for (let i = 0; i < 7; i++) {
      const id = 'schema-fixture-' + i;
      db.prepare('INSERT INTO students(id,name,track,created_at,updated_at) VALUES(?,?,?,?,?)')
        .run(id, i < 6 ? fakeName(i) : 'Fixture control', 'mdiv', created, created);
      db.prepare('INSERT INTO attempts(id,student_id,scope,track,lang,started_at) VALUES(?,?,?,?,?,?)')
        .run('attempt-' + i, id, 'rd:elecpctworeadings@sw-pc-20261201', 'mdiv', 'sw', created);
      db.prepare('INSERT INTO answer_grades(attempt_id,student_id,qid,kind,lang,answer_text,verdict,graded_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
        .run('attempt-' + i, id, 'rd:elecpctworeadings@sw-pc-20261201/fill/0', 'fill', 'sw', 'PRIVATE_FIXTURE_ANSWER', 'right', 'exact', created);
      db.prepare('INSERT INTO unit_progress(student_id,course,unit,completed_at) VALUES(?,?,?,?)')
        .run(id, 'fixture-course', 1, created);
    }
    const query = async sql => {
      const statement = db.prepare(sql);
      if (/^\s*SELECT/.test(sql)) return statement.all();
      statement.run(); return [];
    };
    assert.deepEqual(await cleanupProbe(query, { apply: true }),
      { matched: 6, applied: true, remaining: 0, attempts: 0, grades: 0 });
    for (const table of ['students', 'attempts', 'answer_grades', 'unit_progress'])
      assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 1);
    assert.equal((await cleanupProbe(query, { apply: true })).matched, 0);
  } finally { db.close(); }
});
