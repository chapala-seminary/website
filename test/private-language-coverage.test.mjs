// A public question may not have a language its private key lacks: textbooks,
// readings, units and finals (tools/verify-private-languages.mjs, run by
// `npm run build`). The schema alone cannot see it, because those public files
// carry no key. The keys part runs when the private checkout is present.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {checkLanguages,missingLanguages} from '../tools/verify-private-languages.mjs';
import {resolveKeysRoot} from '../tools/grading-keys-lib.mjs';
const pub={prompt:{en:'A ____',es:'Un ____',ta:'ஒரு ____'}};
const key=(extra={})=>({answer:{en:'x',es:'x',ta:'x'},accept:{en:[],es:[],ta:[]},...extra});
test('a complete key passes; an empty accept list is allowed',()=>assert.deepEqual(missingLanguages(pub,key()),[]));
test('a missing or empty answer, a missing accept list, and a missing key are found',()=>{
 assert.deepEqual(missingLanguages(pub,key({answer:{en:'x',es:'x'}})),[['ta','answer']]);
 assert.deepEqual(missingLanguages(pub,key({answer:{en:'x',es:'x',ta:''}})),[['ta','answer']]);
 assert.deepEqual(missingLanguages(pub,key({accept:{en:[],es:[]}})),[['ta','accept']]);
 assert.deepEqual(missingLanguages(pub,undefined),[['*','key']]);
});
test('every kind of file is read, and only a final may lack a model answer',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cts-lang-'));
 const put=(f,d)=>{fs.mkdirSync(path.dirname(path.join(root,f)),{recursive:true});fs.writeFileSync(path.join(root,f),JSON.stringify(d));};
 const bad={answer:{en:'x',es:'x'}},sa={keywords:{en:['x'],es:['x'],ta:['x']},model:{en:'m',es:'m'}};
 try{
  put('web/src/content/units-public/CTSX/1.json',{fill:[pub],sa:[pub]});put('keys/units/CTSX/1.json',{fill:[bad],sa:[sa]});
  put('web/src/content/textbooks/b.json',{slug:'b',test:{questions:[pub]}});put('keys/textbooks/b.json',{test:{questions:[bad]}});
  put('web/src/content/readings/r.json',{slug:'r',test:{questions:[pub]}});put('keys/readings/r.json',{test:{questions:[bad]}});
  put('web/src/content/readings/p.json',{slug:'p',keyRevision:'v1',test:{questions:[pub]}});put('keys/reading-releases/v1/readings/p.json',{test:{questions:[bad]}});
  put('web/src/content/finals/f.json',{fill:[pub],sa:[pub]});put('keys/finals/f.json',{fill:[bad],sa:[sa]});
  const r=checkLanguages(path.join(root,'web'),path.join(root,'keys'));
  assert.equal(r.n,7);assert.equal(r.errors.length,6);assert.equal(r.models.length,1);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
const keys=resolveKeysRoot('.');
test('the real banks',{skip:keys?false:'no assessment-keys checkout'},()=>assert.deepEqual(checkLanguages('.',keys).errors,[]));
