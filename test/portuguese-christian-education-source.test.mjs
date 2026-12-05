import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {parse} from 'node-html-parser';
const baseline='2e7eb8cf5abd4507fd39d5ccbb59af2a16eaa1d2';
const read=f=>JSON.parse(fs.readFileSync(f));
function preserve(a,b,at=''){
 if(Array.isArray(a)){assert.equal(b.length,a.length,at);a.forEach((v,i)=>preserve(v,b[i],at+'/'+i));}
 else if(a&&typeof a==='object')for(const[k,v]of Object.entries(a)){assert.ok(Object.hasOwn(b,k),at+'/'+k);preserve(v,b[k],at+'/'+k);}
 else assert.deepEqual(b,a,at);
}
test('Christian Education adds PT without changing source, question positions, rubric weights or activation',()=>{
 for(const file of ['textbooks/teaching','readings/cereadings','finals/cefinal','papers/cepaper','courses/CTSCE']){
  const name='src/content/'+file+'.json',old=JSON.parse(execFileSync('git',['show',baseline+':'+name],{encoding:'utf8'})),actual=read(name);preserve(old,actual);
  for(const q of actual.test?.questions||[...(actual.fill||[]),...(actual.sa||[])]){assert.ok(q.prompt.pt?.trim());for(const field of ['answer','accept','model','rubric','tr'])assert.ok(!Object.hasOwn(q,field),'Public assessments contain prompts only');}
 }
 preserve(JSON.parse(execFileSync('git',['show',baseline+':worker/catalog.json'],{encoding:'utf8'})),read('worker/catalog.json'));
 const room='src/body/rooms/CTSCEReadings.html',before=execFileSync('git',['show',baseline+':'+room],{encoding:'utf8'}),after=fs.readFileSync(room,'utf8');
 const publisherLink=/ <a class="cts-shelf-link" href="https:\/\/courses\.shepherdsglobal\.org\/portuguese\/biblical-evangelism-and-discipleship"[^>]*>Português \(online\) &#8599;<\/a>/g;
 assert.equal([...after.matchAll(publisherLink)].length,1,'One generated publisher link added');assert.equal(after.replace(publisherLink,''),before,'English room source and handlers unchanged apart from publisher link');
});
test('Every CE reading packet binds current source and retains paragraphs, lists, emphasis and Scripture references',()=>{
 const refs=n=>[...n.text.matchAll(/\b\d+:\d+(?:[–—-]\d+(?::\d+)?)?/g)].map(x=>x[0].replace(/[—-]/g,'–')).sort();
 const dir='src/data/interface/rooms/pt';const names=fs.readdirSync(dir).filter(n=>/^CTS_CE_.*\.json$|^CTSCE(?:Readings|Masters)\.json$/.test(n));assert.equal(names.length,12);
 for(const name of names){const p=read(dir+'/'+name),raw=fs.readFileSync(p.source.file,'utf8'),root=parse(raw),a=root.querySelectorAll(p.after);assert.equal(p.source.sha256,createHash('sha256').update(raw).digest('hex'));assert.equal(a.length,p.blocks.length);for(let i=0;i<a.length;i++){const b=parse(p.blocks[i]);assert.equal(p.tr[i].from,createHash('sha1').update(a[i].toString()).digest('hex').slice(0,12));for(const tag of ['h1','h2','p','li','b','em'])assert.equal(b.querySelectorAll(tag).length,a[i].querySelectorAll(tag).length,name+':'+tag);assert.deepEqual(refs(b),refs(a[i]),name+': Scripture references');}}
 const book=read('src/content/textbooks/teaching.json');for(const k of ['title','subtitle','credits','body'])assert.deepEqual(book.tr[k].pt,{status:'machine',from:createHash('sha1').update(book[k].en).digest('hex').slice(0,12)});for(const tag of ['p','h2','em'])assert.equal(parse(book.body.en).querySelectorAll(tag).length,parse(book.body.pt).querySelectorAll(tag).length);
});
test('CE dictionary additions do not override existing flattened translations in other courses',()=>{
 const flat=d=>Object.fromEntries(Object.entries(d).filter(([k])=>!k.startsWith('@')).flatMap(([k,v])=>v&&typeof v==='object'?Object.entries(v):[[k,v]]));
 const before=flat(JSON.parse(execFileSync('git',['show',baseline+':src/data/interface/pt.json'],{encoding:'utf8'}))),after=flat(read('src/data/interface/pt.json'));for(const[k,v]of Object.entries(before))assert.deepEqual(after[k],v,'Original dictionary translation retained: '+k);
});
test('CE legacy dynamic honors messages all have Portuguese dictionary entries',async()=>{
 const {dictionary}=await import('../tools/language-dictionary.mjs');
 const source=fs.readFileSync('src/body/rooms/CTSCEReadings.html','utf8');
 const messages=[...source.matchAll(/<span class='lang-en'>([^<"]+)<\/span>/g)].map(m=>m[1]);
 assert.equal(messages.length,4,'Every dynamic legacy honors message is covered');
 for(const message of messages)assert.ok(dictionary('pt').t(message),'Missing dynamic Portuguese honors message: '+message);
});
test('CE support, paper and final dynamic assessment messages all have Portuguese translations',async()=>{
 const {dictionary}=await import('../tools/language-dictionary.mjs');
 for(const file of ['cts-fill.js','cts-textbook.js','cts-paper.js','cts-final.js']){
  const source=fs.readFileSync('public/assets/js/'+file,'utf8');
  for(const[,message,joined]of source.matchAll(/en:\s*"([^"\n]+)"(\s*\+)?/g))if(!joined)assert.ok(dictionary('pt').t(message),file+': missing dynamic message: '+message);
 }
});
