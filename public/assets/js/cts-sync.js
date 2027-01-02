/* Chapala Theological Seminary — progress sync.
 *
 * localStorage stays in charge. This file mirrors it to the seminary's
 * database so that a cleared browser or a new phone is no longer the end of
 * someone's degree. It is deliberately incapable of making the site worse:
 *
 *   - it never removes anything from localStorage, only adds
 *   - every call is wrapped; failed registration offers a clear retry
 *   - if the API is unreachable, unconfigured, or slow, nothing on the page
 *     waits for it and nothing changes
 *   - it sends only what the student already stored in their own browser
 *
 * It does not patch localStorage or hook the exam engine. It takes a digest of
 * the cts_* keys, and when that digest changes it syncs. Slower than a hook by
 * a few seconds, and it cannot break an exam.
 *
 * Load it deferred, after the engine:
 *     <script src="/assets/js/cts-sync.js" defer></script>
 */
(function () {
  'use strict';

  // Same origin by default. window.CTS_SYNC_API overrides it, which is how
  // the test harness points at a dev server and how a separate API host would.
  var API = (typeof window !== 'undefined' && window.CTS_SYNC_API) || '/api';
  var CODE_KEY = 'cts_student_code';
  /* A registration the seminary paused because this name and email already
     have a record (Wayne, 5 Oct 2026; worker/api.js, register). Holds the
     name and email it was paused for, so a student who corrects either is
     registered as normal. While it holds, nothing is sent: the student
     chooses -- their code by email, or "this is not me" (SEPARATE_KEY). */
  var EXISTING_KEY = 'cts_reg_existing';
  var SEPARATE_KEY = 'cts_reg_separate';
  var POLL_MS = 5000;

  // ---- storage, tolerant of blocked localStorage (some Android webviews) ----
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function keys() { try { return Object.keys(localStorage); } catch (e) { return []; } }
  function parse(s, fallback) { try { var v = JSON.parse(s); return v == null ? fallback : v; } catch (e) { return fallback; } }

  /* The student's registration record, or null when what is saved is not one.
     Two certificate pages used to save a typed name in its place. */
  function record() {
    var v = parse(get('cts_student'), null);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  }

  function available() {
    try { localStorage.setItem('cts_sync_probe', '1'); localStorage.removeItem('cts_sync_probe'); return true; }
    catch (e) { return false; }
  }

  // ---- read the student's state out of the keys the engine already writes --
  //
  // The engine writes two keys per unit, and only one of them means "passed":
  //   cts_<course>_progress       = {"unit3": true, ...}   the unit is passed:
  //                                 every part the student's track requires
  //                                 (multiple choice, and short answer on the
  //                                 master's tracks) reached its mark
  //   cts_<course>_u<N>_mc_passed = "1"                    multiple choice is
  //                                 banked while the rest is still to do
  // Only the progress map is progress. Until 25 Sept 2026 the banked flag was
  // read as well, so a master's student who passed multiple choice and failed
  // short answer reached the seminary's records as having passed the unit,
  // and a restore onto another device marked it complete (Wayne's audit, #2).
  /* ---- the keys the old per-course engines wrote ----------------------
   * Several courses kept progress under another slug or key shape before the
   * unified engine (see LEGACY in cts-engine.js -- the two tables must agree,
   * and tools/verify-legacy-table.mjs checks that they do). Here they matter
   * twice: a browser that only has the old keys must still sync its progress,
   * under the engine's slug; and a restored device must get the old keys
   * written, because the certificate pages read them. */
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
  var LEGACY_SLUG = {};                 // old slug -> engine slug
  Object.keys(LEGACY).forEach(function (c) { if (LEGACY[c].slug) LEGACY_SLUG[LEGACY[c].slug] = c; });

  function legacyUnits(course) {       // units passed under the old keys, by course
    var l = LEGACY[course], out = [];
    if (!l) return out;
    for (var n = 0; n <= 40; n++) {
      var hit = false;
      if (l.flag) { var v = get(l.flag(n)); hit = v === '1' || v === 'true' || v === 'passed'; }
      if (!hit && l.state) { var st = parse(get(l.state), {}) || {}; hit = !!(st[n] && st[n].passed); }
      if (!hit && l.completion) {
        hit = ['', '_cert', '_mdiv', '_thm', '_jts'].some(function (t) { return !!parse(get('cts_genesis_u' + n + '_completion' + t), null); });
      }
      if (hit) out.push(n);
    }
    return out;
  }
  function writeLegacy(course, n) {
    var l = LEGACY[course];
    if (!l) return;
    if (l.slug) {
      set('cts_' + l.slug + '_u' + n + '_mc_passed', '1');
      var lp = parse(get('cts_' + l.slug + '_progress'), {}) || {}; lp['unit' + n] = true;
      set('cts_' + l.slug + '_progress', JSON.stringify(lp));
    }
    if (l.flag) set(l.flag(n), l.value);
    if (l.state) { var st = parse(get(l.state), {}) || {}; st[n] = st[n] || {}; st[n].passed = true; set(l.state, JSON.stringify(st)); }
    if (l.completion && !parse(get('cts_genesis_u' + n + '_completion'), null)) {
      var tr = String(get('cts_track') || 'cert').toLowerCase(); tr = tr === 'mdiv' ? 'mdiv' : (tr === 'thm' || tr === 'mth') ? 'thm' : tr === 'jts' ? 'jts' : 'cert';
      var c = { course: 'genesis', unit: n, completedAt: new Date().toISOString(), track: tr, version: 2 };
      set('cts_genesis_u' + n + '_completion_' + tr, JSON.stringify(c));
      set('cts_genesis_u' + n + '_completion', JSON.stringify(c));
    }
  }

  function snapshot() {
    var student = record();
    var track = get('cts_track');
    var done = parse(get('cts_done_codes'), []);
    var seen = {};
    var progress = [];

    function add(course, unit) {
      course = LEGACY_SLUG[course] || course;          // old slug -> engine slug
      var id = course + '\u0000' + unit;
      if (!seen[id]) { seen[id] = 1; progress.push({ course: course, unit: +unit }); }
    }
    keys().forEach(function (k) {
      var m = /^cts_(.+)_progress$/.exec(k);
      if (!m) return;
      var course = m[1];
      var map = parse(get(k), null);
      if (!map || typeof map !== 'object') return;
      Object.keys(map).forEach(function (uk) {
        var um = /^unit(\d+)$/.exec(uk);
        if (um && map[uk]) add(course, um[1]);
      });
    });
    Object.keys(LEGACY).forEach(function (c) { legacyUnits(c).forEach(function (n) { add(c, n); }); });

    // The certificate pages keep, beside the gating list, the codes finished
    // on a master's track; a degree counts only the courses at its own level,
    // so the track each completion was earned on travels with it.
    // Lowest level first, so a course recorded at several keeps the highest;
    // the Associate's list is new (29 Sept 2026, cts-degrees.js). A code on
    // any list is a completion, as the degree pages count it.
    var tracks = {};
    done = Array.isArray(done) ? done.slice() : [];
    var inDone = {};
    done.forEach(function (c) { inDone[String(c).toUpperCase()] = 1; });
    // The JTS list (cts_jts_done_codes, 2 Dec 2026) first: it is a track of its
    // own, and a course also on a ranked list keeps that level (the server
    // never turns an existing completion into a JTS one either).
    [['cts_jts_done_codes', 'jts'], ['cts_assoc_done_codes', 'assoc'], ['cts_thm_done_codes', 'thm'], ['cts_mdiv_done_codes', 'mdiv']].forEach(function (pair) {
      var list = parse(get(pair[0]), []);
      if (Array.isArray(list)) list.forEach(function (c) {
        var up = String(c).toUpperCase();
        tracks[up] = pair[1];
        if (!inDone[up]) { inDone[up] = 1; done.push(up); }
      });
    });

    // The textbook tests passed (cts-textbook.js keeps one dated key per
    // book); on the master's tracks a course's completion waits for its
    // textbook's, so the pass has to travel with the record (4 Oct 2026).
    var textbooks = [];
    keys().forEach(function (k) {
      var m = /^cts_textbook_([a-z]+)_passed$/.exec(k);
      if (m && get(k)) textbooks.push({ slug: m[1], passedAt: /^\d{4}-\d{2}-\d{2}$/.test(get(k)) ? get(k) + 'T12:00:00.000Z' : undefined });
    });

    return {
      student: student ? {
        name: student.name, email: student.email, country: student.country,
        track: (student.track || track || '').toLowerCase() || undefined,
        // The goal can live only in cts_goal (Change track writes it there);
        // without it an Associate record would be created as Certificate.
        goal: student.goal != null ? student.goal : (get('cts_goal') || undefined), heard: student.heard, bachelor: student.bachelor,
        // Only a deliberate choice (Change track, the sign-up form) may change the
        // track on the record; a routine save from an old device must not (#298).
        trackChange: get('cts_track_change') === '1' || undefined,
      } : null,
      doneCodes: Array.isArray(done) ? done : [],
      completionTracks: tracks,
      // the language the student reads in, for notes the seminary sends them
      lang: (function (l) { return l === 'en' || l === 'es' || l === 'fr' || l === 'sw' || l === 'pt' || l === 'ta' || l === 'ht' ? l : null; })(get('cts_lang')),
      progress: progress,
      textbooks: textbooks,
      // honors readings (cts_honors_v1:<course>): the student's own attestation,
      // kept on the record too so a new browser still shows "with honors"
      honors: keys().filter(function (k) { return /^cts_honors_v1:[A-Za-z0-9]{1,40}$/.test(k) && get(k); })
        .map(function (k) { return { course: k.slice('cts_honors_v1:'.length), data: get(k) }; }),
    };
  }

  function digest(s) {
    return JSON.stringify([
      s.student && [s.student.name, s.student.track, s.student.email, s.student.country, s.student.heard, s.student.bachelor, s.student.goal, !!s.student.trackChange],
      s.doneCodes.slice().sort(),
      Object.keys(s.completionTracks).sort().map(function (k) { return k + ':' + s.completionTracks[k]; }),
      s.progress.map(function (p) { return p.course + ':' + p.unit; }).sort(),
      (s.textbooks || []).map(function (t) { return t.slug; }).sort(),
      s.lang,
      (s.honors || []).map(function (h) { return h.course; }).sort(),
    ]);
  }

  // ---- writing the server's view back, additively only --------------------
  function applyPolicy(state) {
    if (!state || !state.requiredFrom) return;
    var dates = {};
    Object.keys(state.requiredFrom).forEach(function (slug) {
      var date = state.requiredFrom[slug];
      if (typeof date === 'string' && !isNaN(Date.parse(date))) dates[slug] = date;
    });
    set('cts_required_from', JSON.stringify(dates));
    document.dispatchEvent(new CustomEvent('cts-sync-applied'));
  }
  /* The seminary record decides the student's track (#298, #183). A browser
     keeps its own copy only while a change the student made here is on its way;
     otherwise an old phone that still said "Certificate" kept grading a master's
     student at Certificate level. Levels are compared, not spellings: the
     sign-up form saves Associate as "ad", Change track as "cert" + goal "assoc". */
  function trackLevel(t, g) {
    t = String(t || '').toLowerCase(); g = String(g || '').toLowerCase();
    if (t === 'mdiv') return 'mdiv';
    if (t === 'thm' || t === 'mth') return 'thm';
    if (t === 'jts') return 'jts';
    if (t === 'ad' || t === 'assoc' || t === 'associate' || g === 'assoc') return 'assoc';
    return 'cert';
  }
  function adoptTrack(local, server) {
    if (!server || !server.track) return;
    var mine = trackLevel(local.track || get('cts_track'), local.goal != null ? local.goal : get('cts_goal'));
    var theirs = trackLevel(server.track, server.goal);
    if (get('cts_track_change') === '1') {
      if (mine === theirs) { try { localStorage.removeItem('cts_track_change'); } catch (e) {} }
      return;                                    // the student's own change is still on its way
    }
    if (mine === theirs) return;
    // A record whose goal was never set (null, not '') cannot say the student
    // is not Associate: records made before the goal was sent have none. Send
    // this browser's Associate up as the student's choice instead of losing it.
    if (mine === 'assoc' && theirs === 'cert' && server.goal == null) { set('cts_track_change', '1'); return; }
    var token = server.track === 'associate' ? 'ad' : server.track;
    local.track = token; local.goal = server.goal || '';
    set('cts_student', JSON.stringify(local));
    set('cts_track', token);
    set('cts_goal', server.goal || '');
    return true;
  }
  function apply(state) {
    applyPolicy(state);
    if (!state || !state.student) return;
    // What the record gave this browser that it did not have: a unit, a
    // course, a level, a textbook pass or exemption, a track. Not the keys
    // that only mirror those, nor the profile. Pages that decided once as
    // they opened use it to tell whether they now show the wrong thing
    // (cts-certify.js); it is empty on a device that was already up to date.
    var credit = [];
    // Server-owned approval cache: replace or clear it; never send it in snapshot().
    // The degrees on the seminary's register: a master's diploma prints only from
    // here (cts-degrees.js). Replaced each time; a revoked one is gone.
    if (Array.isArray(state.certificates)) {
      var awards = {};
      state.certificates.forEach(function (c) { if (c && !c.revoked_at && c.level !== 'course') awards[c.level] = { date: String(c.issued_at).slice(0, 10), code: c.verify_code }; });
      set('cts_degree_awards', JSON.stringify({ studentId: state.student.id, awards: awards }));
    }
    set('cts_thm_study_plan', JSON.stringify({ studentId: state.student.id, plan: state.thmStudyPlan || null }));
    // A record that is no longer whole starts from the track still saved beside
    // it, so a track change on its way is kept, and takes the rest from the server.
    var local = record();
    if (!local) {
      local = {};
      if (get('cts_student') && get('cts_track')) {
        local.track = get('cts_track');
        if (get('cts_goal') != null) local.goal = get('cts_goal');
      }
    }
    // The server's copy fills gaps; it does not overwrite what this browser
    // has, because this browser is where the student is typing right now.
    ['name', 'email', 'country', 'track', 'goal', 'heard', 'bachelor'].forEach(function (f) {
      if ((f === 'goal' ? local[f] == null : !local[f]) && state.student[f]) local[f] = state.student[f];
    });
    // Confirmation is recorded only by the email challenge. Copy it when the
    // server has it. A payload that omits it must not wipe a local flag.
    if (state.student.email_verified_at) local.email_verified_at = state.student.email_verified_at;
    set('cts_student', JSON.stringify(local));
    if (local.email_verified_at) {
      var confirmed = document.getElementById('cts-email-confirm');
      if (confirmed) confirmed.remove();
    }
    if (!get('cts_track') && state.student.track) set('cts_track', state.student.track);
    if (adoptTrack(local, state.student)) credit.push('track');

    var done = parse(get('cts_done_codes'), []);
    if (!Array.isArray(done)) done = [];
    var added = false;
    (state.doneCodes || []).forEach(function (c) { if (done.indexOf(c) === -1) { done.push(c); added = true; credit.push('done:' + c); } });
    if (added) set('cts_done_codes', JSON.stringify(done));

    // The lists the degree pages count: master's completions by code, and
    // every completion by the name its certificate page wrote. Without these
    // a student restored onto a new device kept their unit progress and lost
    // their degree progress.
    function addTo(key, value) {
      var list = parse(get(key), []);
      if (!Array.isArray(list)) list = [];
      if (list.indexOf(value) === -1) { list.push(value); set(key, JSON.stringify(list)); return true; }
      return false;
    }
    // The level the seminary's record holds for each course, as the server
    // sent it: the unit pages' re-assessment gate (cts-level-gate.js, #351)
    // trusts it over the browser's own lists, which only ever grow.
    if (Array.isArray(state.completions)) {
      // Courses accepted from another school: the degree pages say how many of the total they are (cts-degrees.js).
      set('cts_transfer_codes', JSON.stringify(state.completions.filter(function (c) { return c && c.transfer; }).map(function (c) { return c.code; })));
      var recordLevels = {};
      state.completions.forEach(function (c) { if (c && c.code && c.track) recordLevels[String(c.code).toUpperCase()] = c.jts ? 'jts' : String(c.track).toLowerCase(); });
      set('cts_record_levels', JSON.stringify(recordLevels));
      // Courses the record counts both for the Certificate or Associate and for JTS
      // (27 Dec 2026): the degree pages count them for both (cts-degrees.js).
      set('cts_jts_also', JSON.stringify(state.completions.filter(function (c) { return c && c.jts; }).map(function (c) { return c.code; })));
    }
    // The level each unit was passed at live (#298), kept where the unit page
    // looks for it (cts-engine.js, cts_<course>_u<N>_level). Only raised: a
    // unit the record holds at the master's level is not reopened because the
    // course as a whole is still recorded at a lower one.
    if (Array.isArray(state.unitLevels)) {
      var UR = { cert: 0, assoc: 1, thm: 2, mdiv: 2, jts: 2 };
      state.unitLevels.forEach(function (u) {
        if (!u || !/^[A-Za-z0-9]{1,40}$/.test(String(u.course)) || !(Number(u.unit) > 0) || !(u.track in UR)) return;
        var k = 'cts_' + u.course + '_u' + Number(u.unit) + '_level', cur = get(k);
        if (!(cur in UR) || UR[cur] < UR[u.track] || (u.track === 'jts' && cur !== 'jts')) set(k, u.track);
      });
    }
    (state.completions || []).forEach(function (c) {
      if (!c || !c.code) return;
      var lists = { mdiv: 'cts_mdiv_done_codes', thm: 'cts_thm_done_codes', assoc: 'cts_assoc_done_codes', jts: 'cts_jts_done_codes' };
      if (lists[c.track] && addTo(lists[c.track], c.code)) credit.push(c.track + ':' + c.code);
      if (c.jts && addTo(lists.jts, c.code)) credit.push('jts:' + c.code);
      if (c.name) addTo('cts_degree_courses', c.name);
    });

    (state.progress || []).forEach(function (p) {
      var pk = 'cts_' + p.course + '_progress';
      var map = parse(get(pk), {}) || {};
      if (!map['unit' + p.unit]) { map['unit' + p.unit] = true; set(pk, JSON.stringify(map)); credit.push('unit:' + p.course + ':' + p.unit); }
      var mk = 'cts_' + p.course + '_u' + p.unit + '_mc_passed';
      if (get(mk) !== '1') set(mk, '1');
      writeLegacy(p.course, p.unit);                   // the keys the certificate page reads
    });

    // An honors reading recorded on another device: written here as it was there.
    (state.honors || []).forEach(function (h) {
      if (!h || !/^[A-Za-z0-9]{1,40}$/.test(String(h.course || '')) || typeof h.data !== 'string') return;
      var hk = 'cts_honors_v1:' + h.course;
      if (!get(hk)) set(hk, h.data);
    });

    (state.textbooks || []).forEach(function (t) {
      // a-z, and digits and a hyphen for a paper (elecang1paper) or a course oral (oral-ctsst)
      if (!t || !/^[a-z][a-z0-9-]{1,59}$/.test(String(t.textbook || ''))) return;
      var k = 'cts_textbook_' + t.textbook + '_passed';
      if (!get(k)) { set(k, String(t.passed_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10)); credit.push('textbook:' + t.textbook); }
      addTo('cts_textbooks_passed', t.textbook);
    });

    // The required-reading tests the record does not need of this student: a
    // master's completion of the course it held before the test began to count
    // (9 Oct 2026; worker/awards.js). Kept apart from the passes -- never sent
    // up as one -- so the pages say what the record says (cts-record.js,
    // cts-textbook-gate.js).
    (state.exemptions || []).forEach(function (slug) {
      if (!/^[a-z][a-z0-9-]{1,59}$/.test(String(slug || ''))) return;
      var k = 'cts_textbook_' + slug + '_exempt';
      if (!get(k)) { set(k, 'record'); credit.push('exempt:' + slug); }
    });
    // pages that show something by these keys (the certificate's gate) look again;
    // detail.record says the student's own record arrived (cts-degrees.js), and
    // detail.credit what it brought that this browser lacked (cts-certify.js)
    try { document.dispatchEvent(new CustomEvent('cts-sync-applied', { detail: { record: true, credit: credit } })); } catch (e) {}
  }

  // ---- the network, which is always allowed to fail ------------------------
  function send(path, payload, method) {
    return fetch(API + path, {
      method: method || 'POST',
      headers: { 'content-type': 'application/json' },
      body: payload === undefined ? undefined : JSON.stringify(payload),
      credentials: 'omit',
      keepalive: true,
    }).then(function (r) {
      if (!r.ok) return null;
      return r.json().catch(function () { return null; });
    }).catch(function () { return null; });
  }

  /* The site is deployed without this API, and will be for a while. So the
   * script asks once per tab whether there is an API at all, remembers the
   * answer, and otherwise does nothing: no repeated failing requests, no
   * console noise, and no need to add a script tag on the day the database
   * goes live. When the API appears, this starts working by itself. */
  var API_KEY = 'cts_sync_api';

  /* A student who asked to be forgotten stays forgotten.
   *
   * Deleting the record is not enough on its own. push() registers a new
   * student whenever there is no code, and the name and email are still in
   * this browser, so the very next unit they pass would quietly hand the
   * seminary the same details again and the delete would undo itself. This
   * flag is what makes it stick: set when a record is deleted, and cleared
   * only when the student says, deliberately, that they want to take part
   * again. Nothing reads it but this file. */
  var OFF_KEY = 'cts_sync_off';
  function optedOut() { return get(OFF_KEY) === '1'; }
  var apiCheck = null;
  function apiPresent() {
    if (apiCheck) return apiCheck;
    var cached = null;
    try { cached = sessionStorage.getItem(API_KEY); } catch (e) {}
    if (cached === '1') return (apiCheck = Promise.resolve(true));
    if (cached === '0') return (apiCheck = Promise.resolve(false));
    apiCheck = fetch(API + '/health', { credentials: 'omit' })
      .then(function (r) {
        // An answer, either way, is worth remembering for the session: an API
        // that is there, or one that is not deployed (404). A request that
        // never got an answer -- the student navigated away mid-probe, or the
        // connection dropped -- says nothing about the API, and remembering
        // it as "no API" would silence every page for the rest of the tab.
        // (This page still asks only once; the next page asks again.)
        try { sessionStorage.setItem(API_KEY, r.ok ? '1' : '0'); } catch (e) {}
        return r.ok;
      })
      .catch(function () { return false; });
    return apiCheck;
  }

  var lastDigest = null;
  var inFlight = null;

  /* Something is saved where the record belongs, but no name can be read from
     it. With a student code, the seminary's copy is fetched and put back; if
     it cannot be reached, nothing is changed and the next sync tries again.
     With no code there is no copy: what can still be read is kept, and
     otherwise the course asks the student to register again. The units passed
     are saved under other keys and are not touched. */
  var mending = null;
  function damaged() {
    if (!get('cts_student')) return false;
    var r = record();
    return !r || (!r.name && !!get(CODE_KEY));
  }
  function mend(force) {
    if (mending) return mending;
    if (get(CODE_KEY)) {
      mending = apiPresent().then(function (up) { return up ? restore(get(CODE_KEY)) : null; })
        .then(function (r) { mending = null; return r && r.ok && !damaged() ? syncOnce(force) : null; });
      return mending;
    }
    var raw = get('cts_student'), kept = {};
    ['name', 'email', 'country', 'track', 'goal', 'heard', 'bachelor'].forEach(function (f) {
      var m = new RegExp('"' + f + '":("(?:[^"\\\\]|\\\\.)*")').exec(raw);
      if (m) kept[f] = parse(m[1], '');
    });
    if (!kept.name) return Promise.resolve(null);
    set('cts_student', JSON.stringify(kept));
    return syncOnce(force);
  }

  function syncOnce(force) {
    // A track change must wait for an older snapshot, then send the new one.
    if (inFlight) return inFlight.then(function () { return syncOnce(force); });
    if (!available() || optedOut()) return Promise.resolve(null);
    if (damaged()) return mend(force);
    var snap = snapshot();
    // Nothing to sync until the student has registered in this browser.
    if (!snap.student || !snap.student.name) return Promise.resolve(null);
    // Nor for the placeholder "Course Tester" that tester mode creates: it is
    // not a person, and the seminary's roster (and its notes to students who
    // have gone quiet) must not count it as one.
    if ((record() || {})._tester) return Promise.resolve(null);
    var d = digest(snap);
    if (!force && d === lastDigest) return Promise.resolve(null);

    return apiPresent().then(function (up) { return up ? push(snap, d) : null; });
  }

  function who(student) {
    return String(student.name || '').trim().toLowerCase() + '\u0000' + String(student.email || '').trim().toLowerCase();
  }
  function paused(snap) {
    var held = get(EXISTING_KEY);
    return !!held && !get(CODE_KEY) && held === who(snap.student);
  }

  function push(snap, d) {
    if (inFlight) return inFlight.then(function () { return syncOnce(true); });
    // paused: wait for the student's choice rather than asking again every poll
    if (paused(snap)) { showExisting(); return Promise.resolve(null); }
    var code = get(CODE_KEY);
    var separate = get(SEPARATE_KEY) === who(snap.student);
    var fresh = false;

    var start = code
      ? Promise.resolve(code)
      // An existing student, already part-way through their degree, gets a
      // code on their next visit and their whole localStorage is pushed up.
      // Nobody has to start again, and nobody is asked to do anything.
      : fetch(API + '/register', {
        method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'omit', keepalive: true,
        body: JSON.stringify({
          name: snap.student.name, email: snap.student.email,
          country: snap.student.country, track: snap.student.track || 'cert', goal: snap.student.goal,
          heard: snap.student.heard, bachelor: snap.student.bachelor, lang: snap.lang, separate: separate || undefined,
        }),
      }).then(function (r) {
        if (r.status === 409) { set(EXISTING_KEY, who(snap.student)); showExisting(); return null; }
        if (!r.ok) throw new Error('registration');
        return r.json();
      }).then(function (r) {
        if (!r || !r.code) return null;
        set(CODE_KEY, r.code);
        fresh = true;
        try { localStorage.removeItem(EXISTING_KEY); localStorage.removeItem(SEPARATE_KEY); } catch (e) {}
        return r.code;
      });

    inFlight = start.then(function (c) {
      if (!c) return null;
      return send('/sync', { code: c, student: snap.student, progress: snap.progress,
                             doneCodes: snap.doneCodes, completionTracks: snap.completionTracks,
                             textbooks: snap.textbooks, honors: snap.honors, lang: snap.lang })
        .then(function (state) { return { state: state, code: c }; });
    }).then(function (packed) {
      if (!packed) return null;
      if (packed.state) {
        // A response may queue an explicit Associate reconciliation in apply().
        // Record the digest that was actually sent so the next normal poll
        // detects and transmits that new change instead of swallowing it.
        // The record has now heard this browser's chosen track once. Clear the
        // flag so the record's answer is adopted: a flag kept until the two
        // agreed let two devices overwrite each other's choice for weeks.
        if (snap.student && snap.student.trackChange) { try { localStorage.removeItem('cts_track_change'); } catch (e) {} }
        apply(packed.state); lastDigest = d;
        var problem = document.getElementById('cts-registration-problem');
        if (problem) problem.remove();
      }
      try { offerEmail(packed.code, snap, packed.state, fresh); } catch (e) {}
      return packed.state;
    }).catch(function () { showRegistrationProblem(snap.student); return null; })
      .then(function (r) { inFlight = null; return r; });
    return inFlight;
  }

  function showRegistrationProblem(student) {
    if (!document.body || document.getElementById('cts-registration-problem')) return;
    var note = document.createElement('section');
    note.id = 'cts-registration-problem'; note.className = 'card';
    note.setAttribute('role', 'alert');
    // A blank email is a valid enrollment. This notice is for a failed save,
    // or for an address that was typed but is not usable.
    var malformed = !!(student && student.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.email);
    var words = malformed
      ? { en: 'That email address is not valid. Correct it, or clear it and enroll without one. Your work in this browser is still saved.', es: 'Ese correo no es válido. Corríjalo, o bórrelo e inscríbase sin él. Su trabajo en este navegador sigue guardado.', fr: 'Cette adresse e-mail n’est pas valide. Corrigez-la, ou effacez-la et inscrivez-vous sans elle. Votre travail dans ce navigateur reste enregistré.', sw: 'Anwani hiyo ya barua pepe si sahihi. Isahihishe, au ifute ujisajili bila barua pepe. Kazi yako kwenye kivinjari hiki bado imehifadhiwa.' }
      : { en: 'We could not save your registration with the seminary. Your work is saved in this browser. Please try again.', es: 'No pudimos guardar su registro en el seminario. Su trabajo está guardado en este navegador. Inténtelo de nuevo.', fr: 'Nous n’avons pas pu enregistrer votre inscription au séminaire. Votre travail est enregistré dans ce navigateur. Réessayez.', sw: 'Hatukuweza kuhifadhi usajili wako kwa seminari. Kazi yako imehifadhiwa kwenye kivinjari hiki. Tafadhali jaribu tena.' };
    var text = window.CTSLanguage ? window.CTSLanguage.bi(words) : words.en;
    note.innerHTML = '<p>' + text + '</p>';
    if (malformed) {
      var input = document.createElement('input');
      input.type = 'email'; input.autocomplete = 'email'; input.value = student.email;
      input.setAttribute('aria-label', window.CTSLanguage?.lang === 'fr' ? 'Adresse e-mail' : window.CTSLanguage?.lang === 'sw' ? 'Barua pepe' : window.CTSLanguage?.lang === 'es' ? 'Correo electrónico' : 'Email');
      note.appendChild(input);
    }
    var retry = document.createElement('button'); retry.type = 'button'; retry.className = 'btn';
    var labels = { en: malformed ? 'Save and try again' : 'Try again', es: malformed ? 'Guardar y reintentar' : 'Reintentar', fr: malformed ? 'Enregistrer et réessayer' : 'Réessayer', sw: malformed ? 'Hifadhi na ujaribu tena' : 'Jaribu tena' };
    retry.innerHTML = window.CTSLanguage ? window.CTSLanguage.bi(labels) : labels.en;
    retry.addEventListener('click', function () {
      var input = note.querySelector('input');
      if (input) {
        var value = input.value.trim();
        if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { input.reportValidity(); return; }
        var st = record() || {}; st.email = value;
        set('cts_student', JSON.stringify(st));
      }
      note.remove(); syncOnce(true);
    });
    note.appendChild(retry); document.body.prepend(note);
  }

  /* Confirming an email returns a lost code, sends reminders, and unlocks a
     certificate. It does not gate study. The note is sent once, when the code
     is first issued. A student who already has a code sees the same note and
     chooses when to send it, so opening a lesson does not mail everyone who
     has not confirmed. A failed send leaves the lesson usable. */
  var OFFER_KEY = 'cts_email_offer';
  function sessionGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sessionSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  function words(set) {
    var lang = window.CTSLanguage && window.CTSLanguage.lang;
    return (lang && set[lang]) || set.en;
  }
  function validEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || ''); }
  /* Phones: the full box covered nearly half the screen on every page (audit,
     6 Nov 2026; Wayne chose a small strip). On a narrow screen it starts as one
     line; tapping the line opens the whole box, and × puts it away for this
     visit, exactly as "Keep studying" does. Wider screens keep the full box. */
  /* Tablets (issue #398, Redmi Pad 2): when the on-screen keyboard opens, the
     visible area shrinks to about half the screen, and the floating email box
     sat on top of the answer fields, so a tap meant for a field landed on the
     box. While the student is typing anywhere outside the box, the box steps
     aside (html.cts-typing in cts.css) and comes back when they finish. */
  (function () {
    function typing(el) {
      if (!el || !el.tagName) return false;
      if (el.closest && el.closest('#cts-email-optional, #cts-email-confirm')) return false;
      var t = el.tagName;
      if (t === 'TEXTAREA' || t === 'SELECT' || el.isContentEditable) return true;
      return t === 'INPUT' && !/^(button|submit|reset|checkbox|radio|range|color|file|image|hidden)$/i.test(el.type || '');
    }
    var root = document.documentElement, timer = 0;
    document.addEventListener('focusin', function (e) {
      clearTimeout(timer);
      if (typing(e.target)) root.classList.add('cts-typing');
    });
    document.addEventListener('focusout', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (!typing(document.activeElement)) root.classList.remove('cts-typing'); }, 150);
    });
  })();
  function compactOnPhone(note, code, label) {
    if (!(window.matchMedia && window.matchMedia('(max-width: 700px)').matches)) return;
    var parts = Array.prototype.slice.call(note.children);
    var padding = note.style.padding;
    var strip = document.createElement('div');
    strip.style.cssText = 'display:flex;align-items:center;gap:6px';
    var open = document.createElement('button');
    open.type = 'button';
    open.textContent = '✉ ' + words(label);
    open.setAttribute('aria-expanded', 'false');
    open.style.cssText = 'flex:1;text-align:left;border:0;background:none;padding:4px 2px;font:600 15px/1.3 Georgia,serif;color:#6d2233;cursor:pointer;min-height:36px';
    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', words({ en: 'Close', es: 'Cerrar', fr: 'Fermer', sw: 'Funga' }));
    close.style.cssText = 'border:0;background:none;font:24px/1 Georgia,serif;color:#6d2233;cursor:pointer;min-width:40px;min-height:36px';
    parts.forEach(function (el) { el.style.display = 'none'; });
    note.style.padding = '2px 8px';
    note.style.bottom = '54px'; // above the "Change track" button pinned at the bottom left
    open.addEventListener('click', function () {
      parts.forEach(function (el) { el.style.display = ''; });
      note.style.padding = padding;
      strip.remove();
    });
    close.addEventListener('click', function () { sessionSet('cts_email_dismiss', code); note.remove(); });
    strip.appendChild(open); strip.appendChild(close);
    note.insertBefore(strip, note.firstChild);
  }
  /* A student whose faith is dangerous where they live (Wayne Cook, 25 Dec
     2026). Said on every registration form, under the country, before anything
     is saved. Swahili, Tamil and Creole are machine drafts. */
  function riskNote() {
    var country = document.getElementById('reg-country') || document.getElementById('regCountry') || document.getElementById('studentCountry')
      || document.getElementById('regEmail'); // the Ethics form asks no country
    if (!country || document.getElementById('cts-risk-note')) return;
    var p = document.createElement('p');
    p.id = 'cts-risk-note';
    p.style.cssText = 'margin:0;font:14px/1.45 Georgia,serif;color:inherit;grid-column:1/-1';
    p.textContent = words({
      en: 'If studying with a Christian school could put you in danger, leave the email blank and choose “Other / Prefer not to say” for country. You may also register under another name; your course certificates will show that name, but a degree needs your real one. Keep your student code somewhere safe: without an email we cannot send it to you again. We cannot hide your internet use from other people.',
      es: 'Si estudiar con una escuela cristiana pudiera ponerle en peligro, deje el correo en blanco y elija “Otro / Prefiero no decir” en el país. También puede inscribirse con otro nombre; sus certificados de curso llevarán ese nombre, pero un título requiere su nombre verdadero. Guarde su código de estudiante en un lugar seguro: sin correo no podemos volver a enviárselo. No podemos ocultar a otros su uso de internet.',
      fr: 'Si étudier dans une école chrétienne peut vous mettre en danger, laissez l’adresse e-mail vide et choisissez « Autre / Je préfère ne pas répondre » pour le pays. Vous pouvez aussi vous inscrire sous un autre nom ; vos certificats de cours porteront ce nom, mais un diplôme exige votre vrai nom. Gardez votre code étudiant en lieu sûr : sans adresse e-mail, nous ne pouvons pas vous le renvoyer. Nous ne pouvons pas cacher aux autres votre utilisation d’Internet.',
      pt: 'Se estudar em uma escola cristã puder colocar você em perigo, deixe o e-mail em branco e escolha a opção “Outro / Prefiro não dizer” no país. Você também pode se inscrever com outro nome; seus certificados de curso mostrarão esse nome, mas um diploma exige seu nome verdadeiro. Guarde seu código de estudante em lugar seguro: sem e-mail não podemos enviá-lo novamente. Não podemos esconder de outras pessoas o seu uso da internet.',
      sw: 'Ikiwa kusoma katika shule ya Kikristo kunaweza kukuhatarisha, acha barua pepe wazi na uchague “Nyingine / Sipendi kusema” kwenye nchi. Unaweza pia kujisajili kwa jina lingine; vyeti vyako vya kozi vitaonyesha jina hilo, lakini shahada inahitaji jina lako halisi. Hifadhi msimbo wako wa mwanafunzi mahali salama: bila barua pepe hatuwezi kukutumia tena. Hatuwezi kuficha matumizi yako ya intaneti kwa watu wengine.',
      ta: 'கிறிஸ்தவப் பள்ளியில் படிப்பது உங்களுக்கு ஆபத்தை ஏற்படுத்தக்கூடும் என்றால், மின்னஞ்சலைக் காலியாக விடுங்கள்; நாட்டிற்கு “மற்றவை / சொல்ல விரும்பவில்லை” என்பதைத் தேர்ந்தெடுங்கள். வேறொரு பெயரிலும் நீங்கள் பதிவு செய்யலாம்; உங்கள் பாடநெறிச் சான்றிதழ்களில் அந்தப் பெயரே இருக்கும், ஆனால் பட்டத்திற்கு உங்கள் உண்மையான பெயர் தேவை. உங்கள் மாணவர் குறியீட்டைப் பாதுகாப்பான இடத்தில் வைத்திருங்கள்: மின்னஞ்சல் இல்லாமல் அதை மீண்டும் அனுப்ப முடியாது. உங்கள் இணையப் பயன்பாட்டை மற்றவர்களிடமிருந்து எங்களால் மறைக்க முடியாது.',
      ht: 'Si etidye nan yon lekòl kretyen ka mete ou an danje, kite imèl la vid epi chwazi “Lòt / Mwen pito pa di” pou peyi a. Ou ka enskri tou ak yon lòt non; sètifika kou ou yo ap pote non sa a, men yon diplòm mande vrè non ou. Kenbe kòd etidyan ou yon kote ki an sekirite: san imèl, nou pa ka voye l ba ou ankò. Nou pa ka kache pou lòt moun jan ou sèvi ak entènèt la.'
    });
    country.insertAdjacentElement('afterend', p);
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', riskNote);
    else riskNote();
  }
  function postJson(path, payload) {
    return fetch(API + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'omit',
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (body) { return { ok: r.ok, status: r.status, body: body }; });
    }).catch(function () { return { ok: false, status: 0, body: {} }; });
  }
  function offerEmail(code, snap, state, fresh) {
    if (!code || typeof document === 'undefined' || !document.body) return;
    var email = (snap.student && snap.student.email) || '';
    if (!validEmail(email)) { if (!email) encourageEmail(code); return; }
    var verified = (state && state.student && state.student.email_verified_at) || (record() || {}).email_verified_at;
    var existing = document.getElementById('cts-email-confirm');
    if (verified) { if (existing) existing.remove(); return; }
    if (sessionGet('cts_email_dismiss') === code) return;
    var box = existing || buildEmailBanner(code);
    if (fresh && get(OFFER_KEY) !== code) {
      set(OFFER_KEY, code);
      sendConfirmation(code, email, box);
    }
  }
  /* A student with no address is already enrolled. The note asks for one so a
     lost code can be returned and a certificate delivered. Dismissing it
     leaves study alone. */
  function encourageEmail(code) {
    if (sessionGet('cts_email_dismiss') === code) return;
    if (document.getElementById('cts-email-confirm') || document.getElementById('cts-email-optional')) return;
    var note = document.createElement('section');
    note.id = 'cts-email-optional';
    note.setAttribute('role', 'status');
    note.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:40;margin:0 auto;max-width:720px;padding:12px 14px;background:#fbf6ea;color:#2a241d;border:2px solid #b08324;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.18);font:16px/1.45 Georgia,serif';
    var p = document.createElement('p');
    p.style.margin = '0 0 8px';
    p.textContent = words({
      en: 'Email is optional. Add one so we can return your student code, send reminders, and deliver a certificate. You can enroll and keep studying without it.',
      es: 'El correo es opcional. Añádalo para que podamos devolverle su código de estudiante, enviarle recordatorios y entregarle el certificado. Puede inscribirse y seguir estudiando sin él.',
      fr: 'L’adresse e-mail est facultative. Ajoutez-la afin que nous puissions vous renvoyer votre code étudiant, vous envoyer des rappels et vous remettre un certificat. Vous pouvez vous inscrire et continuer à étudier sans elle.', sw: 'Barua pepe si lazima. Iongeze ili tuweze kukurudishia msimbo wako wa mwanafunzi, kukutumia vikumbusho na kukupa cheti. Unaweza kujisajili na kuendelea kusoma bila barua pepe.'
    });
    var status = document.createElement('p');
    status.className = 'cts-email-status';
    status.style.margin = '0 0 8px';
    var input = document.createElement('input');
    input.type = 'email'; input.autocomplete = 'email'; input.maxLength = 160;
    input.style.cssText = 'width:16em;max-width:100%;margin:0 8px 8px 0;padding:6px 8px;font:16px Georgia,serif';
    input.setAttribute('aria-label', words({ en: 'Email', es: 'Correo electrónico', fr: 'Adresse e-mail', sw: 'Barua pepe' }));
    function button(label, primary) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      b.style.cssText = 'margin:0 8px 8px 0;padding:6px 10px;font:15px Georgia,serif;cursor:pointer;border-radius:8px;border:1px solid #6d2233;background:' + (primary ? '#6d2233' : '#fff') + ';color:' + (primary ? '#fff' : '#6d2233');
      return b;
    }
    var save = button(words({ en: 'Save email', es: 'Guardar correo', fr: 'Enregistrer l’e-mail', sw: 'Hifadhi barua pepe' }), true);
    var keep = button(words({ en: 'Keep studying', es: 'Seguir estudiando', fr: 'Continuer à étudier', sw: 'Endelea kusoma' }), false);
    save.addEventListener('click', function () {
      var value = input.value.trim();
      if (!validEmail(value)) {
        status.textContent = words({
          en: 'Enter a valid email address, or choose Keep studying.',
          es: 'Escriba un correo válido, o elija Seguir estudiando.',
          fr: 'Saisissez une adresse e-mail valide, ou choisissez Continuer à étudier.', sw: 'Andika anwani sahihi ya barua pepe, au chagua Endelea kusoma.'
        });
        return;
      }
      var local = record() || {};
      local.email = value;
      set('cts_student', JSON.stringify(local));
      note.remove();
      syncOnce(true);
    });
    keep.addEventListener('click', function () { sessionSet('cts_email_dismiss', code); note.remove(); });
    note.appendChild(p); note.appendChild(status); note.appendChild(input); note.appendChild(save); note.appendChild(keep);
    compactOnPhone(note, code, { en: 'Add your email (optional)', es: 'Añada su correo (opcional)', fr: 'Ajoutez votre e-mail (facultatif)', sw: 'Ongeza barua pepe yako (si lazima)' });
    document.body.appendChild(note);
  }
  function buildEmailBanner(code) {
    var note = document.createElement('section');
    note.id = 'cts-email-confirm';
    note.setAttribute('role', 'status');
    note.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:40;margin:0 auto;max-width:720px;padding:12px 14px;background:#fbf6ea;color:#2a241d;border:2px solid #b08324;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.18);font:16px/1.45 Georgia,serif';
    var p = document.createElement('p');
    p.style.margin = '0 0 8px';
    p.textContent = words({
      en: 'To start your lesson now, press Keep studying. When you have a moment, confirm your email so we can return your student code, send reminders and deliver a certificate: press Send confirmation, then type the six-digit code from the email and press Enter code.',
      es: 'Para empezar su lección ahora, pulse Seguir estudiando. Cuando tenga un momento, confirme su correo para que podamos devolverle su código de estudiante, enviarle recordatorios y entregarle el certificado: pulse Enviar confirmación, escriba el código de seis dígitos del correo y pulse Introducir código.',
      fr: 'Pour commencer votre leçon maintenant, appuyez sur Continuer à étudier. Quand vous aurez un moment, confirmez votre adresse e-mail afin que nous puissions vous renvoyer votre code étudiant, vous envoyer des rappels et vous remettre un certificat : appuyez sur Envoyer la confirmation, saisissez le code à six chiffres reçu par e-mail, puis appuyez sur Saisir le code.', sw: 'Ili kuanza somo lako sasa, bonyeza Endelea kusoma. Ukipata nafasi, thibitisha barua pepe yako ili tuweze kukurudishia msimbo wako wa mwanafunzi, kukutumia vikumbusho na kukupa cheti: bonyeza Tuma uthibitisho, andika msimbo wa tarakimu sita uliokuja kwenye barua pepe, kisha bonyeza Andika msimbo.'
    });
    var status = document.createElement('p');
    status.className = 'cts-email-status';
    status.style.margin = '0 0 8px';
    var input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'one-time-code';
    input.maxLength = 6;
    input.style.cssText = 'width:8em;margin:0 8px 8px 0;padding:6px 8px;font:16px Georgia,serif';
    input.setAttribute('aria-label', words({ en: 'Six-digit code', es: 'Código de seis dígitos', fr: 'Code à six chiffres', sw: 'Msimbo wa tarakimu sita' }));
    function button(label, primary) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = 'margin:0 8px 8px 0;padding:6px 10px;font:15px Georgia,serif;cursor:pointer;border-radius:8px;border:1px solid #6d2233;background:' + (primary ? '#6d2233' : '#fff') + ';color:' + (primary ? '#fff' : '#6d2233');
      return b;
    }
    // A newcomer's first need is the lesson (Dec 2026: a new student saw four
    // equal choices and could not tell where to begin), so Keep studying comes
    // first and is the filled button; confirming the email is the second step.
    var sendBtn = button(words({ en: 'Send confirmation', es: 'Enviar confirmación', fr: 'Envoyer la confirmation', sw: 'Tuma uthibitisho' }), false);
    var confirmBtn = button(words({ en: 'Enter code', es: 'Introducir código', fr: 'Saisir le code', sw: 'Andika msimbo' }), false);
    var keep = button(words({ en: 'Keep studying', es: 'Seguir estudiando', fr: 'Continuer à étudier', sw: 'Endelea kusoma' }), true);
    var link = document.createElement('a');
    link.href = '/cts-confirm-email.html';
    link.style.color = '#6d2233';
    link.textContent = words({ en: 'Open the confirmation page', es: 'Abrir la página de confirmación', fr: 'Ouvrir la page de confirmation', sw: 'Fungua ukurasa wa uthibitisho' });
    sendBtn.addEventListener('click', function () {
      var local = record() || {};
      sendConfirmation(code, local.email || '', note);
    });
    confirmBtn.addEventListener('click', function () {
      var typed = String(input.value || '').replace(/\D/g, '');
      if (typed.length !== 6) {
        status.textContent = words({
          en: 'Enter the six-digit code from the email.',
          es: 'Escriba el código de seis dígitos del correo.',
          fr: 'Saisissez le code à six chiffres reçu par e-mail.', sw: 'Andika msimbo wa tarakimu sita uliokuja kwenye barua pepe.'
        });
        return;
      }
      postJson('/email/confirm', { code: code, verification: typed }).then(function (r) {
        if (r.ok && r.body && r.body.verified) {
          var local = record() || {};
          local.email_verified_at = new Date().toISOString();
          if (r.body.email) local.email = r.body.email;
          set('cts_student', JSON.stringify(local));
          note.remove();
          return;
        }
        status.textContent = words({
          en: 'That code was not accepted. You can ask for another, or keep studying and try later.',
          es: 'Ese código no fue aceptado. Puede pedir otro, o seguir estudiando e intentarlo más tarde.',
          fr: 'Ce code n’a pas été accepté. Vous pouvez en demander un autre, ou continuer à étudier et réessayer plus tard.', sw: 'Msimbo huo haukukubaliwa. Unaweza kuomba mwingine, au kuendelea kusoma na kujaribu baadaye.'
        });
      });
    });
    keep.addEventListener('click', function () { sessionSet('cts_email_dismiss', code); note.remove(); });
    note.appendChild(p);
    note.appendChild(keep);
    note.appendChild(document.createElement('br'));
    note.appendChild(status);
    note.appendChild(sendBtn);
    note.appendChild(input);
    note.appendChild(confirmBtn);
    note.appendChild(link);
    compactOnPhone(note, code, { en: 'Confirm your email (tap to open)', es: 'Confirme su correo (toque para abrir)', fr: 'Confirmez votre e-mail (touchez pour ouvrir)', sw: 'Thibitisha barua pepe yako (gusa kufungua)' });
    document.body.appendChild(note);
    return note;
  }
  function sendConfirmation(code, email, note) {
    var status = note.querySelector('.cts-email-status');
    if (!validEmail(email)) {
      status.textContent = words({
        en: 'Add a valid email address on your registration, then send the confirmation. Your study in this browser is saved.',
        es: 'Añada un correo válido en su registro y luego envíe la confirmación. Su estudio en este navegador está guardado.',
        fr: 'Ajoutez une adresse e-mail valide à votre inscription, puis envoyez la confirmation. Votre étude dans ce navigateur est enregistrée.', sw: 'Ongeza anwani sahihi ya barua pepe kwenye usajili wako, kisha tuma uthibitisho. Masomo yako kwenye kivinjari hiki yamehifadhiwa.'
      });
      return Promise.resolve();
    }
    status.textContent = words({ en: 'Sending the confirmation…', es: 'Enviando la confirmación…', fr: 'Envoi de la confirmation…', sw: 'Tunatuma uthibitisho…' });
    return postJson('/email/start', { code: code, email: email, lang: get('cts_lang') }).then(function (r) {
      status.textContent = r.ok
        ? words({
          en: 'We sent a six-digit code. Enter it here. Check the spam folder if it is not in your inbox. You can keep studying while you wait.',
          es: 'Enviamos un código de seis dígitos. Escríbalo aquí. Revise la carpeta de correo no deseado si no está en su bandeja. Puede seguir estudiando mientras espera.',
          fr: 'Nous avons envoyé un code à six chiffres. Saisissez-le ici. Vérifiez le dossier des indésirables s’il n’est pas dans votre boîte. Vous pouvez continuer à étudier en attendant.', sw: 'Tumetuma msimbo wa tarakimu sita. Uandike hapa. Kama haumo kwenye kikasha chako, angalia folda ya barua taka (spam). Unaweza kuendelea kusoma ukisubiri.'
        })
        : words({
          en: 'We could not send the confirmation just now. You can keep studying and confirm later from the confirmation page.',
          es: 'No pudimos enviar la confirmación en este momento. Puede seguir estudiando y confirmar más tarde en la página de confirmación.',
          fr: 'Nous n’avons pas pu envoyer la confirmation pour le moment. Vous pouvez continuer à étudier et confirmer plus tard sur la page de confirmation.', sw: 'Hatukuweza kutuma uthibitisho sasa hivi. Unaweza kuendelea kusoma na kuthibitisha baadaye kwenye ukurasa wa uthibitisho.'
        });
    });
  }

  /* The student code travels in a header, not in the address. A header takes
     plain letters only, and a code may be typed with a long dash or a space;
     the server ignores everything but its letters and digits. */
  function codeHeader(c) { return { 'x-cts-code': String(c).replace(/[^0-9A-Za-z]/g, '') }; }

  /* Restore a record onto this device from a student code. This is the whole
   * point of the exercise: a student who lost their browser types their code
   * and their degree comes back. It only ever adds. */
  function restore(rawCode) {
    var c = String(rawCode || '').trim();
    if (!c) return Promise.resolve({ ok: false, error: 'no code given' });
    return fetch(API + '/student', { headers: codeHeader(c), credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (state) {
        if (!state) return { ok: false, error: 'no record for that code' };
        set(CODE_KEY, state.student.id);
        apply(state);
        try { localStorage.removeItem(EXISTING_KEY); localStorage.removeItem(SEPARATE_KEY); } catch (e) {}
        var note = document.getElementById('cts-existing-note'); if (note) note.remove();
        // A successful restore is proof the API is there, whatever an earlier
        // probe concluded.
        apiCheck = Promise.resolve(true);
        try { sessionStorage.setItem(API_KEY, '1'); } catch (e) {}
        lastDigest = null;
        return { ok: true, student: state.student, units: (state.progress || []).length };
      })
      .catch(function () { return { ok: false, error: 'could not reach the seminary' }; });
  }

  /* Delete this student's record at the seminary.
   *
   * The code goes with it. It used to stay behind, which made the delete a
   * lie in two ways at once: the browser still held the student's code, name
   * and email after they had asked to be forgotten, and every poll from then
   * on posted that code to an endpoint that answered 404. Clearing it is also
   * what stops the record coming back -- push() registers a new student only
   * when there is no code, so a code left behind is a code that keeps trying.
   *
   * What this does NOT do is erase the progress saved in this browser. That is
   * a different request -- "stop holding my details" is not "delete my work" --
   * and the page that offers this offers that separately, and says so. */
  function forget() {
    var c = get(CODE_KEY);
    if (!c) return Promise.resolve({ ok: false, error: 'this browser has no student code' });
    return fetch(API + '/student', { method: 'DELETE', headers: codeHeader(c), credentials: 'omit' })
      .then(function (r) {
        if (!r.ok) return { ok: false, error: 'the seminary could not delete that record' };
        try { localStorage.removeItem(CODE_KEY); } catch (e) {}
        try { sessionStorage.removeItem(API_KEY); } catch (e) {}
        set(OFF_KEY, '1');
        lastDigest = null;
        return { ok: true };
      })
      .catch(function () { return { ok: false, error: 'could not reach the seminary' }; });
  }

  /* "Email me my code": sent by the seminary to that address only. The answer
     does not say whether the address has a record. */
  function emailCode(email) {
    var e = String(email || '').trim();
    if (!e) return Promise.resolve({ ok: false, error: 'no email given' });
    return fetch(API + '/code/email', {
      method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'omit',
      body: JSON.stringify({ email: e, lang: get('cts_lang') }),
    }).then(function (r) {
      if (r.ok) return { ok: true };
      return { ok: false, status: r.status, error: r.status === 429 ? 'too many requests' : 'could not send' };
    }, function () { return { ok: false, error: 'could not reach the seminary' }; });
  }
  /* "This is not me": two people share the address and the name. Register
     anyway, once, for exactly this name and email. */
  function registerSeparately() {
    var snap = snapshot();
    if (!snap.student || !snap.student.name) return Promise.resolve(null);
    set(SEPARATE_KEY, who(snap.student));
    try { localStorage.removeItem(EXISTING_KEY); } catch (e) {}
    var note = document.getElementById('cts-existing-note'); if (note) note.remove();
    return syncOnce(true);
  }
  function existing() {
    var snap = snapshot();
    return !!(snap.student && snap.student.name && paused(snap));
  }
  /* Pages without their own place for this (every page but the front page
     and Save & Restore, which show the full choice) get one line pointing to
     where the choice is made. */
  function showExisting() {
    if (typeof document === 'undefined' || !document.body) return;
    if (document.getElementById('reg-code') || document.getElementById('code-card')) {
      try { document.dispatchEvent(new CustomEvent('cts-sync-existing')); } catch (e) {}
      return;
    }
    if (document.getElementById('cts-existing-note')) return;
    var d = document.createElement('div');
    d.id = 'cts-existing-note';
    d.setAttribute('role', 'status');
    d.style.cssText = 'margin:0;padding:10px 16px;background:#fbf6ea;color:#2a241d;border-bottom:2px solid #b08324;font:15px/1.5 Georgia,serif;text-align:center';
    var link = function (t) { return '<a href="/cts-backup.html" style="color:#6d2233;font-weight:700">' + t + '</a>'; };
    var words = {
      en: 'You already have a student record under this name and email. ' + link('Continue with it') + ' so this progress is kept with it.',
      es: 'Ya tiene un registro de estudiante con este nombre y correo. ' + link('Contin\u00fae con \u00e9l') + ' para que este progreso se guarde en \u00e9l.',
      fr: 'Un dossier \u00e9tudiant existe d\u00e9j\u00e0 sous ce nom et cette adresse e-mail. ' + link('Continuez avec ce dossier') + ' pour que cette progression y soit conserv\u00e9e.',
      sw: 'Tayari una kumbukumbu ya mwanafunzi kwa jina hili na barua pepe hii. ' + link('Endelea nayo') + ' ili maendeleo haya yahifadhiwe pamoja nayo.'
    };
    d.innerHTML = window.CTSLanguage ? window.CTSLanguage.bi(words)
      : '<span class="lang-en en en-only">' + words.en + '</span><span class="lang-es es es-only">' + words.es + '</span>';
    document.body.insertBefore(d, document.body.firstChild);
  }

  // ---- when to sync --------------------------------------------------------
  function schedule() {
    fetch(API + '/health', { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; }).then(applyPolicy).catch(function () {});
    syncOnce(true);
    setInterval(function () { if (!document.hidden) syncOnce(false); }, POLL_MS);
    // A student who passes a unit and immediately closes the tab is exactly
    // the person this whole file exists for.
    document.addEventListener('visibilitychange', function () { if (document.hidden) syncOnce(false); });
    window.addEventListener('pagehide', function () { syncOnce(false); });
  }

  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', schedule);
  else schedule();

  window.CTS_SYNC = {
    /* Is there an API at all? The pages that show a student their code use
       this to stay hidden until the database is live, rather than offering a
       recovery that cannot work yet. Resolves to a boolean, never rejects. */
    available: apiPresent,
    code: function () { return get(CODE_KEY); },
    snapshot: snapshot,
    sync: function () { return syncOnce(true); },
    restore: restore,
    forget: forget,
    // a paused registration (this name and email already have a record)
    existing: existing,
    emailCode: emailCode,
    registerSeparately: registerSeparately,

    /* Whether this browser is holding back from the seminary, and the way
       back. A student who deleted their record and later wants their work
       kept again has to be able to say so; an opt-out with no way out is not
       a choice, it is a trap. rejoin() only permits syncing again -- it sends
       nothing by itself, so the student's next passed unit is what registers
       them, exactly as it would for anyone new. */
    optedOut: optedOut,
    rejoin: function () {
      try { localStorage.removeItem(OFF_KEY); } catch (e) {}
      apiCheck = null;
      try { sessionStorage.removeItem(API_KEY); } catch (e) {}
      return true;
    },
  };
})();
