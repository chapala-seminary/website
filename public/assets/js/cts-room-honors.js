/* Translate the legacy honors display after its existing record handler.
 * Storage, validation, titles kept in the record and earned credit stay owned
 * by that handler. Opted-in Portuguese rooms load this adapter at build time. */
(function () {
  'use strict';
  function legacyReady(language) {
    var root = document.querySelector('.attest');
    var message = document.getElementById('attMsg');
    var list = document.getElementById('recList');
    var button = root && root.querySelector('button[onclick="recordReading()"]');
    var dateSource = document.getElementById('recDateEn');
    var dateTarget = document.getElementById('recDatePt');
    var counter = document.getElementById('cnt-en');
    var counterTarget = document.getElementById('cnt-pt');
    var limit = document.getElementById('limitNote');
    if (!root || !message || !list || !button || !dateSource || !dateTarget || !counter || !counterTarget || !limit) return;
    function esc(text) { return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    function plain(node) { return node ? node.textContent.replace(/\s+/g, ' ').trim() : ''; }
    function translateMessage(node) {
      var source = node.querySelector('.lang-en');
      if (!source) return;
      var english = plain(source), portuguese = window.CTSUI.t(english, 'pt');
      if (portuguese) node.innerHTML = language.bi({ en: esc(english), pt: esc(portuguese) });
    }
    new MutationObserver(function () { translateMessage(message); }).observe(message, { childList: true, subtree: true });
    new MutationObserver(function () { translateMessage(limit); }).observe(limit, { childList: true, subtree: true });
    new MutationObserver(function () { counterTarget.textContent = counter.textContent; }).observe(counter, { childList: true, subtree: true, characterData: true });
    button.addEventListener('click', function () {
      translateMessage(message);
      if (!list.children.length || !dateSource.textContent) return;
      var translations = new Map();
      document.querySelectorAll('article.entry[data-title-en]').forEach(function (article) {
        var title = plain(article.querySelector('.title > span:not(.num):not(.kind) .cts-reading[lang="pt"]'));
        var kind = plain(article.querySelector('.title > .kind .cts-reading[lang="pt"]'));
        if (title) translations.set(article.getAttribute('data-title-en'), title + (kind ? ' — ' + kind : ''));
      });
      list.querySelectorAll('li').forEach(function (item) {
        var en = plain(item.querySelector('.lang-en'));
        if (en && translations.has(en)) item.innerHTML = language.bi({ en: esc(en), pt: esc(translations.get(en)) });
      });
      var parsed = new Date(dateSource.textContent);
      if (!Number.isNaN(parsed.getTime())) dateTarget.textContent = parsed.toLocaleDateString('pt-BR', { year: 'numeric', month: 'long', day: 'numeric' });
    });
  }
  function ready() {
    var language = window.CTSLanguage;
    var root = document.getElementById('cts-attest');
    if (!language || language.lang !== 'pt' || !window.CTSUI) return;
    if (!root) { legacyReady(language); return; }
    var message = document.getElementById('cts-att-msg');
    var list = document.getElementById('cts-att-rec-list');
    var button = document.getElementById('cts-att-record');
    var dateSource = document.getElementById('cts-att-rec-date');
    var dateTarget = document.getElementById('cts-att-rec-date-pt');
    // The shared chrome dictionary may already move this display slot into
    // the Portuguese label. The original handler still writes its date there.
    if (!dateTarget && dateSource && dateSource.closest('.cts-reading[lang="pt"]')) dateTarget = dateSource;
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
