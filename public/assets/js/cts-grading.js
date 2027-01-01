/* ============================================================================
   Chapala Theological Seminary — the grading client (live mode)
   ----------------------------------------------------------------------------
   Loaded only by pages built with CTS_GRADING_MODE=live (docs/ai-grading.md).
   In live mode the page carries no answer keys and the browser grades
   nothing: every multiple-choice click, fill-in and written answer goes to the
   seminary's server, and credit exists only when the server has written it.

   This file is the part the three screens share -- the unit engine
   (cts-engine.js), the fill-in widget (cts-fill.js) and the textbook and
   reading tests (cts-textbook.js):

     the calls            attempt, mc, grade, submit, status, appeal
     the student's code   from cts-sync.js; a registered student with no code
                          yet is registered first, as cts-sync.js always does
     every sentence a student sees, in English, Spanish and French
     the "Request a human review" link and its small form
     polling for a result still pending, with backoff

   Nothing here touches the page's own markup or the localStorage keys the
   certificate pages read: the screens mirror the server's answer into those.

   Tests can shorten the waits: window.CTS_GRADING_TEST = { pollMs: [..],
   codeWaitMs: n } before this file loads.
   ========================================================================== */
(function () {
  "use strict";

  var API = (window.CTS_SYNC_API) || "/api";
  var TEST = window.CTS_GRADING_TEST || {};
  // Deferred scripts run while readyState is interactive, before later
  // deferred dependencies (including cts-sync.js) have executed.
  var pageReady = new Promise(function (resolve) {
    if (document.readyState === 'loading' || (document.readyState === 'interactive' && document.currentScript && document.currentScript.defer))
      document.addEventListener('DOMContentLoaded', resolve, { once: true });
    else resolve();
  });

  // ---- storage, tolerant of blocked localStorage -------------------------
  var mem = {};
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return k in mem ? mem[k] : null; } }
  function jget(k, d) { try { return JSON.parse(lsGet(k)) || d; } catch (e) { return d; } }

  // ---- the student ------------------------------------------------------
  function student() {
    var s = jget("cts_student", null);
    return s && typeof s === "object" && !Array.isArray(s) ? s : null;   // anything else is not a record
  }
  function registered() { var s = student(); return !!(s && s.name); }
  function code() { return lsGet("cts_student_code") || (window.CTS_SYNC && window.CTS_SYNC.code && window.CTS_SYNC.code()) || null; }

  function fail(kind, extra) { var e = { kind: kind }; if (extra) for (var k in extra) e[k] = extra[k]; return e; }

  /* A code to grade under. A student who has registered in this browser but
     has no code yet (the first visit after registering) is registered now,
     the way cts-sync.js does it on its own schedule; we only wait for it. A
     visitor who has not registered at all is sent to register: rejected with
     kind "unregistered", which each screen answers with the site's own
     registration prompt. */
  function ensureCode() { return pageReady.then(readyCode); }
  function readyCode() {
    var c = code();
    if (c) return Promise.resolve(c);
    if (!registered()) return Promise.reject(fail("unregistered"));
    // deleted their record, or paused on "you already have a record": the
    // registration prompt, not a wait for a code that will not come
    if (lsGet("cts_sync_off") === "1" || lsGet("cts_reg_existing")) return Promise.reject(fail("unregistered"));
    if (!window.CTS_SYNC || !window.CTS_SYNC.sync) return Promise.reject(fail("offline"));
    var waitMs = TEST.codeWaitMs != null ? TEST.codeWaitMs : 20000, t0 = Date.now(), tries = 0;
    try { window.CTS_SYNC.sync(); } catch (e) {}
    return new Promise(function (resolve, reject) {
      (function look() {
        var c2 = code();
        if (c2) return resolve(c2);
        if (Date.now() - t0 > waitMs) return reject(fail("offline"));
        if (++tries % 8 === 0) { try { window.CTS_SYNC.sync(); } catch (e) {} }
        setTimeout(look, 250);
      })();
    });
  }

  // ---- the calls -----------------------------------------------------------
  /* Always resolves: { ok, status, data } for any answer from the server,
     { ok: false, offline: true } when none came. The caller decides what to
     say; nothing is graded here and nothing is retried silently. */
  function call(method, path, body, studentCode) {
    var headers = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (studentCode) headers["x-cts-code"] = String(studentCode).replace(/[^0-9A-Za-z-]/g, "");   // never in the address
    var ctl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, TEST.timeoutMs || 60000) : null;
    return fetch(API + path, {
      method: method,
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "omit",
      signal: ctl ? ctl.signal : undefined
    }).then(function (r) {
      if (timer) clearTimeout(timer);
      return r.json().catch(function () { return null; }).then(function (data) { return { ok: r.ok, status: r.status, data: data }; });
    }, function () {
      if (timer) clearTimeout(timer);
      return { ok: false, offline: true, status: 0, data: null };
    });
  }
  function withCode(fn) {
    return ensureCode().then(fn, function (e) { return { ok: false, offline: e.kind === "offline", unregistered: e.kind === "unregistered", status: 0, data: null }; });
  }
  var calls = {
    attempt: function (scope, lang) { return withCode(function (c) { return call("POST", "/attempt", { code: c, scope: scope, lang: lang }); }); },
    mc: function (attemptId, qid, choice) { return withCode(function (c) { return call("POST", "/mc", { code: c, attemptId: attemptId, qid: qid, choice: choice }); }); },
    grade: function (attemptId, items) { return withCode(function (c) { return call("POST", "/grade", { code: c, attemptId: attemptId, items: items }); }); },
    /* written: on a track where short answers are not graded, the student's
       own answers { qid: text }. The server sends the model answer of a passed
       attempt only beside one of them (worker/grading/attempts.js modelAnswersOf). */
    submit: function (attemptId, written) { return withCode(function (c) { return call("POST", "/attempt/" + encodeURIComponent(attemptId) + "/submit", written ? { code: c, written: written } : { code: c }); }); },
    status: function (attemptId) { return withCode(function (c) { return call("GET", "/attempt/" + encodeURIComponent(attemptId), undefined, c); }); },
    review: function (attemptId, written) { return withCode(function (c) { return call("POST", "/attempt/" + encodeURIComponent(attemptId) + "/review", { code: c, written: written || {} }); }); },
    appeal: function (o) { return withCode(function (c) { return call("POST", "/appeal", { code: c, gradeId: o.gradeId, attemptId: o.attemptId, qid: o.qid, note: o.note || "" }); }); }
  };

  // ---- reading the server's answers ---------------------------------------
  /* lock: { until, kind } -> { until: epoch ms, part: "sa" | "full" }, or null.
     until may be an ISO date or epoch (seconds or milliseconds). kind names
     which local key the lock is mirrored into: the written part only ("sa",
     "written") or the whole unit (anything else). */
  function lockOf(l) {
    if (!l || !l.until) return null;
    var u = l.until;
    if (typeof u === "string" && /^\d+$/.test(u)) u = +u;
    var ms = typeof u === "number" ? (u < 1e12 ? u * 1000 : u) : Date.parse(u);
    if (!ms || isNaN(ms)) return null;
    return { until: ms, part: /^(sa|written)/i.test(String(l.kind || "")) ? "sa" : "full" };
  }
  /* One part's score from a reply's `scores`, whichever way it is written:
     { mc: { right, total } } or { mc_right, mc_total } or { mcRight, mcTotal };
     short answers say met for right. */
  function scoreOf(scores, part) {
    if (!scores) return null;
    var o = scores[part], right, total, need;
    if (o && typeof o === "object") {
      right = o.right != null ? o.right : o.met != null ? o.met : o.correct;
      total = o.total != null ? o.total : o.of;
      need = o.need != null ? o.need : o.needed;
    }
    var P = part, w = part === "sa" ? ["sa_met", "saMet"] : [part + "_right", part + "Right"];
    if (right == null) right = scores[w[0]] != null ? scores[w[0]] : scores[w[1]];
    if (total == null) total = scores[P + "_total"] != null ? scores[P + "_total"] : scores[P + "Total"];
    if (typeof o === "number" && right == null) right = o;
    if (right == null || total == null) return null;
    return { right: +right, total: +total, need: need != null ? +need : null };
  }
  /* The verdicts a reply carries, as { qid: { verdict, feedback, ... } }. */
  function verdictsOf(reply) {
    if (!reply) return {};
    var v = reply.answered || reply.verdicts || {};
    if (Array.isArray(v)) { var m = {}; v.forEach(function (x) { if (x && x.qid) m[x.qid] = x; }); return m; }
    return v;
  }

  // ---- polling a pending result -----------------------------------------
  /* GET the attempt again, a little slower each time, while the page is open.
     `onReply(reply)` returns true to stop. Returns a function that stops it. */
  function poll(attemptId, onReply) {
    var steps = TEST.pollMs || [5000, 10000, 20000, 40000, 60000, 120000];
    var i = 0, timer = null, stopped = false;
    function next() {
      if (stopped) return;
      timer = setTimeout(function () {
        if (stopped) return;
        calls.status(attemptId).then(function (r) {
          if (stopped) return;
          if (r.ok && r.data && onReply(r.data)) return;
          i = Math.min(i + 1, steps.length - 1);
          next();
        });
      }, steps[Math.min(i, steps.length - 1)]);
    }
    next();
    return function () { stopped = true; if (timer) clearTimeout(timer); };
  }

  // ---- every sentence, in three languages ----------------------------------
  var S = {
    expansion: {
      en: "Your answer is too short to evaluate. Please expand your response to explain your understanding of the question.",
      es: "Su respuesta es demasiado corta para evaluarla. Amplíe su respuesta para explicar su comprensión de la pregunta.",
      fr: "Votre réponse est trop courte pour être évaluée. Veuillez la développer pour expliquer votre compréhension de la question.",
      sw: "Jibu lako ni fupi mno kuweza kutathminiwa. Tafadhali liongeze ili ueleze unavyolielewa swali."
    },
    tooLong: {
      en: "This answer is longer than 4,000 characters. Please shorten it and try again.",
      es: "Esta respuesta tiene más de 4.000 caracteres. Acórtela e inténtelo de nuevo.",
      fr: "Cette réponse dépasse 4 000 caractères. Veuillez la raccourcir et réessayer.",
      sw: "Jibu hili lina zaidi ya herufi 4,000. Tafadhali lifupishe kisha ujaribu tena."
    },
    connecting: { en: "Connecting to the seminary…", es: "Conectando con el seminario…", fr: "Connexion au séminaire…" },
    checking: { en: "Checking…", es: "Comprobando…", fr: "Vérification…" },
    reviewing: { en: "Reviewing your written answers…", es: "Revisando sus respuestas escritas…", fr: "Correction de vos réponses écrites…" },
    submitting: { en: "Recording your attempt…", es: "Registrando su intento…", fr: "Enregistrement de votre tentative…" },
    savedPending: { en: "Saved — will be graded shortly.", es: "Guardada: se calificará en breve.", fr: "Enregistrée : elle sera corrigée sous peu." },
    submittedPending: { en: "Submitted — grading pending.", es: "Enviado: calificación pendiente.", fr: "Envoyé : correction en attente." },
    pendingMore: {
      en: "You can go on to the next unit. This unit gives no credit until it is graded. This page checks for the result while it is open, and again the next time you open it.",
      es: "Puede pasar a la unidad siguiente. Esta unidad no da crédito hasta que se califique. Esta página busca el resultado mientras está abierta, y de nuevo la próxima vez que la abra.",
      fr: "Vous pouvez passer à l’unité suivante. Cette unité ne donne aucun crédit tant qu’elle n’est pas corrigée. Cette page cherche le résultat tant qu’elle est ouverte, et de nouveau à votre prochaine visite."
    },
    resultReady: { en: "Your result is ready.", es: "Su resultado está listo.", fr: "Votre résultat est prêt." },
    register: {
      en: "Already a student? Restore your record to open these questions. If you do not have your student code, the next page can email it to you if you registered with an email address; if you did not, write to info@chapalaseminary.org. Do not register again. New here? To take these questions you need a student record: register in the box near the top of the page.",
      es: "¿Ya es estudiante? Recupere su registro para abrir estas preguntas. Si no tiene su código de estudiante, la página siguiente puede enviárselo si se registró con un correo electrónico; si no, escriba a info@chapalaseminary.org. No se registre de nuevo. ¿Es nuevo aquí? Para responder estas preguntas necesita un registro de estudiante: regístrese en el cuadro que está cerca del principio de la página.",
      fr: "Déjà étudiant ? Retrouvez votre dossier pour ouvrir ces questions. Si vous n’avez pas votre code étudiant, la page suivante peut vous l’envoyer si vous vous êtes inscrit avec une adresse e-mail ; sinon, écrivez à info@chapalaseminary.org. Ne vous inscrivez pas de nouveau. Nouveau ici ? Pour répondre à ces questions, il vous faut un dossier d’étudiant : inscrivez-vous dans le cadre près du haut de la page."
    },
    registerPage: {
      en: "Already a student? Restore your record to open this test. If you do not have your student code, the next page can email it to you if you registered with an email address; if you did not, write to info@chapalaseminary.org. Do not register again. New here? To take this test you need a student record: register on the home page.",
      es: "¿Ya es estudiante? Recupere su registro para abrir este examen. Si no tiene su código de estudiante, la página siguiente puede enviárselo si se registró con un correo electrónico; si no, escriba a info@chapalaseminary.org. No se registre de nuevo. ¿Es nuevo aquí? Para presentar este examen necesita un registro de estudiante: regístrese en la página principal.",
      fr: "Déjà étudiant ? Retrouvez votre dossier pour ouvrir cet examen. Si vous n’avez pas votre code étudiant, la page suivante peut vous l’envoyer si vous vous êtes inscrit avec une adresse e-mail ; sinon, écrivez à info@chapalaseminary.org. Ne vous inscrivez pas de nouveau. Nouveau ici ? Pour passer cet examen, il vous faut un dossier d’étudiant : inscrivez-vous sur la page d’accueil."
    },
    registerHome: { en: "Register", es: "Registrarse", fr: "S’inscrire" },
    registerRestore: { en: "Restore my record", es: "Recuperar mi registro", fr: "Retrouver mon dossier" },
    // A lost response does not establish whether the server saved a grade.
    offline: {
      en: "We could not confirm the grading result. Check your connection and try again. Your answers are saved.",
      es: "No pudimos confirmar el resultado de la calificación. Revise su conexión e inténtelo de nuevo. Sus respuestas están guardadas.",
      fr: "Nous n’avons pas pu confirmer le résultat de la correction. Vérifiez votre connexion et réessayez. Vos réponses sont conservées."
    },
    // en, es and fr: {when} is "at {time}" (es: "a la/a las"), {n} {minutes} the wait.
    // {rule} is the clock-start rule, drawn at regular weight. Other languages keep
    // the older rule text with the tooSoonAt line in front.
    tooSoon: {
      en: "You can submit this test at {time}, in {n} {minutes}. {rule}",
      es: "Podrá enviar este examen {a} {time}, dentro de {n} {minutes}. {rule}",
      fr: "Vous pourrez envoyer cet examen à {time}, dans {n} {minutes}. {rule}",
      pt: "Nos programas de mestrado, um teste de unidade pode ser enviado 15 minutos depois de começar (um teste do livro-texto ou das leituras, 10 minutos). Suas respostas estão salvas. Aproveite o tempo para revisá-las e depois pressione o botão novamente.",
      sw: "Katika programu za uzamili, mtihani wa sehemu unaweza kuwasilishwa dakika 15 baada ya kuanza (mtihani wa kitabu cha kiada au wa masomo, dakika 10). Majibu yako yamehifadhiwa. Tumia muda huu kuyapitia, kisha ubonyeze kitufe tena.",
      ta: "முதுநிலைப் படிப்புகளில், ஒரு அலகுத் தேர்வைத் தொடங்கி 15 நிமிடங்களுக்குப் பிறகு சமர்ப்பிக்கலாம் (பாடநூல் அல்லது வாசிப்புத் தேர்வு என்றால் 10 நிமிடங்கள்). உங்கள் பதில்கள் சேமிக்கப்பட்டுள்ளன. அந்த நேரத்தில் அவற்றைச் சரிபாருங்கள்; பிறகு பொத்தானை மீண்டும் அழுத்துங்கள்.",
      ht: "Nan pwogram metriz yo, ou ka voye yon egzamen inite 15 minit apre li kòmanse (yon egzamen liv kou oswa lekti, 10 minit). Repons ou yo anrejistre. Pwofite tan an pou revize yo, epi peze bouton an ankò.",
      id: "Pada jalur master, ujian unit dapat dikirim 15 menit setelah dimulai (ujian buku teks atau bacaan, 10 menit). Jawaban Anda sudah tersimpan. Gunakan waktu ini untuk memeriksanya, lalu tekan tombol itu lagi."
    },
    tooSoonRule: {
      en: "On the master's tracks a unit test opens for submission 15 minutes after your first answer (a textbook or readings test, 10 minutes after you open it). Your answers are saved.",
      es: "En los programas de maestría un examen de unidad puede enviarse 15 minutos después de su primera respuesta (un examen del libro de texto o de lecturas, 10 minutos después de abrirlo). Sus respuestas están guardadas.",
      fr: "Dans les programmes de master, un examen d’unité peut être envoyé 15 minutes après votre première réponse (un test du manuel ou des lectures, 10 minutes après son ouverture). Vos réponses sont conservées."
    },
    // pt, sw, ta, ht: {time} and {min} are filled from the server's `earliest` (#620).
    tooSoonAt: {
      pt: "Você poderá enviar este teste às {time} (daqui a {min} min).",
      sw: "Utaweza kuwasilisha mtihani huu saa {time} (baada ya dakika {min}).",
      ta: "இந்தத் தேர்வை {time} மணிக்குச் சமர்ப்பிக்கலாம் (இன்னும் {min} நிமிடத்தில்).",
      ht: "Ou ka voye egzamen sa a a {time} (nan {min} minit).",
      id: "Anda dapat mengirim tes ini pada {time} (dalam {min} menit)."
    },
    tooSoonMinute: { en: ["minute", "minutes"], es: ["minuto", "minutos"], fr: ["minute", "minutes"] },
    otherOpen: {
      en: "On the master's tracks only one test may be open at a time. Finish and submit the test you already started, then come back to this one.",
      es: "En los programas de maestría solo puede haber un examen abierto a la vez. Termine y envíe el examen que ya comenzó y luego vuelva a este.",
      fr: "Dans les programmes de master, un seul examen peut être ouvert à la fois. Terminez et envoyez l’examen déjà commencé, puis revenez à celui-ci."
    },
    serverError: {
      en: "The grading service had a problem. Your answers are saved; please try again to check the result.",
      es: "El servicio de calificación tuvo un problema. Sus respuestas están guardadas; inténtelo de nuevo para comprobar el resultado.",
      fr: "Le service de correction a rencontré un problème. Vos réponses sont conservées ; réessayez pour vérifier le résultat."
    },
    // The attempt this page holds was submitted or replaced elsewhere (another
    // tab or device). Sending again cannot succeed: reload it from the record.
    attemptGone: {
      en: "This test was already submitted or changed in another tab or on another device. Press the button to load where it stands now in your record.",
      es: "Este examen ya se envió o se cambió en otra pestaña o en otro dispositivo. Pulse el botón para cargar cómo está ahora en su registro.",
      fr: "Cet examen a déjà été envoyé ou modifié dans un autre onglet ou sur un autre appareil. Appuyez sur le bouton pour charger son état actuel dans votre dossier."
    },
    reload: { en: "Load it again", es: "Volver a cargar", fr: "Recharger" },
    throttled: {
      en: "Too many answers were checked in a short time. Please wait a few minutes and try again.",
      es: "Se comprobaron demasiadas respuestas en poco tiempo. Espere unos minutos e inténtelo de nuevo.",
      fr: "Trop de réponses ont été vérifiées en peu de temps. Attendez quelques minutes et réessayez."
    },
    unknownStudent: {
      en: "The seminary could not find your student record. Restore it with your student code, then try again.",
      es: "El seminario no encontró su registro de estudiante. Recupérelo con su código de estudiante e inténtelo de nuevo.",
      fr: "Le séminaire n’a pas trouvé votre dossier d’étudiant. Retrouvez-le avec votre code étudiant, puis réessayez."
    },
    retry: { en: "Try again", es: "Reintentar", fr: "Réessayer" },
    // the verdicts
    right: { en: "Correct", es: "Correcto", fr: "Correct" },
    wrong: { en: "Incorrect", es: "Incorrecto", fr: "Incorrect" },
    met: { en: "Meets the standard", es: "Cumple el estándar", fr: "Répond à l’exigence" },
    partly: { en: "Partly", es: "En parte", fr: "En partie" },
    not_met: { en: "Does not meet the standard", es: "No cumple el estándar", fr: "Ne répond pas à l’exigence" },
    pending: { en: "Pending", es: "Pendiente", fr: "En attente" },
    kept: { en: "Kept from your earlier attempt", es: "Conservada de su intento anterior", fr: "Conservée de votre tentative précédente" },
    keptNoText: {
      en: "Your answer is on record and met the standard.",
      es: "Su respuesta consta en su registro y cumplió el estándar.",
      fr: "Votre réponse figure dans votre dossier et répondait à l’exigence."
    },
    mcKept: {
      en: "Your multiple choice is passed and kept.",
      es: "Su opción múltiple está aprobada y se conserva.",
      fr: "Votre réussite au choix multiple est conservée."
    },
    // the open statement about who grades
    aiNote: {
      en: "Please answer each question in a short paragraph that demonstrates your understanding of the material. Written answers are graded by an AI assistant against the course’s standards. You may ask for a human review of any result.",
      es: "Responda cada pregunta en un párrafo breve que demuestre su comprensión del material. Un asistente de IA califica las respuestas escritas según los estándares del curso. Puede pedir una revisión humana de cualquier resultado.",
      fr: "Veuillez répondre à chaque question par un court paragraphe qui démontre votre compréhension du cours. Les réponses écrites sont corrigées par un assistant d’IA selon les exigences du cours. Vous pouvez demander une révision par une personne pour n’importe quel résultat."
    },
    /* Shown above the short answers (#631): students sometimes paste one
       answer twice and every later answer slides down a box. en/es from the
       #631 findings; fr, pt, sw, ta, ht are machine translations, not yet
       reviewed by a speaker. */
    pasteCheck: {
      en: "Before you submit, check that each answer is under its own question, especially if you pasted it in.",
      es: "Antes de enviar, verifique que cada respuesta esté debajo de su propia pregunta, sobre todo si la pegó.",
      fr: "Avant d’envoyer, vérifiez que chaque réponse se trouve sous sa propre question, surtout si vous l’avez collée.",
      pt: "Antes de enviar, verifique se cada resposta está abaixo da sua própria pergunta, sobretudo se você a colou.",
      sw: "Kabla ya kuwasilisha, hakikisha kwamba kila jibu liko chini ya swali lake, hasa kama ulilibandika.",
      ta: "சமர்ப்பிக்கும் முன், ஒவ்வொரு பதிலும் அதற்குரிய கேள்வியின் கீழ் இருக்கிறதா என்று சரிபாருங்கள், குறிப்பாக நீங்கள் அதை ஒட்டியிருந்தால்.",
      ht: "Anvan ou voye, verifye ke chak repons anba pwòp kesyon pa li, sitou si ou te kole li.",
      id: "Sebelum mengirim, pastikan setiap jawaban berada di bawah pertanyaannya sendiri, terutama jika Anda menempelkannya."
    },
    /* A written answer kept from the last try, unchanged, after it was not
       accepted (Dec 2026): it used to be sent again without a word. en, es and
       fr are written for this; pt, sw, ta, ht are machine translations, not yet
       reviewed by a speaker. staleNote is beside the answer, staleAsk beside Submit. */
    staleNote: {
      en: "This is your answer from the last try, and it was not accepted. Check that it answers this question, and rewrite it before you submit.",
      es: "Esta es su respuesta del intento anterior y no fue aceptada. Compruebe que responde a esta pregunta y vuelva a escribirla antes de enviar.",
      fr: "Ceci est votre réponse de l’essai précédent ; elle n’a pas été acceptée. Vérifiez qu’elle répond à cette question et réécrivez-la avant d’envoyer.",
      pt: "Esta é a sua resposta da tentativa anterior e ela não foi aceita. Verifique se ela responde a esta pergunta e reescreva-a antes de enviar.",
      sw: "Hili ni jibu lako la jaribio lililopita, na halikukubaliwa. Hakikisha linajibu swali hili, kisha uliandike upya kabla ya kuwasilisha.",
      ta: "இது உங்கள் முந்தைய முயற்சியின் பதில்; அது ஏற்கப்படவில்லை. இது இந்தக் கேள்விக்குப் பதிலளிக்கிறதா என்று சரிபார்த்து, சமர்ப்பிக்கும் முன் மீண்டும் எழுதுங்கள்.",
      ht: "Sa a se repons ou te bay nan dènye esè a, epi yo pa t aksepte li. Verifye ke li reponn kesyon sa a, epi reekri li anvan ou voye.",
      id: "Ini adalah jawaban Anda dari percobaan terakhir, dan jawaban itu tidak diterima. Periksa apakah jawaban itu menjawab pertanyaan ini, lalu tulis ulang sebelum Anda mengirimnya."
    },
    staleAsk: {
      en: "Nothing has been sent yet. One or more written answers are the same as in your last try, when they were not accepted. They are marked above. Rewrite them, or press Submit again to send them as they are.",
      es: "Todavía no se ha enviado nada. Una o más respuestas escritas son iguales a las del intento anterior, cuando no fueron aceptadas. Están señaladas arriba. Vuelva a escribirlas, o pulse Enviar otra vez para enviarlas como están.",
      fr: "Rien n’a encore été envoyé. Une ou plusieurs réponses écrites sont identiques à celles de l’essai précédent, qui n’avaient pas été acceptées. Elles sont signalées ci-dessus. Réécrivez-les, ou appuyez de nouveau sur Envoyer pour les envoyer telles quelles.",
      pt: "Nada foi enviado ainda. Uma ou mais respostas escritas são iguais às da tentativa anterior, quando não foram aceitas. Elas estão assinaladas acima. Reescreva-as ou pressione Enviar novamente para enviá-las como estão.",
      sw: "Bado hakuna kilichotumwa. Jibu moja au zaidi ni sawa na la jaribio lililopita, ambalo halikukubaliwa. Yamewekwa alama hapo juu. Yaandike upya, au bonyeza Wasilisha tena kuyatuma jinsi yalivyo.",
      ta: "இன்னும் எதுவும் அனுப்பப்படவில்லை. ஒன்று அல்லது அதற்கு மேற்பட்ட பதில்கள் ஏற்கப்படாத முந்தைய முயற்சியின் பதில்களாகவே உள்ளன. அவை மேலே குறிக்கப்பட்டுள்ளன. அவற்றை மீண்டும் எழுதுங்கள், அல்லது அப்படியே அனுப்ப மீண்டும் சமர்ப்பி என்பதை அழுத்துங்கள்.",
      ht: "Anyen poko voye. Youn oswa plizyè repons ekri menm jan ak dènye esè a, lè yo pa t aksepte yo. Yo make anwo a. Reekri yo, oswa peze Soumèt ankò pou voye yo jan yo ye a.",
      id: "Belum ada yang dikirim. Satu atau lebih jawaban tertulis sama dengan jawaban pada percobaan terakhir Anda, ketika jawaban itu tidak diterima. Jawaban tersebut ditandai di atas. Tulis ulang jawaban itu, atau tekan Kirim lagi untuk mengirimnya apa adanya."
    },
    // under the "too soon" notice when the answers already pass
    autoWait: {
      en: "Your answers are enough to pass. Keep this page open and your result will be recorded by itself at that time. If you close it, open this test again later to record it.",
      es: "Sus respuestas son suficientes para aprobar. Deje esta página abierta y su resultado se registrará solo a esa hora. Si la cierra, abra de nuevo este examen más tarde para registrarlo.",
      fr: "Vos réponses suffisent pour réussir. Laissez cette page ouverte et votre résultat sera enregistré automatiquement à cette heure-là. Si vous la fermez, rouvrez cet examen plus tard pour l’enregistrer.",
      pt: "Suas respostas são suficientes para passar. Deixe esta página aberta e o resultado será registrado automaticamente nesse horário. Se a fechar, abra este teste novamente mais tarde para registrá-lo.",
      sw: "Majibu yako yanatosha kufaulu. Acha ukurasa huu wazi na matokeo yako yatarekodiwa yenyewe wakati huo. Ukiufunga, fungua mtihani huu tena baadaye ili kuyarekodi.",
      ta: "தேர்ச்சி பெற உங்கள் பதில்கள் போதும். இந்தப் பக்கத்தைத் திறந்தே வைத்திருங்கள்; அந்த நேரத்தில் உங்கள் முடிவு தானாகப் பதிவாகும். மூடினால், பதிவு செய்ய இந்தத் தேர்வைப் பின்னர் மீண்டும் திறங்கள்.",
      ht: "Repons ou yo ase pou pase. Kite paj sa a louvri epi rezilta ou ap anrejistre poukont li lè sa a. Si ou fèmen li, louvri egzamen sa a ankò pita pou anrejistre li.",
      id: "Jawaban Anda sudah cukup untuk lulus. Biarkan halaman ini tetap terbuka dan hasil Anda akan tercatat dengan sendirinya pada saat itu. Jika Anda menutupnya, buka tes ini lagi nanti untuk mencatat hasilnya."
    },
    recording: {
      en: "Every required answer is in and passing. Recording your result now…",
      es: "Todas las respuestas requeridas están completas y aprobadas. Registrando su resultado…",
      fr: "Toutes les réponses requises sont complètes et réussies. Enregistrement de votre résultat…"
    },
    notGraded: {
      en: "For your own reflection: written answers do not count on your track and are not graded.",
      es: "Para su propia reflexión: las respuestas escritas no cuentan en su trayecto y no se califican.",
      fr: "Pour votre réflexion personnelle : les réponses écrites ne comptent pas dans votre parcours et ne sont pas corrigées."
    },
    // appeals
    appealLink: { en: "Request a human review", es: "Pedir una revisión humana", fr: "Demander une révision par une personne" },
    appealNote: { en: "Note for the reviewer (optional)", es: "Nota para quien revise (opcional)", fr: "Note pour le correcteur (facultatif)" },
    appealSend: { en: "Send request", es: "Enviar la solicitud", fr: "Envoyer la demande" },
    appealCancel: { en: "Cancel", es: "Cancelar", fr: "Annuler" },
    appealSending: { en: "Sending…", es: "Enviando…", fr: "Envoi…" },
    appealSent: {
      en: "Review requested. Your answer will be reviewed by CTS, and the decision is final.",
      es: "Revisión solicitada. Su respuesta será revisada por el STC, y la decisión es definitiva.",
      fr: "Révision demandée. Votre réponse sera examinée par le STC, et la décision est définitive."
    },
    appealLimit: {
      en: "You already have three reviews waiting. Wait for a ruling before asking for another.",
      es: "Ya tiene tres revisiones en espera. Espere una decisión antes de pedir otra.",
      fr: "Vous avez déjà trois révisions en attente. Attendez une décision avant d’en demander une autre."
    },
    appealFail: {
      en: "We could not send the request. Please try again.",
      es: "No pudimos enviar la solicitud. Inténtelo de nuevo.",
      fr: "Nous n’avons pas pu envoyer la demande. Réessayez."
    }
  };

  function plain(bi, key) { return bi(S[key]); }

  /* What to say for a call that did not succeed, from { ok:false, ... }. */
  /* A call about an attempt the server has closed (409 closed) or does not
     hold for this student (404 gone). Retrying the same call cannot succeed,
     so the page must start again from the record (#289). */
  function attemptGone(r) { return !!(r && r.data && (r.data.closed === true || r.data.gone === true)); }

  function troubleKey(r) {
    if (r.unregistered) return "register";
    if (attemptGone(r)) return "attemptGone";
    if (r.status === 422 && r.data && r.data.needsExpansion) return "expansion";
    if (r.status === 422 && r.data && r.data.tooLong) return "tooLong";
    if (r.offline) return "offline";
    if (r.status === 429) return "throttled";
    if (r.status === 425 && r.data && r.data.earliest && isFinite(Date.parse(r.data.earliest))) return "tooSoon";
    if (r.status === 409 && r.data && r.data.otherOpen) return "otherOpen";
    if (r.status === 404 || r.status === 401 || r.status === 403) return "unknownStudent";
    return "serverError";
  }

  /* A notice with a retry button. `bi` renders a language map as the screen
     does; the button is wired by the caller through [data-cts-retry]. */
  /* When a master's test may be submitted, from the 425 reply's `earliest`
     (ISO): the local clock time and the whole minutes left (at least 1), or
     null when the time is missing or unreadable. */
  function tooSoonWhen(earliest, now, lang) {
    var t = Date.parse(earliest);
    if (!isFinite(t)) return null;
    var ms = t - (now === undefined ? Date.now() : now);
    var time;
    try {
      var nav = (typeof navigator !== "undefined" && navigator.language) || "";
      var loc = lang ? (nav.toLowerCase().split("-")[0] === lang ? nav : lang) : undefined;
      time = new Intl.DateTimeFormat(loc, { hour: "numeric", minute: "2-digit" }).format(new Date(t));
    } catch (e) { time = new Date(t).toTimeString().slice(0, 5); }
    return { time: time, min: Math.max(1, Math.ceil(ms / 60000)), iso: new Date(t).toISOString() };
  }
  /* The notice text as a language map, each language with its own time. */
  function tooSoonMap(earliest) {
    var out = {};
    Object.keys(S.tooSoon).forEach(function (lang) {
      var w = tooSoonWhen(earliest, undefined, lang);
      if (!S.tooSoonRule[lang]) {
        out[lang] = S.tooSoonAt[lang].replace(/\{time\}/g, esc(w.time)).replace(/\{min\}/g, String(w.min)) + " " + S.tooSoon[lang];
        return;
      }
      var words = S.tooSoonMinute[lang];
      out[lang] = S.tooSoon[lang]
        .replace("{a}", /^0?1[:.]/.test(w.time) ? "a la" : "a las")
        .replace("{time}", '<time datetime="' + w.iso + '">' + esc(w.time) + "</time>")
        .replace("{n}", String(w.min))
        .replace("{minutes}", words[w.min === 1 ? 0 : 1])
        .replace("{rule}", '<span style="font-weight:400">' + S.tooSoonRule[lang] + "</span>");
    });
    return out;
  }

  /* Milliseconds until a "too soon" reply's test may be submitted, or null.
     At least 20 seconds, so a device whose clock runs ahead does not keep asking. */
  function tooSoonDelay(r, now) {
    if (troubleKey(r) !== "tooSoon") return null;
    return Math.max(20000, Date.parse(r.data.earliest) - (now || Date.now()) + 1500);
  }
  /* Written answers a failed try did not accept, by box, so the next try can
     say when one is about to be sent again unchanged. */
  function sameAnswer(a, b) {
    var f = function (t) { return String(t || "").trim().replace(/\s+/g, " "); };
    return !!f(a) && f(a) === f(b);
  }

  function troubleHtml(r, bi, attrs) {
    var key = troubleKey(r);
    return '<div class="cts-grade-trouble" role="alert" style="margin:12px 0;padding:12px 16px;border-left:4px solid #8a1f1f;background:rgba(138,31,31,.06);color:#8a1f1f;font-weight:600">' +
      (key === "tooSoon" ? bi(tooSoonMap(r.data.earliest)) : bi(S[key])) + (key === "register" || key === "unknownStudent" ? "" :
        ' <button type="button" class="btn" data-cts-retry' + (attrs ? " " + attrs : "") + ">" + bi(key === "attemptGone" ? S.reload : S.retry) + "</button>") + "</div>";
  }

  // Use the server's question IDs; the browser does not duplicate word rules.
  var expansionSerial = 0;
  function clearExpansion(field) {
    var note = field._ctsExpansionNote;
    if (!note) return;
    field.removeAttribute("aria-invalid");
    var ids = (field.getAttribute("aria-describedby") || "").split(/\s+/).filter(function (id) { return id && id !== note.id; });
    if (ids.length) field.setAttribute("aria-describedby", ids.join(" ")); else field.removeAttribute("aria-describedby");
    note.remove(); field._ctsExpansionNote = null;
  }
  function showExpansion(reply, fields) {
    var long = !!(reply && reply.data && reply.data.tooLong);
    var wanted = reply && reply.data && (reply.data.needsExpansion || reply.data.tooLong);
    var said = long ? S.tooLong : S.expansion;
    if (!Array.isArray(wanted)) return;
    var first = null;
    fields.forEach(function (entry) {
      var field = entry.field;
      if (!field || wanted.indexOf(entry.qid) < 0) return;
      clearExpansion(field);
      var note = document.createElement("p");
      note.id = "cts-sa-expansion-" + (++expansionSerial);
      note.className = "small cts-sa-too-short";
      note.setAttribute("role", "alert"); note.textContent = said[(document.documentElement.lang || "en").split("-")[0]] || said.en;
      field.setAttribute("aria-invalid", "true");
      field.setAttribute("aria-describedby", ((field.getAttribute("aria-describedby") || "") + " " + note.id).trim());
      field.insertAdjacentElement("afterend", note); field._ctsExpansionNote = note;
      field.addEventListener("input", function clear() { clearExpansion(field); field.removeEventListener("input", clear); });
      if (!first) first = field;
    });
    if (first) first.focus();
  }

  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }

  /* The registration prompt, for a visitor with no student record. Restoring
     comes first (Dr. Cook, 26 Dec 2026): a returning student on another browser
     was told to register, which makes a second record. Pages that
     carry the registration card (units) point at it; the test pages, which do
     not, point at the home page. Both point at the restore page, where a
     student with a code gets their record back. */
  function registerHtml(bi, onTestPage) {
    // A local greeting can survive after the server student code is lost.
    // In that case do not suggest enrolling a second time: restore the record.
    var hasLocalIdentity = false;
    try { hasLocalIdentity = !!JSON.parse(lsGet("cts_student") || "null")?.name; } catch (e) {}
    // Only show restore-first guidance for a known disconnected identity; a
    // fresh registration may still be obtaining its code asynchronously.
    var restoreFirst = hasLocalIdentity && !code() &&
      (lsGet("cts_sync_off") === "1" || !!lsGet("cts_reg_existing"));
    var message = restoreFirst ? bi({
      en: "Your name is saved on this device, but your student record is not connected. Restore your existing record with your student code; do not register again.",
      es: "Su nombre está guardado en este dispositivo, pero su expediente estudiantil no está conectado. Recupere su expediente con su código de estudiante; no se registre de nuevo.",
      fr: "Votre nom est enregistré sur cet appareil, mais votre dossier étudiant n'est pas connecté. Restaurez votre dossier avec votre code étudiant ; ne vous inscrivez pas de nouveau.",
      sw: "Jina lako limehifadhiwa kwenye kifaa hiki, lakini rekodi yako ya mwanafunzi haijaunganishwa. Rejesha rekodi yako kwa msimbo wako wa mwanafunzi; usijisajili tena."
    }) : bi(onTestPage ? S.registerPage : S.register);
    return '<div class="cts-grade-register" role="status" style="margin:12px 0;padding:12px 16px;border-left:4px solid #b08324;background:#fbf6ea;color:#2a241d">' +
      "<p>" + message + "</p><p>" +
      '<a class="btn solid" href="/cts-backup.html">' + bi(S.registerRestore) + "</a>" +
      (onTestPage && !restoreFirst ? ' <a class="btn" href="/index.html#register">' + bi(S.registerHome) + "</a>" : "") + "</p></div>";
  }

  // ---- appeals --------------------------------------------------------------
  /* "Request a human review" beside an answer that did not meet the standard.
     Where the form is open, and what has been sent, is kept here, because the
     screens redraw themselves on every change. */
  var appeals = {};            // key -> { open, note, state: "sending" | "sent" | "error" | "limit" }
  var redraw = function () {};
  function appealKey(it) { return String(it.attemptId || "") + "|" + String(it.qid || ""); }
  function appealHtml(it, bi) {
    var k = appealKey(it), a = appeals[k] || {}, h = "";
    var data = ' data-cts-appeal-key="' + esc(k) + '"';
    if (a.state === "sent") return '<p class="small cts-appeal-sent" role="status">' + bi(S.appealSent) + "</p>";
    if (a.open) {
      h += '<div class="cts-appeal-form"' + data + ">" +
        '<label class="small">' + bi(S.appealNote) + '<br><textarea rows="2" maxlength="500" style="width:100%;max-width:32em" data-cts-appeal-note' + data + ">" + esc(a.note) + "</textarea></label><br>";
      if (a.state === "sending") h += '<span class="small">' + bi(S.appealSending) + "</span>";
      else h += '<button type="button" class="btn" data-cts-appeal-send' + data + ">" + bi(S.appealSend) + '</button> <button type="button" class="btn" data-cts-appeal-cancel' + data + ">" + bi(S.appealCancel) + "</button>";
      if (a.state === "limit") h += '<p class="small" role="alert" style="color:#8a1f1f">' + bi(S.appealLimit) + "</p>";
      if (a.state === "error") h += '<p class="small" role="alert" style="color:#8a1f1f">' + bi(S.appealFail) + "</p>";
      return h + "</div>";
    }
    return '<p class="small cts-appeal"><button type="button" class="linklike" data-cts-appeal-open' + data +
      ' style="background:none;border:0;padding:0;color:#6d2233;text-decoration:underline;cursor:pointer;font:inherit">' + bi(S.appealLink) + "</button></p>";
  }
  var appealItems = {};        // key -> { gradeId, attemptId, qid }: remembered when drawn
  function appealRemember(it) { appealItems[appealKey(it)] = it; }
  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target.closest("[data-cts-appeal-open],[data-cts-appeal-send],[data-cts-appeal-cancel]") : null;
    if (!t) return;
    var k = t.getAttribute("data-cts-appeal-key"), a = appeals[k] = appeals[k] || {};
    if (t.hasAttribute("data-cts-appeal-open")) { a.open = true; a.state = null; redraw(); }
    else if (t.hasAttribute("data-cts-appeal-cancel")) { a.open = false; a.state = null; redraw(); }
    else if (t.hasAttribute("data-cts-appeal-send")) {
      var it = appealItems[k]; if (!it) return;
      a.state = "sending"; redraw();
      calls.appeal({ gradeId: it.gradeId, attemptId: it.attemptId, qid: it.qid, note: a.note }).then(function (r) {
        if (r.ok) a.state = "sent";
        else a.state = r.status === 429 || (r.data && /limit|three|3/i.test(String(r.data.error || ""))) ? "limit" : "error";
        redraw();
      });
    }
  });
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (t && t.hasAttribute && t.hasAttribute("data-cts-appeal-note")) {
      var k = t.getAttribute("data-cts-appeal-key"); (appeals[k] = appeals[k] || {}).note = t.value;
    }
  });

  window.CTSGrading = {
    live: true,
    api: API,
    call: call, calls: calls,
    code: code, registered: registered, ensureCode: ensureCode,
    lockOf: lockOf, scoreOf: scoreOf, verdictsOf: verdictsOf,
    poll: poll,
    S: S, plain: plain, esc: esc,
    showExpansion: showExpansion, clearExpansion: clearExpansion,
    troubleHtml: troubleHtml, troubleKey: troubleKey, tooSoonDelay: tooSoonDelay, sameAnswer: sameAnswer, tooSoonWhen: tooSoonWhen, tooSoonMap: tooSoonMap, attemptGone: attemptGone, registerHtml: registerHtml,
    appeal: { html: appealHtml, remember: appealRemember, onChange: function (fn) { redraw = fn; } }
  };
})();
