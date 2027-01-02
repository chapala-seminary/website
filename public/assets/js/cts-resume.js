/* "Continue where you left off" on the front page (retention, Dec 2026).
 *
 * Most students who register open a lesson that day and answer nothing. One
 * who came back to the front page was told only "Already registered on this
 * device", with no way back to that lesson except to find it in the catalog.
 *
 * A unit page notes, in this browser only, which unit was opened last
 * (cts_last_unit). The front page then links a registered student to it, or
 * to the next unit once that one is passed. It is a link and nothing more:
 * no credit, record or course order depends on it, and nothing is sent.
 */
(function () {
  "use strict";
  var KEY = "cts_last_unit", PAGE = /^CTS\w*Unit\d+\.html$/;
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function json(k) { try { return JSON.parse(get(k) || "null") || {}; } catch (e) { return {}; } }
  function base(h) { return String(h || "").split(/[?#]/)[0].split("/").pop(); }

  var WORDS = {
    en: "Continue where you left off", es: "Continúe donde se quedó", fr: "Reprenez là où vous en étiez",
    pt: "Continue de onde parou", sw: "Endelea ulipoishia", ta: "விட்ட இடத்திலிருந்து தொடருங்கள்", ht: "Kontinye kote ou te rive a", id: "Lanjutkan dari tempat Anda berhenti"
  };
  var UNIT = { en: "Unit", es: "Unidad", fr: "Unité", pt: "Unidade", sw: "Sehemu ya", ta: "அலகு", ht: "Inite", id: "Unit" };

  /* Where to go on: { page, n } or null. */
  function target() {
    var l = json(KEY);
    if (!PAGE.test(l.page || "")) return null;
    if (json("cts_" + l.course + "_progress")["unit" + l.unit] !== true) return { page: l.page, n: l.n };
    return PAGE.test(l.next || "") ? { page: l.next, n: l.nextN } : null;
  }

  function note(U) {
    var page = base(location.pathname);
    if (!/\.html$/.test(page)) page += ".html";
    if (!PAGE.test(page)) return;
    var next = base(U.nextHref), m = /Unit(\d+)\.html$/.exec(next);
    try {
      localStorage.setItem(KEY, JSON.stringify({ page: page, course: U.course, unit: U.unit, n: U.position || U.unit,
        next: m ? next : null, nextN: m ? U.nextPosition || +m[1] : null }));
    } catch (e) {}
  }

  function show() {
    var box = document.getElementById("reg-confirm"), s = json("cts_student"), t = target();
    var old = document.getElementById("cts-resume");
    if (old) old.remove();
    if (!box || !s.name || s._tester || !t) return;
    // The course's own card gives its name and the link in the page's language.
    var stem = t.page.replace(/\d+\.html$/, ""), card = null;
    document.querySelectorAll("a.course[href]").forEach(function (a) {
      if (!card && base(a.getAttribute("href")).replace(/\d+\.html$/, "") === stem) card = a;
    });
    var lang = (window.CTSLanguage && window.CTSLanguage.lang) || (document.body.classList.contains("lang-es") ? "es" : "en");
    var title = card && card.querySelector(".c-title"), p = document.createElement("p"), a = document.createElement("a");
    p.id = "cts-resume";
    p.style.margin = "12px 0 0";
    a.href = card ? card.getAttribute("href").replace(/[^\/]*$/, "") + t.page : t.page;
    a.style.cssText = "color:#e9c877;font-weight:700";
    a.textContent = (WORDS[lang] || WORDS.en) + ": ";
    if (title) {
      Array.prototype.forEach.call(title.childNodes, function (n) { a.appendChild(n.cloneNode(true)); });
      a.appendChild(document.createTextNode(", "));
    }
    a.appendChild(document.createTextNode((UNIT[lang] || UNIT.en) + " " + t.n));
    p.appendChild(a);
    box.parentNode.insertBefore(p, box.nextSibling);
  }

  if (window.CTS_UNIT) note(window.CTS_UNIT);
  else if (document.getElementById("reg-confirm")) show();
  window.CTSResume = { target: target, note: note, show: show };
})();
