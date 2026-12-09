/* The JTS Transfer Associate is open only where JTS_TRACK is "open" (the test
   site and the local test server), until the JTS agreement is signed
   (Dr. Cook, 8 Dec 2026). Production has no such var, so nobody can register
   on the track or change to it there (worker/api.js). The browser hides the
   choice by the same rule (public/assets/js/cts-jts-gate.js). */
export const jtsOpen = (env) => String((env && env.JTS_TRACK) || '') === 'open';
