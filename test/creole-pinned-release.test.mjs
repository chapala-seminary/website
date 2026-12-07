// Haitian Creole for the seven pinned Baptist C2-5 and Pentecostal C3-5 reading
// banks, published as new revisions: ht-bap-20261203 (retains ta-bap-20261203
// and wayne-20261130) and ht-pc-20261203 (retains ta-pc-20261203,
// sw-pc-20261201 and wayne-20261130). Pentecostal C2 stays on ta-pc-20261203,
// or on a later release that retains it (the Portuguese pt-pc2-20261206). A
// Creole revision may since be retained by a later release (the Portuguese
// pt-bap-20261206 and pt-pc-20261206); its frozen copy there is what is checked.
// Proves that only Creole was added, that every earlier row/review is
// unchanged, and that the actual grader accepts every Creole key. Failures
// name a stage, never a key.
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
import {readingKeyRows,resolveKeysRoot} from '../tools/grading-keys-lib.mjs';
import {previousReadingBanks,readingReviewLanguages} from '../tools/legacy-reading-bank.mjs';
import {exactFill} from '../worker/grading/text.js';
const releases=[
 {revision:'ht-bap-20261203',prior:'ta-bap-20261203',previous:['ta-bap-20261203','wayne-20261130'],languages:['en','es','fr','ta','ht'],slugs:['elecbaptworeadings','elecbapthreereadings','elecbapfourreadings','elecbapfivereadings'],page:i=>`CTSElecBap${i+2}Readings`},
 {revision:'ht-pc-20261203',prior:'ta-pc-20261203',previous:['ta-pc-20261203','sw-pc-20261201','wayne-20261130'],languages:['en','es','fr','sw','ta','ht'],slugs:['elecpcthreereadings','elecpcfourreadings','elecpcfivereadings'],page:i=>`CTSElecPC${i+3}Readings`},
];
const sha=b=>createHash('sha256').update(b).digest('hex'),built=process.argv.includes('--built');
// Remove every Creole field: prompt.ht, answer.ht, accept.ht and tr.ht.
const withoutCreole=o=>Array.isArray(o)?o.map(withoutCreole):o&&typeof o==='object'?Object.fromEntries(Object.entries(o).filter(([k])=>k!=='ht').map(([k,v])=>[k,withoutCreole(v)])):o;
let stage='setup';
try{
 const keys=resolveKeysRoot('.'),rows=readingKeyRows({root:'.',keysRoot:keys,catalog:JSON.parse(fs.readFileSync('worker/catalog.json'))});
 let banks=0,questions=0,accepted=0,rejected=0,pinned=0,added=0,reviews=0,priorReviews=0;
 stage='Pentecostal C2 unchanged';
 const pc2=JSON.parse(fs.readFileSync('src/content/readings/elecpctworeadings.json')).keyRevision;
 assert.ok(pc2==='ta-pc-20261203'||previousReadingBanks(keys,pc2,'elecpctworeadings').some(p=>p.reading.keyRevision==='ta-pc-20261203'));
 for(const r of releases){
  stage=r.revision+' manifest';
  const dir=path.join(keys,'reading-releases',r.revision),manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
  assert.ok(manifest.revision===r.revision&&manifest.legacySourceRevision==='wayne-20261130');
  assert.deepEqual(manifest.previousRevisions,r.previous);assert.deepEqual(readingReviewLanguages(keys,r.revision),r.languages);
  const snapshot=path.join(dir,'history',r.prior),snapManifest=JSON.parse(fs.readFileSync(path.join(snapshot,'manifest.json'))),raw=fs.readFileSync(path.join(snapshot,'row-hashes.json'));
  assert.ok(sha(raw)===snapManifest.files['row-hashes.json']);const pins=JSON.parse(raw);
  // Older frozen versions are byte-exact copies of the ones the previous release kept.
  for(const older of r.previous.slice(1)){stage=`${r.revision} ${older} copy`;const a=path.join(dir,'history',older),b=path.join(keys,'reading-releases',r.prior,'history',older);for(const rel of Object.keys(JSON.parse(fs.readFileSync(path.join(b,'manifest.json'))).files).concat('manifest.json'))assert.ok(fs.readFileSync(path.join(a,rel)).equals(fs.readFileSync(path.join(b,rel))));}
  for(const[ci,slug]of r.slugs.entries()){
   stage=`${slug} public selection`;
   const page=JSON.parse(fs.readFileSync(`src/content/readings/${slug}.json`)),current=page.keyRevision;
   const later=current===r.revision?null:previousReadingBanks(keys,current,slug).find(p=>p.reading.keyRevision===r.revision);
   assert.ok(current===r.revision||later);
   const pub=later?later.reading:page,priv=JSON.parse(fs.readFileSync(later?path.join(later.root,'keys','readings',`${slug}.json`):path.join(dir,'readings',`${slug}.json`)));
   if(later)assert.deepEqual(priv,JSON.parse(fs.readFileSync(path.join(dir,'readings',`${slug}.json`))));
   assert.ok(pub.keyRevision===r.revision&&pub.test.revision===r.revision&&priv.keyRevision===r.revision&&pub.source.file===`assessment-keys/reading-releases/${r.revision}/readings/${slug}.json`);
   const olds=previousReadingBanks(keys,r.revision,slug);assert.deepEqual(olds.map(o=>o.reading.keyRevision),r.previous);
   const prev=olds[0];
   stage=`${slug} only Creole added`;
   const expectPub=withoutCreole(pub);expectPub.keyRevision=r.prior;expectPub.test.revision=r.prior;expectPub.source.file=`assessment-keys/reading-releases/${r.prior}/readings/${slug}.json`;
   assert.deepEqual(expectPub,prev.reading);
   const expectPriv=withoutCreole(priv);expectPriv.keyRevision=r.prior;
   assert.deepEqual(expectPriv,JSON.parse(fs.readFileSync(path.join(snapshot,'keys','readings',`${slug}.json`))));
   assert.deepEqual(expectPriv,JSON.parse(fs.readFileSync(path.join(keys,'reading-releases',r.prior,'readings',`${slug}.json`))));
   stage=`${slug} retained rows`;
   const prefixes=[`rd:${slug}/`,...r.previous.map(p=>`rd:${slug}@${p}/`)],fresh=`rd:${slug}@${r.revision}/`;
   for(const[qid,hash]of Object.entries(pins)){if(!prefixes.some(p=>qid.startsWith(p)))continue;const row=rows.get(qid);assert.ok(row?.immutable&&sha(row.data).slice(0,32)===hash);pinned++;}
   const mine=[...rows].filter(([qid])=>qid.startsWith(fresh));assert.ok(mine.length===41&&mine.every(([qid,row])=>row.immutable&&!Object.hasOwn(pins,qid)));added+=mine.length;
   assert.ok([...rows.keys()].filter(qid=>prefixes.some(p=>qid.startsWith(p))).length===41*prefixes.length);
   const meta=JSON.parse(rows.get(`${fresh}meta/0`).data);assert.ok(meta.keyRevision===r.revision&&meta.n===40&&meta.page===r.page(ci));
   for(const[i,q]of pub.test.questions.entries()){
    stage=`${slug} question ${i+1}`;
    const actual=JSON.parse(rows.get(`${fresh}fill/${i}`).data);
    assert.ok(typeof q.prompt.ht==='string'&&(q.prompt.ht.match(/____/g)||[]).length===1&&actual.prompt.ht===q.prompt.ht&&priv.test.questions[i].prompt.ht===q.prompt.ht);
    assert.ok(!('answer'in q)&&!('accept'in q)&&!('tr'in q));
    assert.ok(typeof actual.answer.ht==='string'&&actual.answer.ht.trim()&&priv.test.questions[i].tr?.ht);
    for(const a of [actual.answer.ht,...(actual.accept?.ht||[])]){assert.ok(exactFill(actual,a,'ht'));accepted++;}
    assert.ok(!exactFill(actual,'zzzz_unrelated_creole_sentinel','ht'));rejected++;questions++;
   }
   if(built){
    stage=`${slug} built reviews`;
    for(const lang of r.languages){const file=`dist/assets/exam-review/${slug}@${r.revision}.${lang}.json`,d=JSON.parse(fs.readFileSync(file));assert.ok(d.slug===slug&&d.keyRevision===r.revision&&d.questions.length===40&&d.questions.every(q=>q.lang===lang||q.lang==='en'));if(later)assert.ok(fs.readFileSync(file).equals(later.reviews[lang].bytes));reviews++;}
    for(const old of olds)for(const[lang,review]of Object.entries(old.reviews)){assert.ok(fs.readFileSync(`dist/assets/exam-review/${slug}@${old.reading.keyRevision}.${lang}.json`).equals(review.bytes));priorReviews++;}
    const html=fs.readFileSync(`dist/ht/${r.page(ci)}Test.html`,'utf8'),m=html.match(/window\.CTS_TEXTBOOK_TEST\s*=\s*(\{[^<]*\})\s*;/);assert.ok(m);const data=JSON.parse(m[1]);
    assert.ok(data.scope===`rd:${slug}@${current}`&&data.revision===current&&data.questions.length===0);
   }
   banks++;
  }
 }
 assert.ok(banks===7&&questions===280);
 console.log(`PASS: Creole pinned release: ${banks} banks on ht-bap-20261203/ht-pc-20261203, ${questions} Creole prompts, ${accepted} accepted/${rejected} unrelated; only Creole added; ${pinned} retained rows match pins; ${added} new rows${built?`; ${reviews} current reviews and ${priorReviews} byte-exact prior reviews`:''}.`);
}catch{console.error('FAIL: Creole pinned release at '+stage);process.exitCode=1;}
