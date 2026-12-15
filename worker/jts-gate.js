/* The JTS Transfer Associate is open only where JTS_TRACK is "open" (the test
   site and the local test server), until the JTS agreement is signed
   (Dr. Cook, 8 Dec 2026). Production has no such var, so nobody can register
   on the track or change to it there (worker/api.js). The browser hides the
   choice by the same rule (public/assets/js/cts-jts-gate.js). */
export const jtsOpen = (env) => String((env && env.JTS_TRACK) || '') === 'open';

/* The MINTS Bachelor Transfer (proposed, 15 Dec 2026) follows the same rule
   until the CTS-MINTS agreement (MOU) is signed: open only where MINTS_TRACK
   is "open" (the test site and the local test server). Production has no such
   var. The browser hides it by the same script (public/assets/js/cts-jts-gate.js,
   blocks marked data-mints). */
export const mintsOpen = (env) => String((env && env.MINTS_TRACK) || '') === 'open';

/* The tracks of their own (partner-transfer tracks): their completions are
   written only for a course the record does not hold and never changed, and
   they count toward their own award only. */
export const PARTNER_TRACKS = ['jts', 'mints'];
export const partnerOpen = (track, env) => track === 'jts' ? jtsOpen(env) : track === 'mints' ? mintsOpen(env) : true;
