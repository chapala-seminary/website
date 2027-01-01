/* The oral exam page (/CTSOralExam.html?course=<slug>; Dr. Cook, 5 Dec 2026).
 *
 * One question at a time. The student records an answer (up to the time
 * the server allows per answer), the server writes down what was said
 * (POST /api/oral/transcribe), the student sees the words and sends them for
 * grading (POST /api/grade, through cts-grading.js) or records again. A
 * student without a microphone may type instead; the answer is marked typed.
 * The questions, the time and the pass mark come from the server
 * (worker/grading/oral.js); nothing is graded here.
 *
 * The recording is never kept: it is sent and dropped. A passed course oral
 * is kept as cts_textbook_oral-<pages>_passed, as every required test is.
 * Every track may sit a course oral (Dr. Cook, 12 Dec 2026); for a
 * Certificate or Associate student the page says it is optional practice.
 */
(function () {
  "use strict";
  var D = window.CTS_ORAL, G = window.CTSGrading;
  var about = document.getElementById("or-about"), statusEl = document.getElementById("or-status");
  var qEl = document.getElementById("or-question"), resultEl = document.getElementById("or-result");
  if (!D || !qEl) return;

  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
  function t(o) {
    if (window.CTSLanguage && window.CTSLanguage.bi) return window.CTSLanguage.bi(o);
    return '<span class="lang-en">' + o.en + '</span><span class="lang-es">' + (o.es || o.en) + "</span>";
  }
  function lang() {
    var l = window.CTSLanguage && window.CTSLanguage.lang;
    if (l) return l;
    return document.body.classList.contains("lang-es") ? "es" : "en";
  }
  function say(el, html) { if (el) el.innerHTML = html; }
  function n(o, k) { var r = {}; for (var l in o) r[l] = String(o[l]).replace("{n}", k); return r; }

  var W = {
    eyebrow: { en: "Master's level · oral exam", es: "Nivel de maestría · examen oral", fr: "Niveau master · examen oral", sw: "Ngazi ya uzamili · mtihani wa mdomo", pt: "Nível de mestrado · exame oral", ta: "முதுநிலை · வாய்மொழித் தேர்வு", ht: "Nivo metriz · egzamen oral", id: "Tingkat master · ujian lisan" },
    title: { en: "Oral exam", es: "Examen oral", fr: "Examen oral", sw: "Mtihani wa mdomo", pt: "Exame oral", ta: "வாய்மொழித் தேர்வு", ht: "Egzamen oral", id: "Ujian lisan" },
    course: { en: "Course", es: "Curso", fr: "Cours", sw: "Kozi", pt: "Curso", ta: "பாடநெறி", ht: "Kou", id: "Kursus" },
    noCourse: { en: "This page needs a course. Open the oral exam from the course's master's page.", es: "Esta página necesita un curso. Abra el examen oral desde la página de maestría del curso.", fr: "Cette page a besoin d’un cours. Ouvrez l’examen oral depuis la page master du cours.", sw: "Ukurasa huu unahitaji kozi. Fungua mtihani wa mdomo kutoka ukurasa wa uzamili wa kozi.", pt: "Esta página precisa de um curso. Abra o exame oral pela página de mestrado do curso.", ta: "இந்தப் பக்கத்துக்கு ஒரு பாடநெறி தேவை. பாடநெறியின் முதுநிலைப் பக்கத்திலிருந்து வாய்மொழித் தேர்வைத் திறக்கவும்.", ht: "Paj sa a bezwen yon kou. Louvri egzamen oral la nan paj metriz kou a.", id: "Halaman ini memerlukan kursus. Buka ujian lisan dari halaman master kursus tersebut." },
    intro: { en: "You will be asked {n} questions drawn from different units of this course. Answer each one aloud, in your own words, as you would to a professor. The seminary's server writes down what you say and grades it against the same standard as the unit tests.", es: "Se le harán {n} preguntas tomadas de distintas unidades de este curso. Responda cada una en voz alta, con sus propias palabras, como lo haría ante un profesor. El servidor del seminario escribe lo que usted dice y lo califica con el mismo nivel que los exámenes de las unidades.", fr: "On vous posera {n} questions tirées de différentes unités de ce cours. Répondez à chacune à voix haute, avec vos propres mots, comme devant un professeur. Le serveur du séminaire transcrit ce que vous dites et le corrige selon le même niveau que les examens des unités.", sw: "Utaulizwa maswali {n} kutoka vipindi mbalimbali vya kozi hii. Jibu kila swali kwa sauti, kwa maneno yako mwenyewe, kama ungemjibu profesa. Seva ya seminari huandika unachosema na kukisahihisha kwa kiwango kilekile cha mitihani ya vipindi.", pt: "Serão feitas {n} perguntas de diferentes unidades deste curso. Responda a cada uma em voz alta, com suas próprias palavras, como faria diante de um professor. O servidor do seminário escreve o que você diz e o corrige pelo mesmo padrão das provas das unidades.", ta: "இந்தப் பாடநெறியின் வெவ்வேறு அலகுகளிலிருந்து {n} கேள்விகள் கேட்கப்படும். ஒவ்வொன்றுக்கும் ஒரு பேராசிரியரிடம் சொல்வதுபோல் உங்கள் சொந்த வார்த்தைகளில் உரக்கப் பதில் சொல்லுங்கள். செமினரியின் சேவையகம் நீங்கள் சொல்வதை எழுதி, அலகுத் தேர்வுகளின் அதே தரத்தில் மதிப்பிடுகிறது.", ht: "Y ap poze w {n} kesyon ki soti nan diferan inite kou sa a. Reponn chak kesyon awotvwa, ak pwòp mo pa w, tankou w t ap reponn yon pwofesè. Sèvè seminè a ekri sa w di epi li korije l menm jan ak egzamen inite yo.", id: "Anda akan ditanyai {n} pertanyaan yang diambil dari berbagai unit dalam kursus ini. Jawablah setiap pertanyaan dengan lantang, dengan kata-kata Anda sendiri, seperti Anda menjawab seorang profesor. Server seminari mencatat apa yang Anda ucapkan dan menilainya dengan standar yang sama seperti ujian unit." },
    rules: { en: "After each answer you will hear one follow-up question about what you said; a question counts when both meet the standard. You need {n} of them. You have up to 10 minutes for each answer and 120 minutes in all, so take the time you need, and you may record each answer up to 3 times before you send it. Find a quiet place. If you do not pass, you may try again after 24 hours, with new questions.", es: "Después de cada respuesta recibirá una pregunta de seguimiento sobre lo que dijo; una pregunta cuenta cuando ambas cumplen el nivel. Necesita {n}. Tiene hasta 10 minutos por respuesta y 120 minutos en total, así que tómese el tiempo que necesite, y puede grabar cada respuesta hasta 3 veces antes de enviarla. Busque un lugar tranquilo. Si no aprueba, puede intentarlo de nuevo después de 24 horas, con preguntas nuevas.", fr: "Après chaque réponse viendra une question de suivi sur ce que vous avez dit ; une question compte quand les deux atteignent le niveau requis. Il en faut {n}. Vous avez jusqu’à 10 minutes par réponse et 120 minutes en tout : prenez le temps qu’il vous faut, et vous pouvez enregistrer chaque réponse jusqu’à 3 fois avant de l’envoyer. Trouvez un endroit calme. Si vous ne réussissez pas, vous pourrez réessayer après 24 heures, avec de nouvelles questions.", sw: "Baada ya kila jibu utapata swali moja la ufuatiliaji kuhusu ulichosema; swali linahesabiwa yote mawili yakifikia kiwango. Unahitaji {n}. Una hadi dakika 10 kwa kila jibu na dakika 120 kwa jumla, kwa hiyo chukua muda unaohitaji, na unaweza kurekodi kila jibu hadi mara 3 kabla ya kulituma. Tafuta mahali patulivu. Usipofaulu, unaweza kujaribu tena baada ya saa 24, kwa maswali mapya.", pt: "Depois de cada resposta virá uma pergunta de acompanhamento sobre o que você disse; uma pergunta conta quando as duas atingem o padrão. Você precisa de {n}. Tem até 10 minutos por resposta e 120 minutos no total, então use o tempo de que precisar, e pode gravar cada resposta até 3 vezes antes de enviá-la. Procure um lugar tranquilo. Se não for aprovado, pode tentar de novo depois de 24 horas, com perguntas novas.", ta: "ஒவ்வொரு பதிலுக்குப் பின்னும் நீங்கள் சொன்னதைப் பற்றி ஒரு தொடர் கேள்வி வரும்; இரண்டும் தரத்தை எட்டினால் அந்தக் கேள்வி கணக்கில் வரும். {n} தேவை. ஒவ்வொரு பதிலுக்கும் 10 நிமிடங்கள் வரை, மொத்தம் 120 நிமிடங்கள் உண்டு; தேவையான நேரத்தை எடுத்துக்கொள்ளுங்கள்; அனுப்புவதற்கு முன் ஒவ்வொரு பதிலையும் 3 முறை வரை பதிவு செய்யலாம். அமைதியான இடத்தைத் தேர்ந்தெடுங்கள். தேர்ச்சி பெறாவிட்டால், 24 மணி நேரத்துக்குப் பின் புதிய கேள்விகளுடன் மீண்டும் முயலலாம்.", ht: "Apre chak repons w ap tande yon kesyon swivi sou sa w di; yon kesyon konte lè tou de rive nan nivo a. Ou bezwen {n}. Ou gen jiska 10 minit pou chak repons ak 120 minit an tout, kidonk pran tan ou bezwen, epi ou ka anrejistre chak repons jiska 3 fwa anvan ou voye l. Chèche yon kote ki trankil. Si ou pa pase, ou ka eseye ankò apre 24 èdtan, ak lòt kesyon.", id: "Setelah setiap jawaban, Anda akan mendengar satu pertanyaan lanjutan tentang apa yang Anda katakan; sebuah pertanyaan dihitung jika keduanya memenuhi standar. Anda memerlukan {n} pertanyaan seperti itu. Anda memiliki waktu hingga 10 menit untuk setiap jawaban dan 120 menit seluruhnya, jadi gunakan waktu yang Anda perlukan, dan Anda dapat merekam setiap jawaban hingga 3 kali sebelum mengirimkannya. Carilah tempat yang tenang. Jika Anda tidak lulus, Anda dapat mencoba lagi setelah 24 jam, dengan pertanyaan baru." },
    honest: { en: "Answer from what you have learned: no notes, books or other help. This is a master's examination.", es: "Responda con lo que ha aprendido: sin apuntes, libros ni otra ayuda. Es un examen de maestría.", fr: "Répondez avec ce que vous avez appris : sans notes, livres ni autre aide. C’est un examen de master.", sw: "Jibu kutokana na ulichojifunza: bila maandishi, vitabu wala msaada mwingine. Huu ni mtihani wa uzamili.", pt: "Responda com o que aprendeu: sem anotações, livros ou outra ajuda. Este é um exame de mestrado.", ta: "நீங்கள் கற்றதிலிருந்து பதில் சொல்லுங்கள்: குறிப்புகள், நூல்கள் அல்லது வேறு உதவி வேண்டாம். இது ஒரு முதுநிலைத் தேர்வு.", ht: "Reponn ak sa ou aprann: san nòt, san liv, san okenn lòt èd. Sa a se yon egzamen metriz.", id: "Jawablah berdasarkan apa yang telah Anda pelajari: tanpa catatan, buku, atau bantuan lain. Ini adalah ujian master." },
    begin: { en: "Begin the oral exam", es: "Comenzar el examen oral", fr: "Commencer l’examen oral", sw: "Anza mtihani wa mdomo", pt: "Começar o exame oral", ta: "வாய்மொழித் தேர்வைத் தொடங்கு", ht: "Kòmanse egzamen oral la", id: "Mulai ujian lisan" },
    question: { en: "Question {n}", es: "Pregunta {n}", fr: "Question {n}", sw: "Swali {n}", pt: "Pergunta {n}", ta: "கேள்வி {n}", ht: "Kesyon {n}", id: "Pertanyaan {n}" },
    fromUnit: { en: "From unit {n}", es: "De la unidad {n}", fr: "De l’unité {n}", sw: "Kutoka kipindi {n}", pt: "Da unidade {n}", ta: "அலகு {n} இலிருந்து", ht: "Nan inite {n}", id: "Dari unit {n}" },
    record: { en: "Record my answer", es: "Grabar mi respuesta", fr: "Enregistrer ma réponse", sw: "Rekodi jibu langu", pt: "Gravar minha resposta", ta: "என் பதிலைப் பதிவு செய்", ht: "Anrejistre repons mwen", id: "Rekam jawaban saya" },
    stop: { en: "Stop", es: "Detener", fr: "Arrêter", sw: "Simamisha", pt: "Parar", ta: "நிறுத்து", ht: "Kanpe", id: "Berhenti" },
    recording: { en: "Recording… speak now.", es: "Grabando… hable ahora.", fr: "Enregistrement… parlez maintenant.", sw: "Inarekodi… zungumza sasa.", pt: "Gravando… fale agora.", ta: "பதிவாகிறது… இப்போது பேசுங்கள்.", ht: "N ap anrejistre… pale kounye a.", id: "Merekam… silakan bicara sekarang." },
    left: { en: " left", es: " restantes", fr: " restantes", sw: " zimebaki", pt: " restantes", ta: " மீதம்", ht: " ki rete", id: " tersisa" },
    writing: { en: "Writing down what you said…", es: "Escribiendo lo que dijo…", fr: "Transcription de ce que vous avez dit…", sw: "Inaandika ulichosema…", pt: "Escrevendo o que você disse…", ta: "நீங்கள் சொன்னதை எழுதுகிறது…", ht: "N ap ekri sa w di a…", id: "Menuliskan apa yang Anda katakan…" },
    heard: { en: "This is what the server heard. Send it for grading, or record again.", es: "Esto es lo que escuchó el servidor. Envíelo para calificarlo o grabe de nuevo.", fr: "Voici ce que le serveur a entendu. Envoyez-le pour correction, ou enregistrez de nouveau.", sw: "Hiki ndicho seva ilichosikia. Kituma kisahihishwe, au rekodi tena.", pt: "Isto é o que o servidor ouviu. Envie para correção ou grave de novo.", ta: "சேவையகம் கேட்டது இதுதான். மதிப்பீட்டுக்கு அனுப்புங்கள், அல்லது மீண்டும் பதிவு செய்யுங்கள்.", ht: "Men sa sèvè a tande. Voye l pou yo korije l, oswa anrejistre ankò.", id: "Inilah yang didengar server. Kirim untuk dinilai, atau rekam lagi." },
    send: { en: "Send this answer", es: "Enviar esta respuesta", fr: "Envoyer cette réponse", sw: "Tuma jibu hili", pt: "Enviar esta resposta", ta: "இந்தப் பதிலை அனுப்பு", ht: "Voye repons sa a", id: "Kirim jawaban ini" },
    again: { en: "Record again ({n} left)", es: "Grabar de nuevo (quedan {n})", fr: "Enregistrer de nouveau ({n} restants)", sw: "Rekodi tena ({n} zimebaki)", pt: "Gravar de novo ({n} restantes)", ta: "மீண்டும் பதிவு செய் ({n} மீதம்)", ht: "Anrejistre ankò ({n} ki rete)", id: "Rekam lagi ({n} tersisa)" },
    noTakes: { en: "No recordings left for this question: send the last one.", es: "No quedan grabaciones para esta pregunta: envíe la última.", fr: "Plus d’enregistrement possible pour cette question : envoyez le dernier.", sw: "Hakuna rekodi zilizobaki kwa swali hili: tuma ya mwisho.", pt: "Não restam gravações para esta pergunta: envie a última.", ta: "இந்தக் கேள்விக்குப் பதிவுகள் மீதமில்லை: கடைசியை அனுப்புங்கள்.", ht: "Pa gen anrejistreman ki rete pou kesyon sa a: voye dènye a.", id: "Tidak ada kesempatan merekam lagi untuk pertanyaan ini: kirim rekaman terakhir." },
    wait: { en: "Grading… this can take up to a minute.", es: "Calificando… puede tardar hasta un minuto.", fr: "Correction… cela peut prendre jusqu’à une minute.", sw: "Inasahihishwa… hii inaweza kuchukua hadi dakika moja.", pt: "Corrigindo… isso pode levar até um minuto.", ta: "மதிப்பிடப்படுகிறது… இதற்கு ஒரு நிமிடம் வரை ஆகலாம்.", ht: "Y ap korije… sa ka pran jiska yon minit.", id: "Menilai… ini dapat memakan waktu hingga satu menit." },
    met: { en: "Meets the standard", es: "Cumple el nivel", fr: "Atteint le niveau requis", sw: "Linafikia kiwango", pt: "Atinge o padrão", ta: "தரத்தை எட்டுகிறது", ht: "Li rive nan nivo a", id: "Memenuhi standar" },
    notMet: { en: "Does not yet meet the standard", es: "Aún no cumple el nivel", fr: "N’atteint pas encore le niveau requis", sw: "Bado halijafikia kiwango", pt: "Ainda não atinge o padrão", ta: "இன்னும் தரத்தை எட்டவில்லை", ht: "Li poko rive nan nivo a", id: "Belum memenuhi standar" },
    pending: { en: "Saved — it will be graded shortly", es: "Guardada: se calificará en breve", fr: "Enregistrée : elle sera corrigée sous peu", sw: "Limehifadhiwa — litasahihishwa hivi karibuni", pt: "Salva — será corrigida em breve", ta: "சேமிக்கப்பட்டது — விரைவில் மதிப்பிடப்படும்", ht: "Anrejistre — y ap korije l talè", id: "Tersimpan — akan segera dinilai" },
    short: { en: "That answer is too short to grade. Record a fuller answer that explains what you understand.", es: "Esa respuesta es demasiado corta para calificarla. Grabe una respuesta más completa que explique lo que entiende.", fr: "Cette réponse est trop courte pour être corrigée. Enregistrez une réponse plus complète qui explique ce que vous comprenez.", sw: "Jibu hilo ni fupi mno kusahihishwa. Rekodi jibu kamili zaidi linaloeleza unachoelewa.", pt: "Essa resposta é curta demais para ser corrigida. Grave uma resposta mais completa que explique o que você entende.", ta: "அந்தப் பதில் மதிப்பிட முடியாத அளவுக்குச் சுருக்கமானது. உங்கள் புரிதலை விளக்கும் முழுமையான பதிலைப் பதிவு செய்யுங்கள்.", ht: "Repons sa a twò kout pou yo korije l. Anrejistre yon repons ki pi konplè ki eksplike sa w konprann.", id: "Jawaban itu terlalu singkat untuk dinilai. Rekam jawaban yang lebih lengkap yang menjelaskan apa yang Anda pahami." },
    next: { en: "Next question", es: "Siguiente pregunta", fr: "Question suivante", sw: "Swali linalofuata", pt: "Próxima pergunta", ta: "அடுத்த கேள்வி", ht: "Pwochen kesyon", id: "Pertanyaan berikutnya" },
    finish: { en: "Finish and see my result", es: "Terminar y ver mi resultado", fr: "Terminer et voir mon résultat", sw: "Maliza na uone matokeo yangu", pt: "Terminar e ver meu resultado", ta: "முடித்து என் முடிவைப் பார்", ht: "Fini epi wè rezilta m", id: "Selesai dan lihat hasil saya" },
    timeLeft: { en: "Time left in this exam: ", es: "Tiempo restante del examen: ", fr: "Temps restant pour l’examen : ", sw: "Muda uliobaki wa mtihani huu: ", pt: "Tempo restante do exame: ", ta: "இந்தத் தேர்வில் மீதமுள்ள நேரம்: ", ht: "Tan ki rete pou egzamen an: ", id: "Sisa waktu dalam ujian ini: " },
    timeUp: { en: "The time for this exam is over. Your answers so far are being counted.", es: "Terminó el tiempo de este examen. Se cuentan las respuestas que dio.", fr: "Le temps de cet examen est écoulé. Vos réponses sont comptées.", sw: "Muda wa mtihani huu umeisha. Majibu uliyotoa yanahesabiwa.", pt: "O tempo deste exame acabou. Suas respostas até aqui estão sendo contadas.", ta: "இந்தத் தேர்வுக்கான நேரம் முடிந்தது. இதுவரை உங்கள் பதில்கள் கணக்கிடப்படுகின்றன.", ht: "Tan pou egzamen sa a fini. Y ap konte repons ou bay yo.", id: "Waktu untuk ujian ini telah habis. Jawaban Anda sejauh ini sedang dihitung." },
    noMic: { en: "I cannot use a microphone: let me type", es: "No puedo usar un micrófono: déjeme escribir", fr: "Je ne peux pas utiliser de micro : laissez-moi écrire", sw: "Siwezi kutumia kipaza sauti: niruhusu niandike", pt: "Não posso usar um microfone: deixe-me digitar", ta: "என்னால் ஒலிவாங்கியைப் பயன்படுத்த முடியாது: தட்டச்சு செய்ய விடுங்கள்", ht: "Mwen pa ka sèvi ak yon mikwo: kite m tape", id: "Saya tidak dapat menggunakan mikrofon: izinkan saya mengetik" },
    typedNote: { en: "A typed answer is marked as typed and may be reviewed by the faculty. You have the same time as for a spoken answer, and pasting is not allowed.", es: "Una respuesta escrita queda marcada como escrita y el profesorado puede revisarla. Tiene el mismo tiempo que para una respuesta oral, y no se permite pegar texto.", fr: "Une réponse écrite est marquée comme telle et peut être revue par les enseignants. Vous avez le même temps que pour une réponse orale, et le collage n’est pas permis.", sw: "Jibu lililoandikwa linawekwa alama kuwa limeandikwa na walimu wanaweza kulipitia. Una muda uleule kama wa jibu la mdomo, na kubandika hakuruhusiwi.", pt: "Uma resposta digitada fica marcada como digitada e pode ser revisada pelo corpo docente. Você tem o mesmo tempo de uma resposta falada, e não é permitido colar.", ta: "தட்டச்சு செய்த பதில் அவ்வாறு குறிக்கப்படும்; ஆசிரியர்கள் அதை மீளாய்வு செய்யலாம். பேசும் பதிலுக்கான அதே நேரம் உண்டு; ஒட்டுதல் அனுமதிக்கப்படாது.", ht: "Yon repons ou tape make kòm tape, e pwofesè yo ka revize l. Ou gen menm tan ak yon repons oral, epi ou pa gen dwa kole tèks.", id: "Jawaban yang diketik ditandai sebagai jawaban yang diketik dan dapat ditinjau oleh para pengajar. Anda memiliki waktu yang sama dengan jawaban lisan, dan menempelkan teks tidak diizinkan." },
    micDenied: { en: "The microphone could not be opened. Allow this page to use the microphone in your browser, or type your answer instead.", es: "No se pudo abrir el micrófono. Permita que esta página use el micrófono en su navegador, o escriba su respuesta.", fr: "Le micro n’a pas pu être ouvert. Autorisez cette page à utiliser le micro dans votre navigateur, ou écrivez votre réponse.", sw: "Kipaza sauti hakikuweza kufunguliwa. Ruhusu ukurasa huu kutumia kipaza sauti kwenye kivinjari chako, au andika jibu lako.", pt: "Não foi possível abrir o microfone. Permita que esta página use o microfone no navegador, ou digite sua resposta.", ta: "ஒலிவாங்கியைத் திறக்க முடியவில்லை. உலாவியில் இந்தப் பக்கத்துக்கு ஒலிவாங்கி அனுமதி கொடுங்கள், அல்லது பதிலைத் தட்டச்சு செய்யுங்கள்.", ht: "Mikwo a pa t ka louvri. Pèmèt paj sa a sèvi ak mikwo a nan navigatè w, oswa tape repons ou.", id: "Mikrofon tidak dapat dibuka. Izinkan halaman ini menggunakan mikrofon di browser Anda, atau ketik jawaban Anda sebagai gantinya." },
    noHeard: { en: "No words were heard. Check the microphone and record again.", es: "No se oyeron palabras. Revise el micrófono y grabe de nuevo.", fr: "Aucun mot n’a été entendu. Vérifiez le micro et enregistrez de nouveau.", sw: "Hakuna maneno yaliyosikika. Angalia kipaza sauti na urekodi tena.", pt: "Nenhuma palavra foi ouvida. Verifique o microfone e grave de novo.", ta: "எந்தச் சொல்லும் கேட்கவில்லை. ஒலிவாங்கியைச் சரிபார்த்து மீண்டும் பதிவு செய்யுங்கள்.", ht: "Yo pa tande okenn mo. Verifye mikwo a epi anrejistre ankò.", id: "Tidak ada kata yang terdengar. Periksa mikrofon dan rekam lagi." },
    passed: { en: "You passed the oral exam.", es: "Aprobó el examen oral.", fr: "Vous avez réussi l’examen oral.", sw: "Umefaulu mtihani wa mdomo.", pt: "Você foi aprovado no exame oral.", ta: "வாய்மொழித் தேர்வில் தேர்ச்சி பெற்றீர்கள்.", ht: "Ou pase egzamen oral la.", id: "Anda lulus ujian lisan." },
    failed: { en: "Not passed this time. Review the course; you may try again with new questions after ", es: "Esta vez no aprobó. Repase el curso; puede intentarlo de nuevo con preguntas nuevas después de ", fr: "Pas réussi cette fois. Revoyez le cours ; vous pourrez réessayer avec de nouvelles questions après ", sw: "Hukufaulu wakati huu. Pitia kozi; unaweza kujaribu tena kwa maswali mapya baada ya ", pt: "Não foi aprovado desta vez. Revise o curso; pode tentar de novo com perguntas novas depois de ", ta: "இம்முறை தேர்ச்சி இல்லை. பாடநெறியை மீளாய்வு செய்யுங்கள்; இதற்குப் பின் புதிய கேள்விகளுடன் மீண்டும் முயலலாம்: ", ht: "Ou pa pase fwa sa a. Revize kou a; ou ka eseye ankò ak lòt kesyon apre ", id: "Belum lulus kali ini. Pelajari kembali kursusnya; Anda dapat mencoba lagi dengan pertanyaan baru setelah " },
    pendingAll: { en: "Submitted — some answers are still being graded. This page will update.", es: "Enviado: algunas respuestas aún se están calificando. Esta página se actualizará.", fr: "Envoyé : certaines réponses sont encore en cours de correction. Cette page se mettra à jour.", sw: "Imetumwa — baadhi ya majibu bado yanasahihishwa. Ukurasa huu utasasishwa.", pt: "Enviado — algumas respostas ainda estão sendo corrigidas. Esta página será atualizada.", ta: "அனுப்பப்பட்டது — சில பதில்கள் இன்னும் மதிப்பிடப்படுகின்றன. இந்தப் பக்கம் புதுப்பிக்கப்படும்.", ht: "Voye — gen kèk repons y ap korije toujou. Paj sa a ap mete l ajou.", id: "Terkirim — beberapa jawaban masih dinilai. Halaman ini akan diperbarui." },
    score: { en: "Answers that meet the standard: {n}", es: "Respuestas que cumplen el nivel: {n}", fr: "Réponses au niveau requis : {n}", sw: "Majibu yanayofikia kiwango: {n}", pt: "Respostas que atingem o padrão: {n}", ta: "தரத்தை எட்டும் பதில்கள்: {n}", ht: "Repons ki rive nan nivo a: {n}", id: "Jawaban yang memenuhi standar: {n}" },
    notMasters: { en: "The oral exam is for students on the Th.M. or M.Div. track. You can change your track on your registration.", es: "El examen oral es para estudiantes de Th.M. o M.Div. Puede cambiar su programa en su registro.", fr: "L’examen oral est réservé aux étudiants de Th.M. ou de M.Div. Vous pouvez changer de parcours dans votre inscription.", sw: "Mtihani wa mdomo ni kwa wanafunzi wa Th.M. au M.Div. Unaweza kubadilisha programu yako kwenye usajili wako.", pt: "O exame oral é para estudantes de Th.M. ou M.Div. Você pode mudar seu programa no seu cadastro.", ta: "வாய்மொழித் தேர்வு Th.M. அல்லது M.Div. மாணவர்களுக்கானது. உங்கள் பதிவில் உங்கள் பாதையை மாற்றலாம்.", ht: "Egzamen oral la se pou etidyan Th.M. oswa M.Div. Ou ka chanje pwogram ou nan enskripsyon ou.", id: "Ujian lisan ini untuk mahasiswa jalur Th.M. atau M.Div. Anda dapat mengubah jalur Anda pada data pendaftaran Anda." },
    noServer: { en: "The seminary's server could not be reached. Check your connection and reload the page.", es: "No se pudo contactar con el servidor del seminario. Revise su conexión y recargue la página.", fr: "Le serveur du séminaire n’a pas pu être joint. Vérifiez votre connexion et rechargez la page.", sw: "Seva ya seminari haikupatikana. Angalia muunganisho wako kisha upakie ukurasa upya.", pt: "Não foi possível contatar o servidor do seminário. Verifique sua conexão e recarregue a página.", ta: "செமினரியின் சேவையகத்தை அடைய முடியவில்லை. இணைப்பைச் சரிபார்த்து பக்கத்தை மீண்டும் ஏற்றவும்.", ht: "Sèvè seminè a pa reponn. Verifye koneksyon ou epi rechaje paj la.", id: "Server seminari tidak dapat dihubungi. Periksa koneksi Anda dan muat ulang halaman." },
    notReady: { en: "This oral exam is not open yet. Please try again later.", es: "Este examen oral aún no está abierto. Inténtelo más tarde.", fr: "Cet examen oral n’est pas encore ouvert. Réessayez plus tard.", sw: "Mtihani huu wa mdomo bado haujafunguliwa. Tafadhali jaribu tena baadaye.", pt: "Este exame oral ainda não está aberto. Tente mais tarde.", ta: "இந்த வாய்மொழித் தேர்வு இன்னும் திறக்கப்படவில்லை. பின்னர் முயலுங்கள்.", ht: "Egzamen oral sa a poko louvri. Tanpri eseye ankò pita.", id: "Ujian lisan ini belum dibuka. Silakan coba lagi nanti." },
    tryAgain: { en: "The recording could not be written down. Try again.", es: "No se pudo transcribir la grabación. Inténtelo de nuevo.", fr: "L’enregistrement n’a pas pu être transcrit. Réessayez.", sw: "Rekodi haikuweza kuandikwa. Jaribu tena.", pt: "Não foi possível transcrever a gravação. Tente de novo.", ta: "பதிவை எழுத முடியவில்லை. மீண்டும் முயலுங்கள்.", ht: "Yo pa t ka ekri anrejistreman an. Eseye ankò.", id: "Rekaman tidak dapat dituliskan. Coba lagi." },
    followIntro: { en: "A follow-up question about what you just said:", es: "Una pregunta de seguimiento sobre lo que acaba de decir:", fr: "Une question de suivi sur ce que vous venez de dire :", sw: "Swali la ufuatiliaji kuhusu ulichosema sasa hivi:", pt: "Uma pergunta de acompanhamento sobre o que você acabou de dizer:", ta: "நீங்கள் இப்போது சொன்னதைப் பற்றிய தொடர் கேள்வி:", ht: "Yon kesyon swivi sou sa w fèk di a:", id: "Pertanyaan lanjutan tentang apa yang baru saja Anda katakan:" },
    toFollow: { en: "Continue to the follow-up question", es: "Continuar con la pregunta de seguimiento", fr: "Passer à la question de suivi", sw: "Endelea kwenye swali la ufuatiliaji", pt: "Continuar para a pergunta de acompanhamento", ta: "தொடர் கேள்விக்குச் செல்", ht: "Kontinye ak kesyon swivi a", id: "Lanjut ke pertanyaan lanjutan" },
    startsIn: { en: "Recording starts by itself in ", es: "La grabación comienza sola en ", fr: "L’enregistrement commence tout seul dans ", sw: "Kurekodi kutaanza chenyewe baada ya ", pt: "A gravação começa sozinha em ", ta: "பதிவு தானாகத் தொடங்கும்: ", ht: "Anrejistreman an ap kòmanse pou kont li nan ", id: "Perekaman dimulai sendiri dalam " },
    askTyped: { en: "If you cannot speak or use a microphone (for example, if you are deaf or have a speech impairment), email the seminary to ask to type your answers instead.", es: "Si no puede hablar ni usar un micrófono (por ejemplo, si es sordo o tiene un impedimento del habla), escriba al seminario para pedir que se le permita escribir sus respuestas.", fr: "Si vous ne pouvez pas parler ou utiliser un micro (par exemple si vous êtes sourd ou avez un trouble de la parole), écrivez au séminaire pour demander à taper vos réponses.", sw: "Kama huwezi kuzungumza au kutumia kipaza sauti (kwa mfano, kama wewe ni kiziwi au una tatizo la kuzungumza), tuma barua pepe kwa seminari kuomba kuandika majibu yako badala yake.", pt: "Se você não pode falar ou usar um microfone (por exemplo, se é surdo ou tem um distúrbio da fala), escreva ao seminário pedindo para digitar suas respostas.", ta: "நீங்கள் பேசவோ ஒலிவாங்கியைப் பயன்படுத்தவோ முடியாவிட்டால் (உதாரணமாக செவித்திறன் அல்லது பேச்சுக் குறைபாடு), பதில்களைத் தட்டச்சு செய்ய அனுமதி கேட்டு செமினரிக்கு மின்னஞ்சல் அனுப்புங்கள்.", ht: "Si ou pa ka pale oswa sèvi ak yon mikwo (pa egzanp, si ou soud oswa ou gen yon pwoblèm pou pale), voye yon imèl bay seminè a pou mande pou tape repons ou yo.", id: "Jika Anda tidak dapat berbicara atau menggunakan mikrofon (misalnya, jika Anda tuli atau memiliki gangguan bicara), kirim email kepada seminari untuk meminta agar Anda dapat mengetik jawaban sebagai gantinya." },
    watch: { en: "During the exam the page notes if you leave it while a question is open. Stay on this page until you finish.", es: "Durante el examen la página registra si usted la abandona mientras una pregunta está abierta. Permanezca en esta página hasta terminar.", fr: "Pendant l’examen, la page note si vous la quittez pendant qu’une question est ouverte. Restez sur cette page jusqu’à la fin.", sw: "Wakati wa mtihani ukurasa unaandika kama utauacha swali likiwa wazi. Baki kwenye ukurasa huu hadi umalize.", pt: "Durante o exame a página registra se você sair dela com uma pergunta aberta. Fique nesta página até terminar.", ta: "தேர்வின்போது ஒரு கேள்வி திறந்திருக்கும் நேரத்தில் நீங்கள் இந்தப் பக்கத்தை விட்டு வெளியேறினால் அது குறிக்கப்படும். முடியும் வரை இந்தப் பக்கத்திலேயே இருங்கள்.", ht: "Pandan egzamen an paj la note si ou kite l pandan yon kesyon louvri. Rete sou paj sa a jiskaske ou fini.", id: "Selama ujian, halaman ini mencatat jika Anda meninggalkannya saat sebuah pertanyaan terbuka. Tetap di halaman ini sampai Anda selesai." },
    degreeTitle: { en: "Degree oral exam", es: "Examen oral de grado", fr: "Examen oral de diplôme", sw: "Mtihani wa mdomo wa shahada", pt: "Exame oral de grau", ta: "பட்டத்துக்கான வாய்மொழித் தேர்வு", ht: "Egzamen oral pou diplòm", id: "Ujian lisan program gelar" },
    degreeIntro: { en: "Before your degree is awarded, this oral exam asks 10 to 15 questions drawn from across the courses you completed. Answer each aloud, in your own words. After each answer the examiner asks one or two follow-up questions about what you said.", es: "Antes de otorgarse su título, este examen oral hace de 10 a 15 preguntas tomadas de los cursos que usted completó. Responda cada una en voz alta, con sus propias palabras. Después de cada respuesta el examinador hace una o dos preguntas de seguimiento sobre lo que dijo.", fr: "Avant la remise de votre diplôme, cet examen oral pose de 10 à 15 questions tirées des cours que vous avez terminés. Répondez à chacune à voix haute, avec vos propres mots. Après chaque réponse, l’examinateur pose une ou deux questions de suivi sur ce que vous avez dit.", sw: "Kabla shahada yako haijatolewa, mtihani huu wa mdomo unauliza maswali 10 hadi 15 kutoka kozi ulizomaliza. Jibu kila moja kwa sauti, kwa maneno yako mwenyewe. Baada ya kila jibu mtahini anauliza swali moja au mawili ya ufuatiliaji kuhusu ulichosema.", pt: "Antes de seu grau ser concedido, este exame oral faz de 10 a 15 perguntas dos cursos que você concluiu. Responda a cada uma em voz alta, com suas próprias palavras. Depois de cada resposta o examinador faz uma ou duas perguntas de acompanhamento sobre o que você disse.", ta: "உங்கள் பட்டம் வழங்கப்படும் முன், நீங்கள் முடித்த பாடநெறிகளிலிருந்து 10 முதல் 15 கேள்விகளை இந்த வாய்மொழித் தேர்வு கேட்கிறது. ஒவ்வொன்றுக்கும் உங்கள் சொந்த வார்த்தைகளில் உரக்கப் பதில் சொல்லுங்கள். ஒவ்வொரு பதிலுக்குப் பின்னும் நீங்கள் சொன்னதைப் பற்றி ஒன்று அல்லது இரண்டு தொடர் கேள்விகள் கேட்கப்படும்.", ht: "Anvan yo ba ou diplòm ou, egzamen oral sa a poze 10 a 15 kesyon ki soti nan kou ou fini yo. Reponn chak kesyon awotvwa, ak pwòp mo pa w. Apre chak repons egzaminatè a poze youn oswa de kesyon swivi sou sa w di.", id: "Sebelum gelar Anda diberikan, ujian lisan ini mengajukan 10 sampai 15 pertanyaan yang diambil dari seluruh kursus yang telah Anda selesaikan. Jawablah setiap pertanyaan secara lisan, dengan kata-kata Anda sendiri. Setelah setiap jawaban, penguji mengajukan satu atau dua pertanyaan lanjutan tentang apa yang Anda katakan." },
    degreeRules: { en: "You need 80% of the questions to meet the standard, answer and follow-ups together. You have a minute to begin each answer, up to 10 minutes to give it, and 3 hours in all. If you do not pass, you may try again after 24 hours, with new questions.", es: "Necesita que el 80% de las preguntas cumplan el nivel, respuesta y seguimiento juntos. Tiene un minuto para empezar cada respuesta, hasta 10 minutos para darla y 3 horas en total. Si no aprueba, puede intentarlo de nuevo después de 24 horas, con preguntas nuevas.", fr: "Il faut que 80 % des questions atteignent le niveau requis, réponse et suivi ensemble. Vous avez une minute pour commencer chaque réponse, jusqu’à 10 minutes pour la donner, et 3 heures en tout. Si vous ne réussissez pas, vous pourrez réessayer après 24 heures, avec de nouvelles questions.", sw: "Unahitaji asilimia 80 ya maswali kufikia kiwango, jibu na ufuatiliaji pamoja. Una dakika moja kuanza kila jibu, hadi dakika 10 kulitoa, na saa 3 kwa jumla. Usipofaulu, unaweza kujaribu tena baada ya saa 24, kwa maswali mapya.", pt: "Você precisa que 80% das perguntas atinjam o padrão, resposta e acompanhamento juntos. Tem um minuto para começar cada resposta, até 10 minutos para dá-la e 3 horas no total. Se não for aprovado, pode tentar de novo depois de 24 horas, com perguntas novas.", ta: "80% கேள்விகள் — பதிலும் தொடர் கேள்விகளும் சேர்ந்து — தரத்தை எட்ட வேண்டும். ஒவ்வொரு பதிலையும் தொடங்க ஒரு நிமிடம், சொல்ல 10 நிமிடங்கள் வரை, மொத்தம் 3 மணி நேரம் உண்டு. தேர்ச்சி பெறாவிட்டால், 24 மணி நேரத்துக்குப் பின் புதிய கேள்விகளுடன் மீண்டும் முயலலாம்.", ht: "Ou bezwen 80% nan kesyon yo rive nan nivo a, repons ak swivi ansanm. Ou gen yon minit pou kòmanse chak repons, jiska 10 minit pou bay li, ak 3 èdtan an tout. Si ou pa pase, ou ka eseye ankò apre 24 èdtan, ak lòt kesyon.", id: "Anda perlu 80% pertanyaan memenuhi standar, dengan jawaban dan pertanyaan lanjutan dinilai bersama-sama. Anda memiliki waktu satu menit untuk memulai setiap jawaban, hingga 10 menit untuk memberikannya, dan 3 jam secara keseluruhan. Jika Anda tidak lulus, Anda dapat mencoba lagi setelah 24 jam, dengan pertanyaan baru." },
    reviewed: { en: "Degrees may be reviewed by the seminary before they are issued.", es: "El seminario puede revisar los títulos antes de otorgarlos.", fr: "Le séminaire peut examiner les diplômes avant de les délivrer.", sw: "Seminari inaweza kupitia shahada kabla ya kuzitoa.", pt: "O seminário pode revisar os graus antes de concedê-los.", ta: "பட்டங்கள் வழங்கப்படும் முன் செமினரி அவற்றை மீளாய்வு செய்யலாம்.", ht: "Seminè a ka revize diplòm yo anvan li bay yo.", id: "Gelar dapat ditinjau oleh seminari sebelum diterbitkan." },
    notYetDegree: { en: "The degree oral opens once every course of the degree is on your record.", es: "El examen oral de grado se abre cuando todos los cursos del título están en su registro.", fr: "L’examen oral de diplôme s’ouvre quand tous les cours du diplôme figurent dans votre dossier.", sw: "Mtihani wa mdomo wa shahada unafunguliwa kozi zote za shahada zikiwa kwenye rekodi yako.", pt: "O exame oral de grau abre quando todos os cursos do grau estiverem no seu registro.", ta: "பட்டத்தின் எல்லாப் பாடநெறிகளும் உங்கள் பதிவில் வந்த பின் இந்தத் தேர்வு திறக்கும்.", ht: "Egzamen oral pou diplòm nan louvri lè tout kou diplòm nan nan dosye w.", id: "Ujian lisan gelar baru terbuka setelah semua kursus dalam gelar itu ada dalam catatan Anda." },
    done: { en: "Question finished.", es: "Pregunta terminada.", fr: "Question terminée.", sw: "Swali limekamilika.", pt: "Pergunta concluída.", ta: "கேள்வி முடிந்தது.", ht: "Kesyon an fini.", id: "Pertanyaan selesai." },
    eyebrowPractice: { en: "Course oral exam · optional practice", es: "Examen oral del curso · práctica opcional", fr: "Examen oral du cours · entraînement facultatif", sw: "Mtihani wa mdomo wa kozi · mazoezi ya hiari", pt: "Exame oral do curso · prática opcional", ta: "பாடநெறி வாய்மொழித் தேர்வு · விருப்பப் பயிற்சி", ht: "Egzamen oral kou a · pratik opsyonèl", id: "Ujian lisan kursus · latihan opsional" },
    practice: { en: "For you this oral exam is optional practice. It does not count toward your certificate or associate award, and it never holds back your course. Try it whenever you like; if you later move to a master's track, a pass is already on your record.", es: "Para usted este examen oral es una práctica opcional. No cuenta para su certificado ni para su título asociado, y nunca detiene su curso. Hágalo cuando quiera; si más adelante pasa a un programa de maestría, la aprobación ya queda en su registro.", fr: "Pour vous, cet examen oral est un entraînement facultatif. Il ne compte pas pour votre certificat ou votre diplôme associé, et il ne bloque jamais votre cours. Essayez-le quand vous voulez ; si vous passez plus tard à un parcours de master, une réussite figure déjà dans votre dossier.", sw: "Kwako mtihani huu wa mdomo ni mazoezi ya hiari. Hauhesabiwi kwa cheti chako wala shahada shirikishi, na hauzuii kozi yako kamwe. Ujaribu wakati wowote; ukihamia baadaye kwenye programu ya uzamili, kufaulu kwako tayari kumo kwenye rekodi yako.", pt: "Para você, este exame oral é uma prática opcional. Não conta para o seu certificado nem para o seu grau associado, e nunca impede o seu curso. Faça-o quando quiser; se mais tarde passar para um programa de mestrado, a aprovação já estará no seu registro.", ta: "உங்களுக்கு இந்த வாய்மொழித் தேர்வு விருப்பப் பயிற்சி மட்டுமே. இது உங்கள் சான்றிதழுக்கோ இணைப் பட்டத்துக்கோ கணக்கில் வராது; உங்கள் பாடநெறியை ஒருபோதும் தடுக்காது. விரும்பும்போது முயலுங்கள்; பின்னர் முதுநிலைப் பாதைக்கு மாறினால், உங்கள் தேர்ச்சி ஏற்கனவே உங்கள் பதிவில் இருக்கும்.", ht: "Pou ou, egzamen oral sa a se yon pratik opsyonèl. Li pa konte pou sètifika w oswa diplòm asosye w, e li pa janm bloke kou w. Eseye l lè ou vle; si pita ou pase nan yon pwogram metriz, siksè ou deja nan dosye w.", id: "Bagi Anda, ujian lisan ini adalah latihan opsional. Ujian ini tidak dihitung untuk sertifikat atau penghargaan associate Anda, dan tidak pernah menghambat kursus Anda. Cobalah kapan saja Anda mau; jika nanti Anda pindah ke jalur master, hasil lulusnya sudah tercatat dalam catatan Anda." },
    honestPractice: { en: "Answer from what you have learned: no notes, books or other help.", es: "Responda con lo que ha aprendido: sin apuntes, libros ni otra ayuda.", fr: "Répondez avec ce que vous avez appris : sans notes, livres ni autre aide.", sw: "Jibu kutokana na ulichojifunza: bila maandishi, vitabu wala msaada mwingine.", pt: "Responda com o que aprendeu: sem anotações, livros ou outra ajuda.", ta: "நீங்கள் கற்றதிலிருந்து பதில் சொல்லுங்கள்: குறிப்புகள், நூல்கள் அல்லது வேறு உதவி வேண்டாம்.", ht: "Reponn ak sa ou aprann: san nòt, san liv, san okenn lòt èd.", id: "Jawablah dari apa yang telah Anda pelajari: tanpa catatan, buku, atau bantuan lain." },
    required: { en: "On the Th.M., M.Div. and JTS tracks this oral exam is required to complete the course from 1 January 2027. A master's completion already on your record before then stays valid, and a pass recorded at any time counts.", es: "En los programas Th.M., M.Div. y JTS este examen oral es obligatorio para completar el curso desde el 1 de enero de 2027. Una finalización de maestría que ya esté en su registro antes de esa fecha sigue siendo válida, y una aprobación registrada en cualquier momento cuenta.", fr: "Dans les parcours Th.M., M.Div. et JTS, cet examen oral est obligatoire pour terminer le cours à partir du 1er janvier 2027. Un cours de master déjà terminé dans votre dossier avant cette date reste valable, et une réussite enregistrée à tout moment compte.", sw: "Katika programu za Th.M., M.Div. na JTS mtihani huu wa mdomo unahitajika kukamilisha kozi kuanzia tarehe 1 Januari 2027. Kozi ya uzamili iliyokamilika kwenye rekodi yako kabla ya hapo inabaki halali, na kufaulu kulikorekodiwa wakati wowote kunahesabiwa.", pt: "Nos programas Th.M., M.Div. e JTS este exame oral é obrigatório para concluir o curso a partir de 1º de janeiro de 2027. Uma conclusão de mestrado que já esteja no seu registro antes dessa data continua válida, e uma aprovação registrada a qualquer momento conta.", ta: "Th.M., M.Div., JTS பாதைகளில் 2027 ஜனவரி 1 முதல் பாடநெறியை முடிக்க இந்த வாய்மொழித் தேர்வு கட்டாயம். அதற்கு முன் உங்கள் பதிவில் உள்ள முதுநிலை நிறைவு செல்லுபடியாகும்; எப்போது பதிவான தேர்ச்சியும் கணக்கில் வரும்.", ht: "Nan pwogram Th.M., M.Div. ak JTS yo, egzamen oral sa a obligatwa pou fini kou a apati 1ye janvye 2027. Yon kou metriz ki te deja fini nan dosye w anvan dat sa a rete valab, e yon siksè ki anrejistre nenpòt ki lè konte.", id: "Pada jalur Th.M., M.Div., dan JTS, ujian lisan ini wajib untuk menyelesaikan kursus mulai 1 Januari 2027. Penyelesaian master yang sudah ada dalam catatan Anda sebelum tanggal itu tetap berlaku, dan hasil lulus yang dicatat kapan pun tetap dihitung." },
    progress: { en: "Progress in this course", es: "Progreso en este curso", fr: "Progression dans ce cours", sw: "Maendeleo katika kozi hii", pt: "Progresso neste curso", ta: "இந்தப் பாடநெறியில் முன்னேற்றம்", ht: "Pwogrè nan kou sa a", id: "Kemajuan dalam kursus ini" },
    back: { en: "Master's requirements", es: "Requisitos de maestría", fr: "Exigences du master", sw: "Mahitaji ya uzamili", pt: "Requisitos do mestrado", ta: "முதுநிலைத் தேவைகள்", ht: "Kondisyon metriz", id: "Persyaratan master" }
  };

  var slug = (location.search.match(/[?&]course=([a-z0-9]+)/i) || [])[1];
  var degree = ((location.search.match(/[?&]degree=(thm|mdiv|jts)\b/i) || [])[1] || "").toLowerCase();
  var DEG = { thm: { en: "Master of Theology (Th.M.)", es: "Maestría en Teología (Th.M.)", fr: "Maîtrise en théologie (Th.M.)", pt: "Mestrado em Teologia (Th.M.)", sw: "Shahada ya Uzamili ya Theolojia (Th.M.)", ta: "இறையியல் முதுநிலை (Th.M.)", ht: "Metriz nan Teyoloji (Th.M.)", id: "Magister Teologi (Th.M.)" },
    mdiv: { en: "Master of Divinity (M.Div.)", es: "Maestría en Divinidad (M.Div.)", fr: "Maîtrise en divinité (M.Div.)", pt: "Mestrado em Divindade (M.Div.)", sw: "Shahada ya Uzamili ya Uungu (M.Div.)", ta: "தெய்வீகத்தில் முதுநிலை (M.Div.)", ht: "Metriz nan Divinite (M.Div.)", id: "Magister Divinitas (M.Div.)" },
    jts: { en: "JTS Transfer Associate", es: "Asociado de Transferencia JTS", fr: "Associé de transfert JTS", pt: "Associado de Transferência JTS", sw: "Shahada Shirikishi ya Uhamisho ya JTS", ta: "JTS மாற்று இணைப் பட்டம்", ht: "Asosye Transfè JTS", id: "JTS Transfer Associate" } };
  var C = degree ? { title: DEG[degree], scope: "od:" + degree } : slug && D.courses[slug.toLowerCase()];
  if (C && !degree) C.scope = "or:" + C.pages;
  /* A course oral is open to every track (Dr. Cook, 12 Dec 2026): for a
     Certificate or Associate student it is optional practice, said so here.
     The track is the one this browser holds (cts-sync.js keeps it equal to the
     record); the server decides what counts (worker/awards.js). */
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function masters() {
    var st = {}; try { st = JSON.parse(lsGet("cts_student") || "null") || {}; } catch (e) {}
    var tr = String(lsGet("cts_track") || st.track || st.program || "").toLowerCase();
    return tr === "mdiv" || tr === "thm" || tr === "mth" || tr === "jts" || /master/.test(tr);
  }
  var practice = !degree && !masters();
  say(document.getElementById("or-eyebrow"), t(practice ? W.eyebrowPractice : W.eyebrow));
  if (!C) { say(about, "<p>" + t(W.noCourse) + "</p>"); return; }
  say(document.getElementById("or-title"), "🎙️ " + t(degree ? W.degreeTitle : W.title) + " · " + t(C.title));
  document.title = "CTS Oral Exam: " + C.title.en;
  say(document.getElementById("or-nav"), degree ? '<a class="btn" href="/index.html#catalog">← CTS</a>'
    : '<a class="btn" href="/' + esc(C.entry) + '">← ' + t(W.course) + ": " + t(C.title) + "</a>" +
    (practice || C.noMasters ? (C.cert ? ' <a class="btn solid" href="/' + esc(C.cert) + '">← ' + t(W.progress) + "</a>" : "")
      : ' <a class="btn solid" href="/' + esc(C.masters || C.pages + "Masters.html") + '">← ' + t(W.back) + "</a>"));
  /* A pass is kept in this browser under the key every required test uses
     (cts_textbook_<slug>_passed), so the unit and certificate pages see it at
     once; cts-sync.js brings the same pass from the record on another device. */
  function keepPass() {
    if (degree || !C || !C.pages) return;
    var oral = "oral-" + String(C.pages).toLowerCase();
    try {
      if (!lsGet("cts_textbook_" + oral + "_passed")) localStorage.setItem("cts_textbook_" + oral + "_passed", new Date().toISOString().slice(0, 10));
      var all = []; try { all = JSON.parse(lsGet("cts_textbooks_passed") || "[]") || []; } catch (e) { all = []; }
      if (all.indexOf(oral) === -1) { all.push(oral); localStorage.setItem("cts_textbooks_passed", JSON.stringify(all)); }
    } catch (e) {}
  }

  var css = document.createElement("style");
  css.textContent = ".tb-ok{color:#1f5a2e;font-weight:700}.tb-bad{color:#8a1f1f;font-weight:700}.tb-wait{color:#6b5a1d}" +
    ".or-q{font-size:1.1rem;margin:8px 0 14px}.or-heard{background:#f4f1ea;border-left:3px solid #b9ab8a;padding:10px 12px;margin:10px 0;white-space:pre-wrap}" +
    ".or-text{width:100%;box-sizing:border-box;font:inherit}.or-clock{font-variant-numeric:tabular-nums}.or-rec{color:#8a1f1f;font-weight:700}";
  document.head.appendChild(css);

  var S = { attemptId: null, items: [], prompts: {}, answered: {}, endsAt: 0, answerSeconds: 600, takes: 3, pass: 4,
    i: 0, takesLeft: {}, transcript: null, typed: false, part: "main", followups: {}, typedAllowed: false, startSeconds: 60, shownAt: 0, away: 0, startTimer: null, busy: false, rec: null, timer: null, clock: null, done: false };

  function intro() {
    say(about, degree ? "<p>" + t(W.degreeIntro) + "</p><p>" + t(W.degreeRules) + "</p><p><strong>" + t(W.honest) + "</strong></p><p class=\"small muted\">" + t(W.watch) + "</p>" + "<p class=\"small muted\">" + t(W.reviewed) + "</p>"
      : (practice ? '<p class="cts-oral-practice" style="padding:10px 14px;border-left:4px solid #5a6270;background:#f4f4f2">' + t(W.practice) + "</p>" : "") +
        "<p>" + t(n(W.intro, 5)) + "</p><p>" + t(n(W.rules, 4)) + "</p><p><strong>" + t(practice ? W.honestPractice : W.honest) + "</strong></p>" +
        (practice ? "" : '<p class="small">' + t(W.required) + "</p>") + "<p class=\"small muted\">" + t(W.watch) + "</p>");
    say(qEl, '<button type="button" class="btn solid" id="or-begin">' + t(W.begin) + "</button>");
  }

  function mmss(ms) { var s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }
  function tick() {
    var left = S.endsAt - Date.now();
    var el = document.getElementById("or-clock");
    if (el) el.textContent = mmss(left);
    if (left <= 0 && !S.done) { stopRec(true); timeUp(); }
  }
  function timeUp() { S.done = true; letSleep(); say(qEl, "<p class=\"tb-bad\">" + t(W.timeUp) + "</p>"); submit(); }

  function adopt(view) {
    S.attemptId = view.attemptId;
    S.items = (view.items && view.items.sa) || [];
    (view.prompts || []).forEach(function (p) { S.prompts[p.qid] = p; });
    S.answered = (G.verdictsOf && G.verdictsOf(view)) || view.answered || {};
    if (view.oral) { S.endsAt = Date.parse(view.oral.endsAt); S.answerSeconds = view.oral.answerSeconds; S.takes = view.oral.takes; S.pass = view.oral.pass;
      S.typedAllowed = !!view.oral.typedAllowed; S.startSeconds = view.oral.startSeconds || 60; S.followups = view.oral.followups || {}; }
  }

  function begin() {
    if (!G) { say(statusEl, '<p class="tb-bad">' + t(W.noServer) + "</p>"); return; }
    say(statusEl, '<span class="tb-wait">…</span>');
    G.calls.attempt(C.scope, lang()).then(function (r) {
      say(statusEl, "");
      if (r.unregistered) { say(statusEl, G.registerHtml(t, true)); return; }
      if (r.status === 403) { say(statusEl, '<p class="tb-bad">' + t(W.notMasters) + "</p>"); return; }
      if (r.status === 409 && r.data && r.data.shortfall) { say(statusEl, '<p class="tb-bad">' + t(W.notYetDegree) + "</p>"); return; }
      if (r.status === 423 && r.data) { lockedResult(r.data.lock); return; }
      if (r.status === 400) { say(statusEl, '<p class="tb-bad">' + t(W.notReady) + "</p>"); return; }
      if (!r.ok || !r.data) { say(statusEl, '<p class="tb-bad">' + t(W.noServer) + "</p>"); return; }
      adopt(r.data);
      if (r.data.status !== "open") { G.calls.status(S.attemptId).then(function (s) { if (s.ok && s.data) showResult(s.data); }); return; }
      S.clock = setInterval(tick, 1000);
      next();
    });
  }

  function next() {
    S.transcript = null; S.typed = false; S.typedText = "";
    S.i = 0;
    while (S.i < S.items.length && S.answered[S.items[S.i]] && S.followups[S.items[S.i]] && S.followups[S.items[S.i]].done) S.i++;
    if (S.i >= S.items.length) { say(qEl, '<button type="button" class="btn solid" id="or-finish">' + t(W.finish) + "</button>"); return; }
    var qid = S.items[S.i];
    if (S.answered[qid]) { askFollowup(qid); return; }
    S.part = "main"; fresh(); draw();
  }

  /* a question (or follow-up) has just appeared: start the clocks that watch it */
  function fresh() { S.shownAt = Date.now(); S.away = 0; keepAwake(); }

  /* A phone that turns its screen off in the middle of an answer stops the
     recording (reported by a student, 23 Dec 2026), so ask it to stay on until
     the exam is over. The browser drops the request whenever the page is
     hidden; it is asked again on return. Older phones ignore it. */
  var awake = null;
  function keepAwake() {
    if (awake || S.done || document.hidden || !navigator.wakeLock) return;
    awake = "asked";
    navigator.wakeLock.request("screen").then(function (lock) {
      awake = lock;
      lock.addEventListener("release", function () { if (awake === lock) awake = null; });
      if (S.done) letSleep();
    }, function () { awake = null; });
  }
  function letSleep() {
    var lock = awake;
    if (lock && lock.release) { awake = null; lock.release().catch(function () {}); }
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden && S.shownAt && !S.done) S.away++; else if (!document.hidden && S.shownAt) keepAwake(); });

  function askFollowup(qid) {
    S.busy = true;
    say(qEl, '<p class="tb-wait">…</p>');
    G.ensureCode().then(function (code) {
      return G.call("POST", "/oral/followup", { code: code, attemptId: S.attemptId, qid: qid });
    }).then(function (r) {
      S.busy = false;
      if (r.data && r.data.timeUp) return timeUp();
      if (r.ok && r.data && r.data.done) { S.followups[qid] = S.followups[qid] || {}; S.followups[qid].answered = true; S.followups[qid].done = true; return finishQuestion(qid); }
      if (!r.ok || !r.data || !r.data.question) { say(qEl, '<p class="tb-bad">' + t(W.noServer) + '</p><button type="button" class="btn solid" id="or-next">' + t(W.toFollow) + "</button>"); return; }
      S.followups[qid] = S.followups[qid] || {};
      S.followups[qid].question = r.data.question;
      S.part = "followup"; S.transcript = null; S.typed = false; S.typedText = "";
      fresh(); draw();
    });
  }

  /* the question and its follow-ups are done: say how it went, without saying which part fell short */
  function finishQuestion(qid) {
    S.busy = false;
    // no verdict mid-exam: the result comes at the end
    say(qEl, '<p class="tb-ok">' + t(W.done) + '</p><button type="button" class="btn solid" id="or-next">' + t(W.next) + "</button>");
  }

  function startCountdown() {
    clearInterval(S.startTimer);
    if (S.typed || S.transcript != null || S.rec) return;
    var el = document.getElementById("or-start-in");
    S.startTimer = setInterval(function () {
      var left = S.startSeconds * 1000 - (Date.now() - S.shownAt);
      if (el) el.innerHTML = t(W.startsIn) + mmss(left);
      if (left <= 0) { clearInterval(S.startTimer); if (!S.rec && !S.busy && S.transcript == null && !S.typed) startRec(); }
    }, 250);
  }

  function draw(note) {
    var qid = S.items[S.i], p = S.prompts[qid] || {}, fu = S.part === "followup";
    var tk = qid + (fu ? "#f" : "");
    if (S.takesLeft[tk] == null) S.takesLeft[tk] = S.takes;
    var h = '<p class="small muted">' + t(W.timeLeft) + '<span class="or-clock" id="or-clock">' + mmss(S.endsAt - Date.now()) + "</span></p>" +
      "<h3>" + t(n(W.question, S.i + 1)) + " / " + S.items.length + (p.unit ? ' <span class="small muted">· ' + t(n(W.fromUnit, p.unit)) + "</span>" : "") + "</h3>" +
      '<p class="or-q"' + (fu ? ' style="opacity:.7"' : "") + ">" + (p.prompt ? t(p.prompt) : esc(qid)) + "</p>" +
      (fu ? "<p><strong>" + t(W.followIntro) + '</strong></p><p class="or-q">' + esc(S.followups[qid].question) + "</p>" : "");
    if (S.typed) {
      h += '<p class="small muted">' + t(W.typedNote) + "</p>" +
        '<textarea class="or-text" id="or-typed" rows="8" maxlength="4000">' + esc(S.typedText || "") + "</textarea>" +
        '<p class="small"><span class="or-clock" id="or-answer-clock">' + mmss(S.answerSeconds * 1000) + "</span></p>" +
        '<button type="button" class="btn solid" id="or-send-typed">' + t(W.send) + "</button>";
    } else if (S.transcript != null) {
      h += "<p>" + t(W.heard) + '</p><div class="or-heard">' + esc(S.transcript) + "</div>" +
        '<button type="button" class="btn solid" id="or-send">' + t(W.send) + "</button> " +
        (S.takesLeft[tk] > 0 ? '<button type="button" class="btn secondary" id="or-record">' + t(n(W.again, S.takesLeft[tk])) + "</button>" : '<span class="small muted">' + t(W.noTakes) + "</span>");
    } else {
      h += '<button type="button" class="btn solid" id="or-record">' + t(W.record) + "</button>" +
        ' <button type="button" class="btn secondary" id="or-stop" hidden>' + t(W.stop) + "</button>" +
        ' <span id="or-rec-state"></span> <span class="small muted" id="or-start-in"></span>' +
        (S.typedAllowed ? '<p class="small" style="margin-top:14px"><a href="#" id="or-type">' + t(W.noMic) + "</a></p>"
          : '<p class="small muted" style="margin-top:14px">' + t(W.askTyped) + "</p>");
    }
    h += '<div id="or-v" role="status">' + (note || "") + "</div>";
    say(qEl, h);
    if (S.typed) startTypedClock(); else startCountdown();
  }

  /* ---- recording ---- */
  function pickType() {
    var MR = window.MediaRecorder;
    if (!MR || !MR.isTypeSupported) return "";
    var opts = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
    for (var i = 0; i < opts.length; i++) if (MR.isTypeSupported(opts[i])) return opts[i];
    return "";
  }
  function startRec() {
    if (S.busy || S.rec) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { say(document.getElementById("or-v"), '<p class="tb-bad">' + t(W.micDenied) + "</p>"); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var type = pickType(), chunks = [];
      var mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
      S.rec = { mr: mr, stream: stream, started: Date.now() };
      clearInterval(S.startTimer); S.wait = Math.round((Date.now() - S.shownAt) / 1000);
      var si = document.getElementById("or-start-in"); if (si) si.innerHTML = "";
      mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      mr.onstop = function () {
        stream.getTracks().forEach(function (tr) { tr.stop(); });
        var blob = new Blob(chunks, { type: mr.mimeType || type || "audio/webm" });
        var dropped = S.rec && S.rec.dropped;
        S.rec = null; clearInterval(S.timer);
        if (!dropped) upload(blob);
      };
      mr.start(1000);
      var stop = document.getElementById("or-stop"), go = document.getElementById("or-record");
      if (stop) stop.hidden = false; if (go) go.disabled = true;
      var typeLink = document.getElementById("or-type"); if (typeLink) typeLink.parentNode.hidden = true;
      var stateEl = document.getElementById("or-rec-state");
      S.timer = setInterval(function () {
        var left = S.answerSeconds * 1000 - (Date.now() - S.rec.started);
        if (stateEl) stateEl.innerHTML = '<span class="or-rec">● ' + t(W.recording) + " " + mmss(left) + t(W.left) + "</span>";
        if (left <= 0) stopRec();
      }, 250);
    }, function () { say(document.getElementById("or-v"), '<p class="tb-bad">' + t(W.micDenied) + "</p>"); });
  }
  function stopRec(drop) {
    if (!S.rec) return;
    if (drop) S.rec.dropped = true;
    try { S.rec.mr.stop(); } catch (e) {}
  }
  function upload(blob) {
    var qid = S.items[S.i], tk = qid + (S.part === "followup" ? "#f" : "");
    S.busy = true;
    say(qEl, '<p class="tb-wait">' + t(W.writing) + "</p>");
    G.ensureCode().then(function (code) {
      return fetch(G.api + "/oral/transcribe?attempt=" + encodeURIComponent(S.attemptId) + "&qid=" + encodeURIComponent(qid) + "&part=" + S.part, {
        method: "POST", headers: { "x-cts-code": code, "content-type": blob.type || "application/octet-stream", "x-cts-away": String(S.away), "x-cts-wait": String(S.wait || 0) }, body: blob, credentials: "omit"
      }).then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); });
    }).then(function (r) {
      S.busy = false;
      if (r.data && r.data.timeUp) return timeUp();
      if (r.ok && r.data) { S.transcript = r.data.transcript; S.takesLeft[tk] = r.data.takesLeft; draw(); return; }
      if (r.status === 422) { if (r.data && r.data.takesLeft != null) S.takesLeft[tk] = r.data.takesLeft; draw('<p class="tb-bad">' + t(W.noHeard) + "</p>"); return; }
      if (r.status === 429) { S.takesLeft[tk] = 0; draw('<p class="tb-bad">' + t(W.noTakes) + "</p>"); return; }
      draw('<p class="tb-bad">' + t(r.status === 503 ? W.tryAgain : W.noServer) + "</p>");
    }, function () { S.busy = false; draw('<p class="tb-bad">' + t(W.noServer) + "</p>"); });
  }

  /* ---- typing instead ---- */
  function startTypedClock() {
    var ta = document.getElementById("or-typed"), clock = document.getElementById("or-answer-clock"), t0 = Date.now();
    if (!ta) return;
    ta.addEventListener("paste", function (e) { e.preventDefault(); });
    ta.addEventListener("drop", function (e) { e.preventDefault(); });
    ta.focus();
    clearInterval(S.timer);
    S.timer = setInterval(function () {
      var left = S.answerSeconds * 1000 - (Date.now() - t0);
      if (clock) clock.textContent = mmss(left);
      if (left <= 0) { clearInterval(S.timer); ta.readOnly = true; }
    }, 250);
  }

  /* ---- grading ---- */
  function send(answer, typed) {
    var qid = S.items[S.i], fu = S.part === "followup", tk = qid + (fu ? "#f" : "");
    if (S.busy || !answer || !answer.trim()) return;
    S.busy = true; clearInterval(S.timer); clearInterval(S.startTimer);
    say(document.getElementById("or-v"), '<p class="tb-wait">' + t(W.wait) + "</p>");
    var btns = qEl.querySelectorAll("button"); for (var i = 0; i < btns.length; i++) btns[i].disabled = true;
    var item = { qid: qid, answer: answer }; if (typed) item.typed = true;
    var go = fu
      ? G.ensureCode().then(function (code) { return G.call("POST", "/oral/followup/answer", { code: code, attemptId: S.attemptId, qid: qid, answer: answer, typed: !!typed }); })
      : G.calls.grade(S.attemptId, [item]);
    go.then(function (r) {
      S.busy = false;
      if (r.data && r.data.timeUp) return timeUp();
      if (r.status === 422) {
        S.transcript = null;
        if (typed) { S.typed = true; S.typedText = answer; draw('<p class="tb-bad">' + t(W.short) + "</p>"); return; }
        draw('<p class="tb-bad">' + t(S.takesLeft[tk] > 0 ? W.short : W.noTakes) + "</p>");
        return;
      }
      if (!r.ok || !r.data) { draw('<p class="tb-bad">' + t(W.noServer) + "</p>"); return; }
      if (!fu) {
        if (!r.data.items) { draw('<p class="tb-bad">' + t(W.noServer) + "</p>"); return; }
        S.answered[qid] = { verdict: r.data.items[0].verdict };
        askFollowup(qid);
        return;
      }
      S.followups[qid].verdicts = (S.followups[qid].verdicts || []).concat([r.data.verdict]);
      askFollowup(qid);   // the server says whether another follow-up comes, or the question is finished
    });
  }

  function submit() {
    if (!S.attemptId) return;
    clearInterval(S.clock);
    G.calls.submit(S.attemptId).then(function (r) {
      if (!r.ok || !r.data) { say(resultEl, '<p class="tb-bad">' + t(W.noServer) + "</p>"); return; }
      showResult(r.data);
    });
  }
  function lockedResult(lock) {
    var l = G.lockOf && G.lockOf(lock);
    say(qEl, "");
    say(resultEl, '<p class="tb-bad"><strong>' + t(W.failed) + (l ? esc(new Date(l.until).toLocaleString()) : "") + ".</strong></p>");
  }
  function showResult(r) {
    S.done = true; letSleep(); clearInterval(S.clock);
    var s = r.scores && r.scores.sa, line = s ? "<p>" + t(n(W.score, s.right + " / " + s.total)) + "</p>" : "";
    say(qEl, "");
    if (r.status === "passed") keepPass();
    if (r.status === "passed") say(resultEl, '<p class="tb-ok"><strong>&#10003; ' + t(W.passed) + "</strong></p>" + line);
    else if (r.status === "failed") { lockedResult(r.lock); resultEl.innerHTML += line; }
    else if (r.status === "pending") {
      say(resultEl, "<p>" + t(W.pendingAll) + "</p>" + line);
      if (G.poll && r.attemptId) G.poll(r.attemptId, function (again) { if (again.status !== "pending") { showResult(again); return true; } return false; });
    }
  }

  qEl.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("button, a") : null;
    if (!b) return;
    if (b.id === "or-begin") begin();
    else if (b.id === "or-record") { S.transcript = null; draw(); startRec(); }
    else if (b.id === "or-stop") stopRec();
    else if (b.id === "or-send") send(S.transcript, false);
    else if (b.id === "or-send-typed") { var ta = document.getElementById("or-typed"); send(ta && ta.value, true); }
    else if (b.id === "or-type") { e.preventDefault(); S.typed = true; draw(); }
    else if (b.id === "or-next") next();
    else if (b.id === "or-finish") { b.disabled = true; submit(); }
  });

  intro();
})();
