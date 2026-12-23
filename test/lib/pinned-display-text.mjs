// The one part of a pinned reading page that may change without a new key
// revision: its display text in a language the frozen copy did not have.
//
// `title` and `room` are the test's name and the sentence naming its reading
// room. They are in no question, no private bank and no grading row
// (tools/grading-keys-lib.mjs), so naming them in one more language cannot
// touch an answer, a score or a sitting. A new revision would: it opens a new
// sitting for every student (docs/reading-bank-revisions.md).
//
// Returns the page without those added languages (and their provenance stamps),
// for an exact comparison with the frozen copy. Wording the frozen copy already
// has is left in place, so changing it still fails; so does everything else.
export function withoutAddedDisplayText(page, frozen) {
  const out = structuredClone(page);
  for (const field of ['title', 'room']) {
    const had = frozen[field] || {};
    for (const lang of Object.keys(out[field] || {})) if (!Object.hasOwn(had, lang)) delete out[field][lang];
    const stamps = out.tr?.[field];
    if (!stamps) continue;
    for (const lang of Object.keys(stamps)) if (!Object.hasOwn(had, lang)) delete stamps[lang];
    if (!Object.keys(stamps).length) delete out.tr[field];
  }
  if (out.tr && !Object.keys(out.tr).length) delete out.tr;
  return out;
}
