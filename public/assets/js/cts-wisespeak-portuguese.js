/* Draft Portuguese support for WiseSpeak's ungraded practice exercises.
 * No server grading, student storage or credit writes. EN/ES callbacks remain
 * the source behavior; Portuguese grammar checks are guidance, not assessment. */
(function () {
  'use strict';
  var L = window.CTSLanguage;
  if (!L || L.lang !== 'pt') return;
  var $ = function (id) { return document.getElementById(id); };
  var value = function (id) { return $(id) ? $(id).value.trim() : ''; };
  var norm = function (s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); };
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  function tell(id, kind, en, pt) {
    var node = $(id); if (!node) return;
    node.className = 'practice-feedback show ' + kind;
    node.innerHTML = L.bi({ en: en, pt: pt });
  }
  function install(name, callback) {
    var original = window[name];
    window[name] = function () { return L.lang === 'pt' ? callback.apply(this, arguments) : original.apply(this, arguments); };
  }
  install('checkP1Match', function () {
    var forms = [['chapter', 'capitulo'], ['book', 'libro', 'livro'], ['word', 'palabra', 'palavra'], ['character', 'personaje', 'personagem'], ['parable', 'parabola', 'miracle', 'milagre', 'milagro'], ['theme', 'tema']];
    var right = forms.filter(function (list, i) { var v = norm(value('p1_q' + (i + 1))); return list.some(function (s) { return v.includes(s); }); }).length;
    tell('p1_match_fb', right === 6 ? 'ok' : right >= 4 ? 'warn' : 'bad', right + ' of 6 correct. Review the seven methods in section 1.5.', right + ' de 6 corretas. ' + (right === 6 ? 'Muito bem! Você relacionou os textos aos métodos.' : 'Revise os sete métodos na seção 1.5 e tente novamente os itens incorretos.'));
  });
  install('checkP2Idea', function () {
    var v = value('p2_idea');
    if (!v) return tell('p2_idea_fb', 'bad', 'Please enter an idea (one or two words).', 'Digite uma ideia (uma ou duas palavras).');
    if (v.split(/\s+/).length > 3) return tell('p2_idea_fb', 'warn', 'An idea is one or two words; you may already have a subject.', 'Uma ideia tem uma ou duas palavras. Talvez você já tenha um assunto. Use somente a palavra central, como “fé”, em vez de “a importância da fé”.');
    tell('p2_idea_fb', 'ok', 'Good. Use your idea to form a probing question in Step 2.', 'Muito bem. Use sua ideia para formular uma pergunta investigativa na etapa 2.');
  });
  install('checkP2PQ', function () {
    var v = value('p2_pq'), lower = norm(v), idea = norm(value('p2_idea')), issues = [];
    if (!v) return tell('p2_pq_fb', 'bad', 'Please write a complete question.', 'Escreva uma pergunta completa.');
    if (!/\b(quem|qual|quais|que|quando|onde|como|quanto|quanta|quantos|quantas)\b/.test(lower)) issues.push('Use um interrogativo: quem, qual, o quê, por quê, quando, onde, como ou quanto.');
    if (!v.includes('?')) issues.push('Falta o ponto de interrogação; escreva uma pergunta.');
    if (idea && !lower.includes(idea)) issues.push('Sua pergunta não parece conter a ideia “' + esc(value('p2_idea')) + '”.');
    tell('p2_pq_fb', issues.length ? 'warn' : 'ok', issues.length ? 'Review the interrogative, question mark and idea in your question.' : 'Good — interrogative, question form and idea are present. Extract the keyword in Step 3.', issues.length ? issues.join('<br>') : 'Muito bem — há interrogativo, forma de pergunta e sua ideia. Extraia a palavra-chave na etapa 3.');
  });
  install('checkP2Keyword', function () {
    var v = value('p2_kw'), lower = norm(v);
    if (!v) return tell('p2_kw_fb', 'bad', 'Please enter a keyword.', 'Digite uma palavra-chave.');
    if (v.split(/\s+/).length > 1) return tell('p2_kw_fb', 'bad', 'The keyword should be one word: extract the noun.', 'A palavra-chave deve ser uma palavra: extraia somente o substantivo.');
    if (['things', 'stuff', 'points', 'items', 'it', 'cosas', 'asuntos', 'puntos', 'coisas', 'assuntos', 'pontos', 'itens', 'isso', 'aquilo'].includes(lower)) return tell('p2_kw_fb', 'bad', 'Choose a specific plural noun.', '“' + esc(v) + '” é genérico demais. Escolha um substantivo específico no plural, como razões, maneiras, exemplos, perigos, qualidades, bênçãos ou passos.');
    if (!lower.endsWith('s')) return tell('p2_kw_fb', 'bad', 'The keyword does not appear to be plural.', 'Sua palavra-chave não parece estar no plural. Use um substantivo no plural, como “maneiras” ou “razões”.');
    tell('p2_kw_fb', 'ok', 'Good — plural and specific. Build the subject in Step 4.', 'Muito bem — “' + esc(v) + '” está no plural e é específica. Construa o assunto na etapa 4.');
  });
  install('checkP2Subject', function () {
    var v = value('p2_subj'), keyword = norm(value('p2_kw'));
    if (!v) return tell('p2_subj_fb', 'bad', 'Please enter a subject.', 'Digite um assunto.');
    if (keyword && !norm(v).includes(keyword)) return tell('p2_subj_fb', 'warn', 'The subject must contain the keyword.', 'O assunto deve conter sua palavra-chave: assunto = palavra-chave + modificador.');
    if (v.split(/\s+/).length < 2) return tell('p2_subj_fb', 'warn', 'Add a modifier to the keyword.', 'Acrescente um modificador à palavra-chave: um adjetivo, uma expressão preposicional ou uma oração subordinada.');
    tell('p2_subj_fb', 'ok', 'Good — keyword and modifier are present. Write the objective in Step 5.', 'Muito bem — o assunto contém a palavra-chave e um modificador. Escreva o objetivo na etapa 5.');
  });
  install('checkP2Objective', function () {
    var v = value('p2_obj'), lower = norm(v), issues = [];
    if (!v) return tell('p2_obj_fb', 'bad', 'Please enter an objective.', 'Digite um objetivo.');
    if (!/\b(as pessoas|os ouvintes|a congregacao)\b/.test(lower)) issues.push('Considere começar com “As pessoas vão…” para tornar o objetivo concreto.');
    if (['compreend', 'entend', 'saber', 'saib', 'acredit', 'crer', 'creiam', 'sentir', 'sintam', 'perceb', 'apreci'].some(function (s) { return lower.includes(s); })) issues.push('Seu objetivo usa uma palavra de crença ou atitude. O objetivo deve ser uma AÇÃO: fazer, escolher, reservar, falar, dar ou escrever.');
    tell('p2_obj_fb', issues.length ? 'warn' : 'ok', issues.length ? 'Use an action objective beginning with People will…' : 'Excellent — an action objective completes the keyword sequence.', issues.length ? issues.join('<br>') : 'Excelente — seu objetivo está formulado como ação. Você completou a sequência: ideia, pergunta investigativa, palavra-chave, assunto e objetivo.');
  });
  install('checkP3Outline', function () {
    var pts = [value('p3_pt1'), value('p3_pt2'), value('p3_pt3')], filled = pts.filter(Boolean), issues = [], praise = [];
    if (!value('p3_subj')) issues.push('Nenhum assunto foi informado.');
    if (filled.length < 3) issues.push('Você precisa de três pontos.');
    var passive = filled.filter(function (s) { return /\b(foi|foram|era|eram|e|sao|sera|serao|sido|sendo)\s+(?:[a-z]+(?:ad[oa]s?|id[oa]s?)|feit[oa]s?|vist[oa]s?|dit[oa]s?)\b/.test(norm(s)); });
    if (passive.length) issues.push(passive.length + ' ponto(s) parecem usar voz passiva. Reformule na ativa: “eles foram curados” → “ele os curou”.');
    if (filled.length === 3) {
      var first = pts.map(function (p) { return norm(p.replace(/^[IVX]+\.?\s*/, '')).split(/\s+/)[0]; });
      if (first.every(function (s) { return s === first[0]; })) praise.push('Os três pontos começam com a mesma palavra — bom paralelismo.');
      var sizes = pts.map(function (p) { return p.split(/\s+/).length; });
      if (Math.max.apply(null, sizes) > Math.min.apply(null, sizes) * 2.5) issues.push('Seus pontos variam muito de extensão. Procure manter proporções semelhantes.');
    }
    tell('p3_outline_fb', issues.length ? 'warn' : 'ok', issues.length ? 'Review the subject, three points, active voice and proportion.' : 'Strong outline: three points, no obvious passive voice and reasonably balanced.', issues.length ? issues.join('<br>') : 'Bom esboço: três pontos, sem voz passiva evidente e razoavelmente equilibrados.' + (praise.length ? '<br>' + praise.join('<br>') : ''));
  });
  // This is the explicitly ungraded Unit 7 practice bank, not the 100 server
  // fill keys. These equivalents are a draft awaiting Portuguese review.
  var practice = [
    ['frases', 'palavras', 'formulacao', 'redacao'], ['indice', 'chave', 'guia', 'pista', 'sinal'],
    ['desenvolve', 'constroi', 'elabora', 'forma', 'prepara', 'amplia'], ['recupera', 'recorda', 'acessa', 'evoca', 'relembra'],
    ['localizacao', 'lugar', 'posicao', 'contexto'], ['pensamento', 'ideias', 'significado', 'conteudo', 'conceito', 'raciocinio'],
    ['ancoras', 'pistas', 'ganchos', 'marcos', 'sinais', 'apoios'], ['estrutura', 'organizacao', 'esboco', 'forma', 'arquitetura'],
    ['preparacao', 'estudo', 'planejamento', 'trabalho', 'pesquisa', 'desenvolvimento'], ['seguinte', 'depois', 'a seguir', 'posteriormente', 'em seguida']
  ];
  var preferred = ['frases', 'índice', 'desenvolve', 'recupera', 'localização', 'pensamento', 'âncoras', 'estrutura', 'preparação', 'seguinte'];
  install('checkU7Fill', function (n) {
    var list = practice[n - 1], input = $('u7_f' + n), fb = $('u7_f' + n + '_fb');
    if (!list || !input || !fb) return false;
    var legacy = typeof U7_FILL !== 'undefined' && U7_FILL[n - 1] ? U7_FILL[n - 1].accept : [];
    var answer = norm(input.value).replace(/[.!?,;:"'“”]+$/g, '');
    var right = list.concat(legacy).some(function (s) { return norm(s) === answer; });
    fb.className = 'fill-fb show ' + (right ? 'ok' : 'bad');
    fb.innerHTML = L.bi({ en: right ? 'Correct.' : 'Incorrect. Review the practice item.', pt: (right ? '✓ Correto. Resposta preferida: ' : '✗ Incorreto. Resposta correta: ') + '<b>' + preferred[n - 1] + '</b>.' });
    return right;
  });
  install('checkU7FillAll', function () {
    var right = practice.filter(function (_, i) { return window.checkU7Fill(i + 1); }).length;
    tell('u7_fill_fb', right === practice.length ? 'ok' : 'warn', right + ' of 10 correct.', right + ' de 10 corretas.' + (right === 10 ? ' Muito bem.' : ' Revise os itens marcados como incorretos.'));
  });
})();
