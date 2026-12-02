import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {parse} from 'node-html-parser';
import {validateRoomTranslationSource} from '../tools/room-translation-source.mjs';
const baseline='812b94879eb2cf10beaabdef054bbdd79e60a77e';
function original(a,b,at=''){
 if(Array.isArray(a)){assert.ok(Array.isArray(b)&&a.length===b.length,at);a.forEach((v,i)=>original(v,b[i],at+'/'+i));}
 else if(a&&typeof a==='object')for(const[k,v]of Object.entries(a)){assert.ok(Object.hasOwn(b,k),at+'/'+k);original(v,b[k],at+'/'+k);}
 else assert.ok(Object.is(a,b),'Original value changed at '+at);
}
const read=file=>JSON.parse(fs.readFileSync(file));
test('Preaching translation preserves source values, question positions, policy and activation',()=>{
 for(const name of ['textbooks/broadus','readings/wisespeakreadings','finals/preachingfinal','papers/preachingpaper','courses/CTS_WiseSpeak_Preaching']){
  const file='src/content/'+name+'.json',base=JSON.parse(execFileSync('git',['show',baseline+':'+file],{encoding:'utf8'})),actual=read(file);
  original(base,actual);
  for(const q of actual.test?.questions||[...(actual.fill||[]),...(actual.sa||[])]){
   assert.ok(q.prompt.pt?.trim());
   assert.ok(!['answer','accept','why','model','keywords','rubric','tr'].some(k=>Object.hasOwn(q,k)),'Public assessment is prompts only');
  }
 }
 const paper=read('src/content/papers/preachingpaper.json');
 assert.ok(paper.topics.every(t=>t.pt?.trim()));assert.ok(paper.criteria.every(c=>c.name.pt&&c.look.pt));
 assert.equal(read('src/content/finals/preachingfinal.json').requiredFrom,null);
});
test('legacy source, migration, storage, credit and canonical reading sources stay byte-identical',()=>{
 const files=['public/CTS_WiseSpeak_Preaching.html','public/assets/js/fill/wisespeak.js','src/body/rooms/CTSPreachingReadings.html','public/CTSPreachingMasters.html',...fs.readdirSync('public').filter(f=>/^CTS_PREACH_.*_digest\.html$/.test(f)).map(f=>'public/'+f)];
 for(const file of files)assert.ok(fs.readFileSync(file,'utf8')===execFileSync('git',['show',baseline+':'+file],{encoding:'utf8'}),'Canonical source unchanged: '+file);
});
test('generated catalog keeps every source identifier, requirement and activation value',()=>{
 const file='worker/catalog.json';
 original(JSON.parse(execFileSync('git',['show',baseline+':'+file],{encoding:'utf8'})),read(file));
});
test('all ten digests and master guidance bind to current source; source and quotation boundaries survive',()=>{
 const dir='src/data/interface/rooms/pt';
 const files=fs.readdirSync(dir).filter(f=>/^CTS_PREACH_.*\.json$/.test(f)||f==='CTSPreachingMasters.json');
 assert.equal(files.length,11);
 for(const file of files){
  const p=read(dir+'/'+file),source=fs.readFileSync(p.source.file,'utf8');
  assert.equal(p.source.sha256,crypto.createHash('sha256').update(source).digest('hex'),file+' source binding');
  assert.equal(p.status,'machine');
  const en=parse(source).querySelector('.lang.lang-en'),pt=parse(p.blocks[0]);
  for(const tag of ['p','h2','li','blockquote'])assert.equal(pt.querySelectorAll(tag).length,en.querySelectorAll(tag).length,file+' '+tag);
 }
 const masters=parse(read(dir+'/CTSPreachingMasters.json').blocks[0]);
 assert.match(masters.text,/inglês, espanhol, francês ou suaíli/);
 assert.doesNotMatch(masters.text,/Escreva em português/);
 assert.match(masters.text,/tradução preliminar em português/);
 assert.equal(read('src/data/interface/pt.json')['@draftOnlyPages'].includes('CTSPreachingPaper.html'),true);
});

test('modern reading cards preserve their English source for honors and reject stale titles',()=>{
 const p=read('src/data/interface/rooms/pt/CTSPreachingReadings.json');
 const source=parse(fs.readFileSync(p.source.file,'utf8'));
 assert.equal(p.cards.length,5);assert.ok(p.cards.every(c=>c.label&&c.title&&c.source&&c.caption));
 const anchors=source.querySelectorAll(p.after),articles=source.querySelectorAll('#cts-readings article.reading');
 validateRoomTranslationSource(anchors,articles,p.translation,'Portuguese WiseSpeak');
 articles[0].querySelector('h3 .lang-en').set_content('Changed source title');
 assert.throws(()=>validateRoomTranslationSource(anchors,articles,p.translation,'Portuguese WiseSpeak'),/card source changed/);
});
