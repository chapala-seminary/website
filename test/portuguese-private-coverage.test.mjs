import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {privateFieldCounts} from '../tools/portuguese-private-coverage.mjs';
test('private audit reports counts only, including absent nested rubric translations', () => {
  const result = privateFieldCounts({sa: [{model: {en: 'SECRET MODEL', pt: 'PRIVATE TRANSLATION'}, rubric: [{text: {en: 'SECRET RUBRIC'}}]}], mc: [{answer: 2, why: {en: 'SECRET EXPLANATION', pt: ' '}}]});
  assert.deepEqual(result.model, {total: 1, portuguesePresent: 1, portugueseMissing: 0});
  assert.deepEqual(result.rubric, {total: 1, portuguesePresent: 0, portugueseMissing: 1});
  assert.deepEqual(result.why, {total: 1, portuguesePresent: 0, portugueseMissing: 1});
  assert.doesNotMatch(JSON.stringify(result), /SECRET|PRIVATE|TRANSLATION/);
});

test('malformed private JSON never appears in CLI diagnostics', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cts-private-coverage-'));
  try {
    for (const collection of ['units', 'textbooks', 'readings', 'finals'])
      fs.mkdirSync(path.join(root, collection));
    const canary = 'PRIVATE_ASSESSMENT_CANARY';
    fs.writeFileSync(path.join(root, 'units', 'fixture.json'), `{"answer":"${canary}","broken":}`);
    const result = spawnSync(process.execPath, ['tools/portuguese-private-coverage.mjs'], {
      encoding: 'utf8', env: {...process.env, ASSESSMENT_KEYS: root},
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /file contents withheld/);
    assert.ok(!result.stderr.includes(canary));
    assert.equal(result.stdout, '');
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
});
