// Brazilian Portuguese for the eight pinned Baptist and Pentecostal C2-5 reading
// banks, published as new revisions, one per previous selected revision:
// pt-bap-20261206 (retains ht-bap-20261203, ta-bap-20261203, wayne-20261130),
// pt-pc-20261206 for Pentecostal C3-5 (retains ht-pc-20261203, ta-pc-20261203,
// sw-pc-20261201, wayne-20261130) and pt-pc2-20261206 for Pentecostal C2, which
// was still on ta-pc-20261203 (retains it, sw-pc-20261201 and wayne-20261130).
// A Portuguese revision may since be retained by a later release; its frozen
// copy there is what is checked. Proves that only Portuguese was added, that
// every earlier row/review is unchanged, and that the actual grader accepts
// every Portuguese key. Failures name a stage, never a key.
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
import {readingKeyRows,resolveKeysRoot} from '../tools/grading-keys-lib.mjs';
import {previousReadingBanks,readingReviewLanguages} from '../tools/legacy-reading-bank.mjs';
import {withoutAddedDisplayText} from './lib/pinned-display-text.mjs';
import {exactFill} from '../worker/grading/text.js';
const releases=[
 {revision:'pt-bap-20261206',prior:'ht-bap-20261203',previous:['ht-bap-20261203','ta-bap-20261203','wayne-20261130'],languages:['en','es','fr','ta','ht','pt'],slugs:['elecbaptworeadings','elecbapthreereadings','elecbapfourreadings','elecbapfivereadings'],page:i=>`CTSElecBap${i+2}Readings`},
 {revision:'pt-pc-20261206',prior:'ht-pc-20261203',previous:['ht-pc-20261203','ta-pc-20261203','sw-pc-20261201','wayne-20261130'],languages:['en','es','fr','sw','ta','ht','pt'],slugs:['elecpcthreereadings','elecpcfourreadings','elecpcfivereadings'],page:i=>`CTSElecPC${i+3}Readings`},
 {revision:'pt-pc2-20261206',prior:'ta-pc-20261203',previous:['ta-pc-20261203','sw-pc-20261201','wayne-20261130'],languages:['en','es','fr','sw','ta','pt'],slugs:['elecpctworeadings'],page:()=>'CTSElecPC2Readings'},
];
const sha=b=>createHash('sha256').update(b).digest('hex'),built=process.argv.includes('--built');
// Remove every Portuguese field: prompt.pt, answer.pt, accept.pt and tr.pt.
const withoutPortuguese=o=>Array.isArray(o)?o.map(withoutPortuguese):o&&typeof o==='object'?Object.fromEntries(Object.entries(o).filter(([k])=>k!=='pt').map(([k,v])=>[k,withoutPortuguese(v)])):o;
let stage='setup';
try{
 const keys=resolveKeysRoot('.'),rows=readingKeyRows({root:'.',keysRoot:keys,catalog:JSON.parse(fs.readFileSync('worker/catalog.json'))});
 let banks=0,questions=0,accepted=0,rejected=0,pinned=0,added=0,reviews=0,priorReviews=0;
 for(const r of releases){
  stage=r.revision+' manifest';
  const dir=path.join(keys,'reading-releases',r.revision),manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
  assert.ok(manifest.revision===r.revision&&manifest.legacySourceRevision==='wayne-20261130');
  assert.deepEqual(manifest.previousRevisions,r.previous);assert.deepEqual(readingReviewLanguages(keys,r.revision),r.languages);
  // A frozen version keeps the review languages its own release declared.
  assert.deepEqual(readingReviewLanguages(keys,r.prior),r.languages.filter(l=>l!=='pt'));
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
   stage=`${slug} only Portuguese added`;
   // Public: identical to the previous selected page except Portuguese prompts and the revision pointers.
   // (A title or room name added in a further language is display text, not part of the bank.)
   const expectPub=withoutAddedDisplayText(withoutPortuguese(pub),prev.reading);expectPub.keyRevision=r.prior;expectPub.test.revision=r.prior;expectPub.source.file=`assessment-keys/reading-releases/${r.prior}/readings/${slug}.json`;
   assert.deepEqual(expectPub,prev.reading);
   // Private: identical to the previous bank except Portuguese prompt/answer/accept/tr and keyRevision.
   const expectPriv=withoutPortuguese(priv);expectPriv.keyRevision=r.prior;
   assert.deepEqual(expectPriv,JSON.parse(fs.readFileSync(path.join(snapshot,'keys','readings',`${slug}.json`))));
   assert.deepEqual(expectPriv,JSON.parse(fs.readFileSync(path.join(keys,'reading-releases',r.prior,'readings',`${slug}.json`))));
   stage=`${slug} retained rows`;
   const prefixes=[`rd:${slug}/`,...r.previous.map(p=>`rd:${slug}@${p}/`)],fresh=`rd:${slug}@${r.revision}/`;
   for(const[qid,hash]of Object.entries(pins)){if(!prefixes.some(p=>qid.startsWith(p)))continue;const row=rows.get(qid);assert.ok(row?.immutable&&sha(row.data).slice(0,32)===hash);pinned++;}
   const mine=[...rows].filter(([qid])=>qid.startsWith(fresh));assert.ok(mine.length===41&&mine.every(([qid,row])=>row.immutable&&!Object.hasOwn(pins,qid)));added+=mine.length;
   assert.ok([...rows.keys()].filter(qid=>prefixes.some(p=>qid.startsWith(p))).length===41*prefixes.length);
   const meta=JSON.parse(rows.get(`${fresh}meta/0`).data);assert.ok(meta.keyRevision===r.revision&&meta.n===40&&meta.page===r.page(ci));
   const priorMeta=JSON.parse(rows.get(`rd:${slug}@${r.prior}/meta/0`).data);
   for(const k of ['draw','pass','perReading','perChapter','n','code','kind','page'])assert.deepEqual(meta[k],priorMeta[k]);
   for(const[i,q]of pub.test.questions.entries()){
    stage=`${slug} question ${i+1}`;
    const actual=JSON.parse(rows.get(`${fresh}fill/${i}`).data);
    assert.ok(typeof q.prompt.pt==='string'&&(q.prompt.pt.match(/____/g)||[]).length===1&&!/_{5}/.test(q.prompt.pt)&&actual.prompt.pt===q.prompt.pt&&priv.test.questions[i].prompt.pt===q.prompt.pt);
    assert.ok(!('answer'in q)&&!('accept'in q)&&!('tr'in q));
    assert.ok(typeof actual.answer.pt==='string'&&actual.answer.pt.trim()&&priv.test.questions[i].tr?.pt?.status==='machine');
    for(const a of [actual.answer.pt,...(actual.accept?.pt||[])]){assert.ok(exactFill(actual,a,'pt'));accepted++;}
    assert.ok(!exactFill(actual,'zzzz_unrelated_portuguese_sentinel','pt'));rejected++;questions++;
   }
   if(built){
    stage=`${slug} built reviews`;
    for(const lang of r.languages){const file=`dist/assets/exam-review/${slug}@${r.revision}.${lang}.json`,d=JSON.parse(fs.readFileSync(file));assert.ok(d.slug===slug&&d.keyRevision===r.revision&&d.questions.length===40&&d.questions.every(q=>q.lang===lang||q.lang==='en'));if(later)assert.ok(fs.readFileSync(file).equals(later.reviews[lang].bytes));reviews++;}
    for(const old of olds)for(const[lang,review]of Object.entries(old.reviews)){assert.ok(fs.readFileSync(`dist/assets/exam-review/${slug}@${old.reading.keyRevision}.${lang}.json`).equals(review.bytes));priorReviews++;}
    const html=fs.readFileSync(`dist/pt/${r.page(ci)}Test.html`,'utf8'),m=html.match(/window\.CTS_TEXTBOOK_TEST\s*=\s*(\{[^<]*\})\s*;/);assert.ok(m);const data=JSON.parse(m[1]);
    assert.ok(data.scope===`rd:${slug}@${current}`&&data.revision===current&&data.questions.length===0);
   }
   banks++;
  }
 }
 assert.ok(banks===8&&questions===320&&added===328);
 console.log(`PASS: Portuguese pinned release: ${banks} banks on pt-bap-20261206/pt-pc-20261206/pt-pc2-20261206, ${questions} Portuguese prompts, ${accepted} accepted/${rejected} unrelated; only Portuguese added; ${pinned} retained rows match pins; ${added} new rows${built?`; ${reviews} current reviews and ${priorReviews} byte-exact prior reviews`:''}.`);
}catch{console.error('FAIL: Portuguese pinned release at '+stage);process.exitCode=1;}
