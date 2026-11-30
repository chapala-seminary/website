/* Translate the legacy honors display after its existing record handler.
 * Storage, validation, titles kept in the record and earned credit stay owned
 * by that handler. Opted-in Portuguese rooms load this adapter at build time. */
(function () {
  'use strict';
  function ready() {
    var language = window.CTSLanguage;
    var root = document.getElementById('cts-attest');
    if (!root || !language || language.lang !== 'pt' || !window.CTSUI) return;
    var message = document.getElementById('cts-att-msg');
    var list = document.getElementById('cts-att-rec-list');
    var button = document.getElementById('cts-att-record');
    var dateSource = document.getElementById('cts-att-rec-date');
    var dateTarget = document.getElementById('cts-att-rec-date-pt');
    if (!message || !list || !button || !dateSource || !dateTarget) return;
    function esc(text) {
      return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    function plain(node) { return node ? node.textContent.replace(/\s+/g, ' ').trim() : ''; }
    function translateMessage() {
      var source = message.querySelector('.lang-en');
      if (!source) return;
      var english = plain(source), portuguese = window.CTSUI.t(english, 'pt');
      if (portuguese) message.innerHTML = language.bi({ en: esc(english), pt: esc(portuguese) });
    }
    new MutationObserver(translateMessage).observe(message, { childList: true, subtree: true });
    button.addEventListener('click', function () {
      translateMessage();
      // Failed validation leaves the old card unchanged; localize a record
      // only when the original handler has just filled its list and date.
      if (!list.children.length || !dateSource.textContent) return;
      var translations = new Map();
      document.querySelectorAll('#cts-readings article h3').forEach(function (heading) {
        var en = plain(heading.querySelector('.cts-source[lang="en"]'));
        var pt = plain(heading.querySelector('.cts-reading[lang="pt"]'));
        if (en && pt) translations.set(en, pt);
      });
      list.querySelectorAll('li').forEach(function (item) {
        var en = plain(item.querySelector('.lang-en'));
        if (en && translations.has(en)) item.innerHTML = language.bi({ en: esc(en), pt: esc(translations.get(en)) });
      });
      var englishDate = dateSource.textContent, parsed = new Date(englishDate);
      if (Number.isNaN(parsed.getTime())) return;
      dateTarget.textContent = parsed.toLocaleDateString('pt-BR', { year: 'numeric', month: 'long', day: 'numeric' });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
