/**
 * Experimental institutional articulation pathway, not wired to production.
 * Completion evidence is supplied by a future trusted server-side adapter.
 * This module never awards credits or modifies CTS enrollment or records.
 */
export function validateTransferPlan(plan) {
  if (!plan || typeof plan !== 'object') throw new TypeError('Plan required');
  if (!['draft', 'approved'].includes(plan.status)) throw new TypeError('Invalid status');
  if (!Number.isSafeInteger(plan.targetCourses) || plan.targetCourses < 1) throw new TypeError('Invalid target');
  if (!Array.isArray(plan.courses) || plan.courses.length > plan.targetCourses) throw new TypeError('Invalid course list');
  if (typeof plan.version !== 'string' || !plan.version.trim()) throw new TypeError('Version required');
  const ids = new Set();
  for (const row of plan.courses) {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || ids.has(row.id)) throw new TypeError('Missing or duplicate requirement ID');
    ids.add(row.id);
    if (typeof row.partnerCourse !== 'string' || !row.partnerCourse.trim()) throw new TypeError('Partner course required');
    if (!Array.isArray(row.ctsCodes) || row.ctsCodes.length === 0 || row.ctsCodes.some(c => typeof c !== 'string' || !/^[A-Z0-9_]+$/.test(c)) || new Set(row.ctsCodes).size !== row.ctsCodes.length) throw new TypeError('Invalid CTS mapping');
    if (row.credits !== null && (!Number.isFinite(row.credits) || row.credits < 0)) throw new TypeError('Invalid credit value');
    if (!Array.isArray(row.requiredEvidence) || row.requiredEvidence.some(v => typeof v !== 'string' || !v.trim()) || new Set(row.requiredEvidence).size !== row.requiredEvidence.length) throw new TypeError('Invalid evidence rules');
  }
  if (plan.status === 'approved' && (plan.courses.length !== plan.targetCourses || plan.courses.some(r => r.credits === null || r.requiredEvidence.length === 0))) throw new TypeError('Approved plan must be complete');
  return plan;
}

/** Only verified, plan-version-specific evidence counts. No automatic conversion
 * of certificate or graduate work into partner credit. The calling adapter must
 * independently authenticate the learner and verify the evidence.
 */
export function transferProgress(plan, evidence = []) {
  validateTransferPlan(plan);
  const rows = plan.courses.map(row => {
    const match = evidence.find(e => e && e.requirementId === row.id && e.planVersion === plan.version && e.verified === true && Array.isArray(e.ctsCodes) && row.ctsCodes.every(c => e.ctsCodes.includes(c)) && Array.isArray(e.evidence) && row.requiredEvidence.length > 0 && row.requiredEvidence.every(v => e.evidence.includes(v)));
    return { id: row.id, status: match ? 'verified' : 'pending' };
  });
  const verified = rows.filter(r => r.status === 'verified').length;
  return {
    planVersion: plan.version,
    status: plan.status,
    targetCourses: plan.targetCourses,
    configured: rows.length,
    verified,
    unconfigured: plan.targetCourses - rows.length,
    readyForInstitutionalReview: plan.status === 'approved' && verified === plan.targetCourses,
    rows,
  };
}
