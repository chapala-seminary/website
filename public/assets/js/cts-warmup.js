/* A warm-up near the top of New Testament Survey, Unit 1 (Dr. Cook, 1 Jan 2027):
 * three very easy questions after the first two paragraphs, so a new student
 * has answered something within a few minutes. Most new students open a lesson
 * and never answer a question. It is not part of the exam: nothing is graded,
 * recorded or sent. A wrong answer is corrected kindly and the student goes on.
 * sw, pt, ta and ht are machine translations, not yet reviewed by a speaker. */
(function () {
  "use strict";
  var U = window.CTS_UNIT;
  if (!U || U.course !== "nt" || Number(U.unit) !== 1) return;
  var T = {
    head: { en: "Warm-up: three quick questions", es: "Calentamiento: tres preguntas rápidas", fr: "Pour commencer : trois questions rapides", sw: "Maswali matatu rahisi ya kuanzia", pt: "Aquecimento: três perguntas rápidas", ta: "தொடக்கப் பயிற்சி: மூன்று எளிய கேள்விகள்", ht: "Pou kòmanse: twa kesyon rapid" },
    note: { en: "Tap an answer. This is only practice and does not count toward your grade.", es: "Toque una respuesta. Es solo práctica y no cuenta para su calificación.", fr: "Touchez une réponse. C’est un simple exercice, qui ne compte pas dans votre note.", sw: "Gusa jibu. Haya ni mazoezi tu na hayahesabiwi katika alama zako.", pt: "Toque em uma resposta. É só um exercício e não conta para a sua nota.", ta: "ஒரு விடையைத் தொடுங்கள். இது பயிற்சி மட்டுமே; உங்கள் மதிப்பெண்ணில் சேராது.", ht: "Peze yon repons. Se pratik sèlman; li pa konte nan nòt ou." },
    right: { en: "Correct!", es: "¡Correcto!", fr: "Exact !", sw: "Sahihi!", pt: "Correto!", ta: "சரி!", ht: "Kòrèk!" },
    wrong: { en: "Not quite. The answer is", es: "No exactamente. La respuesta es", fr: "Pas tout à fait. La réponse est", sw: "Si hivyo. Jibu ni", pt: "Não exatamente. A resposta é", ta: "சரியல்ல. சரியான விடை:", ht: "Pa fin sa. Repons lan se" },
    done: { en: "Well done. You have begun! Now read on. The exam at the end works the same way: tap an answer and see at once whether it is right.", es: "¡Muy bien! Ya ha comenzado. Ahora siga leyendo. El examen del final funciona igual: toque una respuesta y verá enseguida si es correcta.", fr: "Très bien, vous avez commencé ! Continuez maintenant votre lecture. L’examen à la fin fonctionne de la même façon : touchez une réponse et vous verrez aussitôt si elle est juste.", sw: "Vizuri sana. Umeanza! Sasa endelea kusoma. Mtihani wa mwisho wa somo unafanya kazi vivyo hivyo: gusa jibu na utaona mara moja kama ni sahihi.", pt: "Muito bem. Você já começou! Agora continue a leitura. O exame no final funciona do mesmo modo: toque em uma resposta e veja na hora se está certa.", ta: "நன்று! நீங்கள் தொடங்கிவிட்டீர்கள். இப்போது தொடர்ந்து படியுங்கள். இறுதியில் உள்ள தேர்வும் இப்படித்தான்: ஒரு விடையைத் தொட்டால், அது சரியா என்று உடனே காண்பீர்கள்.", ht: "Trè byen. Ou kòmanse! Kounye a, kontinye li. Egzamen ki nan fen an mache menm jan an: peze yon repons epi w ap wè touswit si li kòrèk." }
  };
  var mat = { en: "Matthew", es: "Mateo", fr: "Matthieu", sw: "Mathayo", pt: "Mateus", ta: "மத்தேயு", ht: "Matye" };
  var mal = { en: "Malachi", es: "Malaquías", fr: "Malachie", sw: "Malaki", pt: "Malaquias", ta: "மல்கியா", ht: "Malachi" };
  var gen = { en: "Genesis", es: "Génesis", fr: "Genèse", sw: "Mwanzo", pt: "Gênesis", ta: "ஆதியாகமம்", ht: "Jenèz" };
  var rev = { en: "Revelation", es: "Apocalipsis", fr: "Apocalypse", sw: "Ufunuo", pt: "Apocalipse", ta: "வெளிப்படுத்தின விசேஷம்", ht: "Revelasyon" };
  var Q = [
    { q: { en: "What is the first book of the New Testament?", es: "¿Cuál es el primer libro del Nuevo Testamento?", fr: "Quel est le premier livre du Nouveau Testament ?", sw: "Kitabu cha kwanza cha Agano Jipya ni kipi?", pt: "Qual é o primeiro livro do Novo Testamento?", ta: "புதிய ஏற்பாட்டின் முதல் புத்தகம் எது?", ht: "Ki premye liv nan Nouvo Testaman an?" }, o: [gen, mat, rev], a: 1 },
    { q: { en: "What is the last book of the Old Testament in your Bible?", es: "¿Cuál es el último libro del Antiguo Testamento en su Biblia?", fr: "Quel est le dernier livre de l’Ancien Testament dans votre Bible ?", sw: "Kitabu cha mwisho cha Agano la Kale katika Biblia yako ni kipi?", pt: "Qual é o último livro do Antigo Testamento na sua Bíblia?", ta: "உங்கள் வேதாகமத்தில் பழைய ஏற்பாட்டின் கடைசிப் புத்தகம் எது?", ht: "Ki dènye liv nan Ansyen Testaman an nan Bib ou a?" }, o: [mal, gen, mat], a: 0 },
    { q: { en: "Hebrews says that God has now spoken to us through whom?", es: "Según Hebreos, ¿por medio de quién nos ha hablado Dios ahora?", fr: "Selon l’épître aux Hébreux, par qui Dieu nous a-t-il maintenant parlé ?", sw: "Waebrania inasema kwamba sasa Mungu amesema nasi kupitia nani?", pt: "Segundo Hebreus, por meio de quem Deus nos falou agora?", ta: "எபிரெயர் நிருபத்தின்படி, தேவன் இப்போது யார் மூலமாக நம்மோடு பேசியிருக்கிறார்?", ht: "Dapre Ebre, atravè ki moun Bondye pale avèk nou kounye a?" },
      o: [{ en: "A king", es: "Un rey", fr: "Un roi", sw: "Mfalme", pt: "Um rei", ta: "ஒரு ராஜா", ht: "Yon wa" }, { en: "An angel", es: "Un ángel", fr: "Un ange", sw: "Malaika", pt: "Um anjo", ta: "ஒரு தூதன்", ht: "Yon zanj" }, { en: "His Son", es: "Su Hijo", fr: "Son Fils", sw: "Mwana wake", pt: "Seu Filho", ta: "அவருடைய குமாரன்", ht: "Pitit Li a" }], a: 2 }
  ];
  function bi(o) {
    if (window.CTSLanguage) return window.CTSLanguage.bi(o);
    return '<span class="lang-en">' + o.en + '</span><span class="lang-es">' + o.es + "</span>";
  }
  var chosen = [null, null, null], cards = [];
  function draw(card) {
    var h = "<h3>" + bi(T.head) + '</h3><p>' + bi(T.note) + "</p>";
    Q.forEach(function (q, i) {
      h += '<div class="question"><p style="font-weight:bold">' + (i + 1) + ". " + bi(q.q) + "</p>";
      q.o.forEach(function (o, j) {
        var c = chosen[i] === null ? "" : j === q.a ? " correct" : j === chosen[i] ? " wrong" : "";
        h += '<button type="button" class="option' + c + '" data-warm="' + i + "," + j + '"' + (chosen[i] === null ? "" : ' disabled style="opacity:1"') + ">" + bi(o) + "</button>";
      });
      if (chosen[i] !== null) h += '<div class="feedback-text ' + (chosen[i] === q.a ? "correct" : "incorrect") + '" role="status">' + (chosen[i] === q.a ? "&#10003; " + bi(T.right) : bi(T.wrong) + " " + bi(q.o[q.a]) + ".") + "</div>";
      h += "</div>";
    });
    if (chosen.every(function (c) { return c !== null; })) h += '<p class="cts-warmup-done" role="status" style="font-weight:bold">' + bi(T.done) + "</p>";
    card.innerHTML = h;
  }
  function start() {
    var root = document.getElementById("teachingContent");
    if (!root || root.querySelector(".cts-warmup")) return;
    // one card in each language's copy of the lesson, before its second heading
    var homes = [].filter.call(root.querySelectorAll("div, section"), function (d) { return d.querySelectorAll(":scope > h2").length > 1; });
    if (!homes.length) homes = [root];
    homes.forEach(function (home) {
      var second = home.querySelectorAll("h2")[1];
      if (!second) return;
      var card = document.createElement("div");
      card.className = "cts-warmup";
      card.style.cssText = "margin:22px 0;padding:14px 16px;border:1px solid #d9c9a3;border-radius:10px;background:#fffaf0";
      second.parentNode.insertBefore(card, second);
      card.addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest("button[data-warm]");
        if (!b) return;
        var p = b.getAttribute("data-warm").split(",");
        if (chosen[+p[0]] !== null) return;
        chosen[+p[0]] = +p[1];
        cards.forEach(draw);
      });
      cards.push(card); draw(card);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
