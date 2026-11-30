import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';
const baseline='0cf2e5ef43da1da00f06cc81516c9526fa9ac170';
function originalValues(a,b,at='') {
  if(Array.isArray(a)){assert.equal(b.length,a.length,at);a.forEach((v,i)=>originalValues(v,b[i],at+'/'+i));}
  else if(a&&typeof a==='object')for(const [key,value] of Object.entries(a)){assert.ok(Object.hasOwn(b,key),at+'/'+key);originalValues(value,b[key],at+'/'+key);}
  else assert.deepEqual(b,a,at);
}
test('Evangelism public translation additions preserve source values, question positions and requirements',()=>{
  for(const file of ['textbooks/evangelismtorrey','readings/evangelismreadings','finals/evangelismfinal','papers/evangelismpaper','courses/CTSEvangelism']) {
    const name='src/content/'+file+'.json';
    const base=JSON.parse(execFileSync('git',['show',baseline+':'+name],{encoding:'utf8'}));
    const actual=JSON.parse(fs.readFileSync(name));originalValues(base,actual);
    const questions=actual.test?.questions||[...(actual.fill||[]),...(actual.sa||[])];
    for(const q of questions){assert.ok(q.prompt.pt?.trim());assert.ok(!['answer','accept','model','rubric','tr'].some(k=>Object.hasOwn(q,k)),'Public assessment must contain prompts only');}
  }
});
