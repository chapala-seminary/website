/* ============================================================================
   Chapala Theological Seminary — unified exam engine
   ----------------------------------------------------------------------------
   One engine for every course. Reads a single per-unit object, window.CTS_UNIT,
   defined by data/<slug>/unitN.js, which is loaded immediately before this file.

   ASSESSMENT POLICY (seminary-wide, decided 2026-09-18, corrected 2026-09-24
   after Wayne's review of the beta restored two behaviours of the original
   per-course engines)
     Pass mark      90% of the multiple-choice questions, as a ratio, so a unit
                    may carry any number of questions.
     Fill in the    Ten sentences a unit, each with one gap. Required on the
     blank          Associate, Th.M. and M.Div. tracks: 9 of 10 (Wayne's rule,
                    25 Sept 2026). An answer is right when, after normalise()
                    below, it is exactly the expected word or phrase, or one of
                    the listed alternatives, in the reader or source language; a leading
                    article ("the", "a", "la", "un"...) makes no difference. Like
                    multiple choice, each is marked the moment the student
                    presses Check (or Enter), with the right answer shown, and
                    stays answered for that attempt (Wayne, 26 Sept 2026). On
                    the Certificate of Ministry they are for the student's own
                    review and do not count.
                    A unit with no fill-ins is graded without them (every unit
                    has ten since 26 Sept 2026; the rule stays for new units).
     Short answer   Required on the Th.M. and M.Div. tracks: 8 of 10 must
                    meet the standard (Dr. Cook, 21 Dec 2026; it was 90%).
                    Live pages take the number from the server's reply;
                    offline pages credit each answer by keyword coverage. On the Certificate of Ministry and
                    the Associate of Divinity the short-answer prompts are for
                    the student's own reflection and do not count; the model
                    answers are shown on submit. (Associate was briefly
                    required to pass them, 24-25 Sept 2026.)
     MC feedback    Every multiple-choice question scores the moment it is
                    clicked, on every track: the chosen option is marked right
                    or wrong and the correct letter is shown. A question, once
                    answered, stays answered for that attempt.
     Lockout        Master's tracks wait 15 minutes after a failed attempt;
                    certificate tracks wait 2 minutes. The next click after the
                    lock has expired starts a fresh attempt. A page opened
                    during the wait says so and counts it down; it does not
                    look like an open exam that ignores clicks.
     Cannot pass   Once enough answers are wrong that the attempt cannot pass,
                    the page says so and points to Submit, which records the
                    attempt and starts the wait. Answered questions cannot be
                    changed, so without this a student who saw three wrong
                    and did not submit had no way forward (Wayne, 5 Oct 2026).
                    Reset on such an attempt is the same as Submit: it does
                    not skip the wait.
     Persistence    A passed multiple-choice section stays passed. A student who
                    passes MC but fails the fill-ins or short answer retries
                    only the written part (fill-ins and short answer together).
                    The unit counts as passed -- cts_<course>_progress -- only
                    when every part that counts on the student's track passes.

   STORAGE
   Keys are unchanged from the per-course engines, so existing students keep
   their progress:
     cts_student, cts_track, cts_done_codes   (site-wide, shared with other JS)
     cts_<course>_progress                    { unit1: true, ... }
     cts_<course>_u<N>_state                  saved answers, mid-exam
                                              (mcAnswers, saAnswers, fillAnswers,
                                              fillChecked)
     cts_<course>_u<N>_mc_passed
     cts_<course>_u<N>_sa_lock                epoch ms. Despite the name: the
                                              lock on the written part after MC
                                              has passed -- fill-ins, short
                                              answer, or both. Not renamed, so
                                              a lock set before stays in force.
     cts_<course>_u<N>_full_lock              epoch ms
   ========================================================================== */
(function () {
  "use strict";

  var U = window.CTS_UNIT;
  if (!U) { console.error("[cts] no CTS_UNIT for this page"); return; }

  /* TWO MODES (docs/ai-grading.md section 1), told apart by the page itself.
     A page built in live mode says grading: "live" and carries no answer keys:
     every click and answer goes to the server through cts-grading.js, and the
     LIVE branches below are the only grading there is. A shadow-mode page says
     nothing, and everything below that is not marked LIVE is the engine as it
     was: the browser grades, and each submitted attempt is also announced to
     cts-shadow.js. The old grading code is kept whole, for that mode. */
  var LIVE = U.grading === "live";
  var G = window.CTSGrading || null;

  // ---- policy ------------------------------------------------------------
  var PASS_RATIO      = 0.90;   // of multiple-choice questions, and of fill-ins where they count
  var SA_PASS_TENTHS  = 8;      // short answers: 8 of 10 (Dr. Cook, 21 Dec 2026)
  var SA_HIT_MIN      = 3;      // keyword matches needed to credit one answer
  var LOCK_MASTERS_MIN = 15;
  var LOCK_CERT_MIN    = 2;

  // ---- storage, tolerant of blocked localStorage (some Android webviews) --
  var mem = {};
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return k in mem ? mem[k] : null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { mem[k] = String(v); } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { delete mem[k]; } }
  function jget(k, d) { try { return JSON.parse(lsGet(k)) || d; } catch (e) { return d; } }

  var KEY = {
    progress: "cts_" + U.course + "_progress",
    state:    "cts_" + U.course + "_u" + U.unit + "_state",
    mcPassed: "cts_" + U.course + "_u" + U.unit + "_mc_passed",
    saLock:   "cts_" + U.course + "_u" + U.unit + "_sa_lock",
    fullLock: "cts_" + U.course + "_u" + U.unit + "_full_lock",
    // LIVE: the attempt submitted and still waiting to be graded (new key; the others are the contract)
    pending:  "cts_" + U.course + "_u" + U.unit + "_pending",
    // LIVE: the written answers the last try did not accept, { box: text }
    notMet:   "cts_" + U.course + "_u" + U.unit + "_notmet"
  };

  // ---- student and track -------------------------------------------------
  function student() {
    var s = jget("cts_student", null);
    return s && typeof s === "object" && !Array.isArray(s) ? s : null;   // anything else is not a record
  }
  function track() {
    // LIVE: the track on the student's record at the seminary, not this browser's
    if (LIVE && live && live.S && live.S.track) return live.S.track;
    var s = student();
    return lsGet("cts_track") || (s && s.track) || "cert";
  }
  // the JTS Transfer Associate is held to the full master's standard (2 Dec 2026)
  function isMasters() { var t = track(); return t === "mdiv" || t === "thm" || t === "mth" || t === "jts"; }
  function lockMinutes() { return isMasters() ? LOCK_MASTERS_MIN : LOCK_CERT_MIN; }
  /* Where "continue" points: the next unit if the page has one, else the
     certificate. Read from nextHref, not unit+1 < totalUnits, because
     Counseling Situations numbers its units 0..12 and was told to continue
     to a Unit 13 that does not exist. */
  function nextWhere() {
    var m = /Unit(\d+)\.html$/.exec(U.nextHref || "");
    var nx = m && U.nextPosition ? U.nextPosition : (m && m[1]);   // a course with a reading order shows positions
    return m ? { en: "Unit " + nx, es: "Unidad " + nx, fr: "Unité " + nx } : { en: "the Certificate", es: "el Certificado", fr: "le certificat" };
  }
  /* Associate of Divinity students study at certificate rigor (cts_track
     stays "cert", so their lockout is the certificate one) but record the
     degree goal as cts_goal = "assoc". Older course pages' setTrack wrote the
     track itself as "ad"; the Worker's records use "associate". */
  function isAssociate() {
    var s = student(), t = String(track()).toLowerCase();
    if (t === "ad" || t === "associate" || t === "assoc") return true;
    return String(lsGet("cts_goal") || (s && s.goal) || "").toLowerCase() === "assoc";
  }
  /* Short answer counts towards passing on the master's tracks only (Wayne's
     rule, 25 Sept 2026). Still keyword-graded for now. */
  function saCounts() { return LIVE && live && live.S && live.S.needs ? !!live.S.needs.sa : isMasters(); }
  /* The ten fill-ins count on every track except the Certificate of Ministry:
     they are the Associate's step up from the Certificate, and the master's
     tracks do them as well as short answer. */
  function fillCounts() { return LIVE && live && live.S && live.S.needs ? !!live.S.needs.fill : (isAssociate() || isMasters()); }

  /* Passing the last unit is what completes a course -- not opening the
     certificate page (cts-record.js says why). Also run on load, so a course
     finished before this existed is recorded the next time any of its units
     is opened. Then sync straight away: a student who passes the last unit
     and closes the tab should not wait for the next poll. */
  function recordCourse() {
    if (!window.CTSRecord || !U.completion) return;
    if (window.CTSRecord.course(U.completion) === "new" && window.CTS_SYNC) {
      try { window.CTS_SYNC.sync(); } catch (e) {}
    }
  }

  var progress   = jget(KEY.progress, {});

  /* ---- the keys the old engines wrote, and the certificate pages read ----
   *
   * Each certificate page was written against its own course's engine, and
   * several of those engines kept progress under a different slug (1 Peter
   * was "1pet", Galatians "gal") or a different key shape ("re_unit3_passed",
   * "cts_cs_state"). The unified engine standardised on cts_<slug>_progress
   * and cts_<slug>_uN_mc_passed, which left two things behind: a student's
   * progress from before the change, and every certificate page that reads
   * the old keys -- Ruth and Esther sent a finished student back to Unit 1
   * for ever. So: on load, a unit passed under the old keys counts as passed;
   * on a pass, the old keys are written too. tools/verify-certificate-unlock
   * opens every certificate page against a fully-passed student to hold this.
   * Legacy slugs must also be known to cts-sync.js, which maps them back. */
  var LEGACY = {
    "1peter":               { slug: "1pet" },
    "biblecharacters":      { slug: "CTSBC" },
    "biblecharacters2":     { slug: "CTSBC2" },
    "galatians":            { slug: "gal" },
    "deaconfamilyministry": { slug: "CTSDFM" },
    "evangelism":           { slug: "ev" },
    "hermeneutics":         { slug: "herm",       flag: function (n) { return "cts_herm_u" + n + "_passed"; },         value: "true" },
    "evanpreach":           { slug: "evenpreach", flag: function (n) { return "cts_evenpreach_unit" + n + "_passed"; }, value: "1" },
    "bible":                { flag: function (n) { return "cts_bible_u" + n + "_mcpass"; },      value: "1" },
    "pent":                 { flag: function (n) { return "cts_pent_unit" + n + "_passed"; },    value: "true" },
    "romans":               { flag: function (n) { return "cts_romans_unit" + n + "_passed"; },  value: "true" },
    "re":                   { flag: function (n) { return "re_unit" + n + "_passed"; },          value: "1" },
    "cs":                   { state: "cts_cs_state" },                 // {n: {passed: true}}
    "genesis":              { completion: "genesis" },                 // cts_genesis_uN_completion[_track]
    // the single-page courses: one page, a state map per unit ({n: {passed: true}}); Ethics has
    // a page per unit and writes cts_ethics_progress like the unit courses
    "counseling":           { state: "cts_drakeford_state" },
    "storytel":             { state: "cts_storytel_state" },
    "wisespeak":            { state: "cts_wisespeak_state" }
  };
  var legacy = LEGACY[U.course] || null;
  function genesisTrack() { var t = track(); return t === "mdiv" ? "mdiv" : (t === "thm" || t === "mth") ? "thm" : t === "jts" ? "jts" : "cert"; }
  function legacyPassed(n) {
    if (!legacy) return false;
    if (legacy.slug) {
      if (lsGet("cts_" + legacy.slug + "_u" + n + "_mc_passed") === "1") return true;
      if (jget("cts_" + legacy.slug + "_progress", {})["unit" + n]) return true;
    }
    if (legacy.flag) { var v = lsGet(legacy.flag(n)); if (v === "1" || v === "true" || v === "passed") return true; }
    if (legacy.state) { var st = jget(legacy.state, {}); if (st[n] && st[n].passed) return true; }
    if (legacy.completion) {
      var ks = ["cts_genesis_u" + n + "_completion", "cts_genesis_u" + n + "_completion_cert",
                "cts_genesis_u" + n + "_completion_mdiv", "cts_genesis_u" + n + "_completion_thm", "cts_genesis_u" + n + "_completion_jts"];
      for (var i = 0; i < ks.length; i++) if (jget(ks[i], null)) return true;
    }
    return false;
  }
  function writeLegacy(n) {
    if (!legacy) return;
    if (legacy.slug) {
      lsSet("cts_" + legacy.slug + "_u" + n + "_mc_passed", "1");
      var lp = jget("cts_" + legacy.slug + "_progress", {}); lp["unit" + n] = true;
      lsSet("cts_" + legacy.slug + "_progress", JSON.stringify(lp));
    }
    if (legacy.flag) lsSet(legacy.flag(n), legacy.value);
    if (legacy.state) { var st = jget(legacy.state, {}); st[n] = st[n] || {}; st[n].passed = true; lsSet(legacy.state, JSON.stringify(st)); }
    if (legacy.completion) {
      var c = { course: "genesis", unit: n, completedAt: new Date().toISOString(), track: genesisTrack(), version: 2 };
      lsSet("cts_genesis_u" + n + "_completion_" + c.track, JSON.stringify(c));
      lsSet("cts_genesis_u" + n + "_completion", JSON.stringify(c));
    }
  }
  // import: a unit passed under the old keys is passed
  if (legacy) {
    var imported = false;
    for (var ln = 0; ln <= U.totalUnits; ln++) {
      if (!progress["unit" + ln] && legacyPassed(ln)) { progress["unit" + ln] = true; imported = true; }
    }
    if (imported) lsSet(KEY.progress, JSON.stringify(progress));
    if (progress["unit" + U.unit] && lsGet(KEY.mcPassed) !== "1") lsSet(KEY.mcPassed, "1");
    // and the other way: progress restored from a student code arrives in the
    // new keys only, so give the certificate page its old ones
    for (var wn = 0; wn <= U.totalUnits; wn++) if (progress["unit" + wn] && !legacyPassed(wn)) writeLegacy(wn);
  }

  var unitPassed = !!progress["unit" + U.unit];
  var mcPassed   = lsGet(KEY.mcPassed) === "1";

  /* Re-assessment at a higher level (#351). A passed unit is final only at
     the level it was passed at: a student who finished the course on the
     Certificate track and is now on the Associate goal or a master's track
     is let into a fresh attempt at the new level, which the server needs
     before it raises the completion (worker/grading/attempts.js
     earnedLevel). Only in memory: the earlier pass, the course's earlier
     completion and its certificate stay recorded. cts-level-gate.js decides;
     a page without it keeps the old behaviour. */
  var LEVEL_KEY = "cts_" + U.course + "_u" + U.unit + "_level";   // new key: the level a pass was made at
  function levelNow() { return String(track()).toLowerCase() === "jts" ? "jts" : isMasters() ? "thm" : isAssociate() ? "assoc" : "cert"; }
  function passCovers() {
    var LG = window.CTSLevelGate;
    if (!LIVE || !LG || !U.completion || !U.completion.code) return true;
    var s = student() || {};
    return LG.covers({
      stored: lsGet(LEVEL_KEY), code: U.completion.code, track: track(), goal: lsGet("cts_goal") || s.goal,
      record: jget("cts_record_levels", {}),
      lists: { done: jget("cts_done_codes", []), assoc: jget("cts_assoc_done_codes", []),
               thm: jget("cts_thm_done_codes", []), mdiv: jget("cts_mdiv_done_codes", []), jts: jget("cts_jts_done_codes", []) }
    });
  }
  var reassessing = unitPassed && !passCovers();
  if (reassessing) { unitPassed = false; mcPassed = false; }

  /* Model answers for short-answer work: the tracks where it does not count
     see them on submit; tracks whose short answer is graded see them once the
     unit is passed. Multiple choice is corrected on click for everyone. */
  function revealAnswers() { return !saCounts() || unitPassed; }
  /* And only under a question the student has really answered (Dr. Cook's
     beta pass, 30 Sept 2026): answering question 1 and pressing Check showed
     the model answers for the nine left blank -- and anyone can switch to the
     Certificate track, where short answers are shown on submit, and back. A
     real attempt is at least ten words and fifty characters (Dr. Cook, 2 Oct:
     six words was too easy to satisfy). This decides only what is shown; it
     grades nothing. */
  var SA_MIN_WORDS = 10, SA_MIN_CHARS = 50;
  function attempted(text) {
    var t = String(text || "").trim().replace(/\s+/g, " ");
    return t.length >= SA_MIN_CHARS && t.split(" ").length >= SA_MIN_WORDS;
  }


  // ---- language ----------------------------------------------------------
  // Language codes come from the unit and page, so another language does not
  // need another yes/no branch in the grader. "both" remains a legacy mode.
  function sourceLang() { return U.sourceLang || "en"; }
  function languages() {
    return Array.from(new Set(["en", "es", "fr", "sw", "pt", "ta", "ht", sourceLang()].concat(U.langs || [])));
  }
  function readerLang() {
    var b = document.body, codes = languages();
    if (b && b.dataset.pageLang) return b.dataset.pageLang;
    var l = (b && b.getAttribute("data-lang")) || document.documentElement.lang || "en";
    if (l === "both" || (b && b.classList.contains("lang-both"))) return "es";
    for (var i = 0; i < codes.length; i++)
      if (b && b.classList.contains("lang-" + codes[i])) return codes[i];
    return l.toLowerCase().split("-")[0];
  }
  function isLanguageMap(o) { return o && typeof o === "object" && !Array.isArray(o); }
  /* A language added after French (src/lib/languages.mjs) has its interface
     words in a dictionary keyed by the English (window.CTSUI, written by
     tools/language-pages.mjs). Course text is never looked up there. */
  function uiText(o, lang) {
    return window.CTSUI && o && o.en != null ? window.CTSUI.t(o.en, lang) : null;
  }
  function pick(o) {
    if (o === null || o === undefined) return "";
    return isLanguageMap(o) ? (o[readerLang()] || uiText(o, readerLang()) || o[sourceLang()] || o.en || "") : o;
  }
  function bi(o) {
    if (o === null || o === undefined) return "";
    if (!isLanguageMap(o)) return String(o);
    if (document.body && document.body.dataset.pageLang) {
      var reader = readerLang(), source = sourceLang(), target = o[reader];
      if (target == null || target === "") target = uiText(o, reader);
      var actual = target == null || target === "" ? source : reader;
      var main = target || o[source] || o.en || "";
      return '<span class="cts-text-pair"><span class="cts-reading" lang="' + actual + '">' + main + '</span>' +
        (reader !== source && actual === reader && o[source]
          ? '<span class="cts-source" lang="' + source + '">' + o[source] + '</span>' : '') + '</span>';
    }
    // Fixture and older pages keep their original bilingual convention.
    var codes = U.sourceLang || !["en", "es"].includes(readerLang())
      ? [readerLang(), sourceLang()] : ["en", "es"];
    return Array.from(new Set(codes)).map(function (lang) {
      return '<span class="lang-' + lang + '" lang="' + lang + '">' +
        (o[lang] || o[sourceLang()] || o.en || "") + '</span>';
    }).join("");
  }

  // ---- answers -----------------------------------------------------------
  var mc = U.mc || [], sa = U.sa || [], fill = U.fill || [];
  var saved = jget(KEY.state, {});
  var mcAnswers = Array.isArray(saved.mcAnswers) && saved.mcAnswers.length === mc.length
    ? saved.mcAnswers : new Array(mc.length).fill(null);
  var saAnswers = Array.isArray(saved.saAnswers) && saved.saAnswers.length === sa.length
    ? saved.saAnswers : new Array(sa.length).fill("");
  var fillAnswers = Array.isArray(saved.fillAnswers) && saved.fillAnswers.length === fill.length
    ? saved.fillAnswers : new Array(fill.length).fill("");
  // a checked fill-in has been marked and shows its answer; it cannot change
  var fillChecked = Array.isArray(saved.fillChecked) && saved.fillChecked.length === fill.length
    ? saved.fillChecked : new Array(fill.length).fill(false);
  /* A failed fill-in section is shown for review until its lock ends, then
     the fill-ins start again empty -- their answers have been shown, so the
     old ones cannot simply be kept, and checked answers cannot be changed.
     Held in memory only: after a reload the fresh section is what is saved. */
  var fillReview = null;
  var graded = false;

  function saveState() {
    /* After a failed attempt the answers stay on screen for review but are
       not kept: the next visit starts a fresh attempt. Banked MC is kept. */
    var keepMC = !graded || mcPassed || unitPassed;
    var st = { mcAnswers: keepMC ? mcAnswers : new Array(mc.length).fill(null),
               saAnswers: saAnswers, fillAnswers: fillAnswers,
               fillChecked: fillChecked };
    // LIVE: which attempt these belong to, so a new one starts the fill-ins empty
    if (LIVE && live && live.attemptId) st.attemptId = live.attemptId;
    lsSet(KEY.state, JSON.stringify(st));
  }

  function LETTERS(i) { return "ABCDEFGH".charAt(i); }
  function answerIndex(q) {
    if (typeof q.answer === "number") return q.answer;
    if (typeof q.answer === "string") return "ABCDEFGH".indexOf(q.answer.toUpperCase());
    if (typeof q.correct === "number") return q.correct;
    if (typeof q.correct === "string") return "ABCDEFGH".indexOf(q.correct.toUpperCase());
    return -1;
  }
  function options(q) {
    var o = q.options;
    if (Array.isArray(o)) return o;
    if (isLanguageMap(o)) return pick(o) || [];
    return [];
  }

  // ---- lockouts ----------------------------------------------------------
  function lockRemaining(key) {
    var until = parseInt(lsGet(key) || "0", 10);
    if (!until || Date.now() >= until) return 0;
    return Math.ceil((until - Date.now()) / 60000);
  }
  function applyLock(key) { lsSet(key, String(Date.now() + lockMinutes() * 60000)); }

  // ---- rendering ---------------------------------------------------------
  function el(id) { return document.getElementById(id); }
  /* firstEl() and U_() lived here.
   *
   * firstEl() took a list of ids and returned whichever existed, so a control
   * could be called any of five or eleven things. U_() built the per-unit
   * variants one course used (mcq_1, result_3). Together they let 451
   * independently-built pages keep their own markup, which was the right trade
   * while the pages were being consolidated.
   *
   * It stopped being right once one layout rendered all of them. A new page
   * could pick any accepted name -- or a sixth nobody had taught the engine --
   * and half-work, silently, until a student found it. src/lib/shell.ts now
   * renames every control at build time and each resolver below takes exactly
   * one id. A page that arrives with anything else has no control, and
   * tools/audit-controls-built.mjs says which page and which id.
   */

  /* One name each. src/lib/shell.ts renames the eleven and nine historical
     spellings at build time, in this same order, so the element that wins is
     the one these functions were already choosing. A unit with no short-answer
     section has no kwContainer, and that is not a defect -- 248 units are
     multiple-choice only. */
  function mcHost() { return el("questionsContainer"); }
  function saHost() { return el("kwContainer"); }
  /* One name. src/lib/shell.ts renames whichever of the eleven historical
     spellings a page used -- in this same order, so the element that wins is
     the one this function was already choosing. A page with no result area at
     all still gets one from ensureResult() below. */
  function resultEl() { return el("examResult"); }
  /* One name, no fallback. src/lib/shell.ts renames every page's submit and
     reset control at build time, so the five spellings this used to accept are
     gone from the built site and tools/audit-controls-built.mjs holds all 451
     pages to it.

     The label fallback is gone too, and deliberately. It found the button by
     matching "Submit" or "Enviar" in its text, which meant a translator could
     move a control by rewording it, and it quietly papered over a page that
     had no usable id -- the sort of help that hides the problem it solves.
     A page that reaches here without #submitExamBtn now has no submit control,
     the audit says so by name, and the suite fails. */
  function submitEl() { return el("submitExamBtn"); }
  function resetEl() { return el("resetExamBtn"); }
  /* One name. The layout renders #greeting on every page; src/lib/shell.ts
     strips the empty per-page placeholders that used to compete with it. */
  function greetEl() { return el("greeting"); }

  /* A page with nowhere to print the outcome gets one, created next to the
     submit control. Adding an element at runtime is preferable to rewriting
     twenty pages' markup. */
  function ensureResult() {
    var r = resultEl();
    if (r) return r;
    var host = submitEl(), d = document.createElement("div");
    d.id = "examResult";
    d.style.marginTop = "12px";
    d.style.fontWeight = "600";
    if (host && host.parentNode) host.parentNode.insertBefore(d, host.nextSibling);
    else (mcHost() || document.body).appendChild(d);
    return d;
  }

  /* The shared registration card the layout renders. Every course used to
     carry its own copy; the engine's readReg() still reads five spellings of
     "name" because of that history. This is the one card now, and it is shown
     only to a student who has not registered -- which is nearly always Unit 1
     of their first course, once, ever. */
  function renderRegister() {
    var card = el("cts-register");
    if (!card) return;
    var s = student();
    var done = !!(s && s.name);
    card.hidden = done;
    document.documentElement.classList.toggle("cts-registered", done);
    if (done) return;
    var t = el("regTrack");
    if (t) t.value = track() || "cert";
  }

  function wireRegister() {
    var card = el("cts-register");
    if (!card) return;
    var save = el("regSave");
    if (save) save.addEventListener("click", function () {
      if (!readReg()) {
        return;
      }
      var t = el("regTrack");
      if (t && t.value) {
        lsSet("cts_track", t.value);
        lsSet("cts_track_change", "1");            // chosen here on purpose (#298)
        var st = student();
        if (st) { st.track = t.value; lsSet("cts_student", JSON.stringify(st)); }
      }
      renderRegister();
      renderGreeting();
      showNextStep();
      if (LIVE) liveStart(); else renderQuestions();
    });
    var name = el("regName");
    if (name) name.addEventListener("input", function () { name.removeAttribute("aria-invalid"); });
  }

  /* renderProgressGrid() lived here. It painted a row of unit circles into
     whichever of four ids a course used. The sticky nav the layout now renders
     shows the same units with the same completed state, so the in-page grids
     were removed as furniture -- which left this function resolving nothing on
     all 451 pages. Dead code that still runs is worse than none: it reads as a
     feature. renderUnitPills() below is what marks the nav now. */
  function renderUnitPills() {
    var list = el("cts-units");
    if (!list) return;
    var links = list.querySelectorAll("a[data-unit]");
    for (var i = 0; i < links.length; i++) {
      var n = parseInt(links[i].getAttribute("data-unit"), 10);
      if (n !== U.unit && progress["unit" + n]) links[i].classList.add("done");
    }
    renderEarlierUnpassed(links);
  }

  /* The unit numbers open any unit (Robert's decision, 1 Oct 2026), so a
     student can move on past a unit that was never passed without being told
     (a master's student's report, Dec 2026). Say so at the top of a later
     unit. Only for a student with some progress here, so visitors browsing are not nagged.
     sw, ta, ht are machine translations, not yet reviewed by a speaker. */
  function renderEarlierUnpassed(links) {
    var old = el("cts-earlier-unpassed");
    if (old) old.remove();
    var g = greetEl();
    if (!g || !g.parentNode || !links || !passedCount()) return;
    var missing = [];
    for (var i = 0; i < links.length; i++) {
      var n = parseInt(links[i].getAttribute("data-unit"), 10);
      if (n === U.unit) break;
      if (!progress["unit" + n]) missing.push({ href: links[i].getAttribute("href"), label: (links[i].textContent || String(n)).trim() });
    }
    if (!missing.length) return;
    var names = missing.map(function (m) { return '<a href="' + attr(m.href) + '">' + m.label + "</a>"; }).join(", ");
    var p = document.createElement("p");
    p.id = "cts-earlier-unpassed";
    p.setAttribute("role", "status");
    p.style.cssText = "margin:0 0 16px;padding:10px 14px;border-left:4px solid #8a5a00;background:#fbf6ec";
    p.innerHTML = bi({
      en: (missing.length > 1 ? "Earlier units not passed yet: " : "An earlier unit is not passed yet: Unit ") + names + ". You may keep studying here, but the course certificate needs every unit passed.",
      es: (missing.length > 1 ? "Unidades anteriores aún no aprobadas: " : "Una unidad anterior aún no está aprobada: Unidad ") + names + ". Puede seguir estudiando aquí, pero el certificado del curso requiere todas las unidades aprobadas.",
      fr: (missing.length > 1 ? "Unités précédentes pas encore réussies : " : "Une unité précédente n’est pas encore réussie : unité ") + names + ". Vous pouvez continuer ici, mais le certificat du cours exige que toutes les unités soient réussies.",
      pt: (missing.length > 1 ? "Unidades anteriores ainda não aprovadas: " : "Uma unidade anterior ainda não foi aprovada: Unidade ") + names + ". Você pode continuar estudando aqui, mas o certificado do curso exige todas as unidades aprovadas.",
      sw: (missing.length > 1 ? "Sehemu za awali ambazo bado hujafaulu: " : "Kuna sehemu ya awali ambayo bado hujafaulu: Sehemu ya ") + names + ". Unaweza kuendelea kujifunza hapa, lakini cheti cha kozi kinahitaji ufaulu sehemu zote.",
      ta: (missing.length > 1 ? "இன்னும் தேர்ச்சி பெறாத முந்தைய அலகுகள்: " : "முந்தைய அலகு ஒன்றில் இன்னும் தேர்ச்சி பெறவில்லை: அலகு ") + names + ". நீங்கள் இங்கே தொடர்ந்து படிக்கலாம்; ஆனால் பாடநெறிச் சான்றிதழ் பெற எல்லா அலகுகளிலும் தேர்ச்சி பெற வேண்டும்.",
      ht: (missing.length > 1 ? "Inite anvan ou poko reyisi: " : "Gen yon inite anvan ou poko reyisi: Inite ") + names + ". Ou ka kontinye etidye isit la, men pou w jwenn sètifika kou a, fòk ou reyisi tout inite yo."
    });
    g.parentNode.insertBefore(p, g.nextSibling);
  }

  /* A passed unit says so plainly, with where to go next (Dr. Cook's beta
     pass, 30 Sept 2026: "it was not obvious where to confirm that the unit
     had actually been recorded"). Shown in the result after passing, and at
     the top of the page whenever a passed unit is opened again. */
  function passedCount() {
    var n = 0;
    for (var u = 1; u <= (U.totalUnits || 0); u++) if (progress["unit" + u]) n++;
    return n;
  }
  function passedPanel() {
    var total = U.totalUnits || 0, n = passedCount(), all = total && n >= total;
    var cert = (U.completion && U.completion.page) || null;
    var nextIsUnit = /Unit\d+\.html$/.test(U.nextHref || "");
    // every unit passed, but on a master's track the course waits for its textbook test,
    // or its required-reading test, or both (9 Oct 2026): the panel names the first still to pass
    var tbHold = all && window.CTSRecord && window.CTSRecord.textbookHolds && window.CTSRecord.textbookHolds(U.completion);
    var pending = tbHold && window.CTSRecord.pendingTests ? window.CTSRecord.pendingTests(U.completion) : [];
    var first = pending[0] || (U.completion ? { page: U.completion.textbookPage, kind: U.completion.textbookKind } : {});
    // the same hold for a required-reading test (Genesis, World Religions), in its own words
    var tbReading = tbHold && first.kind === "reading";
    // the final synthesis exam and ministry paper, once dated (#318): after the textbook and reading tests
    var fp = function (t) { return t.kind === "final" || t.kind === "paper" || t.kind === "oral"; };
    var tbAssess = tbHold && fp(first);
    var tbBoth = tbHold && !tbAssess && pending.filter(function (t) { return !fp(t); }).length > 1;
    /* the course oral exam (kind "oral"; required on the master's tracks from
       1 Jan 2027, Dr. Cook 12 Dec 2026): its own page, by the course's slug */
    var oralOf = function (t) { return "/CTSOralExam.html?course=" + encodeURIComponent(t.course || (U.completion && U.completion.slug) || U.course); };
    var oralLeft = tbAssess && pending.filter(function (t) { return t.kind === "oral"; })[0];
    var hasOral = U.completion && (U.completion.assessments || []).some(function (t) { return t.kind === "oral"; });
    var go = tbAssess && first.kind === "oral" ? { href: oralOf(first), en: "Take the oral exam", es: "Presentar el examen oral", fr: "Passer l'examen oral",
                          sw: "Fanya mtihani wa mdomo", pt: "Fazer o exame oral", ta: "வாய்மொழித் தேர்வை எழுதுங்கள்", ht: "Pase egzamen oral la" }
      : tbAssess ? { href: first.page + ".html",
                          en: first.kind === "final" ? "Take the final synthesis exam" : "Write the ministry paper",
                          es: first.kind === "final" ? "Presentar el examen final de síntesis" : "Escribir la tarea ministerial",
                          fr: first.kind === "final" ? "Passer l'examen final de synthèse" : "Rédiger le travail ministériel" }
      : tbHold ? { href: first.page + "Test.html",
                        en: tbReading ? "Take the required-reading test" : "Take the textbook test",
                        es: tbReading ? "Presentar el examen de lecturas requeridas" : "Presentar el examen del libro", fr: tbReading ? "Passer l'examen des lectures obligatoires" : "Passer l'examen du manuel" }
      : all && cert ? { href: cert, en: "Go to your course certificate", es: "Ir a su certificado del curso", fr: "Accéder au certificat du cours" }
      : nextIsUnit ? { href: U.nextHref, en: "Go to " + nextWhere().en, es: "Ir a la " + nextWhere().es, fr: "Aller à " + nextWhere().fr }
      : cert ? { href: cert, en: "See your progress in this course", es: "Ver su progreso en este curso", fr: "Voir votre progression dans ce cours" } : null;
    var h = '<div class="cts-passed" role="status">' +
      '<p class="cts-passed-title">&#10003; ' + bi({ en: "Unit " + (U.position || U.unit) + " passed", es: "Unidad " + (U.position || U.unit) + " aprobada", fr: "Unité " + (U.position || U.unit) + " réussie" }) + "</p>" +
      "<p>" + bi({ en: "It is saved to your progress" + (total ? ": " + n + " of " + total + " units of this course passed." : "."),
                   es: "Quedó guardada en su progreso" + (total ? ": " + n + " de " + total + " unidades de este curso aprobadas." : "."), fr: "Votre progression est enregistrée" + (total ? " : " + n + " unités réussies sur " + total + "." : ".") }) + "</p>";
    if (tbAssess && oralLeft) h += "<p>" + bi(first.kind === "oral"
      ? { en: "On the M.Div. and Th.M. tracks the course is complete when its oral exam is passed as well.",
          es: "En los trayectos M.Div. y Th.M. el curso se completa cuando también se aprueba el examen oral.",
          fr: "Pour les parcours M.Div. et Th.M., il faut aussi réussir l'examen oral pour terminer le cours.",
          sw: "Katika programu za M.Div. na Th.M. kozi inakamilika mtihani wake wa mdomo ukifaulu pia.",
          pt: "Nos programas M.Div. e Th.M. o curso se conclui quando o exame oral também é aprovado.",
          ta: "M.Div., Th.M. பாதைகளில் வாய்மொழித் தேர்விலும் தேர்ச்சி பெற்றால்தான் பாடநெறி நிறைவடையும்.",
          ht: "Nan pwogram M.Div. ak Th.M. yo, kou a fini lè egzamen oral li pase tou." }
      : { en: "On the M.Div. and Th.M. tracks the course is complete when its ministry paper and its oral exam are both passed as well.",
          es: "En los trayectos M.Div. y Th.M. el curso se completa cuando también se aprueban la tarea ministerial y el examen oral.",
          fr: "Pour les parcours M.Div. et Th.M., il faut aussi réussir le travail ministériel et l'examen oral pour terminer le cours.",
          sw: "Katika programu za M.Div. na Th.M. kozi inakamilika kazi ya huduma na mtihani wa mdomo vikifaulu pia.",
          pt: "Nos programas M.Div. e Th.M. o curso se conclui quando o trabalho ministerial e o exame oral também são aprovados.",
          ta: "M.Div., Th.M. பாதைகளில் ஊழியக் கட்டுரையிலும் வாய்மொழித் தேர்விலும் தேர்ச்சி பெற்றால்தான் பாடநெறி நிறைவடையும்.",
          ht: "Nan pwogram M.Div. ak Th.M. yo, kou a fini lè travay ministè a ak egzamen oral la pase tou." })
      + (first.kind === "oral" ? "" : ' <a href="' + attr(oralOf(oralLeft)) + '">' + bi({ en: "The oral exam", es: "El examen oral", fr: "L'examen oral", sw: "Mtihani wa mdomo", pt: "O exame oral", ta: "வாய்மொழித் தேர்வு", ht: "Egzamen oral la" }) + "</a>") + "</p>";
    else if (tbAssess) h += "<p>" + bi(pending.length > 1
      ? { en: "On the M.Div. and Th.M. tracks the course is complete when its final synthesis exam and its ministry paper are both passed as well.",
          es: "En los trayectos M.Div. y Th.M. el curso se completa cuando también se aprueban el examen final de síntesis y la tarea ministerial.",
          fr: "Pour les parcours M.Div. et Th.M., il faut aussi réussir l'examen final de synthèse et le travail ministériel pour terminer le cours." }
      : first.kind === "final"
      ? { en: "On the M.Div. and Th.M. tracks the course is complete when its final synthesis exam is passed as well.",
          es: "En los trayectos M.Div. y Th.M. el curso se completa cuando también se aprueba el examen final de síntesis.",
          fr: "Pour les parcours M.Div. et Th.M., il faut aussi réussir l'examen final de synthèse pour terminer le cours." }
      : { en: "On the M.Div. and Th.M. tracks the course is complete when its ministry paper is passed as well.",
          es: "En los trayectos M.Div. y Th.M. el curso se completa cuando también se aprueba la tarea ministerial.",
          fr: "Pour les parcours M.Div. et Th.M., il faut aussi réussir le travail ministériel pour terminer le cours." }) + "</p>";
    else if (tbBoth) h += "<p>" + bi({ en: "On the M.Div. and Th.M. tracks the course is complete when the textbook test and the required-reading test are both passed as well.",
                                  es: "En los trayectos M.Div. y Th.M. el curso se completa cuando también se aprueban el examen del libro de texto y el examen de lecturas requeridas.",
                                  fr: "Pour les parcours M.Div. et Th.M., il faut aussi réussir l'examen du manuel et l'examen des lectures obligatoires pour terminer le cours." }) + "</p>";
    else if (tbHold) h += "<p>" + bi(tbReading
      ? { en: "On the M.Div. and Th.M. tracks the course is complete when the required-reading test is passed as well.",
          es: "En los trayectos M.Div. y Th.M. el curso se completa cuando también se aprueba el examen de lecturas requeridas.", fr: "Pour les parcours M.Div. et Th.M., il faut aussi réussir l'examen des lectures obligatoires pour terminer le cours." }
      : { en: "On the M.Div. and Th.M. tracks the course is complete when the textbook test is passed as well.",
          es: "En los trayectos M.Div. y Th.M. el curso se completa cuando también se aprueba el examen del libro de texto.", fr: "Pour les parcours M.Div. et Th.M., il faut aussi réussir l'examen du manuel pour terminer le cours." }) + "</p>";
    if (go) h += '<a class="btn solid" href="' + attr(go.href) + '">' + bi({ en: go.en, es: go.es, fr: go.fr, sw: go.sw, pt: go.pt, ta: go.ta, ht: go.ht }) + " &rarr;</a>";
    if (cert && go && go.href !== cert)
      h += ' <a class="btn" href="' + attr(cert) + '">' + bi({ en: "Progress in this course", es: "Progreso en este curso", fr: "Progression dans ce cours" }) + "</a>";
    /* Every unit passed below the master's level: the course oral, as optional
       practice that counts toward nothing (Dr. Cook, 12 Dec 2026). */
    if (all && hasOral && !isMasters())
      h += '<p class="cts-oral-practice small" style="margin-top:10px"><a href="' + attr(oralOf({})) + '">' +
        bi({ en: "Try the oral exam (optional practice)", es: "Pruebe el examen oral (práctica opcional)", fr: "Essayer l'examen oral (entraînement facultatif)",
             sw: "Jaribu mtihani wa mdomo (mazoezi ya hiari)", pt: "Experimente o exame oral (prática opcional)", ta: "வாய்மொழித் தேர்வை முயலுங்கள் (விருப்பப் பயிற்சி)", ht: "Eseye egzamen oral la (pratik opsyonèl)" }) + "</a></p>";
    /* On a master's track before the oral is in force (or where the record
       exempts this course), the oral is named with its date, not held. */
    else if (all && hasOral && isMasters() && !oralLeft) {
      var oralSlug = (U.completion.assessments || []).filter(function (t) { return t.kind === "oral"; })[0].slug;
      var oralDone = false; try { oralDone = !!localStorage.getItem("cts_textbook_" + oralSlug + "_passed"); } catch (e) {}
      if (!oralDone)
        h += '<p class="cts-oral-required small" style="margin-top:10px"><a href="' + attr(oralOf({})) + '">' +
          bi({ en: "The course oral exam: required for master's completion from 1 January 2027", es: "El examen oral del curso: obligatorio para la finalización de maestría desde el 1 de enero de 2027",
               fr: "L'examen oral du cours : obligatoire pour terminer le cours en master à partir du 1er janvier 2027", sw: "Mtihani wa mdomo wa kozi: unahitajika kukamilisha kozi ya uzamili kuanzia 1 Januari 2027",
               pt: "O exame oral do curso: obrigatório para a conclusão de mestrado a partir de 1º de janeiro de 2027", ta: "பாடநெறி வாய்மொழித் தேர்வு: 2027 ஜனவரி 1 முதல் முதுநிலை நிறைவுக்குக் கட்டாயம்",
               ht: "Egzamen oral kou a: obligatwa pou fini kou metriz apati 1ye janvye 2027" }) + "</a></p>";
    }
    return h + "</div>";
  }
  function finishedWritten() {
    var next = /Unit\d+\.html$/.test(U.nextHref || "") ? nextWhere() : null, n = next && next.en.replace("Unit ", "");
    var h = '<div class="cts-passed cts-written-done"><p>' + bi({
      en: "You have passed this unit. There is nothing more to write here: written answers are not part of your program.",
      es: "Ya aprobó esta unidad. No tiene que escribir nada más aquí: las respuestas escritas no forman parte de su programa.",
      fr: "Vous avez réussi cette unité. Vous n’avez plus rien à écrire ici : les réponses écrites ne font pas partie de votre programme.",
      sw: "Umefaulu sehemu hii. Huhitaji kuandika kitu kingine hapa: majibu ya maandishi si sehemu ya programu yako.",
      pt: "Você foi aprovado nesta unidade. Não precisa escrever mais nada aqui: as respostas escritas não fazem parte do seu programa.",
      ta: "இந்த அலகில் நீங்கள் தேர்ச்சி பெற்றுவிட்டீர்கள். இங்கே மேலும் எதுவும் எழுத வேண்டியதில்லை: எழுத்து விடைகள் உங்கள் பாடத்திட்டத்தின் பகுதி அல்ல.",
      ht: "Ou reyisi inite sa a. Ou pa bezwen ekri anyen ankò isit la: repons ekri yo pa fè pati pwogram ou."
    }) + "</p>";
    if (next) h += '<a class="btn solid" href="' + attr(U.nextHref) + '">' + bi({ en: "Go to Unit " + n, es: "Ir a la Unidad " + n, fr: "Aller à l’Unité " + n, sw: "Nenda Sehemu ya " + n, pt: "Ir para a Unidade " + n, ta: "அலகு " + n + "-க்குச் செல்லுங்கள்", ht: "Ale nan Inite " + n }) + " &rarr;</a>";
    h += '<details style="margin-top:12px"><summary>' + bi({ en: "See the written questions, for your own study", es: "Ver las preguntas escritas, para su propio estudio", fr: "Voir les questions écrites, pour votre étude personnelle", sw: "Ona maswali ya maandishi, kwa kujisomea", pt: "Ver as perguntas escritas, para seu próprio estudo", ta: "சொந்தப் படிப்புக்காக எழுத்துக் கேள்விகளைப் பாருங்கள்", ht: "Gade kesyon ekri yo, pou pwòp etid ou" }) + "</summary>";
    sa.forEach(function (q, i) {
      var txt = String(saAnswers[i] || "");
      h += '<p style="font-weight:bold">' + (i + 1) + ". " + bi(q.prompt || q.stem) + "</p>";
      if (txt.trim()) h += '<p style="white-space:pre-wrap">' + txt.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</p>";
      if (live.models && live.models[q.qid] && attempted(txt)) h += '<div class="model-answer">' + bi(live.models[q.qid]) + "</div>";
    });
    return h + "</details></div>";
  }
  function renderPassedBanner() {
    var g = greetEl(), b = el("cts-passed-banner");
    if (!unitPassed) { if (b) b.remove(); return; }
    if (!g || !g.parentNode) return;
    if (!b) { b = document.createElement("div"); b.id = "cts-passed-banner"; g.parentNode.insertBefore(b, g.nextSibling); }
    b.innerHTML = passedPanel();
  }

  /* Right after registering, say what to do next and take the student there
     (retention, Dr. Cook 5 Dec 2026): most students who start, start the same
     day they register, and most who register never pass Unit 1. Shown once,
     on the click that registers; never on later visits. */
  function showNextStep() {
    var g = greetEl();
    if (!g || el("cts-next-step")) return;
    var p = document.createElement("p");
    p.id = "cts-next-step";
    p.className = "cts-next-step";
    p.setAttribute("role", "status");
    p.style.cssText = "margin:0 0 16px;padding:10px 14px;border-left:4px solid #1f5a2e;background:#f3f7f2";
    /* The questions are not in view at the end of the lesson: the student
       ticks the honesty box and presses "Take the exam" (cts-exam-view.js,
       cts-integrity.js). The button is named here as the page names it. */
    p.textContent = pick({
      en: "You are registered. Next: read the lesson below. At the end of it, tick the box and press “Take the exam” to see the questions. Take your time; you can come back to this page whenever you like.",
      es: "Ya está inscrito. Siguiente paso: lea la lección de abajo. Al final, marque la casilla y pulse «Presentar el examen» para ver las preguntas. Tómese su tiempo; puede volver a esta página cuando quiera.",
      fr: "Vous êtes inscrit. Étape suivante : lisez la leçon ci-dessous. À la fin, cochez la case et appuyez sur « Passer l’examen » pour voir les questions. Prenez votre temps ; vous pouvez revenir à cette page quand vous voulez.",
      sw: "Umesajiliwa. Hatua inayofuata: soma somo hapa chini. Mwishoni, weka alama kwenye kisanduku na ubonyeze “Fanya mtihani” ili uone maswali. Usiharakishe; unaweza kurudi kwenye ukurasa huu wakati wowote.",
      pt: "Sua inscrição está feita. Próximo passo: leia a lição abaixo. No final, marque a caixa e pressione “Fazer o exame” para ver as perguntas. Não tenha pressa; você pode voltar a esta página quando quiser.",
      ta: "நீங்கள் பதிவு செய்துவிட்டீர்கள். அடுத்து: கீழே உள்ள பாடத்தைப் படியுங்கள். அதன் இறுதியில் பெட்டியில் குறியிட்டு, வினாக்களைக் காண “தேர்வை எழுதுங்கள்” என்பதை அழுத்துங்கள். அவசரப்பட வேண்டாம்; எப்போது வேண்டுமானாலும் இந்தப் பக்கத்துக்குத் திரும்பி வரலாம்.",
      ht: "Ou enskri. Pwochen etap: li leson ki anba a. Nan fen li, tcheke ti kare a epi peze “Pran egzamen an” pou wè kesyon yo. Pran tan ou; ou ka retounen sou paj sa a nenpòt lè."
    });
    if (g.parentNode) g.parentNode.insertBefore(p, g.nextSibling);
    try { p.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { p.scrollIntoView(); }
  }

  function renderGreeting() {
    var g = greetEl();
    if (!g) return;
    var s = student();
    if (!s || !s.name) { g.textContent = ""; return; }
    var names = pick({
      en: { cert: "Certificate of Ministry", ad: "Associate of Divinity", mdiv: "M.Div.", thm: "Th.M.", mth: "Th.M.", jts: "JTS Transfer Associate" },
      es: { cert: "Certificado de Ministerio", ad: "Asociado en Divinidad", mdiv: "M.Div.", thm: "Th.M.", mth: "Th.M.", jts: "Asociado de Transferencia JTS" },
      fr: { cert: "Certificat de ministère", ad: "Diplôme associé en théologie", mdiv: "M.Div.", thm: "Th.M.", mth: "Th.M.", jts: "Associé de transfert JTS" },
      sw: { cert: "Cheti", ad: "Shahada ya Mshiriki", mdiv: "M.Div.", thm: "Th.M.", mth: "Th.M.", jts: "Shahada ya Mshiriki ya Uhamisho ya JTS" }
    });
    var label = names[track()] || names.cert;
    g.textContent = pick({ en: "Welcome, ", es: "Bienvenido, ", fr: "Bienvenue, ", sw: "Karibu, " }) + s.name + " — " + label;
  }

  function renderQuestions() {
    if (LIVE) return renderLive();
    var hMc = mcHost(), hSa = saHost();
    var split = hSa && hSa !== hMc;          // page has its own short-answer area
    var h = hMc || hSa;
    if (!h) return;
    var reveal = revealAnswers(), out = "", outSa = "";

    if (mc.length) {
      if (!split) out += "<h3>" + bi({ en: "Multiple Choice", es: "Opción Múltiple", fr: "Questions à choix multiple" }) + "</h3>";
      mc.forEach(function (q, i) {
        out += '<div class="question" data-mc="' + i + '">';
        out += '<p style="font-weight:bold;">' + (i + 1) + ". " + bi(q.stem || q.text || q.prompt) + "</p>";
        /* Answered questions are corrected at once, as the original engines
           did: the chosen option is marked, the right one is marked, and a
           line says which. This is how the courses teach, on every track. */
        var chosen = mcAnswers[i], right = answerIndex(q), answered = chosen !== null && chosen !== undefined;
        options(q).forEach(function (opt, j) {
          var cls = "option";
          if (chosen === j) cls += " selected";
          if (answered) {
            if (j === right) cls += " correct";
            else if (j === chosen) cls += " wrong";
          }
          out += '<button class="' + cls + '" data-mc="' + i + '" data-opt="' + j + '" type="button">' +
                 "<strong>" + LETTERS(j) + ".</strong> " + bi(document.body.dataset.pageLang && isLanguageMap(q.options) ? Object.fromEntries(Object.keys(q.options).map(function (code) {
                   return [code, q.options[code][j]];
                 })) : opt) + "</button>";
        });
        if (answered) {
          out += chosen === right
            ? '<div class="feedback-text correct">' + bi({ en: "&#10003; Correct!", es: "&#10003; ¡Correcto!", fr: "&#10003; Correct !" }) + "</div>"
            : '<div class="feedback-text incorrect">' + bi({ en: "&#10007; Incorrect. Correct answer: " + LETTERS(right),
                                                            es: "&#10007; Incorrecto. Respuesta correcta: " + LETTERS(right), fr: "&#10007; Incorrect. Bonne réponse : " + LETTERS(right) }) + "</div>";
          if (q.why) out += '<div class="feedback">' + bi(q.why) + "</div>";
        }
        out += "</div>";
      });
    }

    /* Fill in the blank, between multiple choice and short answer. Always
       with its own heading: pages with their own short-answer area have a
       heading for that and none for this. */
    if (fill.length) {
      var counts = fillCounts();
      var locked = !!(lockRemaining(KEY.saLock) || lockRemaining(KEY.fullLock));
      if (fillReview && !locked) fillReview = null;          // the lock is over: start again
      out += "<h3>" + bi({ en: "Fill in the Blank", es: "Complete el espacio en blanco", fr: "Texte à compléter" }) + "</h3>";
      out += '<p class="small">' + (counts
        ? bi({ en: "Type the missing word or phrase and press Check (or Enter) to see at once whether it is right. You need " + needFill() + " of " + fill.length + " to pass.",
               es: "Escriba la palabra o frase que falta y pulse Comprobar (o Intro) para ver en seguida si es correcta. Necesita " + needFill() + " de " + fill.length + " para aprobar.", fr: "Saisissez le mot ou la phrase qui manque et appuyez sur Vérifier (ou Entrée). Il faut " + needFill() + " bonnes réponses sur " + fill.length + " pour réussir." })
        : bi({ en: "For your own review: these do not count on the Certificate track. Press Check (or Enter) to see whether your answer is right.",
               es: "Para su propio repaso: no cuentan en el trayecto de Certificado. Pulse Comprobar (o Intro) para ver si su respuesta es correcta.", fr: "Pour vous exercer : ces questions ne comptent pas pour le certificat. Appuyez sur Vérifier (ou Entrée) pour vérifier votre réponse." })) + "</p>";
      fill.forEach(function (q, i) {
        var num = i + 1;
        var given = fillReview ? fillReview[i] : fillAnswers[i];
        var done = !!fillReview || fillChecked[i] || unitPassed;
        out += '<div class="question" data-fill="' + i + '">';
        out += '<p style="font-weight:bold;">' + num + ". " + bi(q.prompt) + "</p>";
        out += '<input type="text" data-fill="' + i + '" autocomplete="off" autocapitalize="off" spellcheck="false"' +
               ' aria-label="' + pick({ en: "Answer ", es: "Respuesta ", fr: "Réponse " }) + num + '"' +
               ((done || locked) ? " disabled" : "") +
               ' style="width:100%;max-width:24em;" value="' + attr(given) + '" />';
        if (!done && !locked) {
          out += ' <button type="button" class="btn" data-fill-check="' + i + '">' +
                 bi({ en: "Check", es: "Comprobar", fr: "Vérifier" }) + "</button>";
        }
        if (done) {
          var right = unitFillRight(q, given);
          out += right
            ? '<div class="feedback-text correct">' + bi({ en: "&#10003; Correct!", es: "&#10003; ¡Correcto!", fr: "&#10003; Correct !" }) + "</div>"
            : '<div class="feedback-text incorrect">' +
              bi({ en: (String(given || "").trim() ? "&#10007; Incorrect. " : "") + "Answer: " + attr(q.answer.en),
                   es: (String(given || "").trim() ? "&#10007; Incorrecto. " : "") + "Respuesta: " + attr(q.answer.es), fr: (String(given || "").trim() ? "&#10007; Incorrect. " : "") + "Réponse : " + attr(q.answer.fr || q.answer[sourceLang()] || q.answer.en) }) + "</div>";
        }
        out += "</div>";
      });
    }

    if (sa.length) {
      var target = split ? "outSa" : "out";
      var block = "";
      if (!split) block += "<h3>" + bi({ en: "Short Answer", es: "Respuesta Corta", fr: "Réponse courte" }) + "</h3>";
      sa.forEach(function (q, i) {
        block += '<div class="question" data-sa="' + i + '">';
        block += '<p style="font-weight:bold;">' + (i + 1) + ". " + bi(q.prompt || q.stem) + "</p>";
        block += '<textarea data-sa="' + i + '" rows="4" style="width:100%;">' +
                 String(saAnswers[i] || "").replace(/</g, "&lt;") + "</textarea>";
        if (graded && reveal && pick(q.model)) {
          block += attempted(saAnswers[i])
            ? '<div class="model-answer">' + bi(q.model) + "</div>"
            : '<p class="small model-wait">' + bi({
                en: "Write your own answer — a few sentences — and check again to see the model answer.",
                es: "Escriba su propia respuesta — unas cuantas oraciones — y revise de nuevo para ver la respuesta modelo.", fr: "Rédigez votre propre réponse en quelques phrases, puis vérifiez à nouveau pour voir la réponse modèle." }) + "</p>";
        }
        block += "</div>";
      });
      if (target === "outSa") outSa = block; else out += block;
    }

    h.innerHTML = '<div id="cts-exam-status" role="status"></div>' + out;
    if (split) hSa.innerHTML = outSa;
    var scope = split ? [h, hSa] : [h];

    scope.forEach(function (node) {
    node.querySelectorAll("button.option").forEach(function (b) {
      b.addEventListener("click", function () {
        if (unitPassed) return;
        if (mcPassed) return;                       // MC already banked
        if (lockRemaining(KEY.fullLock)) { sayLock(); return; }   // still locked out
        /* The feedback shows the answer, so a question cannot be changed
           within an attempt. A click after a failed attempt's lock has
           expired starts a fresh one. */
        if (graded) { graded = false; mcAnswers = new Array(mc.length).fill(null); say("", "#000"); }
        var i = +b.dataset.mc;
        if (mcAnswers[i] !== null && mcAnswers[i] !== undefined) return;
        mcAnswers[i] = +b.dataset.opt;
        saveState();
        renderQuestions();
      });
    });
    node.querySelectorAll("textarea[data-sa]").forEach(function (t) {
      t.addEventListener("input", function () { saAnswers[+t.dataset.sa] = t.value; saveState(); });
    });
    node.querySelectorAll("input[data-fill]").forEach(function (t) {
      t.addEventListener("input", function () {
        var i = +t.dataset.fill;
        if (fillReview || fillChecked[i] || unitPassed) return;   // answered: stays as it is
        fillAnswers[i] = t.value; saveState();
      });
      t.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.keyCode === 13) { e.preventDefault(); checkFill(+t.dataset.fill, t.value); }
      });
    });
    node.querySelectorAll("button[data-fill-check]").forEach(function (b) {
      b.addEventListener("click", function () {
        var i = +b.dataset.fillCheck, t = node.querySelector('input[data-fill="' + i + '"]');
        checkFill(i, t ? t.value : fillAnswers[i]);
      });
    });
    });
    renderStatus();
  }

  /* Mark one fill-in now, as a multiple-choice click is marked: right or
     wrong, with the answer shown, and fixed for the rest of the attempt. */
  function checkFill(i, value) {
    if (fillReview || fillChecked[i] || unitPassed) return;
    if (lockRemaining(KEY.saLock) || lockRemaining(KEY.fullLock)) { sayLock(); return; }
    if (!String(value || "").trim()) {
      var empty = document.querySelector('input[data-fill="' + i + '"]');
      if (empty) empty.focus();
      return;
    }
    fillAnswers[i] = value;
    fillChecked[i] = true;
    saveState();
    renderQuestions();
    // on to the next one still open
    for (var n = i + 1; n < fill.length; n++) {
      if (!fillChecked[n]) { var next = document.querySelector('input[data-fill="' + n + '"]'); if (next) next.focus(); break; }
    }
  }

  /* ---- what the student needs to know before answering more ------------
     Two states used to be silent (Wayne, 5 Oct 2026). A page opened during
     the wait after a failed attempt looked like an open exam whose answers
     ignored every click. And an attempt with too many wrong answers to pass
     could not be changed -- answered questions are fixed -- yet nothing said
     that Submit is what records it and starts the wait, so a student who saw
     three wrong and did not submit was stuck. Both are said at the top of
     the exam, and beside Submit. */
  function lockedMinutes() { return Math.max(lockRemaining(KEY.fullLock), lockRemaining(KEY.saLock)); }
  function wrongMC() {
    if (LIVE) { var lw = 0; mc.forEach(function (q) { var r = live.mcRes[q.qid]; if (r && !r.right) lw++; }); return lw; }
    var c = 0;
    mc.forEach(function (q, i) { var a = mcAnswers[i]; if (a !== null && a !== undefined && a !== answerIndex(q)) c++; });
    return c;
  }
  function wrongFill() {
    if (LIVE) { var lf = 0; fill.forEach(function (q) { var r = live.fillRes[q.qid]; if (r && r.verdict === "wrong") lf++; }); return lf; }
    var c = 0;
    fill.forEach(function (q, i) { if (fillChecked[i] && !unitFillRight(q, fillAnswers[i])) c++; });
    return c;
  }
  // The sections this attempt can no longer pass, or null. Short answer is
  // only known on submit, so it is not judged here.
  function cannotPass() {
    if (unitPassed || graded || lockedMinutes()) return null;
    var en = [], es = [], fr = [];
    if (!mcPassed && mc.length && wrongMC() > mc.length - needMC()) {
      en.push("multiple choice: " + wrongMC() + " wrong, and " + needMC() + " of " + mc.length + " are needed");
      es.push("opción múltiple: " + wrongMC() + " incorrectas, y se necesitan " + needMC() + " de " + mc.length);
      fr.push("choix multiple: " + wrongMC() + " incorrectes ; il faut " + needMC() + " sur " + mc.length);
    }
    if (fillCounts() && !fillReview && fill.length && wrongFill() > fill.length - needFill()) {
      en.push("fill in the blank: " + wrongFill() + " wrong, and " + needFill() + " of " + fill.length + " are needed");
      es.push("complete el espacio: " + wrongFill() + " incorrectas, y se necesitan " + needFill() + " de " + fill.length);
      fr.push("texte à compléter: " + wrongFill() + " incorrectes ; il faut " + needFill() + " sur " + fill.length);
    }
    return en.length ? { en: en.join("; "), es: es.join("; "), fr: fr.join("; ") } : null;
  }
  function lockMessage() {
    var m = lockedMinutes();
    if (!m) return null;
    return lockRemaining(KEY.fullLock)
      ? { en: "Your last attempt did not pass. The exam opens again in " + m + " minute(s), with every question empty. Review the lesson in the meantime.",
          es: "Su último intento no aprobó. El examen se abre de nuevo en " + m + " minuto(s), con todas las preguntas vacías. Mientras tanto, repase la lección.", fr: "Votre dernière tentative a échoué. L'examen sera de nouveau disponible dans " + m + " minute(s), avec les réponses effacées. Révisez la leçon en attendant." }
      : { en: "Your last attempt did not pass. Your multiple choice is passed and kept; the fill-in and short-answer part opens again in " + m + " minute(s). Review the lesson in the meantime.",
          es: "Su último intento no aprobó. Su opción múltiple está aprobada y se conserva; la parte de completar y respuesta corta se abre de nuevo en " + m + " minuto(s). Mientras tanto, repase la lección.", fr: "Votre dernière tentative a échoué. Votre réussite au choix multiple est conservée. La partie écrite sera de nouveau disponible dans " + m + " minute(s). Révisez la leçon en attendant." };
  }
  function cannotPassMessage(c) {
    return { en: "This attempt cannot pass now (" + c.en + "). You may finish the questions for practice. Then press Submit to record the attempt: after a " + lockMinutes() + "-minute wait the exam opens again, empty, and you can retake it.",
             es: "Este intento ya no puede aprobar (" + c.es + "). Puede terminar las preguntas como práctica. Luego pulse Enviar para registrar el intento: después de una espera de " + lockMinutes() + " minuto(s) el examen se abre de nuevo, vacío, y puede volver a presentarlo.", fr: "Cette tentative ne peut plus réussir (" + c.fr + "). Vous pouvez terminer les questions pour vous exercer. Appuyez ensuite sur Envoyer pour enregistrer cette tentative. Après " + lockMinutes() + " minute(s), l'examen sera de nouveau disponible avec les réponses effacées." };
  }
  function notice(msg) {
    return '<p class="cts-exam-status" style="margin:0 0 16px;padding:12px 16px;border-left:4px solid #8a1f1f;background:rgba(138,31,31,.06);color:#8a1f1f;font-weight:600;">' + bi(msg) + "</p>";
  }
  // Fills the notice at the top of the exam, and the line beside Submit
  // unless that holds a graded attempt's result.
  function renderStatus() {
    var top = el("cts-exam-status");
    if (unitPassed) { if (top) top.innerHTML = ""; return; }
    var lockMsg = lockMessage(), c = cannotPass();
    var msg = gradingUnavailableMessage() || lockMsg || (c && cannotPassMessage(c));
    if (top) top.innerHTML = msg ? notice(msg) : "";
    if (graded) return;
    if (msg) say(bi(msg), "#8a1f1f");
    else { var r = resultEl(); if (r && r.textContent && !(LIVE && live && live.working)) say("", "#000"); }
  }
  function sayLock() { var m = lockMessage(); if (m) say(bi(m), "#8a1f1f"); }

  // Once a lock ends, redraw, so disabled fill-ins open again without a reload.
  var unlockTimer = null;
  function redrawAtUnlock() {
    var until = Math.max(parseInt(lsGet(KEY.saLock) || "0", 10), parseInt(lsGet(KEY.fullLock) || "0", 10));
    if (unlockTimer) clearTimeout(unlockTimer);
    if (until > Date.now()) unlockTimer = setTimeout(LIVE ? liveAfterLock : renderQuestions, until - Date.now() + 250);
  }

  // ---- grading -----------------------------------------------------------
  function gradeMC() {
    var c = 0;
    mc.forEach(function (q, i) { if (mcAnswers[i] === answerIndex(q)) c++; });
    return c;
  }
  function needMC() { return Math.ceil(mc.length * PASS_RATIO); }

  function normalise(s) {
    return " " + String(s || "").toLowerCase().normalize("NFC")
      .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ") + " ";
  }
  function keywordPass(ks, answer, minHits, lang) {
    if (!usableKeywords(ks)) return false;
    // Swahili: an apostrophe inside a word may be left out (ng'ombe, ngombe).
    var squeeze = lang === "sw" ? function (t) { return String(t || "").replace(/(\p{L})['\u2019\u02bc\u2018`](?=\p{L})/gu, "$1"); } : function (t) { return t; };
    var a = normalise(fold(squeeze(answer))), hits = 0;
    ks.forEach(function (k) {
      var forms = Array.isArray(k) ? k : [k];
      if (forms.some(function (form) {
        var needle = normalise(fold(squeeze(form))).trim();
        // Existing keywords include stems ("apôtr" matches "apôtres").
        return needle && a.indexOf(needle) !== -1;
      })) hits++;
    });
    return hits >= Math.min(minHits || SA_HIT_MIN, ks.length);
  }
  function shortAnswerRight(q, answer) {
    var ks = q.keywords;
    if (!ks || Array.isArray(ks)) return keywordPass(ks || [], answer, q.minHits);
    var codes = Array.from(new Set([readerLang(), sourceLang()]))
      .filter(function (lang) { return Array.isArray(ks[lang]); });
    // Missing translation keys must not make a required answer a free pass.
    return codes.length > 0 && codes.some(function (lang) {
      return keywordPass(ks[lang], answer, q.minHits, lang);
    });
  }
  function usableKeywords(ks) {
    return Array.isArray(ks) && ks.length > 0 && ks.every(function (k) {
      return (Array.isArray(k) ? k : [k]).some(function (form) {
        return typeof form === "string" && normalise(fold(form)).trim().length > 0;
      });
    });
  }
  function hasShortAnswerGrading(q) {
    if (Array.isArray(q.keywords)) return usableKeywords(q.keywords);
    return !!q.keywords && [readerLang(), sourceLang()].some(function (lang) {
      return usableKeywords(q.keywords[lang]);
    });
  }
  function gradingUnavailableMessage() {
    // Live pages carry no keywords: the server grades, so nothing here is missing.
    if (LIVE || !saCounts() || !sa.some(function (q) { return !hasShortAnswerGrading(q); })) return null;
    return {
      en: "This master's exam is temporarily unavailable because its short-answer grading criteria are incomplete. Your saved work is kept. Please contact info@chapalaseminary.org.",
      es: "Este examen de maestría no está disponible temporalmente porque los criterios de calificación de las respuestas cortas están incompletos. Se conserva su trabajo guardado. Contacte a info@chapalaseminary.org.",
      fr: "Cet examen de master est temporairement indisponible car les critères de notation des réponses courtes sont incomplets. Votre travail enregistré est conservé. Contactez info@chapalaseminary.org."
    };
  }
  function gradeSA() {
    return sa.filter(function (q, i) { return shortAnswerRight(q, saAnswers[i]); }).length;
  }
  // 8 of 10 (Dr. Cook, 21 Dec 2026); the server's number when there is one (worker/grading/rules.js needSa).
  function needSA() {
    if (LIVE && live && live.S && live.S.needs && typeof live.S.needs.sa === "number" && live.S.needs.sa > 0) return live.S.needs.sa;
    return Math.ceil(sa.length * SA_PASS_TENTHS / 10);
  }

  /* A fill-in is right when the student's words, normalised, are exactly the
     answer or one of the accepted alternatives in the requested languages. Exact, not "contains": typing
     every word in the lesson must not score. */
  function fillRight(q, given, codes) {
    var a = bare(given);
    if (!a) return false;
    var acc = q.accept || {};
    codes = codes || ["en", "es"]; // compatibility for the standalone widget
    var forms = [];
    codes.forEach(function (lang) {
      forms = forms.concat(q.answer && q.answer[lang], acc[lang] || []);
    });
    for (var f = 0; f < forms.length; f++) {
      if (forms[f] && bare(forms[f]) === a) return true;
    }
    // Swahili only: an apostrophe inside a word (ng'ombe) may be left out or
    // typed as another mark; "ngombe" is "ng'ombe" (worker/grading/text.js).
    if (codes.indexOf("sw") !== -1) {
      var squeeze = function (s) { return String(s || "").replace(/(\p{L})['\u2019\u02bc\u2018`](?=\p{L})/gu, "$1"); };
      var s = bare(squeeze(given));
      for (var g = 0; g < forms.length; g++) {
        if (forms[g] && bare(squeeze(forms[g])) === s) return true;
      }
    }
    return false;
  }
  function unitFillRight(q, given) {
    // Old pages accepted both EN/ES. Language pages declare sourceLang.
    var codes = !U.sourceLang && ["en", "es"].includes(readerLang())
      ? ["en", "es"] : Array.from(new Set([readerLang(), sourceLang()]));
    return fillRight(q, given, codes);
  }
  /* The words compared, less one leading article on either side: a student
     who writes "a hypocrite" or "la gracia" for "hypocrite" or "gracia" has
     the right answer, and the gap often cannot show which article belongs. */
  /* Accents do not decide a fill-in (Dr. Cook's beta pass, 30 Sept 2026):
     "geografia" is "geografía", "inspiracion" is "inspiración" -- on a phone
     the accent is a long-press away. Both sides are folded the same way, so a
     misspelling still fails ("certexa" is not "certeza"). The tilde of ñ is
     kept: "año" and "ano" are different words. */
  function fold(s) {
    s = String(s || "").toLowerCase();
    if (!s.normalize) return s;
    return s.normalize("NFD").replace(/n\u0303/g, "\u00f1").replace(/(\p{Script=Latin})[\u0300-\u036f]+/gu, "$1").normalize("NFC");
  }
  function bare(s) {
    return normalise(fold(s)).trim().replace(/^(?:a|an|the|el|la|los|las|lo|un|una|unos|unas|le|les|l|une|des) (?=\S)/, "");
  }
  function gradeFill() {
    var c = 0;
    fill.forEach(function (q, i) { if (unitFillRight(q, fillAnswers[i])) c++; });
    return c;
  }
  function needFill() { return Math.ceil(fill.length * PASS_RATIO); }
  function attr(v) {
    return String(v || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  }

  function say(msg, colour) {
    var r = ensureResult();
    if (r) r.innerHTML = '<span style="color:' + colour + '">' + msg + "</span>";
  }

  /* Shadow mode: tell cts-shadow.js what was submitted and what this browser
     decided, so the seminary can have the AI grade the same answers. Grades
     nothing and changes nothing; with no listener it is a no-op. */
  function announce(fillGiven, fillScore, passed) {
    try {
      var answers = [];
      mc.forEach(function (q, i) { if (mcAnswers[i] !== null && mcAnswers[i] !== undefined) answers.push({ kind: "mc", index: i, choice: mcAnswers[i] }); });
      fill.forEach(function (q, i) { if (String(fillGiven[i] || "").trim()) answers.push({ kind: "fill", index: i, answer: fillGiven[i] }); });
      sa.forEach(function (q, i) { if (String(saAnswers[i] || "").trim()) answers.push({ kind: "sa", index: i, answer: saAnswers[i] }); });
      document.dispatchEvent(new CustomEvent("cts:submitted", { detail: { answers: answers, clientResult: {
        passed: !!passed, track: track(),
        mc: { right: gradeMC(), total: mc.length }, fill: { right: fillScore, total: fill.length },
        sa: { right: saCounts() ? gradeSA() : null, total: sa.length } } } }));
    } catch (e) {}
  }

  function submit() {
    if (LIVE) return liveSubmit();
    var unavailable = gradingUnavailableMessage();
    if (unavailable) { say(bi(unavailable), "#8a1f1f"); return; }
    var full = lockRemaining(KEY.fullLock), saOnly = lockRemaining(KEY.saLock);
    if (full || saOnly) {
      var m = full || saOnly;
      say(bi({ en: "Locked. Review the lesson and try again in " + m + " minute(s).",
               es: "Bloqueado. Repase la lección e inténtelo de nuevo en " + m + " minuto(s).", fr: "Examen bloqué. Révisez la leçon et réessayez dans " + m + " minute(s)." }), "#8a1f1f");
      return;
    }

    graded = true;
    // submitting marks every fill-in, answered or not, as Check would
    for (var fi = 0; fi < fill.length; fi++) fillChecked[fi] = true;
    var mcOK = mcPassed || mc.length === 0 || gradeMC() >= needMC();
    var fillOK = !fillCounts() || fill.length === 0 || gradeFill() >= needFill();
    var fillScore = gradeFill();
    var sentFill = fillAnswers.slice();          // for cts-shadow.js, before a failed section is cleared
    if (!fillOK) {
      // shown for review during the lock; the next attempt starts empty
      fillReview = fillAnswers.slice();
      fillAnswers = new Array(fill.length).fill("");
      fillChecked = new Array(fill.length).fill(false);
    }
    var saOK = !saCounts() || sa.length === 0 || gradeSA() >= needSA();
    announce(sentFill, fillScore, mcOK && fillOK && saOK);

    if (mcOK && !mcPassed) { lsSet(KEY.mcPassed, "1"); mcPassed = true; }
    saveState();   // a failed attempt's MC answers are shown now but not kept

    if (mcOK && fillOK && saOK) {
      progress["unit" + U.unit] = true;
      lsSet(KEY.progress, JSON.stringify(progress));
      writeLegacy(U.unit);
      unitPassed = true;
      lsDel(KEY.saLock); lsDel(KEY.fullLock);
      recordCourse();
      var r = ensureResult();
      if (r) r.innerHTML = passedPanel();
      renderPassedBanner();
      var nb = el("nextUnitBtn"); if (nb) nb.disabled = false;
    } else {
      // MC banked but the written part failed: lock only the written part
      applyLock(mcOK ? KEY.saLock : KEY.fullLock);
      var mins = lockMinutes();
      // Name every section that fell short, so the student knows what to retry.
      var en = [], es = [], fr = [];
      if (!mcOK) { en.push("multiple choice " + gradeMC() + "/" + mc.length + ", need " + needMC());
                   es.push("opción múltiple " + gradeMC() + "/" + mc.length + ", necesita " + needMC());
                   fr.push("choix multiple " + gradeMC() + "/" + mc.length + ", requis " + needMC()); }
      if (!fillOK) { en.push("fill in the blank " + fillScore + "/" + fill.length + ", need " + needFill());
                     es.push("complete el espacio " + fillScore + "/" + fill.length + ", necesita " + needFill());
                     fr.push("texte à compléter " + fillScore + "/" + fill.length + ", requis " + needFill()); }
      if (!saOK) { en.push("short answer " + gradeSA() + "/" + sa.length + ", need " + needSA());
                   es.push("respuesta corta " + gradeSA() + "/" + sa.length + ", necesita " + needSA());
                   fr.push("réponse courte " + gradeSA() + "/" + sa.length + ", requis " + needSA()); }
      var part = { en: " — " + en.join("; "), es: " — " + es.join("; "), fr: " — " + fr.join("; ") };
      say(bi({ en: "Not yet" + part.en + ". Review the lesson and try again in " + mins + " minute(s).",
               es: "Aún no" + part.es + ". Repase la lección e inténtelo de nuevo en " + mins + " minuto(s).", fr: "Pas encore réussi" + part.fr + ". Révisez la leçon et réessayez dans " + mins + " minute(s)." }), "#8a1f1f");
      redrawAtUnlock();
    }
    renderQuestions();
  }

  function reset() {
    /* Reset used to clear a failed attempt without the wait: answer, see too
       many wrong, reset, go again. During the wait it now just says so, and
       on an attempt that cannot pass it does what Submit does. */
    if (unitPassed) return;
    if (lockedMinutes()) { renderStatus(); sayLock(); return; }
    if (cannotPass()) { submit(); return; }
    if (LIVE) return liveReset();
    mcAnswers = new Array(mc.length).fill(null);
    saAnswers = new Array(sa.length).fill("");
    fillAnswers = new Array(fill.length).fill("");
    fillChecked = new Array(fill.length).fill(false);
    fillReview = null;
    graded = false;
    lsDel(KEY.state);
    renderQuestions();
    say("", "#000");
  }

  // ---- navigation --------------------------------------------------------
  function wireNav() {
    var p = el("prevUnitBtn"), n = el("nextUnitBtn");
    if (p) {
      if (U.prevHref) p.onclick = function () { location.href = U.prevHref; };
      else p.disabled = true;
    }
    if (n) {
      if (U.nextHref) n.onclick = function () { if (mayGoOn()) location.href = U.nextHref; };
      else n.disabled = true;
    }
    /* Next goes on only once this unit is passed, as it did on the old site
       (Dr. Cook's audit, 30 Sept 2026; Robert's decision, 1 Oct). Like the
       old site, this is the button only: the unit numbers and a typed
       address still open any unit, and the certificate needs every unit. */
    var nx = el("cts-next");
    if (nx) nx.addEventListener("click", function (e) { if (!mayGoOn()) e.preventDefault(); });
  }
  // tester mode (cts-curriculum.js), for the twelve hours it lasts
  function testMode() {
    return lsGet("cts_test_mode") === "1" && Date.now() - (+lsGet("cts_test_mode_at") || 0) < 12 * 3600 * 1000;
  }
  function mayGoOn() {
    if (unitPassed || testMode()) return true;
    // LIVE: a unit submitted and waiting to be graded does not hold the student back
    if (LIVE && live && live.status === "pending") return true;
    alert(pick({ en: "Please pass Unit " + (U.position || U.unit) + " first.",
                 es: "Por favor apruebe la Unidad " + (U.position || U.unit) + " primero.", fr: "Veuillez réussir l’unité " + (U.position || U.unit) + " d’abord." }));
    return false;
  }

  // ======================================================================
  // LIVE MODE (docs/ai-grading.md). Nothing below runs on a shadow-mode page.
  //
  // The browser holds no key and decides nothing. A multiple-choice click, a
  // fill-in and the written answers are each sent to the server, which says
  // what they were worth; this section draws that, and mirrors the outcome
  // into the localStorage keys the certificate pages read. Credit shown here
  // is only ever what a server reply said.
  //
  // What the browser needs from the reply, beyond docs/ai-grading.md section 7,
  // is listed in the "Browser expectations" part of that file.
  // ======================================================================
  var live = {
    S: null,              // the last /api/attempt reply (needs, banked, track...)
    attemptId: null,
    status: "loading",    // loading connecting unregistered ready locked failed pending passed
    mcRes: {},            // qid -> { right, answer (index, -1 when not disclosed), why }
    fillRes: {},          // qid -> { verdict right|wrong|pending, feedback, gradeId, by, answer }
    saRes: {},            // qid -> { verdict met|partly|not_met|pending, feedback, gradeId, banked }
    busy: {},             // qid -> true while a call for it is out
    working: "",          // "reviewing" | "submitting" while the submit steps run
    trouble: null,        // { r, retry }: the last call that did not succeed
    stopPoll: null
  };
  var savedAttempt = saved.attemptId || null;

  var C_GOOD = "#1f6b3b", C_BAD = "#8a1f1f", C_WARN = "#8a5a00", C_GREY = "#555";
  function serverLang() { var l = readerLang(); return l === "en" || l === "es" || l === "fr" || l === "sw" || l === "pt" || l === "ta" || l === "ht" ? l : "en"; }
  function idxOf(a) {
    if (typeof a === "number") return a;
    if (typeof a === "string" && /^\d+$/.test(a)) return +a;
    if (typeof a === "string") return "ABCDEFGH".indexOf(a.toUpperCase());
    return -1;
  }
  function gid(a) { return a.gradeId != null ? a.gradeId : a.grade_id != null ? a.grade_id : null; }
  function info(a) {
    return { verdict: a.verdict, feedback: a.feedback || "", gradeId: gid(a), by: a.gradedBy || a.graded_by || null,
             answer: a.correctAnswer != null ? a.correctAnswer : null, text: a.answerText != null ? a.answerText : a.answer_text != null ? a.answer_text : null,
             banked: !!a.banked };
  }
  function qidIndex(list, qid) { for (var i = 0; i < list.length; i++) if (list[i].qid === qid) return i; return -1; }

  /* Fold verdicts the server has given into what is on screen, without
     disturbing anything it has not mentioned. */
  function absorb(ans) {
    mc.forEach(function (q, i) {
      var a = ans[q.qid];
      if (!a || a.choice == null) return;
      var choice = +a.choice, right = a.verdict ? a.verdict === "right" : !!a.right;
      mcAnswers[i] = choice;
      live.mcRes[q.qid] = { right: right, answer: a.answer != null ? idxOf(a.answer) : (right ? choice : -1), why: a.why == null ? null : a.why };
    });
    fill.forEach(function (q, i) {
      var a = ans[q.qid];
      if (!a || !a.verdict) return;
      fillChecked[i] = true;
      live.fillRes[q.qid] = info(a);
      if (live.fillRes[q.qid].text != null && !String(fillAnswers[i] || "").trim()) fillAnswers[i] = live.fillRes[q.qid].text;
    });
    sa.forEach(function (q, i) {
      var a = ans[q.qid];
      if (!a || !a.verdict) return;
      live.saRes[q.qid] = info(a);
      if (live.saRes[q.qid].text != null && !String(saAnswers[i] || "").trim()) saAnswers[i] = live.saRes[q.qid].text;
    });
  }

  function setLockFrom(lock) {
    var l = G.lockOf(lock);
    lsDel(KEY.saLock); lsDel(KEY.fullLock);
    if (l && l.until > Date.now()) lsSet(l.part === "sa" ? KEY.saLock : KEY.fullLock, String(l.until));
  }

  /* A fresh /api/attempt reply becomes the page's state. */
  function applyAttempt(S) {
    live.S = S; live.attemptId = S.attemptId || null;
    live.mcRes = {}; live.fillRes = {}; live.saRes = {}; live.busy = {};
    live.models = null;          // model answers belong to the passed attempt that earned them
    var banked = S.banked || {}, ans = G.verdictsOf(S), same = !!(savedAttempt && savedAttempt === live.attemptId);
    if (!same) {
      // a new attempt: the multiple choice and fill-ins start empty; written
      // answers keep what was typed, so a retake can rewrite them
      mcAnswers = new Array(mc.length).fill(null);
      fillAnswers = new Array(fill.length).fill("");
      fillChecked = new Array(fill.length).fill(false);
    }
    savedAttempt = live.attemptId;
    graded = false;
    mcPassed = !!banked.mc;
    if (mcPassed) lsSet(KEY.mcPassed, "1"); else lsDel(KEY.mcPassed);
    var whyBy = {};
    ((S.items && S.items.mc) || []).forEach(function (m) { if (m && m.qid) whyBy[m.qid] = m.why; });
    Object.keys(whyBy).forEach(function (k) { if (ans[k] && ans[k].why === undefined) ans[k].why = whyBy[k]; });
    absorb(ans);
    (banked.fill || []).forEach(function (qid) {
      var i = qidIndex(fill, qid);
      if (i >= 0 && !live.fillRes[qid]) { fillChecked[i] = true; live.fillRes[qid] = { verdict: "right", feedback: "", banked: true }; }
    });
    (banked.sa || []).forEach(function (qid) {
      var i = qidIndex(sa, qid);
      if (i < 0) return;
      var r = live.saRes[qid] || (live.saRes[qid] = { verdict: "met", feedback: "" });
      r.banked = true; r.verdict = "met";
    });
    setLockFrom(S.lock);
    saveState();
  }

  /* A reply for a click answered earlier lacks the right answer or the
     explanation: ask again. The server returns the first result for a qid.
     Only for an attempt whose answers the server discloses (one that passed,
     worker/grading/attempts.js disclosureOf): while an attempt is open the
     server says right or wrong and nothing more, and asking again would only
     repeat that (answer-disclosure policy, Wayne, 18 Oct 2026). */
  function fetchMissingMc() {
    if (!live.S || live.S.disclosure !== "review") return;
    mc.forEach(function (q, i) {
      var r = live.mcRes[q.qid];
      if (!r || mcAnswers[i] == null) return;
      if (!((!r.right && r.answer < 0) || r.why === undefined)) return;
      G.calls.mc(live.attemptId, q.qid, mcAnswers[i]).then(function (x) {
        if (!x.ok || !x.data) return;
        r.answer = idxOf(x.data.answer); r.why = x.data.why === undefined ? null : x.data.why;
        if (r.right && r.answer < 0) r.answer = mcAnswers[i];
        renderQuestions();
      });
    });
  }

  function trouble(r, retry) {
    if (G && G.attemptGone && G.attemptGone(r)) retry = liveStart;   // #289: never resend to a closed attempt
    live.working = ""; live.trouble = { r: r, retry: retry };
    live.trouble.auto = recordWhenOpen(r);
    if (G && G.troubleKey(r) === "tooSoon") say("", "#000");
    renderQuestions();
    if (G) G.showExpansion(r, sa.map(function (q, i) { return { qid: q.qid, field: document.querySelector('textarea[data-sa="' + i + '"]') }; }));
  }

  function liveStart() {
    if (live.stopPoll) { live.stopPoll(); live.stopPoll = null; }
    live.trouble = null; live.working = "";
    if (!G) { live.status = "ready"; return trouble({ offline: true }, liveStart); }
    if (!G.registered()) { live.status = "unregistered"; return renderQuestions(); }
    if (unitPassed) { live.status = "passed"; renderQuestions(); return liveReview(); }
    live.status = "connecting";
    renderQuestions();
    var pid = lsGet(KEY.pending);
    (pid ? G.calls.status(pid) : Promise.resolve(null)).then(function (pr) {
      if (pr && pr.unregistered) { live.status = "unregistered"; return renderQuestions(); }
      if (pr && !pr.ok && (pr.offline || pr.status >= 500 || pr.status === 429)) { live.status = "ready"; return trouble(pr, liveStart); }
      if (pr && pr.ok && pr.data) {
        var st = String(pr.data.status || "");
        if (st === "pending") return livePending(pid, pr.data);
        if (st === "passed" || st === "failed") { lsDel(KEY.pending); applyResult(pr.data, true); if (st === "passed") return; }
      } else if (pid) lsDel(KEY.pending);      // an attempt the server no longer knows
      G.calls.attempt(U.scope, serverLang()).then(function (r) {
        if (r.unregistered) { live.status = "unregistered"; return renderQuestions(); }
        if (!r.ok) {
          var lk = r.data && r.data.lock;
          if (lk) {
            setLockFrom(lk); live.S = null; live.status = "locked";
            renderQuestions(); redrawAtUnlock(); return;
          }
          live.status = "ready";
          return trouble(r, liveStart);
        }
        var S = r.data || {};
        if (S.status === "passed") return livePass(S, true);
        if (S.status === "pending" && S.attemptId) return livePending(S.attemptId, S);
        applyAttempt(S);
        live.status = lockedMinutes() ? "locked" : "ready";
        renderQuestions();
        fetchMissingMc();
        redrawAtUnlock();
        autoRecord();          // a pass left unrecorded on an earlier visit
      });
    });
  }

  /* A unit already passed, opened again: the attempt that passed it may be
     reviewed -- its right answers, explanations and model answers, which the
     server sends only for a passed attempt. Nothing is changed by asking; if
     the server does not say "passed", nothing is shown. */
  function liveReview() {
    if (!savedAttempt || !G || !G.calls.status) return;
    var w = writtenOwn();
    (w && G.calls.review ? G.calls.review(savedAttempt, w) : G.calls.status(savedAttempt)).then(function (r) {
      if (!r || !r.ok || !r.data || String(r.data.status || "") !== "passed" || r.data.disclosure !== "review") return;
      absorb(G.verdictsOf(r.data));
      live.models = r.data.models || null;
      renderQuestions();
    }, function () {});
  }

  // the wait after a failed attempt is over: a fresh attempt, with the answers empty
  function liveAfterLock() {
    if (lockedMinutes()) { redrawAtUnlock(); return; }
    graded = false; say("", "#000");
    liveStart();
  }

  // ---- multiple choice: one click, one call ---------------------------------
  function liveMC(i, j) {
    var q = mc[i];
    if (unitPassed || mcPassed || live.status !== "ready" || live.busy[q.qid]) return;
    if (lockedMinutes()) { sayLock(); return; }
    if (mcAnswers[i] !== null && mcAnswers[i] !== undefined) return;
    live.trouble = null; live.busy[q.qid] = true;
    renderQuestions();
    G.calls.mc(live.attemptId, q.qid, j).then(function (r) {
      delete live.busy[q.qid];
      if (!r.ok || !r.data) return trouble(r, function () { live.trouble = null; liveMC(i, j); });
      // The server keeps the first answer for a question. If an earlier click's
      // reply was lost and this one named another option, the reply says which
      // choice is recorded: show that one, never the last click.
      var stored = Number.isInteger(r.data.choice) ? r.data.choice : j;
      mcAnswers[i] = stored;
      var right = !!r.data.right;
      // While the attempt is open the reply is right or wrong only: no right
      // option (-1) and no explanation (answer-disclosure policy).
      live.mcRes[q.qid] = { right: right, answer: r.data.answer != null ? idxOf(r.data.answer) : (right ? stored : -1), why: r.data.why == null ? null : r.data.why };
      saveState();
      renderQuestions();
      autoRecord();
    });
  }

  // ---- one fill-in: Check ---------------------------------------------------
  function liveFill(i, value) {
    var q = fill[i];
    if (fillChecked[i] || unitPassed || live.status !== "ready" || live.busy[q.qid]) return;
    if (lockedMinutes()) { sayLock(); return; }
    if (!String(value || "").trim()) {
      var empty = document.querySelector('input[data-fill="' + i + '"]');
      if (empty) empty.focus();
      return;
    }
    fillAnswers[i] = value; live.trouble = null; live.busy[q.qid] = true;
    saveState();
    renderQuestions();
    G.calls.grade(live.attemptId, [{ qid: q.qid, answer: value }]).then(function (r) {
      delete live.busy[q.qid];
      if (!r.ok || !r.data) return trouble(r, function () { live.trouble = null; liveFill(i, value); });
      absorbGraded(r.data, fill);
      saveState();
      renderQuestions();
      autoRecord();
      for (var n = i + 1; n < fill.length; n++) {
        if (!fillChecked[n]) { var next = document.querySelector('input[data-fill="' + n + '"]'); if (next) next.focus(); break; }
      }
    });
  }
  function absorbGraded(data, list) {
    var by = {};
    (data.items || []).forEach(function (it) { if (it && it.qid) by[it.qid] = it; });
    absorb(by);
    // an item the reply left out stays unchecked: nothing is assumed
    return by;
  }

  /* Record a pass without waiting for Submit (Wayne, 14 Nov 2026). Students
     answered everything, saw every answer marked right, and left without
     pressing Submit, so the pass was never recorded. When the server's own
     verdicts already show every required part complete and at or above 90%,
     submit for them. Written answers that still need grading are never sent
     on the student's behalf: those wait for the student's own Submit. */
  var autoTried = null;
  function readyToRecord() {
    if (!LIVE || live.status !== "ready" || live.working || unitPassed || !live.attemptId) return false;
    if (lockedMinutes() || autoTried === live.attemptId) return false;
    var mcOK = mcPassed;
    if (!mcOK) {
      var right = 0;
      for (var i = 0; i < mc.length; i++) {
        var m = live.mcRes[mc[i].qid];
        if (!m) return false;
        if (m.right) right++;
      }
      mcOK = right >= needMC();
    }
    if (!mcOK) return false;
    if (fillCounts()) {
      var fr = 0;
      for (var f = 0; f < fill.length; f++) {
        var x = live.fillRes[fill[f].qid];
        if (!x || x.verdict === "pending") return false;
        if (x.verdict === "right") fr++;
      }
      if (fr < needFill()) return false;
    }
    if (!saCounts()) {
      // a reflection the student is writing on a track where it is not graded:
      // let them finish it and press Submit to see the model answers beside it
      for (var r = 0; r < sa.length; r++) if (String(saAnswers[r] || "").trim()) return false;
    } else {
      var met = 0;
      for (var k = 0; k < sa.length; k++) {
        var y = live.saRes[sa[k].qid];
        if (!y || y.verdict === "pending") return false;
        if (y.verdict === "met") met++;
      }
      if (met < needSA()) return false;      // every answer graded, 8 of 10 accepted (Dr. Cook, 21 Dec 2026)
    }
    return true;
  }
  /* A master's test finished before its 15 minutes is refused (425). When its
     answers already pass, it is sent again once the time is over. */
  var autoTimer = null;
  function recordWhenOpen(r) {
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    var ms = G && G.tooSoonDelay ? G.tooSoonDelay(r) : null, id = live.attemptId;
    if (ms == null) return false;
    autoTried = null;
    var ready = readyToRecord();
    autoTried = id;
    if (!ready) return false;
    autoTimer = setTimeout(function () {
      autoTimer = null;
      if (live.attemptId !== id) return;
      autoTried = null; autoRecord();
    }, ms);
    return true;
  }
  /* A written answer kept unchanged from a try that did not accept it. */
  function stale(i) {
    return !!(LIVE && G && G.sameAnswer && saCounts() && live.status === "ready" && !unitPassed && !lockedMinutes() &&
      !live.saRes[sa[i].qid] && G.sameAnswer(saAnswers[i], jget(KEY.notMet, {})[i]));
  }
  function keepNotMet() {
    var out = {};
    sa.forEach(function (q, i) {
      var v = live.saRes[q.qid];
      if (v && (v.verdict === "not_met" || v.verdict === "partly")) out[i] = String(saAnswers[i] || "");
    });
    lsSet(KEY.notMet, JSON.stringify(out));
  }
  var staleAsked = null;
  function askStale() {
    if (staleAsked === live.attemptId) return false;
    for (var i = 0; i < sa.length; i++) if (stale(i)) {
      staleAsked = live.attemptId;
      renderQuestions(); say(bi(G.S.staleAsk), C_BAD);
      return true;
    }
    return false;
  }
  function autoRecord() {
    if (!readyToRecord()) return;
    autoTried = live.attemptId;
    say(bi({ en: "Every required answer is in and passing. Recording your result now…",
             es: "Todas las respuestas requeridas están completas y aprobadas. Registrando su resultado…",
             fr: "Toutes les réponses requises sont complètes et réussies. Enregistrement de votre résultat…" }), C_GOOD);
    liveSubmit();
  }

  /* The student's own short answers on a track where they are not graded,
     { qid: text }, each a real attempt. The server sends a model answer only
     beside one of these (#631: a Certificate pass used to send every model
     answer, and master's students harvested them there). */
  function writtenOwn() {
    if (saCounts()) return null;
    var out = {}, any = false;
    sa.forEach(function (q, i) { if (q.qid && attempted(saAnswers[i])) { out[q.qid] = String(saAnswers[i]); any = true; } });
    return any ? out : null;
  }
  /* A passed reflection attempt: ask for the model answers of what was written. */
  function fetchModels(attemptId) {
    var w = writtenOwn();
    if (!w || !attemptId || !G.calls.review) return;
    G.calls.review(attemptId, w).then(function (r) {
      if (!r || !r.ok || !r.data || String(r.data.status || "") !== "passed") return;
      live.models = r.data.models || null;
      renderQuestions();
    }, function () {});
  }

  // ---- Submit: the unchecked fill-ins, the written answers, then the attempt ----
  function liveSubmit() {
    var m = lockedMinutes();
    if (m) {
      say(bi({ en: "Locked. Review the lesson and try again in " + m + " minute(s).",
               es: "Bloqueado. Repase la lección e inténtelo de nuevo en " + m + " minuto(s).", fr: "Examen bloqué. Révisez la leçon et réessayez dans " + m + " minute(s)." }), C_BAD);
      return;
    }
    if (live.status !== "ready" || live.working || unitPassed) return;
    live.trouble = null;
    // an attempt that cannot pass is only being recorded: nothing to rewrite first
    if (!cannotPass() && askStale()) return;
    var fillItems = [], saItems = [];
    fill.forEach(function (q, i) {
      if (!fillChecked[i] && !live.fillRes[q.qid] && String(fillAnswers[i] || "").trim()) fillItems.push({ qid: q.qid, answer: fillAnswers[i] });
    });
    if (saCounts()) sa.forEach(function (q, i) {
      if (!live.saRes[q.qid] && String(saAnswers[i] || "").trim()) saItems.push({ qid: q.qid, answer: saAnswers[i] });
    });
    function again() { live.trouble = null; liveSubmit(); }
    function batch(items, list, working) {
      if (!items.length) return Promise.resolve(true);
      live.working = working; renderQuestions();
      // A full master's exam has ten written answers. Grade at most five per
      // request so one slow model call cannot hold every answer hostage.
      // Every successful chunk must acknowledge each qid before final submit.
      var at = 0;
      function next() {
        if (at >= items.length) return Promise.resolve(true);
        var part = items.slice(at, at + 5);
        return G.calls.grade(live.attemptId, part).then(function (r) {
          /* An attempt that can no longer pass is recorded by Submit, as the
             notice above the exam says; finishing it is optional. A written
             answer too short for the server to grade must not hold that up
             (a master's student stuck on Systematic Theology Unit 2, 13 Dec
             2026): leave those out and record the rest. */
          var short = r && r.status === 422 && r.data && Array.isArray(r.data.needsExpansion) ? r.data.needsExpansion : null;
          if (short && cannotPass()) {
            var kept = items.filter(function (it) { return short.indexOf(it.qid) < 0; });
            if (kept.length < items.length) { items = kept; return next(); }
          }
          if (!r || !r.ok || !r.data || !Array.isArray(r.data.items)) {
            trouble(r || { offline: true }, again); return false;
          }
          var seen = {};
          r.data.items.forEach(function (it) {
            if (it && typeof it.qid === "string" && typeof it.verdict === "string")
              seen[it.qid] = true;
          });
          if (!part.every(function (it) { return seen[it.qid] === true; })) {
            // A 200 response is not proof that every answer was received.
            // Keep the student's work and offer a safe retry, never submit an
            // attempt with an unacknowledged written-answer batch.
            trouble({ status: 502, data: { error: "incomplete grading acknowledgement" } }, again);
            return false;
          }
          absorbGraded(r.data, list); saveState();
          at += part.length;
          return next();
        });
      }
      return next().catch(function () {
        trouble({ offline: true }, again);
        return false;
      });
    }
    live.working = "submitting"; renderQuestions();
    batch(fillItems, fill, "submitting").then(function (ok) {
      return ok ? batch(saItems, sa, "reviewing") : false;
    }).then(function (ok) {
      if (!ok) return;
      live.working = "submitting"; renderQuestions();
      return G.calls.submit(live.attemptId, writtenOwn()).then(function (r) {
        if (!r.ok || !r.data) return trouble(r, again);
        live.working = "";
        applyResult(r.data, false);
      });
    });
  }

  /* The outcome of a submit, or of a poll that found the answer. */
  function applyResult(R, quiet) {
    var ans = G.verdictsOf(R);
    absorb(ans);
    var st = String(R.status || "");
    live.models = R.models || null;
    if (st === "passed") return livePass(R, quiet);
    if (st === "failed") return liveFail(R, quiet);
    return livePending(live.attemptId, R);
  }

  function livePass(R, quiet) {
    unitPassed = true; mcPassed = true; graded = true; live.status = "passed"; live.working = "";
    reassessing = false;
    lsSet(LEVEL_KEY, levelNow());
    progress["unit" + U.unit] = true;
    lsSet(KEY.progress, JSON.stringify(progress));
    writeLegacy(U.unit);
    lsSet(KEY.mcPassed, "1");
    lsDel(KEY.saLock); lsDel(KEY.fullLock); lsDel(KEY.pending); lsDel(KEY.notMet);
    if (live.stopPoll) { live.stopPoll(); live.stopPoll = null; }
    if (R && R.courseDone) recordCourse();       // cts-record.js writes cts_done_codes
    saveState();
    var r = ensureResult();
    if (r) r.innerHTML = passedPanel();
    renderPassedBanner();
    var nb = el("nextUnitBtn"); if (nb) nb.disabled = false;
    if (R && !R.models && R.attemptId) fetchModels(R.attemptId);
    renderQuestions();
  }

  function partText(name, sc, counts) {
    if (!sc || !counts) return null;
    var need = sc.need != null ? sc.need
      : name === "sa" ? Math.ceil(sc.total * SA_PASS_TENTHS / 10) : Math.ceil(sc.total * PASS_RATIO);
    if (sc.right >= need) return null;
    var w = { mc: ["multiple choice", "opción múltiple", "choix multiple"], fill: ["fill in the blank", "complete el espacio", "texte à compléter"],
              sa: ["short answer", "respuesta corta", "réponse courte"] }[name];
    var t = sc.right + "/" + sc.total;
    return { en: w[0] + " " + t + ", need " + need, es: w[1] + " " + t + ", necesita " + need, fr: w[2] + " " + t + ", requis " + need };
  }

  function liveFail(R, quiet) {
    graded = true; live.status = "failed"; live.working = "";
    keepNotMet();
    lsDel(KEY.pending);
    if (live.stopPoll) { live.stopPoll(); live.stopPoll = null; }
    var sc = R.scores, mcS = G.scoreOf(sc, "mc"), fiS = G.scoreOf(sc, "fill"), saS = G.scoreOf(sc, "sa");
    var mcOK = mcPassed || (mcS && mcS.right >= (mcS.need != null ? mcS.need : Math.ceil(mcS.total * PASS_RATIO)));
    if (mcOK && !mcPassed) { mcPassed = true; lsSet(KEY.mcPassed, "1"); }
    var l = G.lockOf(R.lock);
    if (l) setLockFrom(R.lock); else applyLock(mcOK ? KEY.saLock : KEY.fullLock);
    var parts = [partText("mc", mcS, true), partText("fill", fiS, fillCounts()), partText("sa", saS, saCounts())].filter(Boolean);
    var mins = lockedMinutes() || lockMinutes();
    var part = { en: parts.length ? " — " + parts.map(function (p) { return p.en; }).join("; ") : "",
                 es: parts.length ? " — " + parts.map(function (p) { return p.es; }).join("; ") : "",
                 fr: parts.length ? " — " + parts.map(function (p) { return p.fr; }).join("; ") : "" };
    saveState();
    say(bi({ en: "Not yet" + part.en + ". Review the lesson and try again in " + mins + " minute(s).",
               es: "Aún no" + part.es + ". Repase la lección e inténtelo de nuevo en " + mins + " minuto(s).", fr: "Pas encore réussi" + part.fr + ". Révisez la leçon et réessayez dans " + mins + " minute(s)." }), C_BAD);
    redrawAtUnlock();
    renderQuestions();
  }

  function livePending(id, R) {
    live.attemptId = id || live.attemptId;
    graded = true; live.status = "pending"; live.working = "";
    if (live.attemptId) lsSet(KEY.pending, live.attemptId);
    if (R && (R.answered || R.verdicts)) {
      if (!live.S || live.S.attemptId !== live.attemptId) applyAttempt(Object.assign({}, R, { attemptId: live.attemptId }));
      else absorb(G.verdictsOf(R));
    }
    var r = ensureResult();
    if (r) r.innerHTML = '<span style="color:' + C_WARN + '">' + bi(G.S.submittedPending) + "</span>" +
      '<p class="small" style="font-weight:400;color:#000">' + bi(G.S.pendingMore) + "</p>";
    var nb = el("nextUnitBtn"); if (nb) nb.disabled = false;
    if (live.stopPoll) live.stopPoll();
    live.stopPoll = G.poll(live.attemptId, function (reply) {
      var st = String(reply.status || "");
      if (st === "pending" || !st) { absorb(G.verdictsOf(reply)); renderQuestions(); return false; }
      live.stopPoll = null;
      applyResult(reply, false);
      if (st === "passed") { var r2 = ensureResult(); if (r2) r2.insertAdjacentHTML("afterbegin", '<p style="color:' + C_GOOD + '">' + bi(G.S.resultReady) + "</p>"); }
      return true;
    });
    saveState();
    renderQuestions();
  }

  function liveReset() {
    // answered questions are final for the attempt (the server keeps the first answer); typing is not
    saAnswers = saAnswers.map(function (t, i) { return live.saRes[sa[i].qid] ? t : ""; });
    fillAnswers = fillAnswers.map(function (t, i) { return fillChecked[i] ? t : ""; });
    saveState();
    renderQuestions();
    say("", "#000");
  }

  // ---- drawing --------------------------------------------------------------
  function verdictLine(kind, res, item) {
    if (!res) return "";
    var v = res.verdict, cls, colour, label;
    if (v === "right" || v === "met") { cls = "correct"; colour = C_GOOD; }
    else if (v === "partly") { cls = "incorrect"; colour = C_WARN; }
    else if (v === "pending") { cls = ""; colour = C_WARN; }
    else { cls = "incorrect"; colour = C_BAD; }
    label = G.S[v] || G.S.pending;
    var mark = (v === "right" || v === "met") ? "&#10003; " : v === "pending" ? "" : v === "partly" ? "&#9680; " : "&#10007; ";
    var h = '<div class="feedback-text ' + cls + '" style="color:' + colour + '">' + mark + bi(label);
    if (kind === "fill" && v === "pending") h = '<div class="feedback-text" style="color:' + C_WARN + '">' + bi(G.S.savedPending);
    if (res.banked) h += ' <span class="small" style="font-weight:400">· ' + bi(G.S.kept) + "</span>";
    h += "</div>";
    if (res.feedback) h += '<p class="small cts-grade-feedback">' + attr(res.feedback) + "</p>";
    if (res.answer != null && v === "wrong") {
      var a = isLanguageMap(res.answer) ? pick(res.answer) : res.answer;
      h += '<p class="small">' + bi({ en: "Answer: ", es: "Respuesta: ", fr: "Réponse : " }) + attr(a) + "</p>";
    }
    var appealable = (kind === "sa" && (v === "not_met" || v === "partly")) || (kind === "fill" && v === "wrong" && res.by !== "exact" && res.by !== "rule");
    if (appealable && !res.banked && (res.gradeId != null || item.qid)) {
      var ap = { gradeId: res.gradeId, attemptId: live.attemptId, qid: item.qid };
      G.appeal.remember(ap);
      h += G.appeal.html(ap, bi);
    }
    return h;
  }

  function liveNotes() {
    var st = live.status, h = "";
    if (st === "unregistered") h += G ? G.registerHtml(bi, false) : "";
    else if (st === "connecting" || st === "loading") h += '<p class="small" role="status">' + (G ? bi(G.S.connecting) : "") + "</p>";
    if (live.working) h += '<p class="small" role="status" style="font-weight:600">' + bi(live.working === "reviewing" ? G.S.reviewing : G.S.submitting) + "</p>";
    if (live.trouble && G) h += G.troubleHtml(live.trouble.r, bi) + (live.trouble.auto ? '<p class="small cts-auto-wait" role="status" style="font-weight:600">' + bi(G.S.autoWait) + "</p>" : "");
    if (st === "pending") h += '<p class="small" role="status" style="color:' + C_WARN + ';font-weight:600">' + bi(G.S.submittedPending) + "</p>";
    return h;
  }

  /* The last multiple choice is answered (retention, Dec 2026). Below it come
     up to twenty more questions, and the only words on where the attempt
     stands were at the top of the exam and beside Submit: students who had too
     few right to pass, or enough right with other parts still to do, stopped
     here. Says it at this point in the page. Nothing new is disclosed (each
     question already says right or wrong), and nothing is submitted: the
     button only goes to Submit. */
  function afterChoiceNote() {
    if (unitPassed || mcPassed || graded || live.status !== "ready" || lockedMinutes() || !mc.length) return "";
    var right = 0;
    for (var i = 0; i < mc.length; i++) {
      var r = live.mcRes[mc[i].qid];
      if (!r) return "";
      if (r.right) right++;
    }
    var n = mc.length, need = needMC(), wait = lockMinutes(), short = right < need;
    if (!short && !(fillCounts() && fill.length) && !(saCounts() && sa.length)) return "";
    var msg = short
      ? { en: "Multiple choice: " + right + " of " + n + " right, and " + need + " are needed. You may retake the exam. Press Submit at the end; you do not have to finish the other questions first. The exam opens again, empty, after " + wait + " minutes.",
          es: "Opción múltiple: " + right + " de " + n + " correctas, y se necesitan " + need + ". Puede volver a presentar el examen. Pulse Enviar al final; no tiene que terminar antes las demás preguntas. El examen se abre de nuevo, vacío, después de " + wait + " minutos.",
          fr: "Choix multiple : " + right + " bonnes réponses sur " + n + " ; il en faut " + need + ". Vous pouvez repasser l’examen. Appuyez sur Envoyer à la fin ; vous n’avez pas à terminer d’abord les autres questions. L’examen s’ouvre de nouveau, vide, après " + wait + " minutes.",
          pt: "Múltipla escolha: " + right + " de " + n + " corretas, e são necessárias " + need + ". Você pode refazer o exame. Pressione Enviar no final; não é preciso terminar antes as outras perguntas. O exame abre de novo, vazio, depois de " + wait + " minutos.",
          sw: "Maswali ya kuchagua: " + right + " kati ya " + n + " ni sahihi, na " + need + " yanahitajika. Unaweza kurudia mtihani. Bonyeza Wasilisha mwishoni; si lazima umalize maswali mengine kwanza. Mtihani utafunguka tena, ukiwa mtupu, baada ya dakika " + wait + ".",
          ta: "பல்தேர்வு வினாக்கள்: " + n + "-இல் " + right + " சரி; " + need + " தேவை. நீங்கள் தேர்வை மீண்டும் எழுதலாம். இறுதியில் உள்ள «சமர்ப்பி» என்பதை அழுத்துங்கள்; மற்ற வினாக்களை முதலில் முடிக்க வேண்டியதில்லை. " + wait + " நிமிடங்களுக்குப் பிறகு தேர்வு வெறுமையாக மீண்டும் திறக்கும்.",
          ht: "Kesyon chwa miltip: " + right + " sou " + n + " kòrèk, epi fòk ou gen " + need + ". Ou ka repran egzamen an. Peze Soumèt nan fen an; ou pa oblije fini lòt kesyon yo anvan. Egzamen an ap louvri ankò, vid, apre " + wait + " minit." }
      : { en: "Multiple choice: " + right + " of " + n + " right. That is enough to pass this part. The other parts are below. Your checked answers are saved, so you may stop here and come back to finish.",
          es: "Opción múltiple: " + right + " de " + n + " correctas. Es suficiente para aprobar esta parte. Las demás partes están abajo. Sus respuestas ya revisadas quedan guardadas; puede detenerse aquí y volver para terminar.",
          fr: "Choix multiple : " + right + " bonnes réponses sur " + n + ". C’est suffisant pour réussir cette partie. Les autres parties sont ci-dessous. Vos réponses déjà vérifiées sont enregistrées ; vous pouvez vous arrêter ici et revenir pour terminer.",
          pt: "Múltipla escolha: " + right + " de " + n + " corretas. É o suficiente para passar nesta parte. As outras partes estão abaixo. Suas respostas já verificadas ficam salvas; você pode parar aqui e voltar para terminar.",
          sw: "Maswali ya kuchagua: " + right + " kati ya " + n + " ni sahihi. Hayo yanatosha kufaulu sehemu hii. Sehemu nyingine ziko hapa chini. Majibu yako yaliyokwisha kukaguliwa yamehifadhiwa; unaweza kusimama hapa na kurudi kumaliza.",
          ta: "பல்தேர்வு வினாக்கள்: " + n + "-இல் " + right + " சரி. இந்தப் பகுதியில் தேர்ச்சி பெற இது போதும். மற்ற பகுதிகள் கீழே உள்ளன. சரிபார்க்கப்பட்ட உங்கள் விடைகள் சேமிக்கப்பட்டுள்ளன; இங்கே நிறுத்திவிட்டு, பிறகு வந்து முடிக்கலாம்.",
          ht: "Kesyon chwa miltip: " + right + " sou " + n + " kòrèk. Sa ase pou pase pati sa a. Lòt pati yo anba a. Repons ou ki deja tcheke yo anrejistre; ou ka kanpe la epi retounen pou fini." };
    var c = short ? C_BAD : C_GOOD;
    return '<div class="cts-after-mc" role="status" style="margin:16px 0;padding:12px 16px;border-left:4px solid ' + c + '"><p style="margin:0">' + bi(msg) + "</p>" +
      (short ? '<p style="margin:10px 0 0"><button type="button" class="btn" data-cts-go-submit>' +
        bi({ en: "Go to Submit", es: "Ir a Enviar", fr: "Aller à Envoyer", pt: "Ir para Enviar", sw: "Nenda kwenye Wasilisha", ta: "«சமர்ப்பி» பகுதிக்குச் செல்லுங்கள்", ht: "Ale nan Soumèt" }) + "</button></p>" : "") + "</div>";
  }

  function renderLive() {
    var hMc = mcHost(), hSa = saHost();
    var split = hSa && hSa !== hMc;
    var h = hMc || hSa;
    if (!h) return;
    var st = live.status, out = "", outSa = "";
    var show = !(st === "unregistered" || st === "connecting" || st === "loading" || (st === "ready" && !live.S && live.trouble));
    var sb = submitEl();
    if (sb) sb.disabled = !!(live.working || unitPassed || st === "unregistered" || st === "connecting" || st === "loading" || st === "pending");

    // Master's students stopped at the written answers without knowing they
    // were required (production check, 14 Nov 2026): say so before question 1.
    if (show && saCounts() && sa.length && !unitPassed) {
      var nS = needSA(), tS = sa.length;
      out += '<p class="small cts-sa-required" style="border-left:3px solid #8a5a00;padding-left:.6em">' + bi({
        en: "Your program includes " + tS + " written answers at the end of this exam, and " + nS + " of them must meet the standard to pass. Write them in your own words, then press Submit: written answers are graded only when you submit.",
        es: "Su programa incluye " + tS + " respuestas escritas al final de este examen, y " + nS + " deben cumplir el estándar para aprobar. Escríbalas con sus propias palabras y luego pulse Enviar: las respuestas escritas se califican solo al enviar.",
        fr: "Votre programme comprend " + tS + " réponses écrites à la fin de cet examen, et " + nS + " doivent répondre à l’exigence pour réussir. Rédigez-les avec vos propres mots, puis appuyez sur Envoyer : les réponses écrites sont corrigées seulement à l’envoi."
      }) + "</p>";
    }
    if (show && mc.length) {
      if (!split) out += "<h3>" + bi({ en: "Multiple Choice", es: "Opción Múltiple", fr: "Questions à choix multiple" }) + "</h3>";
      if (mcPassed) out += '<p class="small">' + bi(G.S.mcKept) + "</p>";
      mc.forEach(function (q, i) {
        var res = live.mcRes[q.qid], chosen = mcAnswers[i], answered = chosen !== null && chosen !== undefined && !!res;
        var busy = !!live.busy[q.qid];
        var right = answered ? (res.right ? chosen : res.answer) : -1;
        out += '<div class="question" data-mc="' + i + '">';
        out += '<p style="font-weight:bold;">' + (i + 1) + ". " + bi(q.stem || q.text || q.prompt) + "</p>";
        options(q).forEach(function (opt, j) {
          var cls = "option";
          if (chosen === j) cls += " selected";
          if (answered) {
            if (j === right) cls += " correct";
            else if (j === chosen) cls += " wrong";
          }
          out += '<button class="' + cls + '" data-mc="' + i + '" data-opt="' + j + '" type="button"' + (busy ? " disabled" : "") + ">" +
                 "<strong>" + LETTERS(j) + ".</strong> " + bi(document.body.dataset.pageLang && isLanguageMap(q.options) ? Object.fromEntries(Object.keys(q.options).map(function (code) {
                   return [code, q.options[code][j]];
                 })) : opt) + "</button>";
        });
        if (busy) out += '<div class="feedback-text" role="status">' + bi(G.S.checking) + "</div>";
        else if (answered) {
          out += res.right
            ? '<div class="feedback-text correct">' + bi({ en: "&#10003; Correct!", es: "&#10003; ¡Correcto!", fr: "&#10003; Correct !" }) + "</div>"
            : '<div class="feedback-text incorrect">' + (right >= 0
                ? bi({ en: "&#10007; Incorrect. Correct answer: " + LETTERS(right), es: "&#10007; Incorrecto. Respuesta correcta: " + LETTERS(right), fr: "&#10007; Incorrect. Bonne réponse : " + LETTERS(right) })
                : bi({ en: "&#10007; Incorrect.", es: "&#10007; Incorrecto.", fr: "&#10007; Incorrect." })) + "</div>";
          if (res.why) out += '<div class="feedback">' + bi(res.why) + "</div>";
        }
        out += "</div>";
      });
      out += afterChoiceNote();
    }

    if (show && fill.length) {
      var counts = fillCounts(), locked = !!lockedMinutes();
      out += "<h3>" + bi({ en: "Fill in the Blank", es: "Complete el espacio en blanco", fr: "Texte à compléter" }) + "</h3>";
      out += '<p class="small">' + (counts
        ? bi({ en: "Type the missing word or phrase and press Check (or Enter) to see whether it is right. You need " + needFill() + " of " + fill.length + " to pass.",
               es: "Escriba la palabra o frase que falta y pulse Comprobar (o Intro) para ver si es correcta. Necesita " + needFill() + " de " + fill.length + " para aprobar.", fr: "Saisissez le mot ou la phrase qui manque et appuyez sur Vérifier (ou Entrée). Il faut " + needFill() + " bonnes réponses sur " + fill.length + " pour réussir." })
        : bi({ en: "For your own review: these do not count on the Certificate track. Press Check (or Enter) to see whether your answer is right.",
               es: "Para su propio repaso: no cuentan en el trayecto de Certificado. Pulse Comprobar (o Intro) para ver si su respuesta es correcta.", fr: "Pour vous exercer : ces questions ne comptent pas pour le certificat. Appuyez sur Vérifier (ou Entrée) pour vérifier votre réponse." })) + "</p>";
      fill.forEach(function (q, i) {
        var num = i + 1, done = !!fillChecked[i], busy = !!live.busy[q.qid], res = live.fillRes[q.qid];
        var idle = live.status === "ready" && !locked;
        out += '<div class="question" data-fill="' + i + '">';
        out += '<p style="font-weight:bold;">' + num + ". " + bi(q.prompt) + "</p>";
        out += '<input type="text" data-fill="' + i + '" autocomplete="off" autocapitalize="off" spellcheck="false"' +
               ' aria-label="' + pick({ en: "Answer ", es: "Respuesta ", fr: "Réponse " }) + num + '"' +
               ((done || busy || !idle) ? " disabled" : "") +
               ' style="width:100%;max-width:24em;" value="' + attr(fillAnswers[i]) + '" />';
        if (busy) out += ' <span class="small" role="status">' + bi(G.S.checking) + "</span>";
        else if (!done && idle) out += ' <button type="button" class="btn" data-fill-check="' + i + '">' + bi({ en: "Check", es: "Comprobar", fr: "Vérifier" }) + "</button>";
        if (done && res) out += verdictLine("fill", res, q);
        out += "</div>";
      });
    }

    if (show && sa.length) {
      var block = "";
      if (!split) block += "<h3>" + bi({ en: "Short Answer", es: "Respuesta Corta", fr: "Réponse courte" }) + "</h3>";
      block += '<p class="small cts-ai-note">' + bi(saCounts() ? G.S.aiNote : G.S.notGraded) + "</p>";
      block += '<p class="small cts-paste-check">' + bi(G.S.pasteCheck) + "</p>";
      /* On a retake, say plainly how many written answers were kept and how
         many still have to be rewritten (a master's student's report, Dec
         2026: kept answers marked "Meets the standard" read as all ten
         passing). When the kept answers already reach the pass mark (8 of 10
         since 21 Dec 2026, or another part of the exam failed), nothing has to
         be rewritten, and the notice says that instead.
         sw, ta, ht are machine translations, not yet reviewed by a speaker. */
      if (saCounts() && !unitPassed) {
        var nAll = sa.length;
        var nKept = sa.filter(function (q) { var r = live.saRes[q.qid]; return r && r.banked; }).length;
        if (nKept && nKept < nAll) {
          var nLeft = nAll - nKept, nNeed = needSA();
          block += '<p class="small cts-sa-retake" role="status" style="border-left:3px solid #8a5a00;padding-left:.6em;font-weight:bold">' + bi(nKept >= nNeed ? {
            en: nKept + " of your written answers met the standard on your earlier attempt and are kept. That is enough for the written part (" + nNeed + " of " + nAll + "). This unit is not passed yet: complete the other parts of the exam and press Submit.",
            es: nKept + " de sus respuestas escritas cumplieron el estándar en su intento anterior y se conservan. Eso basta para la parte escrita (" + nNeed + " de " + nAll + "). Esta unidad aún no está aprobada: complete las demás partes del examen y pulse Enviar.",
            fr: nKept + " de vos réponses écrites répondaient à l’exigence lors de votre tentative précédente et sont conservées. Cela suffit pour la partie écrite (" + nNeed + " sur " + nAll + "). Cette unité n’est pas encore réussie : terminez les autres parties de l’examen et appuyez sur Envoyer.",
            pt: nKept + " das suas respostas escritas atingiram o padrão na tentativa anterior e foram mantidas. Isso basta para a parte escrita (" + nNeed + " de " + nAll + "). Esta unidade ainda não foi aprovada: complete as outras partes do exame e pressione Enviar.",
            sw: "Majibu yako ya maandishi " + nKept + " yalikidhi kiwango katika jaribio lako la awali na yamehifadhiwa. Hayo yanatosha kwa majibu ya maandishi (" + nNeed + " kati ya " + nAll + "). Sehemu hii ya kozi bado haijafaulu: kamilisha maswali mengine ya mtihani kisha ubonyeze Wasilisha.",
            ta: "உங்கள் எழுத்து விடைகளில் " + nKept + " முந்தைய முயற்சியில் தரத்தை எட்டின; அவை வைக்கப்பட்டுள்ளன. எழுத்துப் பகுதிக்கு இது போதும் (" + nAll + "-இல் " + nNeed + "). இந்த அலகில் நீங்கள் இன்னும் தேர்ச்சி பெறவில்லை: தேர்வின் மற்றப் பகுதிகளை முடித்து «சமர்ப்பி» அழுத்துங்கள்.",
            ht: nKept + " nan repons ou ekri yo te satisfè nòm nan nan tantativ anvan ou, epi yo kenbe yo. Sa ase pou pati ekri a (" + nNeed + " sou " + nAll + "). Ou poko reyisi inite sa a: fini lòt pati egzamen an epi peze Soumèt."
          } : {
            en: nKept + " of your written answers met the standard on your earlier attempt and are kept. This unit is not passed yet: rewrite the other " + nLeft + " and press Submit. You need " + nNeed + " of " + nAll + " to pass.",
            es: nKept + " de sus respuestas escritas cumplieron el estándar en su intento anterior y se conservan. Esta unidad aún no está aprobada: vuelva a escribir las otras " + nLeft + " y pulse Enviar. Necesita " + nNeed + " de " + nAll + " para aprobar.",
            fr: nKept + " de vos réponses écrites répondaient à l’exigence lors de votre tentative précédente et sont conservées. Cette unité n’est pas encore réussie : réécrivez les " + nLeft + " autres et appuyez sur Envoyer. Il en faut " + nNeed + " sur " + nAll + " pour réussir.",
            pt: nKept + " das suas respostas escritas atingiram o padrão na tentativa anterior e foram mantidas. Esta unidade ainda não foi aprovada: reescreva as outras " + nLeft + " e pressione Enviar. Você precisa de " + nNeed + " de " + nAll + " para ser aprovado.",
            sw: "Majibu yako ya maandishi " + nKept + " yalikidhi kiwango katika jaribio lako la awali na yamehifadhiwa. Sehemu hii ya kozi bado haijafaulu: andika upya majibu mengine " + nLeft + " kisha ubonyeze Wasilisha. Unahitaji " + nNeed + " kati ya " + nAll + " ili kufaulu.",
            ta: "உங்கள் எழுத்து விடைகளில் " + nKept + " முந்தைய முயற்சியில் தரத்தை எட்டின; அவை வைக்கப்பட்டுள்ளன. இந்த அலகில் நீங்கள் இன்னும் தேர்ச்சி பெறவில்லை: மீதமுள்ள " + nLeft + " விடைகளை மீண்டும் எழுதி «சமர்ப்பி» அழுத்துங்கள். தேர்ச்சி பெற " + nAll + "-இல் " + nNeed + " தேவை.",
            ht: nKept + " nan repons ou ekri yo te satisfè nòm nan nan tantativ anvan ou, epi yo kenbe yo. Ou poko reyisi inite sa a: reekri lòt " + nLeft + " yo epi peze Soumèt. Ou bezwen " + nNeed + " sou " + nAll + " pou w reyisi."
          }) + "</p>";
        }
      }
      sa.forEach(function (q, i) {
        var res = live.saRes[q.qid], banked = !!(res && res.banked);
        var closed = !!res || live.status !== "ready" || !!lockedMinutes() || unitPassed;
        block += '<div class="question" data-sa="' + i + '">';
        block += '<p style="font-weight:bold;">' + (i + 1) + ". " + bi(q.prompt || q.stem) + "</p>";
        var txt = String(saAnswers[i] || "");
        if (banked && !txt.trim()) block += '<p class="small">' + bi(G.S.keptNoText) + "</p>";
        else block += '<textarea data-sa="' + i + '" rows="4" style="width:100%;"' + (closed ? " readonly" : "") + (banked ? " aria-readonly=\"true\"" : "") + ">" +
                 txt.replace(/</g, "&lt;") + "</textarea>";
        if (stale(i)) block += '<p class="small cts-stale-answer" data-cts-stale="' + i + '" style="color:' + C_BAD + ';font-weight:600">' + bi(G.S.staleNote) + "</p>";
        if (res) block += verdictLine("sa", res, q);
        if (live.models && live.models[q.qid] && attempted(txt)) block += '<div class="model-answer">' + bi(live.models[q.qid]) + "</div>";
        block += "</div>";
      });
      /* Once the unit is passed on a track where written answers do not count,
         locked empty boxes read as a fault: a Certificate student with 20 of 20
         wrote that she "cannot type" (2 Jan 2027). Say that the unit is finished
         and where to go; the questions stay, folded, for study. */
      if (unitPassed && !saCounts()) block = finishedWritten();
      if (split) outSa = block; else out += block;
    }

    h.innerHTML = '<div id="cts-exam-status" role="status"></div><div id="cts-live-notes">' + liveNotes() + "</div>" + out;
    if (split) hSa.innerHTML = outSa;
    var scope = split ? [h, hSa] : [h];
    scope.forEach(function (node) {
      node.querySelectorAll("button.option").forEach(function (b) {
        b.addEventListener("click", function () { liveMC(+b.dataset.mc, +b.dataset.opt); });
      });
      node.querySelectorAll("textarea[data-sa]").forEach(function (t) {
        t.addEventListener("input", function () {
          saAnswers[+t.dataset.sa] = t.value; saveState();
          var note = t.parentNode && t.parentNode.querySelector("[data-cts-stale]");
          if (note && !stale(+t.dataset.sa)) note.remove();
        });
      });
      node.querySelectorAll("input[data-fill]").forEach(function (t) {
        t.addEventListener("input", function () {
          var i = +t.dataset.fill;
          if (fillChecked[i] || unitPassed) return;
          fillAnswers[i] = t.value; saveState();
        });
        t.addEventListener("keydown", function (e) {
          if (e.key === "Enter" || e.keyCode === 13) { e.preventDefault(); liveFill(+t.dataset.fill, t.value); }
        });
      });
      node.querySelectorAll("button[data-fill-check]").forEach(function (b) {
        b.addEventListener("click", function () {
          var i = +b.dataset.fillCheck, t = node.querySelector('input[data-fill="' + i + '"]');
          liveFill(i, t ? t.value : fillAnswers[i]);
        });
      });
      node.querySelectorAll("[data-cts-go-submit]").forEach(function (b) {
        b.addEventListener("click", function () {
          var s = submitEl();
          if (!s) return;
          s.scrollIntoView({ block: "center" });
          s.focus({ preventScroll: true });
        });
      });
      node.querySelectorAll("[data-cts-retry]").forEach(function (b) {
        b.addEventListener("click", function () { var t = live.trouble; live.trouble = null; if (t && t.retry) t.retry(); else liveStart(); });
      });
    });
    renderStatus();
    if (live.working) say(bi(live.working === "reviewing" ? G.S.reviewing : G.S.submitting), C_GREY);
    if (live.trouble) { var tn = el("cts-live-notes"); if (tn && tn.scrollIntoView && !tn.getBoundingClientRect().height) tn.scrollIntoView({ block: "nearest" }); }
  }

  // ---- boot --------------------------------------------------------------
  /* Four courses kept a track picker from their own engines: radio buttons
     (New Testament, Biblical Languages), a drop-down (Ruth & Esther,
     Evangelistic Preaching). None offered the Associate, and none was
     connected to grading -- Ruth & Esther's stored the track as "undefined".
     The track is chosen once, at registration, and the greeting names it, so
     they are hidden (Dr. Cook's audit, 4 Oct 2026). CTSBible's buttons work
     and include the Associate; they stay. */
  function hideOldTrackPickers() {
    function hide(n) { if (n) n.style.display = "none"; }
    hide(el("track-select") && el("track-select").querySelector("input[name=track]") ? el("track-select") : null);
    var r = document.querySelector("input[name=ctsTrack]");
    if (r) for (var p = r.parentNode; p && p !== document.body; p = p.parentNode)
      if (p.className === "track-bar") { hide(p); break; }
    var s = el("trackSel"); if (s) hide(s.parentNode);
    var t = document.querySelector("select#track[onchange]"); if (t) hide(t.parentNode);
  }

  function boot() {
    hideOldTrackPickers();
    renderUnitPills();
    renderRegister();
    wireRegister();
    renderGreeting();
    renderPassedBanner();
    wireNav();
    ensureResult();
    renderQuestions();
    redrawAtUnlock();
    // the countdown in the notice, without redrawing answers being typed
    setInterval(function () { if (lockedMinutes()) renderStatus(); }, 20000);
    /* a course finished before completion moved here. LIVE too: the progress it
       reads is what the server's records restored into this browser (cts-sync.js),
       and it only decides what the certificate pages show. */
    recordCourse();

    if (unitPassed) {
      graded = true;
      var rp = ensureResult();
      if (rp) rp.innerHTML = passedPanel();
      var sbp = submitEl(); if (sbp) sbp.disabled = true;
      var nbp = el("nextUnitBtn"); if (nbp) nbp.disabled = false;
      renderQuestions();
    }
    if (LIVE) {
      if (G) G.appeal.onChange(renderQuestions);
      liveStart();
    }

    /* A control that already calls the engine from an inline onclick must not
       also get a listener. 32 pages (CTSBible, CTSCS, CTSRE) carry
       onclick="grade()" / "submitUnit(n)" / "gradeSA()" -- all of which are
       this same submit() -- so binding here ran it twice per click. The second
       run saw the lockout the first had just applied and replaced the score
       with "Locked. Try again in N minutes", so a student who failed never
       learned how they did. wireLang() already skips inline-onclick controls
       for the same reason. */
    var sb = submitEl(); if (sb && !sb.getAttribute("onclick")) sb.addEventListener("click", submit);
    var rb = resetEl(); if (rb && !rb.getAttribute("onclick")) rb.addEventListener("click", reset);

    // cts-lang.js seeds the language at load; it does not handle clicks
    document.addEventListener("cts:langchange", renderQuestions);
    var g = document.querySelectorAll("button[data-lang], a[data-lang]");
    for (var gi = 0; gi < g.length; gi++) wireLang(g[gi], g[gi].getAttribute("data-lang"));
    for (var ti = 0; ti < LANG_TOGGLE_IDS.length; ti++) {
      var t = el(LANG_TOGGLE_IDS[ti]);
      if (t && !t.getAttribute("data-lang")) wireLang(t, null);      // null: flip
    }
    var byId = { en: ["langBtnEn", "btnEn", "btn-en"], es: ["langBtnEs", "btnEs", "btn-es"],
                 both: ["langBtnBoth", "btnBoth", "btn-both"] };
    for (var k in byId) if (byId.hasOwnProperty(k))
      for (var bi2 = 0; bi2 < byId[k].length; bi2++) {
        var n = el(byId[k][bi2]);
        if (n && !n.getAttribute("data-lang")) wireLang(n, k);
      }
    syncLangControls(langNow());
  }

  var LANG_TOGGLE_IDS = ["langToggleBtn", "langToggle", "langBtn", "btnLang", "lang-toggle"];

  window.CTS_ENGINE = {
    submit: submit, reset: reset, render: renderQuestions,
    // exposed so tests drive the same controls the student does, rather than
    // assuming an element id that only some courses use
    controls: { submit: submitEl, reset: resetEl, result: resultEl, mc: mcHost, sa: saHost },
    // the grader itself, so tools/add-fill-ins.mjs's promise -- every drafted
    // answer passes -- can be checked against the page and not a copy
    fillRight: unitFillRight, shortAnswerRight: shortAnswerRight, normalise: normalise,
    policy: { passRatio: PASS_RATIO, lockMasters: LOCK_MASTERS_MIN, lockCert: LOCK_CERT_MIN },
    live: LIVE ? function () { return live; } : null
  };

  /* ------------------------------------------------------------------ *
   * Compatibility layer
   *
   * Five courses wire their controls with inline onclick attributes that
   * call functions the old per-page engine defined: submitExam(), grade(),
   * setTrack('mdiv') and so on. Publishing those names here keeps those
   * pages working untouched. Editing twenty-odd attributes across their
   * unit pages would risk the lesson content around them for no gain.
   *
   * Only names that are not already taken are defined, so a page that still
   * has its own implementation keeps it.
   * ------------------------------------------------------------------ */
  function define(name, fn) { if (typeof window[name] !== "function") window[name] = fn; }

  define("submitExam", submit);
  define("submitUnit", submit);
  define("grade", submit);
  define("gradeSA", submit);
  define("gradeExam", submit);
  define("resetExam", reset);
  define("resetUnit", reset);
  define("resetMC", reset);
  define("resetMcq", reset);

  /* The page's own language controls come in two shapes, and both used to be
     wired by the per-page inline script that this engine replaced:

       a single toggle  -- #langToggleBtn on 246 pages -- which flips English and
                           Spanish AND swaps its own label between "Español" and
                           "English", so it always names the language it goes to
       a button group   -- [data-lang] on 129 pages -- English / Español / Both,
                           where the chosen button takes an .active class

     The engine published setLang() and toggleLang() as globals for the handful
     of pages carrying an inline onclick, and bound nothing on the rest: pressing
     Español did nothing at all on roughly 440 of the 451 unit pages. It also
     never implemented "both", which those three-button groups depend on. */

  function langNow() {
    if (document.body.classList.contains("lang-both")) return "both";
    return readerLang();
  }

  function applyLang(lang) {
    if (document.body.dataset.pageLang && window.CTSLanguage) {
      if (lang !== readerLang() || lang === "both") window.CTSLanguage.choose(lang);
      else { syncLangControls(lang); renderGreeting(); renderPassedBanner(); renderQuestions(); }
      return;
    }
    lang = languages().includes(lang) || lang === "both" ? lang : sourceLang();
    var b = document.body;
    languages().concat(["both"]).forEach(function (code) { b.classList.remove("lang-" + code); });
    b.classList.add("lang-" + lang);
    b.setAttribute("data-lang", lang);
    /* Tell the document what language it is actually in. The page is served
       with <html lang="en"> whatever the reader picks, so until now a student
       reading in Spanish had every paragraph announced by a screen reader with
       English pronunciation, and search engines were told the same thing. Not
       set for "both", which is a display mode rather than a language and has
       no valid value here. */
    if (lang !== "both") document.documentElement.lang = lang;
    // "both" is a display mode rather than a language, so it must not overwrite
    // the student's remembered choice that cts-lang.js seeds every page from
    if (lang !== "both") { try { lsSet("cts_lang", lang); } catch (e) {} }
    syncLangControls(lang);
    renderGreeting();          // "Welcome, … — Certificate" stayed English (beta pass, 30 Sept)
    renderPassedBanner();
    renderQuestions();
  }

  function syncLangControls(lang) {
    var g = document.querySelectorAll("button[data-lang], a[data-lang]");
    for (var i = 0; i < g.length; i++) {
      var want = g[i].getAttribute("data-lang");
      if (g[i].classList) g[i].classList.toggle("active", want === lang);
      if (g[i].hasAttribute("aria-pressed")) g[i].setAttribute("aria-pressed", String(want === lang));
    }
    for (var j = 0; j < LANG_TOGGLE_IDS.length; j++) {
      var t = el(LANG_TOGGLE_IDS[j]);
      if (t && !t.getAttribute("data-lang")) t.textContent = lang === "es" ? "English" : "Espa\u00f1ol";
    }
  }

  function wireLang(node, lang) {
    // A page that already carries an inline onclick keeps it: binding a second
    // handler would switch twice and look exactly like nothing happening.
    if (!node || node.getAttribute("onclick")) return;
    node.addEventListener("click", function (e) {
      if (node.tagName === "A") e.preventDefault();
      applyLang(lang || ((readerLang() === "es") ? "en" : "es"));
    });
  }
  define("setLang", applyLang);
  define("toggleLang", function () { applyLang((readerLang() === "es") ? "en" : "es"); });

  define("setTrack", function (t) {
    var map = { masters: "mdiv", master: "mdiv", assoc: "ad", associate: "ad", mth: "thm" };
    var v = map[t] || t;
    // Ruth & Esther's old picker called setTrack() with no argument, which
    // stored the track as "undefined"
    if (!v) return;
    lsSet("cts_track", v);
    var st = student();
    if (st) { st.track = v; lsSet("cts_student", JSON.stringify(st)); }
    renderGreeting();
    renderQuestions();
  });

  define("goNext", function () { if (U.nextHref) location.href = U.nextHref; });

  /* Registration field ids differ per course; read whichever are present. */
  function readReg() {
    function val() {
      for (var i = 0; i < arguments.length; i++) {
        var e = el(arguments[i]);
        if (e && typeof e.value === "string" && e.value.trim()) return e.value.trim();
      }
      return "";
    }
    var name = val("regName", "reg-name", "studentName", "m-name", "student-name");
    var email = val("regEmail", "reg-email", "studentEmail", "student-email");
    var error = el("regError");
    function present(ids) {
      for (var i = 0; i < ids.length; i++) if (el(ids[i])) return el(ids[i]);
      return null;
    }
    var countryEl = present(["regCountry", "reg-country", "studentCountry"]);
    var countryMissing = !!(countryEl && !countryEl.value.trim());
    // Email is optional. A blank address enrolls. A filled one must be usable
    // for recovery and a certificate, so a malformed one is not stored.
    var emailOk = !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!name || !emailOk || countryMissing) {
      if (error) {
        error.hidden = false;
        error.innerHTML = !name
          ? bi({ en: "Enter your name to save your registration.", es: "Escriba su nombre para guardar su registro.", fr: "Saisissez votre nom pour enregistrer votre inscription." })
          : (!emailOk
            ? bi({ en: "Leave email blank to enroll, or enter a valid address so we can return your code and deliver a certificate.", es: "Deje el correo en blanco para inscribirse, o escriba una dirección válida para recuperar su código y recibir el certificado.", fr: "Laissez l’adresse e-mail vide pour vous inscrire, ou saisissez une adresse valide afin de récupérer votre code et de recevoir le certificat." })
            : bi({ en: "Select your country. Choose Other if you prefer not to say.", es: "Seleccione su país. Elija Otro si prefiere no decirlo.", fr: "Choisissez votre pays. Choisissez Autre si vous préférez ne pas le dire." }));
      }
      var invalid = el(!name ? "regName" : (!emailOk ? "regEmail" : (countryEl && countryEl.id)));
      if (invalid) { invalid.focus(); invalid.setAttribute("aria-invalid", "true"); }
      return false;
    }
    if (error) error.hidden = true;
    var emailField = el("regEmail");
    if (emailField) emailField.removeAttribute("aria-invalid");
    var st = student() || {};
    st.name = name;
    st.email = email;
    st.country = val("regCountry", "reg-country", "studentCountry") || st.country || "";
    st.track = st.track || track();
    lsSet("cts_student", JSON.stringify(st));
    renderGreeting();
    return true;
  }
  define("saveRegistration", readReg);
  define("saveReg", readReg);
  // Initialize compatibility maps before boot, including when this script is
  // deferred and readyState is already interactive. Wait for later deferred
  // page dependencies too, as the original DOMContentLoaded startup did.
  if (document.readyState === 'loading' || (document.readyState === 'interactive' && document.currentScript && document.currentScript.defer))
    document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
