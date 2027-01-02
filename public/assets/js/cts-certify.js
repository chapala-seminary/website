/* Chapala Theological Seminary — claiming a certificate.
 *
 * A certificate page unlocks in the browser when the record it reads says the
 * course (or degree) is done. That is what the student prints. This file adds
 * the seminary's half: the certificate is registered with the seminary and
 * gets a verification code, so anyone the student shows it to can check it at
 * /verify/<code>. Registering needs a verified email (signup collects an
 * email without requiring confirmation, and a certificate is when we need to
 * be able to reach the person it certified), so the page asks for one, sends
 * a six-digit code to it, and confirms it -- once. After that, every
 * certificate this student claims is registered at once.
 *
 * The Worker side: POST /api/email/start, POST /api/email/confirm and
 * POST /api/certificate (worker/api.js). This is the page side, on every
 * certificate page after cts-sync.js:
 *     <script src="assets/js/cts-certify.js" defer></script>
 *
 * It never stands between the student and the print button. With no API, no
 * student code, or an API that cannot be reached, it shows nothing and the
 * page behaves as it did before student records existed. What it draws goes
 * under the diploma; the one thing it adds INSIDE the diploma is the
 * verification line, once there is a code to print.
 */
(function () {
  'use strict';
  if (window.CTS_CERTIFY) return;

  var API = window.CTS_SYNC_API || '/api';
  var file = (location.pathname.split('/').pop() || '').toLowerCase();

  // ---- which award this page is ---------------------------------------
  // The four degree pages have fixed levels; every other certificate page is
  // a course, and its code comes from the filename the way cts-completion.js
  // and the Worker's catalog derive it (CTS1PeterCertificate.html -> CTS1PETER).
  var DEGREE = { 'ctsmdivcertificate.html': 'mdiv', 'ctsthmcertificate.html': 'thm', 'ctsjtscertificate.html': 'jts',
                 'ctsassociatecertificate.html': 'associate', 'ctscertificateofministry.html': 'certificate' };
  function award() {
    if (DEGREE[file]) return { level: DEGREE[file] };
    // A page may name its code outright (the single-page courses' certificate
    // pages do: COUNSELING, WISESPEAK, STORYTEL are not spelled in a filename).
    var explicit = document.body && document.body.getAttribute('data-course-code');
    if (explicit && /^[A-Z0-9_]+$/i.test(explicit.trim())) return { level: 'course', course: explicit.trim().toUpperCase() };
    var code = file.replace(/(thm|mth|mdiv)?certificate\.html$/, '').replace(/\.html$/, '').toUpperCase();
    if (code === 'ETHICS_') code = 'ETHICS';
    return code ? { level: 'course', course: code } : null;
  }

  // ---- storage and language, tolerant like cts-sync.js -----------------
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function parse(s, fb) { try { var v = JSON.parse(s); return v == null ? fb : v; } catch (e) { return fb; } }
  function student() { return parse(get('cts_student'), null) || {}; }
  // The page's language: a generated language page says so (data-page-lang);
  // an older page by its body class or its lang.
  function lang() {
    var b = document.body;
    if (!b) return 'en';
    if (b.dataset.pageLang) return b.dataset.pageLang;
    if (b.classList.contains('es') || b.classList.contains('lang-es')) return 'es';
    var l = (b.getAttribute('data-lang') || document.documentElement.lang || 'en').slice(0, 2);
    return l === 'es' || l === 'fr' || l === 'pt' ? l : 'en';
  }
  function t(o) { return o[lang()] || o.en; }

  function trackLabel() {
    var s = student();
    var v = String(get('cts_track') || s.track || s.program || '').toLowerCase();
    if (v === 'mdiv' || /master of divinity|m\.div/.test(v)) return { en: 'Master of Divinity', es: 'Maestría en Divinidad', fr: 'Master en théologie pastorale (M.Div.)' };
    if (v === 'jts') return { en: 'JTS Transfer Associate', es: 'Asociado de Transferencia JTS', fr: 'Associé de transfert JTS' };
    if (v === 'thm' || v === 'mth' || /master of theology|m\.th|th\.m/.test(v)) return { en: 'Master of Theology', es: 'Maestría en Teología', fr: 'Master en théologie (Th.M.)' };
    var g = String(get('cts_goal') || s.goal || '').toLowerCase();
    if (g === 'assoc' || v === 'ad' || v === 'associate') return { en: 'Associate of Divinity', es: 'Asociado en Divinidad', fr: 'Diplôme associé en théologie' };
    return { en: 'Certificate of Ministry', es: 'Certificado de Ministerio', fr: 'Certificat de ministère' };
  }
  // The title the record keeps: the page's own name for the award, which is
  // what the student sees printed, plus the track for a course certificate.
  function title(a) {
    var explicit = (document.body && document.body.getAttribute('data-course')) || '';
    var tt = explicit.trim() || (document.title || '').replace(/^\s*CTS\s+/i, '').split(/[—–(]/)[0].replace(/certificate.*$/i, '').trim();
    if (a.level !== 'course') return tt || trackLabel().en;
    return (tt || a.course) + ' — ' + trackLabel().en;
  }

  // ---- the diploma, found the way cts-completion.js finds it ------------
  function visible(el) {
    return !!(el && el.offsetParent !== null && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden');
  }
  function diploma() {
    var sels = ['#diploma', '#cert-wrap', '.diploma', '#certificate', '.certificate', '#cert', '.cert-wrap', '.sheet', '#certCard'];
    for (var i = 0; i < sels.length; i++) {
      var el = document.querySelector(sels[i]);
      if (el && visible(el)) return el;
    }
    return null;
  }

  /* The Th.M., M.Div. and JTS diplomas are drawn for print only, so nothing on
     screen ever counted as an unlocked diploma there and this panel (the
     verification code, the degree oral) never opened (found 2 Jan 2027). On
     those pages it goes beside the status line once the courses are done. */
  function degreeSpot() {
    if (!a || ['thm', 'mdiv', 'jts'].indexOf(a.level) < 0 || !window.CTSDegrees) return null;
    var st = window.CTSDegrees.status(a.level), line = document.getElementById('status');
    return st && (st.earned || window.CTSDegrees.awarded(a.level)) && line ? line.parentNode : null;
  }
  function printed(dip) { return a && a.level !== 'course' && document.querySelector('.certificate, #certificate, #diploma') || dip; }

  // ---- the network ------------------------------------------------------
  function post(path, payload) {
    payload.lang = window.CTSLanguage?.lang || get('cts_lang');
    return fetch(API + path, { method: 'POST', credentials: 'omit',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { status: r.status, ok: r.ok, body: b, retry: r.headers.get('retry-after') }; }); });
  }
  function getStudent(code) {
    return fetch(API + '/student', { headers: { 'x-cts-code': String(code).replace(/[^0-9A-Za-z-]/g, '') }, credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  // ---- the panel ----------------------------------------------------------
  var S = {
    head:     { en: 'Register this certificate with the seminary', es: 'Registre este certificado ante el seminario', fr: 'Enregistrer ce certificat auprès du séminaire' },
    why:      { en: 'A registered certificate gets a verification code that anyone can check at chapalaseminary.org/verify. The seminary needs a confirmed email address first, so it can reach you and send you a copy.',
                es: 'Un certificado registrado recibe un código de verificación que cualquiera puede comprobar en chapalaseminary.org/verify. El seminario necesita primero un correo confirmado, para poder contactarle y enviarle una copia.',
                fr: 'Un certificat enregistré reçoit un code de vérification que chacun peut contrôler sur chapalaseminary.org/fr/verify. Le séminaire a d’abord besoin d’une adresse e-mail confirmée, pour pouvoir vous joindre et vous en envoyer une copie.' },
    email:    { en: 'Your email address', es: 'Su correo electrónico', fr: 'Votre adresse e-mail' },
    send:     { en: 'Send confirmation email', es: 'Enviar correo de confirmación', fr: 'Envoyer l’e-mail de confirmation' },
    methods:  { en: 'The email also contains a confirmation link. After using it, reload this certificate page.', es: 'El correo también contiene un enlace de confirmación. Después de usarlo, vuelva a cargar esta página del certificado.', fr: 'L’e-mail contient aussi un lien de confirmation. Après l’avoir utilisé, rechargez cette page du certificat.' },
    general:  { en: 'Confirm your email before certificate time', es: 'Confirme su correo antes de solicitar un certificado', fr: 'Confirmez votre adresse e-mail avant de demander un certificat' },
    sent:     { en: 'We sent a 6-digit code to', es: 'Enviamos un código de 6 dígitos a', fr: 'Nous avons envoyé un code à 6 chiffres à' },
    codePh:   { en: '6-digit code', es: 'código de 6 dígitos', fr: 'code à 6 chiffres' },
    confirm:  { en: 'Confirm', es: 'Confirmar', fr: 'Confirmer' },
    change:   { en: 'Use a different email', es: 'Usar otro correo', fr: 'Utiliser une autre adresse' },
    working:  { en: 'One moment…', es: 'Un momento…', fr: 'Un instant…' },
    verified: { en: 'Email confirmed. Registering your certificate…', es: 'Correo confirmado. Registrando su certificado…', fr: 'Adresse e-mail confirmée. Enregistrement de votre certificat…' },
    done:     { en: 'Registered with the seminary. Verification code:', es: 'Registrado ante el seminario. Código de verificación:', fr: 'Enregistré auprès du séminaire. Code de vérification :' },
    doneSub:  { en: 'It is printed on your certificate. Anyone can check it at', es: 'Está impreso en su certificado. Cualquiera puede comprobarlo en', fr: 'Il est imprimé sur votre certificat. Chacun peut le vérifier sur' },
    mailed:   { en: 'A copy has been emailed to', es: 'Se ha enviado una copia por correo a', fr: 'Une copie a été envoyée par e-mail à' },
    notYet:   { en: 'The seminary’s record does not yet show every part of this award. Your progress syncs on its own; give it a moment and try again.',
                es: 'El registro del seminario aún no muestra todas las partes de este título. Su progreso se sincroniza solo; espere un momento e inténtelo de nuevo.',
                fr: 'Le dossier du séminaire n’indique pas encore toutes les parties de ce titre. Votre progression se synchronise d’elle-même ; patientez un instant et réessayez.' },
    retry:    { en: 'Try again', es: 'Intentar de nuevo', fr: 'Réessayer' },
    bad:      { en: 'That does not look like an email address.', es: 'Eso no parece un correo electrónico.', fr: 'Cette adresse e-mail ne semble pas valide.' },
    wrong:    { en: 'That code is not right.', es: 'Ese código no es correcto.', fr: 'Ce code n’est pas correct.' },
    expired:  { en: 'That code has expired. Ask for a new one.', es: 'Ese código venció. Pida uno nuevo.', fr: 'Ce code a expiré. Demandez-en un nouveau.' },
    wait:     { en: 'Please wait a moment before asking for another code.', es: 'Espere un momento antes de pedir otro código.', fr: 'Veuillez patienter un instant avant de demander un autre code.' },
    noMail:   { en: 'Email is not set up on the seminary’s side yet. Your certificate is still yours to print; come back later to register it.',
                es: 'El correo aún no está configurado en el seminario. Su certificado sigue siendo suyo para imprimir; vuelva más tarde para registrarlo.',
                fr: 'L’e-mail n’est pas encore configuré du côté du séminaire. Votre certificat reste à vous et vous pouvez l’imprimer ; revenez plus tard pour l’enregistrer.' },
    offline:  { en: 'Could not reach the seminary. Check your connection and try again.', es: 'No se pudo contactar al seminario. Revise su conexión e inténtelo de nuevo.', fr: 'Impossible de joindre le séminaire. Vérifiez votre connexion et réessayez.' },
    noEmail:  { en: 'Continue without an email', es: 'Continuar sin correo', fr: 'Continuer sans adresse e-mail' },
    privHead: { en: 'Register without an email?', es: '¿Registrar sin correo?', fr: 'Enregistrer sans adresse e-mail ?' },
    privWhy:  { en: 'You can already print this certificate without registering it. If you register it, it gets a verification code, and anyone who has that code can see your name, this award and the date on our website.',
                es: 'Ya puede imprimir este certificado sin registrarlo. Si lo registra, recibe un código de verificación, y cualquiera que tenga ese código puede ver en nuestro sitio su nombre, este título y la fecha.',
                fr: 'Vous pouvez déjà imprimer ce certificat sans l’enregistrer. Si vous l’enregistrez, il reçoit un code de vérification, et toute personne qui possède ce code peut voir sur notre site votre nom, ce titre et la date.' },
    privRisk: { en: 'If that could put you or your family in danger, do not register it.', es: 'Si eso pudiera ponerle en peligro a usted o a su familia, no lo registre.', fr: 'Si cela peut vous mettre en danger, vous ou votre famille, ne l’enregistrez pas.' },
    privGo:   { en: 'Register without email', es: 'Registrar sin correo', fr: 'Enregistrer sans e-mail' },
    back:     { en: 'Go back', es: 'Volver', fr: 'Retour' },
    issuing:  { en: 'Registering your certificate…', es: 'Registrando su certificado…', fr: 'Enregistrement de votre certificat…' },
    verifyLine: { en: 'Verification', es: 'Verificación', fr: 'Vérification' }
  };

  // Portuguese machine draft; faculty language review remains pending.
  var PT = {
    "head": "Registrar este certificado no seminário",
    "why": "Um certificado registrado recebe um código de verificação que qualquer pessoa pode consultar em chapalaseminary.org/pt/verify. O seminário precisa primeiro de um endereço de e-mail confirmado para entrar em contato e enviar uma cópia.",
    "email": "Seu endereço de e-mail",
    "send": "Enviar e-mail de confirmação",
    "methods": "O e-mail também contém um link de confirmação. Depois de usá-lo, recarregue esta página do certificado.",
    "general": "Confirme seu e-mail antes de solicitar um certificado",
    "sent": "Enviamos um código de 6 dígitos para",
    "codePh": "Código de 6 dígitos",
    "confirm": "Confirmar",
    "change": "Usar outro e-mail",
    "working": "Um momento…",
    "verified": "E-mail confirmado. Registrando seu certificado…",
    "done": "Registrado no seminário. Código de verificação:",
    "doneSub": "Ele está impresso no seu certificado. Qualquer pessoa pode verificá-lo em",
    "mailed": "Uma cópia foi enviada por e-mail para",
    "notYet": "O registro do seminário ainda não mostra todas as partes deste título. Seu progresso é sincronizado automaticamente; aguarde um momento e tente novamente.",
    "retry": "Tentar novamente",
    "bad": "Este endereço de e-mail não parece válido.",
    "wrong": "Este código não está correto.",
    "expired": "Este código expirou. Solicite um novo.",
    "wait": "Aguarde um momento antes de solicitar outro código.",
    "noMail": "O e-mail ainda não está configurado no seminário. Você pode imprimir seu certificado; volte mais tarde para registrá-lo.",
    "offline": "Não foi possível contatar o seminário. Verifique sua conexão e tente novamente.",
    "noEmail": "Continuar sem e-mail",
    "privHead": "Registrar sem e-mail?",
    "privWhy": "Você já pode imprimir este certificado sem registrá-lo. Se o registrar, ele recebe um código de verificação, e qualquer pessoa que tenha esse código pode ver em nosso site o seu nome, este título e a data.",
    "privRisk": "Se isso puder colocar você ou sua família em perigo, não o registre.",
    "privGo": "Registrar sem e-mail",
    "back": "Voltar",
    "issuing": "Registrando seu certificado…",
    "verifyLine": "Verificação"
};
  Object.keys(PT).forEach(function (key) { S[key].pt = PT[key]; });

  var root, a, code, state = { step: 'email', email: '', verifyCode: null, emailed: false, msg: null, busy: false };

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // A French page links to the French verification page (worker/api.js).
  function verifyUrl(vc) { return location.origin + (['fr', 'pt'].indexOf(lang()) >= 0 ? '/' + lang() + '/verify/' : '/verify/') + encodeURIComponent(vc); }

  function render() {
    if (!root) return;
    var h = '';
    if (state.step === 'done') {
      h += '<div class="cc-ok">' + t(S.done) + ' <code>' + esc(state.verifyCode) + '</code></div>' +
           '<div class="cc-sub">' + t(S.doneSub) + ' <a href="' + esc(verifyUrl(state.verifyCode)) + '">' + esc(verifyUrl(state.verifyCode).replace(/^https?:\/\//, '')) + '</a>' +
           (state.emailed && state.email ? '<br>' + t(S.mailed) + ' <b>' + esc(state.email) + '</b>.' : '') + '</div>';
    } else if (state.step === 'oral') {
      var ORAL = { en: 'Your courses are complete. One step remains before this degree is awarded: the degree oral exam.', es: 'Sus cursos están completos. Falta un paso para otorgar este título: el examen oral de grado.', fr: 'Vos cours sont terminés. Il reste une étape avant la remise de ce diplôme : l’examen oral de diplôme.', pt: 'Seus cursos estão completos. Falta um passo para conceder este grau: o exame oral de grau.' };
      var GO = { en: 'Take the degree oral exam', es: 'Presentar el examen oral de grado', fr: 'Passer l’examen oral de diplôme', pt: 'Fazer o exame oral de grau' };
      h += '<div class="cc-head">' + t(S.head) + '</div><div class="cc-sub">' + t(ORAL) + '</div>' +
           '<div><a class="btn solid" href="/CTSOralExam.html?degree=' + esc(state.degree || a.level) + '">' + t(GO) + '</a></div>';
    } else if (state.step === 'review') {
      var REV = { en: 'You passed the degree oral exam. The seminary reviews some degrees before issuing them; come back to this page in a few days and your diploma will be issued once the review is done.', es: 'Aprobó el examen oral de grado. El seminario revisa algunos títulos antes de otorgarlos; vuelva a esta página en unos días y su diploma se emitirá cuando termine la revisión.', fr: 'Vous avez réussi l’examen oral de diplôme. Le séminaire examine certains diplômes avant de les délivrer ; revenez sur cette page dans quelques jours : votre diplôme sera délivré une fois l’examen terminé.', pt: 'Você foi aprovado no exame oral de grau. O seminário revisa alguns graus antes de concedê-los; volte a esta página em alguns dias e seu diploma será emitido quando a revisão terminar.' };
      h += '<div class="cc-head">' + t(S.head) + '</div><div class="cc-sub">' + t(REV) + '</div>';
    } else if (state.step === 'notyet') {
      h += '<div class="cc-head">' + t(S.head) + '</div><div class="cc-sub">' + t(S.notYet) + '</div>' +
           '<div><button type="button" data-act="retry">' + t(S.retry) + '</button></div>';
    } else if (state.step === 'issuing') {
      h += '<div class="cc-sub">' + t(state.withoutEmail ? S.issuing : S.verified) + '</div>';
    } else if (state.step === 'private') {
      h += '<div class="cc-head">' + t(S.privHead) + '</div><div class="cc-sub">' + t(S.privWhy) + '</div>' +
           '<div class="cc-sub"><b>' + t(S.privRisk) + '</b></div>' +
           '<div><button type="button" data-act="private-go">' + t(S.privGo) + '</button>' +
           '<button type="button" class="link" data-act="change">' + t(S.back) + '</button></div>';
    } else if (state.step === 'code') {
      h += '<div class="cc-head">' + t(S.head) + '</div>' +
           '<div class="cc-sub">' + t(S.sent) + ' <b>' + esc(state.email) + '</b>.</div>' +
           '<div><input id="cts-cert-code" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" placeholder="' + t(S.codePh) + '">' +
           '<button type="button" data-act="confirm">' + t(S.confirm) + '</button></div>' +
           '<div><button type="button" class="link" data-act="change">' + t(S.change) + '</button></div>' +
           '<div class="cc-sub">' + t(S.methods) + '</div>';
    } else {
      h += '<div class="cc-head">' + t(S.head) + '</div><div class="cc-sub">' + t(S.why) + '</div>' +
           '<div><input id="cts-cert-email" type="email" autocomplete="email" placeholder="' + t(S.email) + '" value="' + esc(state.email) + '">' +
           '<button type="button" data-act="send">' + t(S.send) + '</button></div>' +
           '<div class="cc-sub"><a href="' + (lang() === 'en' ? '/' : '/' + lang() + '/') + 'cts-confirm-email.html">' + t(S.general) + '</a></div>' +
           (a.level === 'course' || a.level === 'certificate' ? '<div><button type="button" class="link" data-act="private">' + t(S.noEmail) + '</button></div>' : '');
    }
    if (state.msg) h += '<div class="cc-msg' + (state.msg.err ? ' err' : '') + '">' + t(state.msg) + '</div>';
    root.innerHTML = h;
    root.querySelectorAll('button, input').forEach(function (el) { el.disabled = !!state.busy; });
  }

  // The printable line. One per diploma, added when the code is known and
  // left alone afterwards; the panel itself is hidden in print.
  function stamp(dip, vc) {
    if (!dip || document.getElementById('cts-cert-verify')) return;
    var line = document.createElement('div');
    line.id = 'cts-cert-verify';
    // A generated language page prints its own language; an older page both.
    line.innerHTML = (document.body.dataset.pageLang ? t(S.verifyLine) + (lang() === 'fr' ? '\u00a0' : '')
      : '<span class="lang-en">' + S.verifyLine.en + '</span><span class="lang-es">' + S.verifyLine.es + '</span>') + ': ' +
      esc(vc) + ' · ' + esc(verifyUrl(vc).replace(/^https?:\/\//, ''));
    dip.appendChild(line);
  }

  function say(msg, err) { state.msg = msg ? { en: msg.en, es: msg.es, fr: msg.fr, pt: msg.pt, err: !!err } : null; render(); }
  function busy(on) { state.busy = on; render(); }
  function errorFor(r) {
    if (!r) return S.offline;
    if (r.status === 429) return S.wait;
    if (r.status === 410) return S.expired;
    if (r.status === 503) return S.noMail;
    if (r.status === 400 && /email/i.test(r.body && r.body.error || '')) return S.bad;
    if (r.status === 400) return S.wrong;
    var e = r.body && r.body.error;
    return e ? { en: e, es: e } : S.offline;
  }

  function issue(dip) {
    state.step = 'issuing'; state.msg = null; render();
    var payload = { code: code, level: a.level, title: title(a), page: location.pathname.split('/').pop() || '' };
    if (a.level === 'course') payload.course = a.course;
    if (state.withoutEmail) payload.withoutEmail = true;
    // Push anything this browser holds first: the record the Worker checks is
    // the one sync keeps, and the student may have arrived straight from the
    // last unit.
    var pre = window.CTS_SYNC && window.CTS_SYNC.sync ? Promise.resolve(window.CTS_SYNC.sync()).catch(function () {}) : Promise.resolve();
    return pre.then(function () { return post('/certificate', payload); }).then(function (r) {
      if (r.ok && r.body && r.body.verifyCode) {
        state.verifyCode = r.body.verifyCode; state.emailed = !!r.body.emailed; state.step = 'done'; render();
        // On the register now: the degree page may offer the diploma (cts-degrees.js).
        if (a.level !== 'course') {
          var kept = parse(get('cts_degree_awards'), null);
          if (!kept || kept.studentId !== code) kept = { studentId: code, awards: {} };
          if (!kept.awards[a.level]) kept.awards[a.level] = { date: String(r.body.issuedAt || new Date().toISOString()).slice(0, 10), code: r.body.verifyCode };
          try { localStorage.setItem('cts_degree_awards', JSON.stringify(kept)); } catch (e) {}
          document.dispatchEvent(new CustomEvent('cts-degree-awarded'));
        }
        stamp(printed(dip || diploma()), state.verifyCode);
        return;
      }
      if (r.status === 403 && r.body && r.body.needs === 'email') { state.step = 'email'; render(); return; }
      if (r.status === 409 && r.body && r.body.needs === 'degree-oral') { state.step = 'oral'; state.degree = r.body.degree; render(); return; }
      if (r.status === 409 && r.body && r.body.needs === 'review') { state.step = 'review'; render(); return; }
      if (r.status === 409) { state.step = 'notyet'; render(); return; }
      state.step = 'notyet'; say(errorFor(r), true);
    }).catch(function () { state.step = 'notyet'; say(S.offline, true); });
  }

  function wire(dip) {
    root.addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-act]');
      if (!b || state.busy) return;
      var act = b.getAttribute('data-act');
      if (act === 'send') {
        var em = (document.getElementById('cts-cert-email').value || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { say(S.bad, true); return; }
        state.email = em; busy(true);
        post('/email/start', { code: code, email: em }).then(function (r) {
          state.busy = false;
          if (r.ok) { state.step = 'code'; state.msg = null; render(); var i = document.getElementById('cts-cert-code'); if (i) i.focus(); }
          else say(errorFor(r), true);
        }).catch(function () { state.busy = false; say(S.offline, true); });
      } else if (act === 'confirm') {
        var v = (document.getElementById('cts-cert-code').value || '').replace(/\D/g, '');
        if (v.length !== 6) { say(S.wrong, true); return; }
        busy(true);
        post('/email/confirm', { code: code, verification: v }).then(function (r) {
          state.busy = false;
          if (r.ok) {
            // The page's own copy of the student, so anything that prefills an
            // email from it shows the confirmed one.
            try { var s = student(); s.email = state.email; localStorage.setItem('cts_student', JSON.stringify(s)); } catch (e) {}
            issue(dip);
          } else say(errorFor(r), true);
        }).catch(function () { state.busy = false; say(S.offline, true); });
      } else if (act === 'change') {
        state.step = 'email'; state.msg = null; state.withoutEmail = false; render();
      } else if (act === 'private') {
        state.step = 'private'; state.msg = null; render();
      } else if (act === 'private-go') {
        state.withoutEmail = true; issue(dip);
      } else if (act === 'retry') {
        issue(dip);
      }
    });
    root.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter') return;
      var b = root.querySelector('button[data-act="send"], button[data-act="confirm"]');
      if (b) { ev.preventDefault(); b.click(); }
    });
  }

  function build(dip) {
    if (document.getElementById('cts-cert-panel')) return;
    var st = document.createElement('style');
    st.textContent =
      '@media print{#cts-cert-panel{display:none!important}}' +
      '#cts-cert-panel{margin:18px auto 6px;max-width:520px;padding:14px 18px;border:1px solid #d8c8a8;border-radius:10px;background:#fbf6ea;color:#2a241d;text-align:center;font-family:inherit;line-height:1.45}' +
      '#cts-cert-panel .cc-head{font-weight:700;color:#6d2233;margin-bottom:4px}' +
      '#cts-cert-panel .cc-sub{font-size:.9rem;color:#5a4a2a;margin-bottom:10px}' +
      '#cts-cert-panel .cc-ok{font-weight:700;color:#1f6b3b}#cts-cert-panel .cc-ok code{font:700 1.05rem ui-monospace,Menlo,Consolas,monospace;letter-spacing:.08em;background:#fff;border:1px solid #d8c8a8;border-radius:6px;padding:4px 9px}' +
      '#cts-cert-panel input{padding:8px 10px;border:1px solid #bbb;border-radius:4px;font-size:.95rem;width:60%;max-width:240px}' +
      '#cts-cert-panel button{padding:8px 16px;margin:4px 0 0 6px;border:0;border-radius:4px;background:#6d2233;color:#fff;font-size:.9rem;cursor:pointer}' +
      '#cts-cert-panel button.link{background:none;color:#6d2233;text-decoration:underline;padding:4px}' +
      '#cts-cert-panel button[disabled],#cts-cert-panel input[disabled]{opacity:.6;cursor:default}' +
      '#cts-cert-panel .cc-msg{margin-top:8px;font-size:.88rem;color:#2c6e49}#cts-cert-panel .cc-msg.err{color:#8a1f1f}' +
      '#cts-cert-verify{margin-top:16px;font-size:.78rem;color:#555;letter-spacing:.03em}';
    document.head.appendChild(st);
    root = document.createElement('div');
    root.id = 'cts-cert-panel';
    root.className = 'noprint';
    // Inside the diploma block, where cts-completion.js puts its own panels,
    // so every page lays it out the same way; hidden in print (above). Ahead
    // of the honours-reading invitation when that is already there.
    var honours = dip.querySelector('#cts-honors-prompt');
    if (honours) dip.insertBefore(root, honours); else dip.appendChild(root);
    wire(dip);
    // Pages switch language by toggling a class on <body>; follow it.
    try { new MutationObserver(function () { render(); }).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-lang'] }); } catch (e) {}
  }

  function same(c) { return String(c || '').toLowerCase().replace(/^cts/, ''); }
  function begin(dip) {
    build(dip);
    state.email = String(student().email || '');
    getStudent(code).then(function (rec) {
      if (!rec) { state.step = 'notyet'; say(S.offline, true); return; }
      // With the email confirmed, register straight away. The Worker hands
      // back the same code for an award it has already registered, so a
      // second visit (or another device) shows the code, no questions asked.
      if (rec.student && rec.student.email_verified_at) { state.email = rec.student.email || state.email; issue(dip); }
      else {
        // Registered earlier without an email: show its code, ask nothing.
        var had = (rec.certificates || []).filter(function (c) { return !c.revoked_at && c.level === a.level && (a.level !== 'course' || same(c.course) === same(a.course)); })[0];
        if (had) { state.verifyCode = had.verify_code; state.step = 'done'; render(); stamp(printed(dip), had.verify_code); }
        else { state.step = 'email'; render(); }
      }
    });
  }

  var polling = null, started = false;
  function start() {
    if (polling || started) return;
    a = award();
    if (!a || !window.CTS_SYNC) return;
    var tries = 0;
    polling = setInterval(function () {
      tries++;
      var dip = diploma() || degreeSpot();
      if (dip) {
        // The code is issued by the first sync, which may still be in flight
        // for a student who just passed the last unit; wait for it a little.
        code = window.CTS_SYNC.code();
        if (code) {
          clearInterval(polling); polling = null; started = true;
          window.CTS_SYNC.available().then(function (up) { if (up) begin(dip); });
        } else if (tries > 60) { clearInterval(polling); polling = null; }  // no record: the page is still printable
      } else if (tries > 60) { clearInterval(polling); polling = null; }    // ~30 s; the page never unlocked
    }, 500);
  }

  document.addEventListener('cts-sync-applied', start);

  /* A course certificate page decides once, as it opens, from this browser's
     lists: every unit passed, or the units still to do. The student's record
     arrives a moment later (cts-sync.js). On a phone or browser that was
     behind -- the course finished on another device -- the page went on
     saying "units still to do" until the student reloaded: 57 of the 62
     course certificate pages with unit pages (measured 11 Nov 2026; found by
     the journey suite, e2e/two-devices.spec.mjs). The degree pages had the
     same fault (#310, fixed in cts-degrees.js, so not here).

     Now, when the record brings credit for this page's course that this
     browser did not have (cts-sync.js, detail.credit), the page opens again
     once, a second later. Not for any change: a confirmed email reaching the
     profile reopened the page and wiped the "a copy was emailed to you" note
     (tools/verify-certify.mjs). Not on the four pages whose own script
     redraws on cts-sync-applied (Hermeneutics, Evangelistic Preaching,
     Missions, CS), which already catch up and are tested doing so
     (tools/verify-certificate-sync.mjs). Never while the student is typing
     (the name the certificate asks for); once per change and never twice in
     30 seconds on one page, so it cannot loop. */
  function redrawsItself() {
    var s = document.scripts;
    for (var i = 0; i < s.length; i++) if (!s[i].src && s[i].textContent.indexOf('cts-sync-applied') !== -1) return true;
    return false;
  }
  /* What the record brought that bears on this page. Units of its course
     (stored by the course's slug, its code without "CTS": all 62 courses with
     unit pages) or its completion (the only sign for a single-page course,
     which has no units) arrive only where this browser lacked them, so the
     page was drawn from too little; so does a track the record changed.
     A textbook result or an exemption counts only while the page still
     holds the diploma back: the record exempts master's students from
     reading tests not yet required on the first sync of nearly every course,
     which reopened pages already showing their diploma
     (tools/verify-certificate-unlock.mjs). Not a completion level on its
     own: the record echoes back the level of a completion this very page has
     just recorded. */
  function forThisCourse(credit, code) {
    var slug = code.replace(/^CTS/, '').toLowerCase(), held = !diploma();
    return credit.filter(function (c) {
      var p = c.split(':');
      return c === 'track' || (p[0] === 'unit' && p[1] === slug) || (p[0] === 'done' && p[1] === code)
        || (held && (p[0] === 'textbook' || p[0] === 'exempt'));
    });
  }
  document.addEventListener('cts-sync-applied', function (e) {
    var a = award(), credit = (e && e.detail && e.detail.credit) || [];
    if (!a || a.level !== 'course' || redrawsItself()) return;
    credit = forThisCourse(credit, a.course);
    if (!credit.length) return;
    // A second for a page that redraws on its own timer, then decide.
    setTimeout(function () {
      var el = document.activeElement;
      if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && el.value) return;
      var mark = credit.slice().sort().join('\n'), h = 5381;
      for (var i = 0; i < mark.length; i++) h = ((h << 5) + h + mark.charCodeAt(i)) | 0;
      // and, whatever changed, not twice within 30 seconds on the same page
      var key = 'cts_cert_refreshed:' + location.pathname, now = Date.now();
      try {
        var last = (sessionStorage.getItem(key) || '').split(' ');
        if (last[0] === String(h) || now - Number(last[1] || 0) < 30000) return;
        sessionStorage.setItem(key, h + ' ' + now);
      } catch (err) { return; }
      location.reload();
    }, 1000);
  });

  window.CTS_CERTIFY = { award: award, state: function () { return state; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/* French certificate pages (/fr/…Certificate.html).
 *
 * The build makes each page's fixed wording French from the French written
 * beside it (tools/add-certificate-french.mjs). The page scripts write some
 * wording as they run, in an English and a Spanish span and, on the pages
 * with French, a French one; this shows the reader's language only. What a
 * script writes in English alone -- a date, a placeholder -- is put in French
 * here, on French pages only. English and Spanish pages are unchanged. */
(function () {
  'use strict';
  var body = document.body;
  if (!body || !body.dataset.pageLang || window.CTS_CERT_FRENCH) return;
  window.CTS_CERT_FRENCH = true;
  var lang = body.dataset.pageLang;
  var st = document.createElement('style');
  st.textContent = lang === 'fr'
    ? 'body[data-page-lang="fr"] :is(.lang-en,.en-only):has(~ :is(.lang-fr,.fr-only)){display:none!important}'
    : 'body[data-page-lang="' + lang + '"] :is(.lang-fr,.fr-only){display:none!important}';
  document.head.appendChild(st);
  /* Portuguese, Swahili, Tamil and Haitian Creole: the same two steps, from
     the words the build left on the page (tools/certificate-languages.mjs).
     The scripts' Spanish twin is hidden, and their English is translated. */
  if (window.CTS_CERT_WORDS) {
    st.textContent += 'body[data-page-lang="' + lang + '"] :is(.lang-en,.en-only) ~ :is(.lang-es,.es-only){display:none!important}#cts-honors-prompt .es{display:none!important}' +
      // One printed page: the catalog link took a line of it, and these texts run longer than the English.
      '@media print{a[href$="index.html#catalog"]{display:none!important}body::before{content:"";display:table}' +
      '#certWrap{zoom:.85!important}body > .cert-frame{zoom:.74!important;transform:none!important;height:auto!important}}';
    otherLanguage(window.CTS_CERT_WORDS);
    return;
  }
  if (lang !== 'fr') return;

  function otherLanguage(W) {
    var EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    var DAY = new RegExp('\\b(' + EN.join('|') + ') (\\d{1,2}), (\\d{4})\\b|\\b(\\d{1,2})(?:st|nd|rd|th) day of (' + EN.join('|') + '),? (\\d{4})\\b', 'g');
    // Never the student's name, a code or its link.
    var KEEP = '.cts-source, script, style, input, #cts-cert-verify, #cert-id, #certId, #certName, #cert-name, #c-name, #studentGreeting';
    function say(text) {
      var bare = text.replace(DAY, function (_m, month, d, y, d2, month2, y2) {
        return W.date.format.replace('{d}', d || d2).replace('{m}', W.date.months[EN.indexOf(month || month2)]).replace('{y}', y || y2);
      });
      var key = bare.trim();
      if (!/[A-Za-z]{2}/.test(key)) return bare;
      var u = /^(Unit \d+)(\s*[-—:·.]\s+)(.+)$/.exec(key), v = u ? W.t(u[1]) + u[2] + (W.t(u[3]) || u[3]) : W.t(key);
      if (v == null && window.CTSUI) v = window.CTSUI.t(key, lang);
      return v == null ? bare : bare.replace(key, function () { return v; });
    }
    function student() { try { return JSON.parse(localStorage.getItem('cts_student') || 'null') || {}; } catch (e) { return {}; } }
    function put(node) {
      if (node.nodeType === 3) {
        var el = node.parentNode;
        // The printed line "Verification: code · link": its first word only.
        if (el && el.id === 'cts-cert-verify') {
          var label = /^Verification(?=:)/.exec(node.nodeValue);
          if (label) node.nodeValue = W.t(label[0]) + node.nodeValue.slice(label[0].length);
          return;
        }
        if (!el || !el.closest || el.closest(KEEP) || el.closest('.cts-reading[lang="' + lang + '"]') && !/[A-Za-z]{2}/.test(node.nodeValue)) return;
        var name = student().name;
        if (name && node.nodeValue.trim() === String(name).trim()) return;
        var v = say(node.nodeValue);
        if (v !== node.nodeValue) node.nodeValue = v;
        return;
      }
      if (node.nodeType !== 1) return;
      var w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), n, found = [];
      while ((n = w.nextNode())) found.push(n);
      found.forEach(put);
      [node].concat([].slice.call(node.querySelectorAll('[title], [placeholder]'))).forEach(function (el) {
        ['title', 'placeholder'].forEach(function (a) {
          var v = el.getAttribute && el.getAttribute(a), to = v && say(v);
          if (to && to !== v) el.setAttribute(a, to);
        });
      });
    }
    put(body);
    new MutationObserver(function (records) {
      records.forEach(function (r) {
        if (r.type === 'characterData') put(r.target);
        else for (var i = 0; i < r.addedNodes.length; i++) put(r.addedNodes[i]);
      });
    }).observe(body, { childList: true, subtree: true, characterData: true });
  }

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var DATE = new RegExp('\\b(' + MONTHS.join('|') + ') (\\d{1,2}), (\\d{4})\\b', 'g');
  var ATTRS = { 'Full Name / Nombre Completo': 'Nom complet', 'e.g., John Wesley': 'ex.\u00a0: Jean Dupont', 'Name / Nombre': 'Nom', 'Type your name…': 'Saisissez votre nom…' };
  // Unit titles and progress lines the page scripts write in English
  // (assets/js/cts-cert-fr.js), loaded on French pages only.
  function words(text) {
    var F = window.CTS_CERT_FR, t = text.trim();
    if (!F || !t) return text;
    var fr = Object.prototype.hasOwnProperty.call(F.exact, t) ? F.exact[t] : null;
    for (var i = 0; fr == null && i < F.patterns.length; i++) if (F.patterns[i][0].test(t)) fr = t.replace(F.patterns[i][0], F.patterns[i][1]);
    return fr == null || fr === t ? text : text.replace(t, fr);
  }
  function frenchDate(text) {
    return text.replace(DATE, function (_m, month, day, year) {
      return (day === '1' ? '1er' : day) + ' ' + MOIS[MONTHS.indexOf(month)] + ' ' + year;
    });
  }
  function fix(root) {
    if (root.nodeType === 3) {
      var el = root.parentNode;
      if (!el || !el.closest || el.closest('.cts-source, script, style')) return;
      // English with a French twin beside it is hidden; English alone is shown, so translate it.
      var en = el.closest('.lang-en, .en-only');
      for (var sib = en && en.nextElementSibling; sib; sib = sib.nextElementSibling) if (sib.matches('.lang-fr, .fr-only')) return;
      var v = frenchDate(words(root.nodeValue));
      if (v !== root.nodeValue) root.nodeValue = v;
      return;
    }
    if (root.nodeType !== 1) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n, found = [];
    while ((n = w.nextNode())) found.push(n);
    found.forEach(fix);
    [root].concat([].slice.call(root.querySelectorAll('[placeholder], [aria-label]'))).forEach(function (el) {
      ['placeholder', 'aria-label'].forEach(function (a) {
        var v = el.getAttribute && el.getAttribute(a);
        if (v && ATTRS[v]) el.setAttribute(a, ATTRS[v]);
      });
    });
  }
  fix(body);
  var data = document.createElement('script');
  data.src = '/assets/js/cts-cert-fr.js';
  data.onload = function () { fix(body); };
  document.head.appendChild(data);
  new MutationObserver(function (records) {
    records.forEach(function (r) {
      if (r.type === 'characterData') fix(r.target);
      else for (var i = 0; i < r.addedNodes.length; i++) fix(r.addedNodes[i]);
    });
  }).observe(body, { childList: true, subtree: true, characterData: true });
})();
