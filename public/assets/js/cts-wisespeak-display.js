/* Portuguese display for legacy WiseSpeak controls. Original handlers own
 * registration, progress, storage and credit. This adapter changes labels only. */
(function () {
  'use strict';
  var language = window.CTSLanguage;
  if (!language || language.lang !== 'pt') return;
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  var tracks = { 'Certificate of Ministry': 'Certificado de Ministério', 'Master of Theology': 'Mestrado em Teologia', 'Master of Divinity': 'Mestrado em Divindade' };
  function after(name, display) {
    var original = window[name];
    if (typeof original !== 'function') return;
    window[name] = function () {
      var result = original.apply(this, arguments);
      if (language.lang === 'pt') display();
      return result;
    };
    display();
  }
  after('renderUnitNav', function () {
    document.querySelectorAll('#unitNav button').forEach(function (button) {
      var en = button.querySelector('.lang-en'), match = en && /^Step (\d+)$/.exec(en.textContent.trim());
      if (match) button.innerHTML = language.bi({ en: esc(en.textContent), pt: 'Etapa ' + match[1] });
    });
  });
  after('updateProgress', function () {
    var node = document.getElementById('progressText'), en = node && node.querySelector('.lang-en');
    var match = en && /^(\d+) of (\d+) units completed$/.exec(en.textContent.trim());
    if (match) node.innerHTML = language.bi({ en: esc(en.textContent), pt: match[1] + ' de ' + match[2] + ' unidades concluídas' });
  });
  after('renderRegStatus', function () {
    var node = document.getElementById('regStatus'), en = node && node.querySelector('.lang-en');
    if (!en || !/^Registered:/.test(en.textContent.trim())) return;
    var original = en.textContent.trim(), pt = original.replace(/^Registered:/, 'Cadastrado:');
    Object.keys(tracks).forEach(function (name) { pt = pt.replace(name, tracks[name]); });
    node.innerHTML = language.bi({ en: esc(original), pt: esc(pt) });
  });
  after('showCert', function () {
    var country = document.getElementById('certCountryEn'), countryPt = document.getElementById('certCountryPt');
    var track = document.getElementById('certTrack'), trackPt = document.getElementById('certTrackPt');
    if (country && countryPt && !/^\[/.test(country.textContent)) {
      var name = country.textContent;
      if (/^[A-Z]{2}$/.test(name) && name !== 'OT') {
        try { name = new Intl.DisplayNames(['pt-BR'], { type: 'region' }).of(name); } catch (e) {}
      }
      countryPt.textContent = name === 'OT' ? 'Outro / Prefiro não informar' : name;
    }
    if (track && trackPt && tracks[track.textContent]) trackPt.textContent = tracks[track.textContent];
  });
  var messages = {
    'Enter your name and country. Email is optional.': 'Informe seu nome e país. O e-mail é opcional.',
    'Leave email blank to enroll, or enter a valid address.': 'Deixe o e-mail em branco para se inscrever ou informe um endereço válido.',
    'Register first': 'Registre-se primeiro'
  };
  var alertOriginal = window.alert;
  window.alert = function (message) { return alertOriginal.call(window, language.lang === 'pt' && messages[message] || message); };
  function labels(source) {
    var regions;
    try { regions = new Intl.DisplayNames(['pt-BR'], { type: 'region' }); } catch (e) {}
    document.querySelectorAll('#studentCountry option, #programTrack option').forEach(function (option) {
      var en = option.getAttribute('data-en') || option.textContent, pt = tracks[en];
      if (option.parentNode.id === 'studentCountry') {
        if (!option.value) pt = 'País';
        else if (option.value === 'OT') pt = 'Outro / Prefiro não informar';
        else if (/^[A-Z]{2}$/.test(option.value) && regions) pt = regions.of(option.value);
      }
      if (!pt) return;
      option.setAttribute('data-en', en); option.setAttribute('data-pt', pt);
      option.textContent = source ? pt + ' / ' + en : pt;
    });
  }
  function ready() {
    document.querySelectorAll('a[href$="index.html#catalog"]').forEach(function (link) {
      if (link.textContent.trim() === '📚 Catalog / Catálogo')
        link.innerHTML = language.bi({ en: '📚 Catalog / Catálogo', pt: '📚 Catálogo' });
    });
    labels(document.body.dataset.showSource === 'true');
    document.addEventListener('cts-source', function (event) { labels(!!event.detail); });
  }
  if (document.readyState !== 'complete') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
