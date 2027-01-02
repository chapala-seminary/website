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
 *
 * The browser keeps the level in lists beside cts_done_codes:
 * cts_assoc_done_codes (since 29 Sept), cts_thm_done_codes, cts_mdiv_done_codes,
 * cts_jts_done_codes (2 Dec 2026).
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
  var JTS_REQUIRED = ["CTSOTS", "CTSNT", "CTSST", "CTSHERMENEUTICS", "CTSCH", "CTSAL", "CTSCS", "CTSAPOL", "WISESPEAK", "CTSCE", "CTSMISSIONS", "CTSEVANGELISM", "CTSWORSHIP", "CTSPM", "COUNSELING", "ETHICS", "CTSBIBLE", "CTSROMANS", "CTSJOHN", "CTSHS", "CTSST2C", "CTSLA", "CTSGENESIS"];
  // required but not credited by JTS: CTS's bridging courses (worker/awards.js JTS_BRIDGING)
  var JTS_BRIDGING = ["CTSST2C", "CTSLA", "CTSGENESIS"];
  // a place either of two courses fills, and the courses only JTS students take, with the
  // page each opens on (worker/awards.js JTS_EITHER and onlyTrack)
  var JTS_EITHER = { CTSST2C: ["CTSST2"] };
  var JTS_ONLY = { CTSST2C: "CTSST2CCourse.html" };
  var JTS_ELECTIVE_POOL = [];
  var JTS_ELECTIVES = 0;
  var DEGREES = {
    certificate: { courses: 12, core: FOUNDATION, levels: ["cert", "assoc", "thm", "mdiv"] },
    associate:   { courses: 25, core: FOUNDATION, levels: ["assoc", "thm", "mdiv"] },
    thm:         { courses: 15, core: FOUNDATION, levels: ["thm", "mdiv"] },
    mdiv:        { courses: 30, core: MDIV_CORE,  levels: ["thm", "mdiv"] },
    jts:         { courses: JTS_REQUIRED.length + JTS_ELECTIVES, core: JTS_REQUIRED, pool: JTS_ELECTIVE_POOL, poolNeeded: JTS_ELECTIVES, levels: ["jts"] }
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
       only. It counts here only if a ranked list also holds it, or the record
       counts the course for both (cts_jts_also, 27 Dec 2026). */
    var jts = jtsCodes(), both = {};
    list("cts_jts_also").forEach(function (raw) { var c = canonical(raw); if (c) both[c.code] = true; });
    [["cts_done_codes", "cert"], ["cts_assoc_done_codes", "assoc"],
     ["cts_thm_done_codes", "thm"], ["cts_mdiv_done_codes", "mdiv"]].forEach(function (p) {
      list(p[0]).forEach(function (raw) {
        var c = canonical(raw);
        if (!c) return;
        if (p[1] === "cert" && jts[c.code] && !both[c.code] && !c.level) return;
        if (JTS_ONLY[c.code]) return;   // counts toward the JTS award alone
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
    var have = jtsCodes(), by = {};
    Object.keys(JTS_EITHER).forEach(function (listed) {
      if (have[listed]) return;
      JTS_EITHER[listed].forEach(function (c) { if (have[c] && !have[listed]) { have[listed] = true; by[listed] = c; } });
    });
    var missing = d.core.filter(function (c) { return !have[c]; });
    var pool = d.pool.filter(function (c) { return d.core.indexOf(c) === -1; });
    var electives = pool.filter(function (c) { return have[c]; }).length;
    var count = d.core.length - missing.length + Math.min(electives, d.poolNeeded);
    shown.jts = sig(count, missing.length);
    return {
      degree: "jts", count: count, required: d.courses, have: have, by: by,
      core: d.core, coreDone: d.core.length - missing.length, missing: missing,
      pool: pool, poolSet: pool.length > 0 || !d.poolNeeded, electives: electives, electivesNeeded: d.poolNeeded,
      earned: missing.length === 0 && (!d.poolNeeded || (pool.length > 0 && electives >= d.poolNeeded))
    };
  }

  /* "Includes 3 courses accepted from another school", under the total on the
     Th.M. and M.Div. pages. The list is the seminary's record (cts-sync.js). */
  function transferNote() {
    var total = document.getElementById("totalNum"), grid = document.getElementById("reqGrid");
    if (!total || !grid) return;
    // Only those counted in this total: one accepted at a lower level is not.
    var counted = list(/MDiv/i.test(location.pathname) ? "cts_mdiv_done_codes" : "cts_thm_done_codes").map(function (c) { return String(c).toUpperCase(); });
    var n = list("cts_transfer_codes").filter(function (c) { return counted.indexOf(String(c).toUpperCase()) !== -1; }).length, note = document.getElementById("cts-transfer-note");
    if (!n) { if (note) note.remove(); return; }
    if (!note) { note = document.createElement("p"); note.id = "cts-transfer-note"; grid.parentNode.insertBefore(note, grid); }
    var say = { en: "Includes " + n + (n === 1 ? " course" : " courses") + " accepted from another school.",
      es: "Incluye " + n + (n === 1 ? " curso reconocido" : " cursos reconocidos") + " de otra institución.",
      fr: "Comprend " + n + (n === 1 ? " cours reconnu" : " cours reconnus") + " d’un autre établissement." };
    note.innerHTML = window.CTSLanguage ? window.CTSLanguage.bi(say) : '<span class="lang-en">' + say.en + '</span><span class="lang-es">' + say.es + '</span>';
  }
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("DOMContentLoaded", transferNote);
    document.addEventListener("cts-sync-applied", transferNote);
  }

  /* A master's-level diploma (Th.M., M.Div., JTS) can be printed only once the
     degree is on the seminary's register. Finishing the courses is not enough:
     the degree oral comes first (Dr. Cook, 5 Dec 2026). Until 2 Jan 2027 these
     pages said "ready to print", and offered the PDF, as soon as the courses
     were done. The register is the Worker's; cts-sync.js and cts-certify.js
     keep this browser's copy, bound to the student code. */
  var ON_REGISTER = { thm: true, mdiv: true, jts: true };
  function awarded(degree) {
    try {
      var c = JSON.parse(get("cts_degree_awards") || "null");
      return c && c.studentId === get("cts_student_code") && c.awards && c.awards[degree] || null;
    } catch (e) { return null; }
  }
  function printable(degree) {
    if (!ON_REGISTER[degree]) { var st = status(degree); return !!(st && st.earned); }
    return !!awarded(degree);
  }
  function longDate(iso) {
    var d = new Date(String(iso).slice(0, 10) + "T12:00:00"), o = { year: "numeric", month: "long", day: "numeric" };
    return { en: d.toLocaleDateString("en-US", o), es: d.toLocaleDateString("es-MX", o), fr: d.toLocaleDateString("fr-FR", o) };
  }
  function words(o) { return window.CTSLanguage ? window.CTSLanguage.bi(o) : '<span class="lang-en">' + o.en + '</span><span class="lang-es">' + o.es + '</span>'; }
  function gate(degree) {
    var ok = printable(degree), a = awarded(degree), st = status(degree);
    var b = document.getElementById("printBtn"), s = document.getElementById("status"), d = document.getElementById("certDate");
    if (b) b.disabled = !ok;
    document.body.classList.toggle("cts-not-awarded", !ok);
    if (!document.getElementById("cts-not-awarded-css")) {
      var css = document.createElement("style"); css.id = "cts-not-awarded-css";
      css.textContent = "@media print{body.cts-not-awarded main,#cts-email-optional,#cts-email-confirm{display:none!important}}";
      document.head.appendChild(css);
    }
    if (ok && d && a) d.innerHTML = words(longDate(a.date));
    if (s && ok && a) {
      s.className = "status eligible";
      s.innerHTML = words({
        en: "This degree has been awarded. It is ready to print.",
        es: "Este título ha sido otorgado. Está listo para imprimir.",
        fr: "Ce diplôme a été décerné. Il est prêt à être imprimé.",
        sw: "Shahada hii imetolewa. Iko tayari kuchapishwa.",
        pt: "Este grau foi concedido. Está pronto para imprimir.",
        ta: "இந்தப் பட்டம் வழங்கப்பட்டுள்ளது. அச்சிடத் தயாராக உள்ளது.",
        ht: "Yo bay diplòm sa a. Li pare pou enprime."
      });
    } else if (s && st && st.earned && get("cts_textbook_oral-degree-" + degree + "_passed")) {
      // passed, and not on the register yet: being registered, or waiting for review (cts-certify.js says which)
      s.className = "status eligible";
      s.innerHTML = words({
        en: "Your courses and the degree oral exam are complete. You can print your diploma after the degree is awarded.",
        es: "Sus cursos y el examen oral de grado están completos. Podrá imprimir su diploma cuando el título se haya otorgado.",
        fr: "Vos cours et l’examen oral de diplôme sont terminés. Vous pourrez imprimer votre diplôme une fois qu’il aura été décerné.",
        sw: "Kozi zako na mtihani wa mdomo wa shahada vimekamilika. Utaweza kuchapisha shahada yako baada ya kutolewa.",
        pt: "Seus cursos e o exame oral de grau estão completos. Você poderá imprimir o diploma depois que o grau for concedido.",
        ta: "உங்கள் பாடநெறிகளும் பட்டத்திற்கான வாய்மொழித் தேர்வும் நிறைவடைந்துள்ளன. பட்டம் வழங்கப்பட்ட பிறகு உங்கள் பட்டயத்தை அச்சிடலாம்.",
        ht: "Kou ou yo ak egzamen oral diplòm nan fini. W ap ka enprime diplòm ou apre yo fin bay li."
      });
    } else if (s && st && st.earned) {
      s.className = "status eligible";
      s.innerHTML = words({
        en: "Your courses are complete. Before the degree is awarded, you need to pass the degree oral exam. You can print your diploma after the degree is awarded.",
        es: "Sus cursos están completos. Antes de que se otorgue el título, debe aprobar el examen oral de grado. Podrá imprimir su diploma cuando el título se haya otorgado.",
        fr: "Vos cours sont terminés. Avant que le diplôme soit décerné, vous devez réussir l’examen oral de diplôme. Vous pourrez l’imprimer une fois qu’il aura été décerné.",
        sw: "Kozi zako zimekamilika. Kabla shahada haijatolewa, unahitaji kufaulu mtihani wa mdomo wa shahada. Utaweza kuchapisha shahada yako baada ya kutolewa.",
        pt: "Seus cursos estão completos. Antes que o grau seja concedido, você precisa ser aprovado no exame oral de grau. Você poderá imprimir o diploma depois que o grau for concedido.",
        ta: "உங்கள் பாடநெறிகள் நிறைவடைந்துள்ளன. பட்டம் வழங்கப்படுவதற்கு முன், பட்டத்திற்கான வாய்மொழித் தேர்வில் நீங்கள் தேர்ச்சி பெற வேண்டும். பட்டம் வழங்கப்பட்ட பிறகு உங்கள் பட்டயத்தை அச்சிடலாம்.",
        ht: "Kou ou yo fini. Anvan yo bay diplòm nan, ou bezwen pase egzamen oral diplòm nan. W ap ka enprime diplòm ou apre yo fin bay li."
      }) + ' <a href="/CTSOralExam.html?degree=' + degree + '">' + words({
        en: "Take the degree oral exam", es: "Presentar el examen oral de grado", fr: "Passer l’examen oral de diplôme",
        sw: "Fanya mtihani wa mdomo wa shahada", pt: "Fazer o exame oral de grau", ta: "பட்டத்திற்கான வாய்மொழித் தேர்வை எழுதுங்கள்", ht: "Pase egzamen oral diplòm nan" }) + "</a>";
    }
    return ok;
  }
  /* The record arrives, or the degree is registered, after the page has drawn. */
  if (typeof document !== "undefined" && document.addEventListener) ["cts-sync-applied", "cts-degree-awarded"].forEach(function (ev) {
    document.addEventListener(ev, function () {
      var m = /CTS(ThM|MDiv|JTS)Certificate(\.html)?$/i.exec(location.pathname);
      if (m) gate(m[1].toLowerCase());
    });
  });

  window.CTSDegrees = {
    awarded: awarded, printable: printable, gate: gate,
    FOUNDATION: FOUNDATION, MDIV_CORE: MDIV_CORE, DEGREES: DEGREES,
    JTS_REQUIRED: JTS_REQUIRED, JTS_BRIDGING: JTS_BRIDGING, JTS_EITHER: JTS_EITHER, JTS_ONLY: JTS_ONLY, JTS_ELECTIVE_POOL: JTS_ELECTIVE_POOL, JTS_ELECTIVES: JTS_ELECTIVES, jtsCodes: jtsCodes,
    studyPlan: studyPlan, grandfather: grandfather, levels: levels, status: status, goalIsAssoc: goalIsAssoc
  };
})();
