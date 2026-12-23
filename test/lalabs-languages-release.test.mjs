// Language Appreciation laboratories (reading-test questions 17-32): French,
// Portuguese, Swahili, Tamil and Haitian Creole, published as lalabs2-20261222,
// which retains lalabs-20261211. Proves that only those five languages were
// added to those sixteen questions, that no retained grading row changed, that
// no answer stands in its own prompt, and that the grader accepts every key.
// Failures name a stage, never a key.
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
import {readingKeyRows,resolveKeysRoot} from '../tools/grading-keys-lib.mjs';
import {previousReadingBanks} from '../tools/legacy-reading-bank.mjs';
import {bare,exactFill} from '../worker/grading/text.js';
const NEW='lalabs2-20261222',OLD='lalabs-20261211',slug='lareadings',LANGS=['fr','pt','sw','ta','ht'];
const sha=b=>createHash('sha256').update(b).digest('hex');
const without=q=>Object.fromEntries(Object.entries(q).map(([k,v])=>[k,v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([l])=>!LANGS.includes(l))):v]).filter(([k,v])=>k!=='tr'||Object.keys(v).length));
let stage='setup';
try{
 const keys=resolveKeysRoot('.'),dir=path.join(keys,'reading-releases',NEW);
 const page=JSON.parse(fs.readFileSync(`src/content/readings/${slug}.json`)),priv=JSON.parse(fs.readFileSync(path.join(dir,'readings',`${slug}.json`)));
 stage='public selection';
 const pub=page.keyRevision===NEW?page:previousReadingBanks(keys,page.keyRevision,slug).find(p=>p.reading.keyRevision===NEW).reading;
 assert.ok(pub.test.revision===NEW&&priv.keyRevision===NEW&&pub.source.file===`assessment-keys/reading-releases/${NEW}/readings/${slug}.json`);
 stage='only the five languages added';
 const [old]=previousReadingBanks(keys,NEW,slug);assert.equal(old.reading.keyRevision,OLD);
 const strip=b=>({...b,test:{...b.test,questions:b.test.questions.map((q,i)=>i>=16&&i<32?without(q):q)}});
 const p=strip(pub);p.keyRevision=OLD;p.test.revision=OLD;p.source={...p.source,file:p.source.file.replace(NEW,OLD)};assert.deepEqual(p,old.reading);
 assert.deepEqual({...strip(priv),keyRevision:OLD},JSON.parse(fs.readFileSync(path.join(keys,'reading-releases',OLD,'readings',`${slug}.json`))));
 stage='retained rows';
 const rows=readingKeyRows({root:'.',keysRoot:keys,catalog:JSON.parse(fs.readFileSync('worker/catalog.json'))});
 const pins=JSON.parse(fs.readFileSync(path.join(dir,'history',OLD,'row-hashes.json')));let pinned=0;
 for(const[qid,hash]of Object.entries(pins)){if(!qid.startsWith(`rd:${slug}/`)&&!qid.startsWith(`rd:${slug}@${OLD}/`))continue;const row=rows.get(qid);assert.ok(row?.immutable&&sha(row.data).slice(0,32)===hash);pinned++;}
 assert.equal(pinned,82);assert.equal([...rows.keys()].filter(q=>q.startsWith(`rd:${slug}@${NEW}/`)).length,41);
 let accepted=0;
 for(let i=16;i<32;i++){const key=JSON.parse(rows.get(`rd:${slug}@${NEW}/fill/${i}`).data),q=priv.test.questions[i];
  for(const l of LANGS){stage=`question ${i+1} ${l}`;const prompt=pub.test.questions[i].prompt[l];
   assert.ok(prompt===q.prompt[l]&&prompt.split('____').length===2&&!prompt.includes('_____')&&q.tr[l].status==='machine');
   for(const a of [q.answer[l],...q.accept[l]]){assert.ok(exactFill(key,a,l)&&!bare(prompt).includes(bare(a)));accepted++;}
   assert.ok(!exactFill(key,'zzzz_unrelated_sentinel',l));}}
 console.log(`PASS: ${NEW}: 80 prompts in five languages, ${accepted} accepted forms, only those languages added; ${pinned} retained rows match pins; 41 new rows.`);
}catch{console.error('FAIL: laboratory languages release at '+stage);process.exitCode=1;}
