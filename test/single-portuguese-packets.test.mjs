// Synthetic translated text exercises the boundary; it is never published content.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { singleSections, singleRubrics, publicOf, questionScript } from '../tools/single-pages-lib.mjs';
import { applyQuestionPacket, questionSource, SINGLE_PT_PACKET, exactFields } from '../tools/single-question-translations.mjs';
import { applyPrivateSinglePacket, gradingSourceDigest } from '../tools/private-single-translations.mjs';
import { livePage, liveFillFile, transformDist } from '../tools/single-pages.mjs';

const raw = singleSections({ only: 'wisespeak' });
// Remain independent of whether a real PT packet is installed in this checkout.
const withoutPt = value => {
  const result = JSON.parse(JSON.stringify(value, (key,v) => key === 'pt' ? undefined : v));
  for (const s of result) for (const q of s.fill) if (q.accept && !Object.keys(q.accept).length) delete q.accept;
  return result;
};
const base = withoutPt(raw), rubrics = singleRubrics();
const clone = v => structuredClone(v);
const publicPacket = { course: 'wisespeak', lang: 'pt', status: 'draft-awaiting-wayne',
  sections: base.map(s => ({ scope: s.scope, source: questionSource(s),
    mc: s.mc.map((q,i) => ({ qid: `${s.scope}/mc/${i}`, stem: `Pergunta ${i}`, options: q.options.en.map((_,j) => `Opção ${j}`) })),
    fill: s.fill.map((_,i) => ({ qid: `${s.scope}/fill/${i}`, prompt: `Complete a lacuna ${i}: ____` })),
    sa: s.sa.map((_,i) => ({ qid: `${s.scope}/sa/${i}`, prompt: `Explique a questão ${i}.` })),
  })) };
const translated = applyQuestionPacket(base, publicPacket);
const privatePacket = { course: 'wisespeak', lang: 'pt', status: 'draft-awaiting-wayne',
  sections: translated.map(s => ({ scope: s.scope, sourceDigest: gradingSourceDigest(s, rubrics),
    mc: s.mc.map((_,i) => ({ qid: `${s.scope}/mc/${i}`, why: `Explicação privada ${i}.` })),
    fill: s.fill.map((_,i) => ({ qid: `${s.scope}/fill/${i}`, answer: `resposta ${i}`, accept: [`alternativa ${i}`] })),
    sa: s.sa.map((_,i) => ({ qid: `${s.scope}/sa/${i}`, model: `Modelo privado específico ${i}.`, keywords: [`conceito ${i}`] })),
  })) };

test('complete PT packet preserves every original language, ID, answer and rubric', () => {
  const joined = applyPrivateSinglePacket(translated, rubrics, privatePacket);
  assert.deepEqual(withoutPt(joined), base);
  assert.equal(joined.length, 10);
  assert.equal(joined.reduce((n,s) => n+s.mc.length+s.fill.length+s.sa.length,0), 400);
  const visible = JSON.stringify(joined.map(publicOf));
  assert.equal(/Explicação privada|Modelo privado|alternativa 0|sourceDigest|"keywords"|"answer"/.test(visible),false,'publicOf excludes private fields and synthetic grading text');
  assert.match(visible, /Pergunta 0/);
});

for (const [name, edit] of [
  ['stale English', p => p.sections[0].source.mc[0].stem += '!'],
  ['reordered English options', p => p.sections[0].source.mc[0].options.reverse()],
  ['missing scope', p => p.sections.pop()],
  ['array-shaped object', p => p.sections = {...p.sections,length:p.sections.length}],
  ['extra scope', p => p.sections.push(p.sections[0])],
  ['reordered scope', p => p.sections.reverse()],
  ['missing question', p => p.sections[0].fill.pop()],
  ['wrong question id', p => p.sections[0].sa[0].qid += 'x'],
  ['missing option', p => p.sections[0].mc[0].options.pop()],
  ['blank text', p => p.sections[0].mc[0].stem = ' '],
  ['private answer', p => p.sections[0].mc[0].answer = 0],
  ['private nested field', p => p.sections[0].fill[0].accept = ['x']],
  ['false approval', p => p.status = 'approved'],
]) test(`public packet rejects ${name}`, () => {
  const p = clone(publicPacket); edit(p);
  assert.throws(() => applyQuestionPacket(base,p));
});

for (const [name, edit] of [
  ['stale fingerprint', p => p.sections[0].sourceDigest = '0'.repeat(64)],
  ['array-shaped object', p => p.sections = {...p.sections,length:p.sections.length}],
  ['numeric answer override', p => p.sections[0].mc[0].answer = 3],
  ['other language override', p => p.sections[0].sa[0].en = 'replacement'],
  ['rubric override', p => p.sections[0].sa[0].rubric = {v:2}],
  ['reordered id', p => p.sections[0].fill.reverse()],
  ['missing question', p => p.sections[0].sa.pop()],
  ['blank model', p => p.sections[0].sa[0].model = ''],
  ['malformed accepts', p => p.sections[0].fill[0].accept = 'anything'],
]) test(`private packet rejects ${name}`, () => {
  const p = clone(privatePacket); edit(p);
  assert.throws(() => applyPrivateSinglePacket(translated,rubrics,p));
});

test('private source binding notices English key, public PT wording and rubric drift', () => {
  for (const change of [s => s.mc[0].answer = (s.mc[0].answer+1)%4,
    s => s.fill[0].answer.en += '!', s => s.sa[0].model.en += '!',
    s => s.mc[0].stem.pt += '!', s => s.mc[0].options.pt.reverse()]) {
    const changed = clone(translated); change(changed[0]);
    assert.throws(() => applyPrivateSinglePacket(changed,rubrics,privatePacket));
  }
  const changed = clone(rubrics); changed[translated[0].scope][0].v += 1;
  assert.throws(() => applyPrivateSinglePacket(translated,changed,privatePacket));
  assert.throws(() => applyPrivateSinglePacket(base,rubrics,privatePacket));
});

test('built PT page and fill asset carry prompts only, with identical stable scopes', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'cts-single-pt-'));
  try {
    fs.symlinkSync(path.resolve('public'),path.join(temp,'public'),'dir');
    fs.mkdirSync(path.join(temp,path.dirname(SINGLE_PT_PACKET)),{recursive:true});
    fs.writeFileSync(path.join(temp,SINGLE_PT_PACKET),JSON.stringify(publicPacket));
    const page = fs.readFileSync('public/CTS_WiseSpeak_Preaching.html','utf8');
    const live = livePage(page,'wisespeak','CTS_WiseSpeak_Preaching.html',temp);
    assert.match(live,/Pergunta 0/); assert.match(live,/promptPt/);
    assert.match(live,/sp:CTS_WiseSpeak_Preaching-u/);
    const script = questionScript(live,'units').code;
    const data = script.slice(script.indexOf('const UNITS = {}'), script.indexOf('// ============= STATE ============='));
    assert.equal(/\bcorrect\s*:\s*\d|rubricEn\s*:|kw_en\s*:|Modelo privado|sourceDigest/.test(data),false,'live UNITS data contains public questions only');
    const fill = liveFillFile(temp,'wisespeak');
    assert.match(fill,/Complete a lacuna/);
    assert.doesNotMatch(fill,/"answer"|"accept"|sourceDigest/);
    const dist=path.join(temp,'dist'); fs.mkdirSync(path.join(dist,'pt'),{recursive:true});
    fs.mkdirSync(path.join(dist,'assets/js/fill'),{recursive:true});
    fs.writeFileSync(path.join(dist,'pt/CTS_WiseSpeak_Preaching.html'),page);
    const counseling=fs.readFileSync('public/CTSCounseling.html','utf8');
    fs.writeFileSync(path.join(dist,'pt/CTSCounseling.html'),counseling);
    assert.equal(transformDist(dist,{live:true,root:temp}),1);
    assert.match(fs.readFileSync(path.join(dist,'pt/CTS_WiseSpeak_Preaching.html'),'utf8'),/cts-single-live\.js/);
    assert.equal(fs.readFileSync(path.join(dist,'pt/CTSCounseling.html'),'utf8'),counseling,'Other PT legacy courses retain their current grading path');
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
});

test('actual nine-unit migration retains answers/credit once; current ten-unit state stays put',()=>{
 const original=fs.readFileSync('public/CTS_WiseSpeak_Preaching.html','utf8');
 for(const html of [original,livePage(original,'wisespeak','CTS_WiseSpeak_Preaching.html')]){
  const migration=html.slice(html.indexOf("const WS_LAYOUT = '2';"),html.indexOf('function markLayoutCurrent()'));
  assert.ok(migration.includes('function migrateLayout'));
  const saved=new Map([['cts_track','mdiv']]);
  const context=vm.createContext({localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,String(v))}});
  vm.runInContext(migration+';globalThis.migrate=migrateLayout;',context);
  const old=Object.fromEntries(Array.from({length:9},(_,i)=>[i+1,{passed:true,mcq:[i%4],essays:['Resposta salva '+i]}]));
  const moved=context.migrate(old);
  assert.equal(moved[7],undefined);
  assert.equal(moved[8],old[7]);assert.equal(moved[10],old[9]);
  assert.deepEqual(JSON.parse(saved.get('cts_done_codes')),['WISESPEAK']);
  assert.deepEqual(JSON.parse(saved.get('cts_mdiv_done_codes')),['WISESPEAK']);
  assert.equal(saved.get('cts_wisespeak_layout'),'2');
  assert.equal(context.migrate(moved),moved,'No double migration');
  const current={...moved,7:{passed:false,essays:['Rascunho em português']}};
  assert.equal(context.migrate(current),current,'Current tenth-unit layout preserved');
  assert.equal(current[7].essays[0],'Rascunho em português');
 }
});

test('field whitelist ignores key order and rejects delimiter-shaped missing fields',()=>{
 assert.doesNotThrow(()=>exactFields({status:'draft',course:'sample'},['course','status'],'packet'));
 assert.throws(()=>exactFields({'course|status':'sample'},['course','status'],'packet'),/unexpected or missing fields/);
});
