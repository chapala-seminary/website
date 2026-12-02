import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';
const baseline='8d0f27f8c4f7b4e6f84c7b7b4af04e7e30a9eddc';
function originalValues(a,b,at='') {
  if(Array.isArray(a)){assert.equal(b.length,a.length,at);a.forEach((v,i)=>originalValues(v,b[i],at+'/'+i));}
  else if(a&&typeof a==='object')for(const [key,value] of Object.entries(a)){assert.ok(Object.hasOwn(b,key),at+'/'+key);originalValues(value,b[key],at+'/'+key);}
  else assert.deepEqual(b,a,at);
}
test('Systematic Theology public translation additions preserve source values, question positions and requirements',()=>{
  for(const file of ['textbooks/doctrines','readings/streadings','finals/stfinal','papers/stpaper','courses/CTSST']) {
    const name='src/content/'+file+'.json';
    const base=JSON.parse(execFileSync('git',['show',baseline+':'+name],{encoding:'utf8'}));
    const actual=JSON.parse(fs.readFileSync(name));originalValues(base,actual);
    const questions=actual.test?.questions||[...(actual.fill||[]),...(actual.sa||[])];
    for(const q of questions){assert.ok(q.prompt.pt?.trim());assert.ok(!['answer','accept','model','rubric','tr'].some(k=>Object.hasOwn(q,k)),'Public assessment must contain prompts only');}
  }
});

test('Generated catalog adds only Portuguese metadata, preserving IDs, credit and activation',()=>{
 const name='worker/catalog.json';
 const base=JSON.parse(execFileSync('git',['show',baseline+':'+name],{encoding:'utf8'}));
 const actual=JSON.parse(fs.readFileSync(name));originalValues(base,actual);
});

test('Systematic Theology keeps held Unit 4 and canonical reading sources unchanged',()=>{
 const files=['src/body/rooms/CTSSTReadings.html',...fs.readdirSync('public').filter(f=>/^CTS_ST_.*\.html$/.test(f)).map(f=>'public/'+f),'public/CTSSTMasters.html'];
 const unitFiles=['src/content/lessons/CTSST/4.json','src/content/units-public/CTSST/4.json'];
 for(const f of [...files,...unitFiles])assert.equal(fs.readFileSync(f,'utf8'),execFileSync('git',['show',baseline+':'+f],{encoding:'utf8'}),f);
});
