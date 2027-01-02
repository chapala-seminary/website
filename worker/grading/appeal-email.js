/* What a student is told when a written answer has been looked at again
   (docs/ai-grading.md, section 9). It says the answer was reviewed, not who
   reviewed it: Wayne may have the review prepared for him (6 Nov 2026), so the
   email does not claim a faculty member did it alone. Plain words, in the student's
   language, never the faculty note. Pure text: no imports but the language rule. */
import { emailLanguage, languageLink } from '../email.js';

export function appealEmail({ name, upheld, passed, courseDone, feedback, site, lang }) {
  lang = emailLanguage(lang);
  const fb = feedback ? { ht: `\n\nKòmantè revizyon an: ${feedback}`, id: `\n\nKomentar dari peninjauan: ${feedback}`, pt: `\n\nComentário da revisão: ${feedback}`, en: `\n\nComment from the review: ${feedback}`, es: `\n\nComentario de la revisión: ${feedback}`, fr: `\n\nCommentaire de la révision : ${feedback}` }[lang] : '';
  const ptSite = languageLink(site || 'https://chapalaseminary.org', 'index.html', 'pt');
  const htSite = languageLink(site || 'https://chapalaseminary.org', 'index.html', 'ht');
  const T = {
    ht: {
      subject: upheld ? 'Nou revize repons ou ankò' : 'Yo chanje repons ou',
      text: `Bonjou ${name},\n\nOu te mande Seminè Teyolojik Chapala revize yon repons ekri ankò. ` +
        (upheld ? 'Yo revize l, epi premye rezilta a rete.' : `Yo revize l, epi kounye a repons ou konte kòm kòrèk.${passed ? ' Kounye a ou reyisi egzamen sa a.' : ''}${courseDone ? ' Kounye a ou fini kou a.' : ''}`) +
        `${fb}\n\nLouvri ${htSite} epi ale sou paj kote ou te ye a pou wè l.\n\nSeminè Teyolojik Chapala`,
    },
    id: {
      subject: upheld ? 'Kami telah meninjau ulang jawaban Anda' : 'Jawaban Anda telah diubah',
      text: `Kepada ${name},\n\nAnda meminta Chapala Theological Seminary untuk meninjau ulang sebuah jawaban tertulis. ` +
        (upheld ? 'Jawaban itu telah ditinjau, dan hasil pertama tetap berlaku.' : `Jawaban itu telah ditinjau, dan jawaban Anda sekarang dihitung benar.${passed ? ' Anda sekarang telah lulus ujian ini.' : ''}${courseDone ? ' Anda sekarang telah menyelesaikan kursus ini.' : ''}`) +
        `${fb}\n\nBuka ${site} dan pergi ke halaman tempat Anda tadi untuk melihatnya.\n\nChapala Theological Seminary`,
    },
    pt: {
      subject: upheld ? 'Revisamos sua resposta novamente' : 'Sua resposta foi alterada',
      text: `Olá, ${name},\n\nVocê pediu ao Seminário Teológico de Chapala que revisasse uma resposta escrita. ` +
        (upheld ? 'Ela foi revisada, e o resultado inicial foi mantido.' : `Ela foi revisada, e agora sua resposta conta como correta.${passed ? ' Agora você passou neste exame.' : ''}${courseDone ? ' Agora você concluiu o curso.' : ''}`) +
        `${fb}\n\nAbra ${ptSite} e vá à página em que estava para ver o resultado.\n\nSeminário Teológico de Chapala`,
    },
    en: {
      subject: upheld ? 'We looked again at your answer' : 'Your answer has been changed',
      text: `Dear ${name},\n\nYou asked Chapala Theological Seminary to look again at a written answer. ` +
        (upheld ? 'It has been reviewed, and the first result stands.' : `It has been reviewed, and your answer now counts as correct.${passed ? ' You have now passed this test.' : ''}${courseDone ? ' You have now completed the course.' : ''}`) +
        `${fb}\n\nOpen ${site} and go to the page you were on to see it.\n\nChapala Theological Seminary`,
    },
    es: {
      subject: upheld ? 'Revisamos de nuevo su respuesta' : 'Su respuesta ha sido cambiada',
      text: `Estimado/a ${name}:\n\nUsted pidió al Seminario Teológico de Chapala que revisara de nuevo una respuesta escrita. ` +
        (upheld ? 'Su respuesta fue revisada, y el primer resultado se mantiene.' : `Su respuesta fue revisada, y ahora cuenta como correcta.${passed ? ' Ahora usted ha aprobado este examen.' : ''}${courseDone ? ' Ahora usted ha completado el curso.' : ''}`) +
        `${fb}\n\nAbra ${site} y vaya a la página en la que estaba para verlo.\n\nSeminario Teológico de Chapala`,
    },
    fr: {
      subject: upheld ? 'Nous avons examiné de nouveau votre réponse' : 'Votre réponse a été modifiée',
      text: `Bonjour ${name},\n\nVous avez demandé au Séminaire théologique de Chapala d’examiner de nouveau une réponse écrite. ` +
        (upheld ? 'Votre réponse a été réexaminée, et le premier résultat est maintenu.' : `Votre réponse a été réexaminée, et elle compte maintenant comme correcte.${passed ? ' Vous avez maintenant réussi cet examen.' : ''}${courseDone ? ' Vous avez maintenant terminé le cours.' : ''}`) +
        `${fb}\n\nOuvrez ${site} et allez à la page où vous étiez pour le voir.\n\nSéminaire théologique de Chapala`,
    },
  };
  return T[lang];
}
