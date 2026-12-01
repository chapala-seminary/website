// Versioned draft keys never replace keys used by earlier public banks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {readingQuestions} from '../tools/grading-keys-lib.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'cts-reading-revision-'));
try {
 const keys=path.join(root,'keys'),slug='syntheticreadings';
 const old={prompt:{en:'Original ____'},reading:1,answer:{en:'original'}};
 const next={prompt:{en:'Replacement ____'},reading:1,answer:{en:'replacement'}};
 const pub=q=>({slug,keys:'private',test:{questions:[{prompt:q.prompt,reading:q.reading}]}});
 const write=(rel,q)=>{const f=path.join(keys,rel,'readings',`${slug}.json`);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify({slug,test:{questions:[q]}}));};
 write('.',old);write('reading-releases/wayne-20261130',next);
 const draft={...pub(next),keyRevision:'wayne-20261130'};
 assert.equal(readingQuestions(root,pub(old),()=>{},keys).questions[0].answer.en,'original');
 assert.equal(readingQuestions(root,draft,()=>{},keys).questions[0].answer.en,'replacement');
 assert.throws(()=>readingQuestions(root,{...draft,keyRevision:'missing'},()=>{},keys));
 assert.throws(()=>readingQuestions(root,{...draft,keyRevision:'../../readings'},()=>{},keys));
 assert.throws(()=>readingQuestions(root,{...pub(old),keyRevision:'wayne-20261130'},()=>{},keys));
 write('reading-releases/wayne-20261130',{...next,reading:2});
 assert.throws(()=>readingQuestions(root,draft,()=>{},keys));
 assert.equal(readingQuestions(root,pub(old),()=>{},keys).questions[0].answer.en,'original');
 const privateFile=path.join(keys,'reading-releases/wayne-20261130/readings',`${slug}.json`);
 for(const raw of ['PRIVATE_SENTINEL_INVALID', '{"test":{"questions":[{"answer":{"en":"PRIVATE_SENTINEL_TRUNCATED"', '{"test":{"questions":[{"answer":{"en":"PRIVATE_SENTINEL_NESTED"}},INVALID]}}']){
  fs.writeFileSync(privateFile,raw);const warnings=[];
  assert.throws(()=>readingQuestions(root,draft,m=>warnings.push(m),keys),error=>!String(error).includes('PRIVATE_SENTINEL'));
  assert(warnings.length>0 && warnings.every(m=>!m.includes('PRIVATE_SENTINEL')),'private input leaked in parse diagnostics');
 }
 console.log('PASS: old/deployed bank preserved; matching draft revision selected; missing, path traversal, equal-length prompt mismatch reading-order mismatch and private-JSON diagnostic leakage rejected.');
} finally {fs.rmSync(root,{recursive:true,force:true});}
