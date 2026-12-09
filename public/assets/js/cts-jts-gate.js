/* The JTS Transfer Associate is open on the test site only, until the JTS
   agreement is signed (Dr. Cook, 8 Dec 2026). On the seminary's own address
   every JTS choice and block is taken out of the page; everywhere else (the
   test site, this machine) blocks marked data-jts are shown. The server holds
   the same rule (worker/jts-gate.js): it refuses the track where it is closed.
   To open the track on the real site: set JTS_TRACK to "open" in the
   production vars in wrangler.jsonc and change LIVE below to match nothing. */
(function () {
  var LIVE = /^(www\.)?chapalaseminary\.org$/;
  var open = !LIVE.test(location.hostname || "");
  window.CTS_JTS_OPEN = open;
  function apply() {
    var i, n;
    if (open) {
      n = document.querySelectorAll("[data-jts][hidden]");
      for (i = 0; i < n.length; i++) n[i].removeAttribute("hidden");
    } else {
      n = document.querySelectorAll('option[value="jts"],[data-jts]');
      for (i = 0; i < n.length; i++) if (n[i].parentNode) n[i].parentNode.removeChild(n[i]);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", apply); else apply();
})();
