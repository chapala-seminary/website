import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';
const baseline='d7fc869ddb3d2d85465aff8c7a2b4ebbb32d49c7';
function originalValues(a,b,at='') {
  if(Array.isArray(a)){assert.equal(b.length,a.length,at);a.forEach((v,i)=>originalValues(v,b[i],at+'/'+i));}
  else if(a&&typeof a==='object')for(const [key,value] of Object.entries(a)){assert.ok(Object.hasOwn(b,key),at+'/'+key);originalValues(value,b[key],at+'/'+key);}
  else assert.deepEqual(b,a,at);
}
test('Church History public translation additions preserve source values, question positions and requirements',()=>{
  for(const file of ['textbooks/churchhistory','readings/chreadings','finals/chfinal','papers/chpaper','courses/CTSCH']) {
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
