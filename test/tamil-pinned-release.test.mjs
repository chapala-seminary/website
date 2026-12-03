// Tamil for the eight pinned Baptist/Pentecostal C2-5 reading banks, published
// as new revisions: ta-bap-20261203 (retains wayne-20261130) and
// ta-pc-20261203 (retains sw-pc-20261201 and wayne-20261130). A Tamil revision
// may since be retained by a later release (the Creole ht-bap-20261203 and
// ht-pc-20261203); its frozen copy there is what is checked. Proves that only
// Tamil was added, that every earlier row/review is unchanged, and that the
// actual grader accepts every Tamil key. Failures name a stage, never a key.
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
import {readingKeyRows,resolveKeysRoot} from '../tools/grading-keys-lib.mjs';
import {previousReadingBanks,readingReviewLanguages} from '../tools/legacy-reading-bank.mjs';
import {exactFill} from '../worker/grading/text.js';
const releases=[
 {revision:'ta-bap-20261203',prior:'wayne-20261130',previous:['wayne-20261130'],languages:['en','es','fr','ta'],slugs:['elecbaptworeadings','elecbapthreereadings','elecbapfourreadings','elecbapfivereadings'],page:i=>`CTSElecBap${i+2}Readings`},
 {revision:'ta-pc-20261203',prior:'sw-pc-20261201',previous:['sw-pc-20261201','wayne-20261130'],languages:['en','es','fr','sw','ta'],slugs:['elecpctworeadings','elecpcthreereadings','elecpcfourreadings','elecpcfivereadings'],page:i=>`CTSElecPC${i+2}Readings`},
];
const sha=b=>createHash('sha256').update(b).digest('hex'),built=process.argv.includes('--built');
// Remove every Tamil field: prompt.ta, answer.ta, accept.ta and tr.ta.
const withoutTamil=o=>Array.isArray(o)?o.map(withoutTamil):o&&typeof o==='object'?Object.fromEntries(Object.entries(o).filter(([k])=>k!=='ta').map(([k,v])=>[k,withoutTamil(v)])):o;
let stage='setup';
try{
 const keys=resolveKeysRoot('.'),rows=readingKeyRows({root:'.',keysRoot:keys,catalog:JSON.parse(fs.readFileSync('worker/catalog.json'))});
 let banks=0,questions=0,accepted=0,rejected=0,pinned=0,added=0,reviews=0,priorReviews=0;
 for(const r of releases){
  stage=r.revision+' manifest';
  const dir=path.join(keys,'reading-releases',r.revision),manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
  assert.ok(manifest.revision===r.revision&&manifest.legacySourceRevision==='wayne-20261130');
  assert.deepEqual(manifest.previousRevisions,r.previous);assert.deepEqual(readingReviewLanguages(keys,r.revision),r.languages);
  const snapshot=path.join(dir,'history',r.prior),snapManifest=JSON.parse(fs.readFileSync(path.join(snapshot,'manifest.json'))),raw=fs.readFileSync(path.join(snapshot,'row-hashes.json'));
  assert.ok(sha(raw)===snapManifest.files['row-hashes.json']);const pins=JSON.parse(raw);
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
   stage=`${slug} only Tamil added`;
   // Public: identical to the previous selected page except Tamil prompts and the revision pointers.
   const expectPub=withoutTamil(pub);expectPub.keyRevision=r.prior;expectPub.test.revision=r.prior;expectPub.source.file=`assessment-keys/reading-releases/${r.prior}/readings/${slug}.json`;
   assert.deepEqual(expectPub,prev.reading);
   // Private: identical to the previous bank except Tamil prompt/answer/accept/tr and keyRevision.
   const expectPriv=withoutTamil(priv);expectPriv.keyRevision=r.prior;
   assert.deepEqual(expectPriv,JSON.parse(fs.readFileSync(path.join(snapshot,'keys','readings',`${slug}.json`))));
   stage=`${slug} retained rows`;
   const prefixes=[`rd:${slug}/`,...r.previous.map(p=>`rd:${slug}@${p}/`)],fresh=`rd:${slug}@${r.revision}/`;
   for(const[qid,hash]of Object.entries(pins)){if(!prefixes.some(p=>qid.startsWith(p)))continue;const row=rows.get(qid);assert.ok(row?.immutable&&sha(row.data).slice(0,32)===hash);pinned++;}
   const mine=[...rows].filter(([qid])=>qid.startsWith(fresh));assert.ok(mine.length===41&&mine.every(([qid,row])=>row.immutable&&!Object.hasOwn(pins,qid)));added+=mine.length;
   assert.ok([...rows.keys()].filter(qid=>prefixes.some(p=>qid.startsWith(p))).length===41*prefixes.length);
   const meta=JSON.parse(rows.get(`${fresh}meta/0`).data);assert.ok(meta.keyRevision===r.revision&&meta.n===40&&meta.page===r.page(ci));
   for(const[i,q]of pub.test.questions.entries()){
    stage=`${slug} question ${i+1}`;
    const actual=JSON.parse(rows.get(`${fresh}fill/${i}`).data);
    assert.ok(typeof q.prompt.ta==='string'&&(q.prompt.ta.match(/____/g)||[]).length===1&&actual.prompt.ta===q.prompt.ta&&priv.test.questions[i].prompt.ta===q.prompt.ta);
    assert.ok(!('answer'in q)&&!('accept'in q)&&!('tr'in q));
    assert.ok(typeof actual.answer.ta==='string'&&actual.answer.ta.trim()&&priv.test.questions[i].tr?.ta);
    for(const a of [actual.answer.ta,...(actual.accept?.ta||[])]){assert.ok(exactFill(actual,a,'ta'));accepted++;}
    assert.ok(!exactFill(actual,'zzzz_unrelated_tamil_sentinel','ta'));rejected++;questions++;
   }
   if(built){
    stage=`${slug} built reviews`;
    for(const lang of r.languages){const file=`dist/assets/exam-review/${slug}@${r.revision}.${lang}.json`,d=JSON.parse(fs.readFileSync(file));assert.ok(d.slug===slug&&d.keyRevision===r.revision&&d.questions.length===40&&d.questions.every(q=>q.lang===lang||q.lang==='en'));if(later)assert.ok(fs.readFileSync(file).equals(later.reviews[lang].bytes));reviews++;}
    for(const old of olds)for(const[lang,review]of Object.entries(old.reviews)){assert.ok(fs.readFileSync(`dist/assets/exam-review/${slug}@${old.reading.keyRevision}.${lang}.json`).equals(review.bytes));priorReviews++;}
    const html=fs.readFileSync(`dist/ta/${r.page(ci)}Test.html`,'utf8'),m=html.match(/window\.CTS_TEXTBOOK_TEST\s*=\s*(\{[^<]*\})\s*;/);assert.ok(m);const data=JSON.parse(m[1]);
    assert.ok(data.scope===`rd:${slug}@${current}`&&data.revision===current&&data.questions.length===0);
   }
   banks++;
  }
 }
 assert.ok(banks===8&&questions===320);
 console.log(`PASS: Tamil pinned release: ${banks} banks on ta-bap-20261203/ta-pc-20261203, ${questions} Tamil prompts, ${accepted} accepted/${rejected} unrelated; only Tamil added; ${pinned} retained rows match pins; ${added} new rows${built?`; ${reviews} current reviews and ${priorReviews} byte-exact prior reviews`:''}.`);
}catch{console.error('FAIL: Tamil pinned release at '+stage);process.exitCode=1;}
