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
export const jtsPageRedirect = (path) => {
  const m = JTS_PAGE.exec(path);
  return m ? `${m[1]}/index.html` : null;
};
export function withoutJts(res) {
  if (!res.body || !/^text\/html/i.test(res.headers.get('content-type') || '')) return res;
  const drop = { element(el) { el.remove(); } };
  return JTS_SELECTORS.reduce((rw, sel) => rw.on(sel, drop), new HTMLRewriter()).transform(res);
}
