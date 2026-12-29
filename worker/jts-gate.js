/* The JTS Transfer Associate is open only where JTS_TRACK is "open" (the test
   site and the local test server), until the JTS agreement is signed
   (Dr. Cook, 8 Dec 2026). Production has no such var, so nobody can register
   on the track or change to it there (worker/api.js). The browser hides the
   choice by the same rule (public/assets/js/cts-jts-gate.js). */
export const jtsOpen = (env) => String((env && env.JTS_TRACK) || '') === 'open';

/* Hiding the track in the browser was not enough: the words were still in the
   HTML, so search engines and AI crawlers read and indexed them (21 Dec 2026).
   Where the track is closed the server takes them out before a page is sent,
   and the award page answers with the front page instead. Nothing here runs
   where the track is open. test/jts-public-text.test.mjs checks that these
   selectors leave no JTS wording in any built page. */
export const JTS_SELECTORS = ['[data-jts]', 'option[value="jts"]'];
const JTS_PAGE = /^((?:\/[a-z]{2})?)\/CTSJTSCertificate(?:\.html)?$/i;
/* The pages of the course only JTS students take, "Systematic Theology II: Contextual"
   (CTSST2C, Dr. Cook, 23 Dec 2026): its overview, units, certificate, paper,
   readings and tests, and its textbook (CTSTextbookTheologyInContext). The
   capital after the code matters: CTSST2Certificate.html belongs to
   Systematic Theology II, which is public and stays so. */
const JTS_COURSE_PAGE = /^((?:\/[a-z]{2})?)\/(?:CTSST2C[A-Z_]\w*|CTSTextbookTheologyInContext\w*)(?:\.html)?$/;
/* Read decoded and without doubled slashes, as the assets service finds a file. */
const plain = (path) => { try { return decodeURIComponent(path).replace(/\/{2,}/g, '/'); } catch { return path; } };
export const isJtsCoursePage = (path) => JTS_COURSE_PAGE.test(plain(path));
export const jtsPageRedirect = (path) => {
  const p = plain(path), m = JTS_PAGE.exec(p) || JTS_COURSE_PAGE.exec(p);
  return m ? `${m[1]}/index.html` : null;
};
export function withoutJts(res) {
  if (!res.body || !/^text\/html/i.test(res.headers.get('content-type') || '')) return res;
  const drop = { element(el) { el.remove(); } };
  return JTS_SELECTORS.reduce((rw, sel) => rw.on(sel, drop), new HTMLRewriter()).transform(res);
}
