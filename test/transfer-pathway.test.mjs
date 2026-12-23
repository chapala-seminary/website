import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTransferPlan, transferProgress } from '../worker/transfer-pathway.mjs';

const row = { id: 'r1', partnerCourse: 'Example course', ctsCodes: ['COURSE_A', 'COURSE_B'], credits: null, requiredEvidence: ['assessment-review'] };
const draft = { status: 'draft', version: 'v1', targetCourses: 2, courses: [row] };
const approved = { ...draft, status: 'approved', targetCourses: 1, courses: [{ ...row, credits: 3 }] };
const evidence = { requirementId: 'r1', planVersion: 'v1', verified: true, ctsCodes: ['COURSE_A', 'COURSE_B'], evidence: ['assessment-review'] };

test('draft remains inactive even with verified evidence', () => {
  const p = transferProgress(draft, [evidence]);
  assert.equal(p.unconfigured, 1);
  assert.equal(p.verified, 1);
  assert.equal(p.readyForInstitutionalReview, false);
});
test('approved configuration cannot be incomplete', () => {
  assert.throws(() => validateTransferPlan({ ...draft, status: 'approved' }));
  assert.throws(() => validateTransferPlan({ ...approved, courses: [{ ...row, credits: null }] }));
  assert.throws(() => validateTransferPlan({ ...approved, courses: [{ ...row, credits: 3, requiredEvidence: [] }] }));
});
test('duplicate requirement IDs and codes are rejected', () => {
  assert.throws(() => validateTransferPlan({ ...draft, courses: [row, row] }));
  assert.throws(() => validateTransferPlan({ ...draft, courses: [{ ...row, ctsCodes: ['COURSE_A', 'COURSE_A'] }] }));
});
test('unverified, old version, partial course and missing assessment do not count', () => {
  for (const candidate of [{ ...evidence, verified: false }, { ...evidence, planVersion: 'old' }, { ...evidence, ctsCodes: ['COURSE_A'] }, { ...evidence, evidence: [] }]) {
    assert.equal(transferProgress(approved, [candidate]).verified, 0);
  }
});
test('only complete verified evidence becomes ready for review; no credit award', () => {
  const p = transferProgress(approved, [evidence, evidence]);
  assert.equal(p.verified, 1);
  assert.equal(p.readyForInstitutionalReview, true);
  assert.equal(Object.hasOwn(p, 'creditsAwarded'), false);
});
