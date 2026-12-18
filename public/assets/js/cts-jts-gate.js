/* The JTS Transfer Associate is open on the test site only, until the JTS
   agreement is signed (Dr. Cook, 8 Dec 2026). On the seminary's own address
   every JTS choice and block is taken out of the page; everywhere else (the
   test site, this machine) blocks marked data-jts are shown. The server holds
   the same rule (worker/jts-gate.js): it refuses the track where it is closed.
   To open the track on the real site: set JTS_TRACK to "open" in the
   production vars in wrangler.jsonc and change LIVE below to match nothing.
   The proposed MINTS Bachelor Transfer (15 Dec 2026) is held back the same way
   until the CTS-MINTS agreement (MOU) is signed: its blocks are marked
   data-mints and its choice is option value "mints"; the server's rule is
   MINTS_TRACK (worker/jts-gate.js mintsOpen). To open it on the real site:
   set MINTS_TRACK to "open" in the production vars and MINTS_LIVE below to
   match nothing. */
(function () {
  var LIVE = /^(www\.)?chapalaseminary\.org$/;
  var MINTS_LIVE = LIVE;
  var open = !LIVE.test(location.hostname || "");
  var mintsOpen = !MINTS_LIVE.test(location.hostname || "");
  window.CTS_JTS_OPEN = open;
  window.CTS_MINTS_OPEN = mintsOpen;
  function gate(isOpen, attr, value) {
    var i, n;
    if (isOpen) {
      n = document.querySelectorAll("[" + attr + "][hidden]");
      for (i = 0; i < n.length; i++) n[i].removeAttribute("hidden");
    } else {
      n = document.querySelectorAll('option[value="' + value + '"],[' + attr + ']');
      for (i = 0; i < n.length; i++) if (n[i].parentNode) n[i].parentNode.removeChild(n[i]);
    }
  }
  function apply() {
    gate(open, "data-jts", "jts");
    gate(mintsOpen, "data-mints", "mints");
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", apply); else apply();
})();
