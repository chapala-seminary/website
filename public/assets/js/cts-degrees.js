/* The seminary's degree rules, in the browser -- the same rules the Worker
 * applies when it issues a diploma (worker/awards.js). The four diploma pages
 * read their progress from here, so the page a student sees and the award the
 * server will sign cannot disagree. tools/verify-degrees.mjs holds the two
 * copies of the course lists equal and tests the boundaries.
 *
 * A course counts toward a degree only at the level it was completed on
 * (Dr. Cook's review, 29 Sept 2026: "Certificate completion must not be
 * automatically counted as Associate or master's completion"):
 *
 *   level    completed on                      counts toward
 *   cert     the Certificate track             Certificate of Ministry
 *   assoc    the Associate goal (MC + fill-ins) Certificate, Associate
 *   thm/mdiv a master's track (+ short answer) all four
 *   jts      the JTS Transfer Associate (master's  the JTS Transfer Associate only
 *            standard)
 *   mints    the MINTS Bachelor Transfer        the MINTS Bachelor Transfer only
 *            (proposed, 15 Dec 2026; master's standard)
 *
 * The browser keeps the level in lists beside cts_done_codes:
 * cts_assoc_done_codes (since 29 Sept), cts_thm_done_codes, cts_mdiv_done_codes,
 * cts_jts_done_codes (2 Dec 2026), cts_mints_done_codes (15 Dec 2026).
 * Courses are counted by code, never by name: the names have varied ("Romans |",
 * "Preaching (WiseSpeak)"), the codes have not.
 */
(function () {
  "use strict";
  if (window.CTSDegrees) return;

  var FOUNDATION = ["CTSOTS", "CTSNT", "CTSST", "CTSEVANGELISM", "CTSPM", "CTSCH", "WISESPEAK"];
  var MDIV_CORE = FOUNDATION.concat([
    "CTSHERMENEUTICS", "CTSLA", "CTSGENESIS", "CTSPSALMS", "CTSMATT", "CTSROMANS", "CTSACTS",
    "CTSAPOL", "COUNSELING", "CTSAL", "CTSWORSHIP", "CTSCE", "CTSMISSIONS"
  ]);
  /* The JTS Transfer Associate (Dr. Cook, 2 Dec 2026): the same lists as
     worker/awards.js JTS_REQUIRED / JTS_ELECTIVE_POOL / JTS_ELECTIVES. Twenty-three
     fixed courses (9 Dec 2026): no elective pool, JTS_ELECTIVES is 0. */
  var JTS_REQUIRED = ["CTSOTS", "CTSNT", "CTSST", "CTSHERMENEUTICS", "CTSCH", "CTSAL", "CTSCS", "CTSAPOL", "WISESPEAK", "CTSCE", "CTSMISSIONS", "CTSEVANGELISM", "CTSWORSHIP", "CTSPM", "COUNSELING", "ETHICS", "CTSBIBLE", "CTSROMANS", "CTSJOHN", "CTSHS", "CTSST2", "CTSLA", "CTSGENESIS"];
  var JTS_ELECTIVE_POOL = [];
  var JTS_ELECTIVES = 0;
  /* The MINTS Bachelor Transfer (proposed, 15 Dec 2026): the same list as
     worker/awards.js MINTS_REQUIRED (Part 1 of Appendix A of the draft MINTS
     agreement). The pages count from its length, so the list can grow (20 to
     30 courses) with no other change. MINTS_MASTERS_COURSES is Part 2: shown
     on the MINTS page only, not a track. */
  var MINTS_REQUIRED = ["CTSOTS", "CTSNT", "CTSGENESIS", "CTSPSALMS", "CTSJOHN", "CTSROMANS", "CTSHERMENEUTICS", "CTSST", "CTSST2", "CTSELECREF2", "CTSELECREF3", "CTSAPOL", "CTSCH", "CTSELECREF1", "CTSPM", "WISESPEAK", "CTSEVANGELISM", "CTSMISSIONS", "CTSWORSHIP", "CTSELECREF4"];
  var MINTS_MASTERS_COURSES = ["CTSMATT", "CTSACTS", "CTSGALATIANS", "ETHICS", "CTSELECREF5", "CTSAL", "COUNSELING"];
  var DEGREES = {
    certificate: { courses: 12, core: FOUNDATION, levels: ["cert", "assoc", "thm", "mdiv"] },
    associate:   { courses: 25, core: FOUNDATION, levels: ["assoc", "thm", "mdiv"] },
    thm:         { courses: 15, core: FOUNDATION, levels: ["thm", "mdiv"] },
    mdiv:        { courses: 30, core: MDIV_CORE,  levels: ["thm", "mdiv"] },
    jts:         { courses: JTS_REQUIRED.length + JTS_ELECTIVES, core: JTS_REQUIRED, pool: JTS_ELECTIVE_POOL, poolNeeded: JTS_ELECTIVES, levels: ["jts"] },
    mints:       { courses: MINTS_REQUIRED.length, core: MINTS_REQUIRED, pool: [], poolNeeded: 0, levels: ["mints"] }
  };

  var mem = {};
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return k in mem ? mem[k] : null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { mem[k] = String(v); } }
  function list(k) {
    try { var a = JSON.parse(get(k) || "[]"); return Array.isArray(a) ? a.map(function (c) { return String(c).toUpperCase(); }) : []; }
    catch (e) { return []; }
  }
  function goalIsAssoc() {
    var s = {};
    try { s = JSON.parse(get("cts_student") || "null") || {}; } catch (e) {}
    var t = String(get("cts_track") || s.track || "").toLowerCase();
    return t === "ad" || t === "associate" || t === "assoc" ||
           String(get("cts_goal") || s.goal || "").toLowerCase() === "assoc";
  }

  /* Once, the first time this runs in a browser: a student already on the
   * Associate path keeps every course finished before levels were recorded.
   * Until 26 Sept 2026 the Associate was earned at Certificate rigor, so those
   * completions met the Associate's requirements as they then stood. A student
   * who was not on the Associate path gets an empty list -- switching to it
   * later does not carry earlier Certificate work up with it. */
  function grandfather() {
    if (get("cts_assoc_done_codes") !== null) return;
    set("cts_assoc_done_codes", JSON.stringify(goalIsAssoc() ? list("cts_done_codes") : []));
  }
  grandfather();

  /* The highest level each finished course was completed at. A code in any of
     the lists is a completion (the old certificate pages sometimes wrote the
     master's list and not the general one); the later list wins, since the
     lists run from lowest level to highest. */
  /* One code per course, as the Worker counts (worker/awards.js canonicalCode).
     Old certificate pages stored the certificate file's name beside the code
     (CTSOTSCERTIFICATE beside CTSOTS), so a student's page counted 14 courses
     where the seminary's record had 8 (29 Oct 2026). A ...MDIVCERTIFICATE or
     ...THMCERTIFICATE name also says the level it was earned on. */
  var ALIASES = { CTSCOUNSELING: "COUNSELING", CTSNARRATIVEPREACHING: "STORYTEL", CTSPREACHING: "WISESPEAK", ETHICS_: "ETHICS" };
  var RANK = { cert: 0, assoc: 1, thm: 2, mdiv: 3 };
  /* The JTS list is a track of its own, not a level above or below the
     others: levels() leaves it out, and jtsCodes() reads it alone. */
  function jtsCodes() {
    var out = {};
    list("cts_jts_done_codes").forEach(function (raw) { var c = canonical(raw); if (c) out[c.code] = true; });
    return out;
  }
  /* The MINTS list, likewise a track of its own. */
  function mintsCodes() {
    var out = {};
    list("cts_mints_done_codes").forEach(function (raw) { var c = canonical(raw); if (c) out[c.code] = true; });
    return out;
  }
  function canonical(raw) {
    var up = String(raw || "").trim().toUpperCase().replace(/\.HTML$/, "");
    var m = /(MDIV|THM|MTH)CERTIFICATE$/.exec(up);
    var named = m ? (m[1] === "MDIV" ? "mdiv" : "thm") : null;
    up = up.replace(/(MDIV|THM|MTH)?CERTIFICATE$/, "");
    if (ALIASES[up]) up = ALIASES[up];
    var known = window.CTS_COURSE_NAMES;
    if (!up || (known && !known[up])) return null;
    return { code: up, level: named };
  }
  function levels() {
    var out = {};
    /* A JTS completion is in the gating list too, but it is not Certificate
       work: on the record it is level jts, which counts toward the JTS award
       only. It counts here only if a ranked list also holds it. */
    var jts = jtsCodes(), mints = mintsCodes();
    [["cts_done_codes", "cert"], ["cts_assoc_done_codes", "assoc"],
     ["cts_thm_done_codes", "thm"], ["cts_mdiv_done_codes", "mdiv"]].forEach(function (p) {
      list(p[0]).forEach(function (raw) {
        var c = canonical(raw);
        if (!c) return;
        if (p[1] === "cert" && (jts[c.code] || mints[c.code]) && !c.level) return;
        var lv = c.level && RANK[c.level] > RANK[p[1]] ? c.level : p[1];
        if (!(c.code in out) || RANK[lv] >= RANK[out[c.code]]) out[c.code] = lv;
      });
    });
    return out;
  }

  // A cache for offline display, bound to the recovered student code. The
  // Worker independently checks its private approval record before issuance.
  function studyPlan() {
    try {
      var cached = JSON.parse(get("cts_thm_study_plan") || "null");
      return cached && cached.studentId === get("cts_student_code") && cached.plan ? cached.plan.substitutions : null;
    } catch (e) { return null; }
  }

  /* A degree page counts from this browser's lists as it opens, and the
     student's record arrives a moment later (cts-sync.js). On a phone or
     browser the student has not used before, the page said "0 / 30, not yet
     eligible" to a student who had finished (M.Div. walk-through, 10 Nov
     2026). When the record changes what a page has shown, it opens again
     once, with the record's numbers. Once per new state, so it cannot loop. */
  var shown = {};
  function sig(count, missing) { return count + "/" + missing; }
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("cts-sync-applied", function (e) {
    // Only the student's record, not the seminary's settings, which arrive for
    // every visitor (the reload then cut across the page's own; beta, 10 Nov).
    if (!(e && e.detail && e.detail.record)) return;
    var changed = Object.keys(shown).filter(function (d) {
      var before = shown[d], now = status(d);
      return now && sig(now.count, now.missing.length) !== before;
    });
    if (!changed.length) return;
    var key = "cts_degree_refreshed:" + location.pathname;
    var mark = changed.map(function (d) { return d + "=" + shown[d]; }).join(",");
    try { if (sessionStorage.getItem(key) === mark) return; sessionStorage.setItem(key, mark); } catch (e) { return; }
    location.reload();
  });

  /* Where a student stands on one degree: the courses that count, the
     required ones still missing, and whether it is earned. */
  function status(degree) {
    var d = DEGREES[degree];
    if (!d) return null;
    if (degree === "jts") return jtsStatus(d);
    if (degree === "mints") return mintsStatus(d);
    var lv = levels(), have = {}, count = 0;
    Object.keys(lv).forEach(function (c) { if (d.levels.indexOf(lv[c]) !== -1) { have[c] = true; count++; } });
    var plan = degree === "thm" ? studyPlan() : null;
    var core = d.core.map(function (c) { return plan && plan[c] || c; });
    var missing = core.filter(function (c) { return !have[c]; });
    shown[degree] = sig(count, missing.length);
    return {
      degree: degree, count: count, required: d.courses, have: have,
      core: core, coreDone: core.length - missing.length, missing: missing,
      earned: count >= d.courses && missing.length === 0
    };
  }

  /* The JTS award: every required course and poolNeeded distinct pool
     courses, all recorded in cts_jts_done_codes (worker/awards.js
     jtsShortfall). count is the required courses done plus the electives
     that count, at most poolNeeded. An empty pool is never earned. */
  function jtsStatus(d) {
    var have = jtsCodes();
    var missing = d.core.filter(function (c) { return !have[c]; });
    var pool = d.pool.filter(function (c) { return d.core.indexOf(c) === -1; });
    var electives = pool.filter(function (c) { return have[c]; }).length;
    var count = d.core.length - missing.length + Math.min(electives, d.poolNeeded);
    shown.jts = sig(count, missing.length);
    return {
      degree: "jts", count: count, required: d.courses, have: have,
      core: d.core, coreDone: d.core.length - missing.length, missing: missing,
      pool: pool, poolSet: pool.length > 0 || !d.poolNeeded, electives: electives, electivesNeeded: d.poolNeeded,
      earned: missing.length === 0 && (!d.poolNeeded || (pool.length > 0 && electives >= d.poolNeeded))
    };
  }

  /* The MINTS award: every listed course, recorded in cts_mints_done_codes. */
  function mintsStatus(d) {
    var have = mintsCodes();
    var missing = d.core.filter(function (c) { return !have[c]; });
    var count = d.core.length - missing.length;
    shown.mints = sig(count, missing.length);
    return {
      degree: "mints", count: count, required: d.courses, have: have,
      core: d.core, coreDone: count, missing: missing,
      pool: [], poolSet: true, electives: 0, electivesNeeded: 0,
      earned: missing.length === 0
    };
  }

  window.CTSDegrees = {
    FOUNDATION: FOUNDATION, MDIV_CORE: MDIV_CORE, DEGREES: DEGREES,
    JTS_REQUIRED: JTS_REQUIRED, JTS_ELECTIVE_POOL: JTS_ELECTIVE_POOL, JTS_ELECTIVES: JTS_ELECTIVES, jtsCodes: jtsCodes,
    MINTS_REQUIRED: MINTS_REQUIRED, MINTS_MASTERS_COURSES: MINTS_MASTERS_COURSES, mintsCodes: mintsCodes,
    studyPlan: studyPlan, grandfather: grandfather, levels: levels, status: status, goalIsAssoc: goalIsAssoc
  };
})();
