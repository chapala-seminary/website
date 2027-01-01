/* The ministry assignment page (CTS<Course>Paper.html; Dr. Cook, 2 Nov 2026).
 *
 * The student chooses a format and a topic and pastes the paper (a sermon also
 * needs its study notes) into the form, which cts-integrity.js keeps closed
 * until the paper pledge is ticked. The seminary's server scores it with the AI
 * against the rubric (worker/assignments.js):
 *   POST /api/assignment { code, slug, format, topic, lang, body, notes }
 *   GET  /api/assignment?slug=   (the student code in the x-cts-code header)
 * Both go through cts-grading.js (the student code, registration, errors).
 *
 * Kept in this browser (new keys): cts_paper_<slug>_draft { format, topic, body,
 * notes } until it is submitted, and cts_paper_<slug>_passed, the date it met
 * the standard.
 */
(function () {
  "use strict";
  var P = window.CTS_PAPER, G = window.CTSGrading;
  var host = document.getElementById("tb-questions");
  var statusEl = document.getElementById("tb-status"), resultEl = document.getElementById("tb-result");
  if (!P || !host) return;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function jget(k, d) { try { return JSON.parse(lsGet(k)) || d; } catch (e) { return d; } }
  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
  function t(o) {
    if (window.CTSLanguage) return window.CTSLanguage.bi(o);
    return '<span class="lang-en">' + o.en + '</span><span class="lang-es">' + (o.es || o.en) + '</span><span class="lang-fr">' + (o.fr || o.en) + "</span>";
  }
  function lang() { return (window.CTSLanguage && window.CTSLanguage.lang) || (document.body.classList.contains("lang-es") ? "es" : "en"); }
  function words(s) { s = String(s || "").trim(); return s ? s.split(/\s+/).length : 0; }
  var KEY = { draft: "cts_paper_" + P.slug + "_draft", passed: "cts_paper_" + P.slug + "_passed" };

  var css = document.createElement("style");
  css.textContent = ".tb-ok{color:#1f5a2e;font-weight:700}.tb-bad{color:#8a1f1f;font-weight:700}.tb-wait{color:#6b5a1d}" +
    ".pp-form label{display:block;font-weight:700;margin:14px 0 4px}.pp-form textarea,.pp-form select{width:100%;box-sizing:border-box;font:inherit}" +
    ".pp-formats label{display:inline-block;font-weight:400;margin:4px 16px 4px 0}.pp-count{font-size:.88em;color:#5a6270}" +
    "table.pp-scores{border-collapse:collapse;width:100%;margin:8px 0}table.pp-scores td,table.pp-scores th{border:1px solid #e0ddd4;padding:6px 8px;text-align:left;vertical-align:top}" +
    "table.tb-rubric{border-collapse:collapse;width:100%}table.tb-rubric td,table.tb-rubric th{border:1px solid #e0ddd4;padding:6px 8px;text-align:left;vertical-align:top}";
  document.head.appendChild(css);

  var W = {
    format: { en: "Format", es: "Formato", fr: "Format", sw: "Muundo", pt: "Formato", ta: "வடிவம்", ht: "Fòma", id: "Format" },
    study: { en: "A written study", es: "Un estudio escrito", fr: "Une étude écrite", sw: "Utafiti wa maandishi", pt: "Um estudo escrito", ta: "எழுத்து ஆய்வு", ht: "Yon etid ekri", id: "Studi tertulis" },
    sermon: { en: "A sermon with study notes", es: "Un sermón con notas de estudio", fr: "Un sermon avec notes d’étude", sw: "Mahubiri pamoja na maelezo ya utafiti", pt: "Um sermão com notas de estudo", ta: "ஆய்வுக் குறிப்புகளுடன் ஒரு பிரசங்கம்", ht: "Yon prèch ak nòt etid li", id: "Khotbah dengan catatan studi" },
    plan: { en: "A teaching plan", es: "Un plan de enseñanza", fr: "Un plan d’enseignement", sw: "Mpango wa kufundisha", pt: "Um plano de ensino", ta: "ஒரு போதனைத் திட்டம்", ht: "Yon plan ansèyman", id: "Rencana pengajaran" },
    topic: { en: "Topic", es: "Tema", fr: "Sujet", sw: "Mada", pt: "Tema", ta: "தலைப்பு", ht: "Sijè", id: "Topik" },
    choose: { en: "Choose a topic", es: "Elija un tema", fr: "Choisissez un sujet", sw: "Chagua mada", pt: "Escolha um tema", ta: "ஒரு தலைப்பைத் தேர்ந்தெடுங்கள்", ht: "Chwazi yon sijè", id: "Pilih topik" },
    body: { en: "Your paper (paste it here)", es: "Su trabajo (péguelo aquí)", fr: "Votre travail (collez-le ici)", sw: "Kazi yako (ibandike hapa)", pt: "Seu trabalho (cole-o aqui)", ta: "உங்கள் கட்டுரை (இங்கே ஒட்டுங்கள்)", ht: "Travay ou (kole l isit la)", id: "Makalah Anda (tempelkan di sini)" },
    sermonBody: { en: "Your sermon manuscript (paste it here)", es: "Su manuscrito del sermón (péguelo aquí)", fr: "Le manuscrit de votre sermon (collez-le ici)", sw: "Mswada wa mahubiri yako (ubandike hapa)", pt: "O manuscrito do seu sermão (cole-o aqui)", ta: "உங்கள் பிரசங்கத்தின் கையெழுத்துப் பிரதி (இங்கே ஒட்டுங்கள்)", ht: "Maniskri prèch ou (kole l isit la)", id: "Naskah khotbah Anda (tempelkan di sini)" },
    notes: { en: "Exegetical study notes: the passage's setting and meaning, how it points to Christ, and the sources you used", es: "Notas de estudio exegético: el contexto y el sentido del pasaje, cómo apunta a Cristo y las fuentes que usó", fr: "Notes d’étude exégétique : le contexte et le sens du passage, comment il annonce le Christ, et les sources utilisées", sw: "Maelezo ya utafiti wa kifasiri: mazingira na maana ya kifungu, jinsi kinavyomwelekea Kristo, na vyanzo ulivyotumia", pt: "Notas de estudo exegético: o contexto e o sentido da passagem, como ela aponta para Cristo e as fontes que você usou", ta: "விளக்கவுரை ஆய்வுக் குறிப்புகள்: வேதப்பகுதியின் பின்னணியும் பொருளும், அது கிறிஸ்துவை எவ்வாறு சுட்டிக்காட்டுகிறது, நீங்கள் பயன்படுத்திய ஆதாரங்கள்", ht: "Nòt etid egzejetik: kontèks ak sans pasaj la, kijan li montre Kris, ak sous ou te itilize yo", id: "Catatan studi eksegesis: latar dan makna nas, bagaimana nas ini menunjuk kepada Kristus, dan sumber yang Anda gunakan" },
    wordsLbl: { en: " words", es: " palabras", fr: " mots", sw: " maneno", pt: " palavras", ta: " சொற்கள்", ht: " mo", id: " kata" },
    submit: { en: "Submit my paper for grading", es: "Enviar mi trabajo para calificarlo", fr: "Envoyer mon travail pour correction", sw: "Wasilisha kazi yangu ili itathminiwe", pt: "Enviar meu trabalho para avaliação", ta: "என் கட்டுரையை மதிப்பீட்டுக்குச் சமர்ப்பி", ht: "Soumèt travay mwen pou yo evalye l", id: "Kirim makalah saya untuk dinilai" },
    grading: { en: "Grading your paper… this can take up to a minute.", es: "Calificando su trabajo… puede tardar hasta un minuto.", fr: "Correction de votre travail… cela peut prendre jusqu’à une minute.", sw: "Kazi yako inatathminiwa… hii inaweza kuchukua hadi dakika moja.", pt: "Avaliando seu trabalho… isso pode levar até um minuto.", ta: "உங்கள் கட்டுரை மதிப்பிடப்படுகிறது… இதற்கு ஒரு நிமிடம் வரை ஆகலாம்.", ht: "Y ap evalye travay ou… sa ka pran jiska yon minit.", id: "Menilai makalah Anda… ini bisa memakan waktu hingga satu menit." },
    pending: { en: "Your paper is saved and waiting to be graded. This page will update; you will also be emailed if your email is confirmed.", es: "Su trabajo está guardado y en espera de calificación. Esta página se actualizará; también recibirá un correo si su dirección está confirmada.", fr: "Votre travail est enregistré et attend sa correction. Cette page se mettra à jour ; vous recevrez aussi un courriel si votre adresse est confirmée.", sw: "Kazi yako imehifadhiwa na inasubiri kutathminiwa. Ukurasa huu utasasishwa; pia utatumiwa barua pepe ikiwa anwani yako imethibitishwa.", pt: "Seu trabalho está salvo e aguardando avaliação. Esta página será atualizada; você também receberá um e-mail se seu endereço estiver confirmado.", ta: "உங்கள் கட்டுரை சேமிக்கப்பட்டு மதிப்பீட்டுக்காகக் காத்திருக்கிறது. இந்தப் பக்கம் புதுப்பிக்கப்படும்; உங்கள் மின்னஞ்சல் உறுதிசெய்யப்பட்டிருந்தால் மின்னஞ்சலும் அனுப்பப்படும்.", ht: "Travay ou anrejistre epi l ap tann yo evalye l. Paj sa a ap mete l ajou; w ap resevwa yon imèl tou si adrès ou konfime.", id: "Makalah Anda telah disimpan dan menunggu dinilai. Halaman ini akan diperbarui; Anda juga akan menerima email jika email Anda sudah dikonfirmasi." },
    passed: { en: "Your paper meets the standard.", es: "Su trabajo cumple el nivel.", fr: "Votre travail atteint le niveau requis.", sw: "Kazi yako imefikia kiwango kinachotakiwa.", pt: "Seu trabalho atinge o padrão exigido.", ta: "உங்கள் கட்டுரை தேவையான தரத்தை எட்டியுள்ளது.", ht: "Travay ou rive nan nivo ki mande a.", id: "Makalah Anda memenuhi standar." },
    revise: { en: "Not yet at the standard. Read the comments, revise your paper below and submit it again.", es: "Aún no cumple el nivel. Lea los comentarios, revise su trabajo abajo y envíelo de nuevo.", fr: "Pas encore au niveau requis. Lisez les commentaires, révisez votre travail ci-dessous et envoyez-le de nouveau.", sw: "Bado haijafikia kiwango. Soma maoni, rekebisha kazi yako hapa chini kisha uiwasilishe tena.", pt: "Ainda não atinge o padrão. Leia os comentários, revise seu trabalho abaixo e envie-o novamente.", ta: "இன்னும் தேவையான தரத்தை எட்டவில்லை. கருத்துகளைப் படித்து, கீழே உங்கள் கட்டுரையைத் திருத்தி, மீண்டும் சமர்ப்பியுங்கள்.", ht: "Li poko rive nan nivo a. Li kòmantè yo, korije travay ou anba a epi voye l ankò.", id: "Belum memenuhi standar. Bacalah komentar, perbaiki makalah Anda di bawah, lalu kirim lagi." },
    unavailable: { en: "Your last version could not be graded. Please submit it again.", es: "Su última versión no pudo calificarse. Envíela de nuevo, por favor.", fr: "Votre dernière version n’a pas pu être corrigée. Veuillez l’envoyer de nouveau.", sw: "Toleo lako la mwisho halikuweza kutathminiwa. Tafadhali liwasilishe tena.", pt: "Sua última versão não pôde ser avaliada. Envie-a novamente, por favor.", ta: "உங்கள் கடைசிப் பதிப்பை மதிப்பிட முடியவில்லை. தயவுசெய்து மீண்டும் சமர்ப்பியுங்கள்.", ht: "Yo pa t ka evalye dènye vèsyon ou an. Tanpri voye l ankò.", id: "Versi terakhir Anda tidak dapat dinilai. Silakan kirim lagi." },
    review: { en: "If you believe this grade is wrong, you may ask the faculty to review it: email info@chapalaseminary.org with your student code and the name of the course.", es: "Si cree que esta calificación no es correcta, puede pedir que la facultad la revise: escriba a info@chapalaseminary.org con su código de estudiante y el nombre del curso.", fr: "Si vous pensez que cette note est erronée, vous pouvez demander à la faculté de la revoir : écrivez à info@chapalaseminary.org avec votre code d’étudiant et le nom du cours.", sw: "Ikiwa unaamini kwamba alama hii si sahihi, unaweza kuomba kitivo kiipitie: tuma barua pepe kwa info@chapalaseminary.org pamoja na msimbo wako wa mwanafunzi na jina la kozi.", pt: "Se você acredita que esta avaliação está errada, pode pedir que o corpo docente do STC a revise: escreva para info@chapalaseminary.org com seu código de aluno e o nome do curso.", ta: "இந்த மதிப்பெண் தவறு என்று நீங்கள் கருதினால், அதை மறுபரிசீலனை செய்யுமாறு CTS ஆசிரியர் குழுவைக் கேட்கலாம்: உங்கள் மாணவர் குறியீட்டையும் பாடநெறியின் பெயரையும் குறிப்பிட்டு info@chapalaseminary.org-க்கு மின்னஞ்சல் அனுப்புங்கள்.", ht: "Si ou kwè nòt sa a pa kòrèk, ou ka mande pwofesè CTS yo revize l: ekri info@chapalaseminary.org ak kòd etidyan ou ak non kou a.", id: "Jika Anda yakin nilai ini keliru, Anda dapat meminta fakultas untuk meninjau ulang: kirim email ke info@chapalaseminary.org dengan kode mahasiswa Anda dan nama kursus." },
    total: { en: "Score: ", es: "Puntuación: ", fr: "Note : ", sw: "Alama: ", pt: "Pontuação: ", ta: "மதிப்பெண்: ", ht: "Nòt: ", id: "Skor: " },
    need: { en: " of 100 (meets the standard at ", es: " de 100 (cumple el nivel con ", fr: " sur 100 (niveau requis : ", sw: " kati ya 100 (kiwango kinachotakiwa ni ", pt: " de 100 (atinge o padrão com ", ta: " / 100 (தேவையான தரம்: ", ht: " sou 100 (nivo a se ", id: " dari 100 (memenuhi standar pada " },
    version: { en: "Version ", es: "Versión ", fr: "Version ", sw: "Toleo ", pt: "Versão ", ta: "பதிப்பு ", ht: "Vèsyon ", id: "Versi " },
    part: { en: "Part", es: "Parte", fr: "Partie", sw: "Sehemu", pt: "Parte", ta: "பகுதி", ht: "Pati", id: "Bagian" },
    pts: { en: "Points", es: "Puntos", fr: "Points", sw: "Alama", pt: "Pontos", ta: "மதிப்பெண்கள்", ht: "Pwen", id: "Poin" },
    comment: { en: "Comment", es: "Comentario", fr: "Commentaire", sw: "Maoni", pt: "Comentário", ta: "கருத்து", ht: "Kòmantè", id: "Komentar" },
    overall: { en: "Overall", es: "En general", fr: "Dans l’ensemble", sw: "Kwa ujumla", pt: "No geral", ta: "மொத்தத்தில்", ht: "An jeneral", id: "Keseluruhan" },
    tooShort: { en: "The paper is too short: at least ", es: "El trabajo es demasiado corto: al menos ", fr: "Le travail est trop court : au moins ", sw: "Kazi ni fupi mno: angalau ", pt: "O trabalho é curto demais: pelo menos ", ta: "கட்டுரை மிகவும் சுருக்கமாக உள்ளது: குறைந்தது ", ht: "Travay la twò kout: omwen ", id: "Makalah terlalu singkat: minimal " },
    tooLong: { en: "This box holds at most ", es: "Este cuadro admite como máximo ", fr: "Cette case contient au plus ", sw: "Kisanduku hiki kinapokea herufi zisizozidi ", pt: "Esta caixa aceita no máximo ", ta: "இந்தப் பெட்டியில் அதிகபட்சம் ", ht: "Bwat sa a pran pi plis ", id: "Kotak ini memuat paling banyak " },
    chars: { en: " characters.", es: " caracteres.", fr: " caractères.", sw: ".", pt: " caracteres.", ta: " எழுத்துகள் மட்டுமே.", ht: " karaktè.", id: " karakter." },
    needsNotes: { en: "A sermon needs its study notes: at least ", es: "Un sermón necesita sus notas de estudio: al menos ", fr: "Un sermon demande ses notes d’étude : au moins ", sw: "Mahubiri yanahitaji maelezo yake ya utafiti: angalau ", pt: "Um sermão precisa de suas notas de estudo: pelo menos ", ta: "ஒரு பிரசங்கத்துக்கு அதன் ஆய்வுக் குறிப்புகள் தேவை: குறைந்தது ", ht: "Yon prèch bezwen nòt etid li: omwen ", id: "Sebuah khotbah memerlukan catatan studinya: minimal " },
    held: { en: "Part of the paper reads as an instruction to the grader. Remove it and submit again.", es: "Una parte del trabajo se lee como una instrucción al evaluador. Quítela y envíelo de nuevo.", fr: "Une partie du travail se lit comme une consigne adressée au correcteur. Retirez-la et envoyez de nouveau.", sw: "Sehemu ya kazi inasomeka kama agizo kwa mtathmini. Iondoe kisha uwasilishe tena.", pt: "Uma parte do trabalho parece uma instrução ao avaliador. Remova-a e envie novamente.", ta: "கட்டுரையின் ஒரு பகுதி மதிப்பீட்டாளருக்கான அறிவுறுத்தலாகத் தோன்றுகிறது. அதை நீக்கிவிட்டு மீண்டும் சமர்ப்பியுங்கள்.", ht: "Yon pati nan travay la sanble yon enstriksyon pou moun k ap evalye a. Retire l epi voye l ankò.", id: "Ada bagian makalah yang terbaca sebagai instruksi kepada penilai. Hapus bagian itu dan kirim lagi." },
    daily: { en: "You have submitted three versions today. Please try again tomorrow.", es: "Ya envió tres versiones hoy. Inténtelo de nuevo mañana.", fr: "Vous avez envoyé trois versions aujourd’hui. Réessayez demain.", sw: "Umewasilisha matoleo matatu leo. Tafadhali jaribu tena kesho.", pt: "Você já enviou três versões hoje. Tente novamente amanhã.", ta: "இன்று நீங்கள் மூன்று பதிப்புகளைச் சமர்ப்பித்துவிட்டீர்கள். நாளை மீண்டும் முயலுங்கள்.", ht: "Ou deja voye twa vèsyon jodi a. Tanpri eseye ankò demen.", id: "Anda telah mengirim tiga versi hari ini. Silakan coba lagi besok." },
    noServer: { en: "The seminary's server could not be reached. Your text is kept in this browser; check your connection and try again.", es: "No se pudo contactar con el servidor del seminario. Su texto se guarda en este navegador; revise su conexión e inténtelo de nuevo.", fr: "Le serveur du séminaire n’a pas pu être joint. Votre texte est conservé dans ce navigateur ; vérifiez votre connexion et réessayez.", sw: "Haikuwezekana kufikia seva ya seminari. Maandishi yako yamehifadhiwa kwenye kivinjari hiki; angalia muunganisho wako kisha ujaribu tena.", pt: "Não foi possível acessar o servidor do seminário. Seu texto está guardado neste navegador; verifique sua conexão e tente novamente.", ta: "இறையியல் கல்லூரியின் சேவையகத்தை அணுக முடியவில்லை. உங்கள் உரை இந்த உலாவியில் சேமிக்கப்பட்டுள்ளது; உங்கள் இணைப்பைச் சரிபார்த்து மீண்டும் முயலுங்கள்.", ht: "Nou pa t ka jwenn sèvè seminè a. Tèks ou a rete nan navigatè sa a; tcheke koneksyon ou epi eseye ankò.", id: "Server seminari tidak dapat dihubungi. Teks Anda disimpan di browser ini; periksa koneksi Anda dan coba lagi." }
  };
  /* A dictionary language's page carries the topics and the rubric in its own
     words (src/data/interface/static/<lang>/Papers.json): the topic list
     #pp-topic-text and the rubric rows tr[data-criterion]. */
  function pageWords(selector) {
    // English, Spanish and French carry their own words in CTS_PAPER.
    if (["en", "es", "fr"].indexOf(lang()) >= 0) return "";
    var el = document.querySelector(selector + ' .cts-reading[lang="' + lang() + '"]');
    return el && !el.hasAttribute("data-cts-fallback") ? el.textContent.trim() : "";
  }
  function topicText(tp) {
    var l = lang();
    if (l === "en") return tp.en;
    return tp[l] || pageWords('#pp-topic-text li[data-topic="' + tp.id + '"]') || tp.en;
  }
  var CRIT = {};
  (P.criteria || []).forEach(function (c) {
    var name = { en: c.name.en, es: c.name.es }, own = pageWords('tr[data-criterion="' + c.id + '"] td');
    if (own && !name[lang()]) name[lang()] = esc(own);
    CRIT[c.id] = name;
  });

  var draft = jget(KEY.draft, { format: P.formats[0], topic: "", body: "", notes: "" });
  var latest = null, polling = null;

  function form() {
    var h = '<div class="pp-form"><label>' + t(W.format) + '</label><div class="pp-formats">';
    P.formats.forEach(function (f) {
      h += '<label><input type="radio" name="pp-format" value="' + f + '"' + (draft.format === f ? " checked" : "") + "> " + t(W[f]) + "</label>";
    });
    h += '</div><label for="pp-topic">' + t(W.topic) + '</label><select id="pp-topic"><option value=""></option>';
    P.topics.forEach(function (tp) { h += '<option value="' + tp.id + '"' + (draft.topic === tp.id ? " selected" : "") + ">" + esc(topicText(tp)) + "</option>"; });
    h += "</select>" +
      '<label for="pp-body" id="pp-body-label"></label><textarea id="pp-body" rows="22" maxlength="' + P.maxChars + '">' + esc(draft.body) + "</textarea>" +
      '<div class="pp-count" id="pp-body-count"></div>' +
      '<div id="pp-notes-wrap"><label for="pp-notes">' + t(W.notes) + '</label><textarea id="pp-notes" rows="12" maxlength="' + P.maxNotesChars + '">' + esc(draft.notes) + "</textarea>" +
      '<div class="pp-count" id="pp-notes-count"></div></div>' +
      '<div id="pp-msg" role="alert"></div>' +
      '<p><button type="button" class="btn solid" id="pp-submit">' + t(W.submit) + "</button></p></div>";
    host.innerHTML = h;
    host.querySelector("#pp-topic option").textContent = W.choose[lang()] || W.choose.en;
    sync();
  }
  function sync() {
    var f = draft.format;
    var lbl = host.querySelector("#pp-body-label"); if (lbl) lbl.innerHTML = t(f === "sermon" ? W.sermonBody : W.body);
    var nw = host.querySelector("#pp-notes-wrap"); if (nw) nw.style.display = f === "sermon" ? "" : "none";
    var bc = host.querySelector("#pp-body-count"), nc = host.querySelector("#pp-notes-count");
    if (bc) bc.innerHTML = words(draft.body) + t(W.wordsLbl) + " · " + draft.body.length + " / " + P.maxChars;
    if (nc) nc.innerHTML = words(draft.notes) + t(W.wordsLbl) + " · " + draft.notes.length + " / " + P.maxNotesChars;
    syncTopicSource();
  }
  function syncTopicSource() {
    var language = lang(), select = host.querySelector("#pp-topic");
    if (!select) return;
    var topic = P.topics.find(function (tp) { return tp.id === draft.topic; });
    var translated = topic && language !== "en" ? topicText(topic) : null;
    if (translated === (topic && topic.en)) translated = null;
    var source = host.querySelector("#pp-topic-source");
    if (!translated || !topic.en) { if (source) source.remove(); return; }
    if (!source) {
      source = document.createElement("p"); source.id = "pp-topic-source";
      source.className = "cts-source"; source.lang = "en";
      select.insertAdjacentElement("afterend", source);
    }
    if (source.textContent !== topic.en) source.textContent = topic.en;
  }
  function save() { lsSet(KEY.draft, JSON.stringify(draft)); }
  function msg(html) { var m = host.querySelector("#pp-msg"); if (m) m.innerHTML = html ? '<p class="tb-bad">' + html + "</p>" : ""; }

  function showResult(a) {
    latest = a;
    if (!a) { resultEl.innerHTML = ""; return; }
    var h = '<h3>' + t(W.version) + a.version + "</h3>";
    if (a.status === "pending") {
      h += '<p class="tb-wait">' + t(W.pending) + "</p>";
      if (!polling) polling = setTimeout(refresh, 20000);
    } else if (a.status === "unavailable") {
      h += '<p class="tb-bad">' + t(W.unavailable) + "</p>" + '<p class="pp-review">' + t(W.review) + "</p>";
    } else {
      if (a.status === "passed") lsSet(KEY.passed, String(a.gradedAt || "").slice(0, 10) || new Date().toISOString().slice(0, 10));
      h += '<p class="' + (a.status === "passed" ? "tb-ok" : "tb-bad") + '"><strong>' + (a.status === "passed" ? "&#10003; " + t(W.passed) : t(W.revise)) + "</strong></p>" +
        "<p><strong>" + t(W.total) + a.total + t(W.need) + a.pass + ")</strong></p>" +
        '<table class="pp-scores"><tr><th>' + t(W.part) + "</th><th>" + t(W.pts) + "</th><th>" + t(W.comment) + "</th></tr>";
      (a.scores || []).forEach(function (s) {
        h += "<tr><td>" + (CRIT[s.id] ? t(CRIT[s.id]) : esc(s.id)) + "</td><td>" + s.points + " / " + s.max + "</td><td>" + esc(s.comment) + "</td></tr>";
      });
      h += "</table>" + (a.feedback ? "<p><strong>" + t(W.overall) + ":</strong> " + esc(a.feedback) + "</p>" : "")
        + (a.status === "revise" ? '<p class="pp-review">' + t(W.review) + "</p>" : "");
    }
    resultEl.innerHTML = h;
    var btn = host.querySelector("#pp-submit");
    if (btn) btn.disabled = a.status === "pending" || a.status === "passed";
  }

  function refresh() {
    polling = null;
    if (!G) return;
    G.ensureCode().then(function (code) {
      return G.call("GET", "/assignment?slug=" + encodeURIComponent(P.slug), undefined, code);
    }, function () { return { ok: false, unregistered: true }; }).then(function (r) {
      if (r.unregistered) { statusEl.innerHTML = G.registerHtml(t, true); return; }
      if (!r.ok || !r.data) return;
      var a = r.data.latest;
      // Bring the last version into an empty form, so a student on another device can revise it.
      if (a && !draft.body && a.body) { draft = { format: a.format, topic: a.topic, body: a.body, notes: a.notes || "" }; form(); }
      showResult(a);
    });
  }

  function submit() {
    var btn = host.querySelector("#pp-submit");
    msg("");
    if (!draft.topic) { msg(t(W.choose)); return; }
    if (btn) btn.disabled = true;
    resultEl.innerHTML = '<p class="tb-wait">' + t(W.grading) + "</p>";
    G.ensureCode().then(function (code) {
      return G.call("POST", "/assignment", { code: code, slug: P.slug, format: draft.format, topic: draft.topic, lang: lang(), body: draft.body, notes: draft.format === "sermon" ? draft.notes : "" });
    }, function () { return { ok: false, unregistered: true }; }).then(function (r) {
      if (btn) btn.disabled = false;
      if (r.unregistered) { resultEl.innerHTML = ""; statusEl.innerHTML = G.registerHtml(t, true); return; }
      var d = r.data || {};
      if (r.status === 201 && d.assignment) { lsDel(KEY.draft); showResult(d.assignment); return; }
      showResult(latest);
      if (r.status === 409 && d.assignment) { showResult(d.assignment); return; }
      if (r.status === 429) { msg(t(W.daily)); return; }
      if (r.status === 422 && d.tooShort) { msg(t(W.tooShort) + d.min + t(W.wordsLbl) + " (" + d.words + ")."); return; }
      if (r.status === 422 && d.needsNotes) { msg(t(W.needsNotes) + d.min + t(W.wordsLbl) + "."); return; }
      if (r.status === 422 && d.tooLong) { msg(t(W.tooLong) + d.max + t(W.chars)); return; }
      if (r.status === 422 && d.held) { msg(t(W.held) + (d.match ? "<br><q>" + String(d.match).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]; }) + "</q>" : "")); return; }
      msg(d.error ? esc(d.error) : t(W.noServer));
    });
  }

  host.addEventListener("input", function (e) {
    var el = e.target;
    if (el.id === "pp-body") draft.body = el.value;
    else if (el.id === "pp-notes") draft.notes = el.value;
    else return;
    save(); sync();
  });
  host.addEventListener("change", function (e) {
    var el = e.target;
    if (el.name === "pp-format") draft.format = el.value;
    else if (el.id === "pp-topic") draft.topic = el.value;
    else return;
    save(); sync();
  });
  host.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("#pp-submit")) submit(); });

  if (!G) { statusEl.innerHTML = '<p class="tb-bad">' + t(W.noServer) + "</p>"; return; }
  form();
  refresh();
})();
