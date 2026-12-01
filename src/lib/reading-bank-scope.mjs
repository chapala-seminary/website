// Reading versions keep course/result identities while isolating grading history.
export const READING_REVISION = /^[a-z0-9][a-z0-9-]{0,63}$/;
export function readingBankScope(slug, revision) {
  if (typeof slug !== 'string' || !/^[a-z0-9]{2,60}$/.test(slug)) throw new Error('Invalid reading bank slug');
  if (revision !== undefined && (typeof revision !== 'string' || !READING_REVISION.test(revision))) throw new Error('Invalid reading bank revision');
  return `rd:${slug}${revision === undefined ? '' : '@' + revision}`;
}
export function canonicalReadingScope(scope) {
  const m = /^rd:([a-z0-9]{2,60})(?:@([a-z0-9][a-z0-9-]{0,63}))?$/.exec(scope);
  return m ? `rd:${m[1]}` : scope;
}
export const versionedReadingQid = qid => /^rd:[a-z0-9]{2,60}@[a-z0-9][a-z0-9-]{0,63}\/(?:fill|meta)\/\d+$/.test(qid);
