// Tamil Bible wording in seven pinned reading rooms (Baptist C2-4, Pentecostal
// C2-5). Their Tamil digests now quote the Tamil Union Version; the corrections
// were held back on 3 Dec 2026 because frozen reviews link to digest anchors.
// Published as new revisions that change no question, key or language:
// ta2-bap-20261207 (retains pt-bap-20261206, ht-bap-20261203, ta-bap-20261203,
// wayne-20261130), ta2-pc-20261207 for Pentecostal C3-5 (retains
// pt-pc-20261206, ht-pc-20261203, ta-pc-20261203, sw-pc-20261201,
// wayne-20261130) and ta2-pc2-20261207 for Pentecostal C2 (retains
// pt-pc2-20261206, ta-pc-20261203, sw-pc-20261201, wayne-20261130). Baptist C5
// had no digest correction and stays on pt-bap-20261206. Proves that the banks
// and grading rows are the previous ones re-pinned, that only Tamil teaching
// reviews changed (and only to the corrected paragraph), that every frozen
// review is byte-exact and its anchor still resolves. Failures name a stage,
// never a key.
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
import {readingKeyRows,resolveKeysRoot} from '../tools/grading-keys-lib.mjs';
import {previousReadingBanks,readingReviewLanguages} from '../tools/legacy-reading-bank.mjs';
import {withoutAddedDisplayText} from './lib/pinned-display-text.mjs';
const releases=[
 {revision:'ta2-bap-20261207',previous:['pt-bap-20261206','ht-bap-20261203','ta-bap-20261203','wayne-20261130'],languages:['en','es','fr','ta','ht','pt'],slugs:['elecbaptworeadings','elecbapthreereadings','elecbapfourreadings'],page:i=>`CTSElecBap${i+2}Readings`,changed:{elecbaptworeadings:5,elecbapthreereadings:0,elecbapfourreadings:6}},
 {revision:'ta2-pc-20261207',previous:['pt-pc-20261206','ht-pc-20261203','ta-pc-20261203','sw-pc-20261201','wayne-20261130'],languages:['en','es','fr','sw','ta','ht','pt'],slugs:['elecpcthreereadings','elecpcfourreadings','elecpcfivereadings'],page:i=>`CTSElecPC${i+3}Readings`,changed:{elecpcthreereadings:0,elecpcfourreadings:2,elecpcfivereadings:1}},
 {revision:'ta2-pc2-20261207',previous:['pt-pc2-20261206','ta-pc-20261203','sw-pc-20261201','wayne-20261130'],languages:['en','es','fr','sw','ta','pt'],slugs:['elecpctworeadings'],page:()=>'CTSElecPC2Readings',changed:{elecpctworeadings:3}},
];
// 21 Dec 2026: the Baptist rooms' introductions, until then English inside the
// Tamil and Creole pages, were translated. These four reviews quoted an English
// introduction; they now quote a passage in the student's language. The old
// anchor is an alias of the translated introduction, so frozen reviews resolve.
const translated=new Set(['elecbaptworeadings/ta/29','elecbaptworeadings/ta/30','elecbaptworeadings/ht/13','elecbapthreereadings/ta/31']);
const sha=b=>createHash('sha256').update(b).digest('hex'),built=process.argv.includes('--built');
const allAliases=JSON.parse(fs.readFileSync('src/data/exam-review-anchor-aliases.json','utf8'));
// Creole and French room pages may be listed too (paragraphs corrected or restored 22 Dec 2026), and textbook
// pages (printing errors corrected 23 Dec 2026), and the Language Appreciation rooms, whose laboratory text was
// English in sw/ta/ht/pt until 23 Dec 2026, and the Doctrinal Preaching room (one sentence reworded 23 Dec 2026,
// English and Spanish), and World Religions units 1 and 8 (plain slips in the English corrected 24 Dec 2026);
// and the Tamil Reformed 1-2 and Wesleyan 4 rooms (native reader's terms applied 29 Dec 2026), whose banks
// are not in these releases; this test proves the Tamil denominational rooms.
const elsewhere=file=>/^(ht|fr)\//.test(file)||/^ta\/CTSElec(Ref[12]|Wes4)Readings\.html$/.test(file)||/^(sw|ta|pt)\/CTSLAReadings\.html$/.test(file)||/^(es\/)?CTSDPReadings\.html$/.test(file)||/^(es\/)?CTSWRUnit[18]\.html$/.test(file)||/^([a-z]{2}\/)?CTSTextbook\w+\.html$/.test(file);
const aliases=Object.fromEntries(Object.entries(allAliases).filter(([file])=>!elsewhere(file)));
let stage='setup';
try{
 const keys=resolveKeysRoot('.'),rows=readingKeyRows({root:'.',keysRoot:keys,catalog:JSON.parse(fs.readFileSync('worker/catalog.json'))});
 let banks=0,pinned=0,added=0,reviews=0,priorReviews=0,tamilMoved=0,anchors=0;
 stage='Baptist C5 unchanged';
 const bap5=JSON.parse(fs.readFileSync('src/content/readings/elecbapfivereadings.json')).keyRevision;
 assert.ok(bap5==='pt-bap-20261206'||previousReadingBanks(keys,bap5,'elecbapfivereadings').some(p=>p.reading.keyRevision==='pt-bap-20261206'));
 stage='anchor aliases';
 for(const[file,map]of Object.entries(allAliases)){if(!elsewhere(file))continue;assert.match(file,/^([a-z]{2}\/)?CTS\w+\.html$/);for(const pair of Object.entries(map))for(const id of pair)assert.match(id,/^cts-review-[a-f0-9]{16}$/);}
 // The Doctrinal Preaching room: exactly the one reworded sentence, in English and in Spanish, and no other link.
 assert.deepEqual(Object.fromEntries(Object.entries(allAliases).filter(([file])=>/^(es\/)?CTSDPReadings\.html$/.test(file))),{'CTSDPReadings.html':{'cts-review-3a2f7d3ca5358e22':'cts-review-c012ce5fe07b00f3'},'es/CTSDPReadings.html':{'cts-review-e69cc637eadc970c':'cts-review-f8bb8290ab8eeb8e'}});
 // Only Tamil room pages, old and new fingerprints only.
 for(const[file,map]of Object.entries(aliases)){assert.match(file,/^ta\/CTSElec(Bap[2-4]|PC[2-5])Readings\.html$/);for(const[a,b]of Object.entries(map)){assert.match(a,/^cts-review-[a-f0-9]{16}$/);assert.match(b,/^cts-review-[a-f0-9]{16}$/);assert.notEqual(a,b);}}
 const usedAliases=new Set(),usedTranslated=new Set();
 for(const r of releases){
  const prior=r.previous[0];
  stage=r.revision+' manifest';
  const dir=path.join(keys,'reading-releases',r.revision),manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
  assert.ok(manifest.revision===r.revision&&manifest.legacySourceRevision==='wayne-20261130');
  assert.deepEqual(manifest.previousRevisions,r.previous);
  // Same review languages as the previous revision: no language added.
  assert.deepEqual(readingReviewLanguages(keys,r.revision),r.languages);assert.deepEqual(readingReviewLanguages(keys,prior),r.languages);
  const snapshot=path.join(dir,'history',prior),snapManifest=JSON.parse(fs.readFileSync(path.join(snapshot,'manifest.json'))),raw=fs.readFileSync(path.join(snapshot,'row-hashes.json'));
  assert.ok(sha(raw)===snapManifest.files['row-hashes.json']);const pins=JSON.parse(raw);
  for(const older of r.previous.slice(1)){stage=`${r.revision} ${older} copy`;const a=path.join(dir,'history',older),b=path.join(keys,'reading-releases',prior,'history',older);for(const rel of Object.keys(JSON.parse(fs.readFileSync(path.join(b,'manifest.json'))).files).concat('manifest.json'))assert.ok(fs.readFileSync(path.join(a,rel)).equals(fs.readFileSync(path.join(b,rel))));}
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
   stage=`${slug} bank re-pinned unchanged`;
   // Public and private banks are the previous ones with only the revision pointers changed.
   // (A title or room name added in a further language is display text, not part of the bank.)
   const expectPub=withoutAddedDisplayText(pub,prev.reading);expectPub.keyRevision=prior;expectPub.test.revision=prior;expectPub.source.file=`assessment-keys/reading-releases/${prior}/readings/${slug}.json`;
   assert.deepEqual(expectPub,prev.reading);
   const expectPriv={...priv,keyRevision:prior};
   assert.deepEqual(expectPriv,JSON.parse(fs.readFileSync(path.join(snapshot,'keys','readings',`${slug}.json`))));
   assert.deepEqual(expectPriv,JSON.parse(fs.readFileSync(path.join(keys,'reading-releases',prior,'readings',`${slug}.json`))));
   stage=`${slug} retained rows`;
   const prefixes=[`rd:${slug}/`,...r.previous.map(p=>`rd:${slug}@${p}/`)],fresh=`rd:${slug}@${r.revision}/`;
   for(const[qid,hash]of Object.entries(pins)){if(!prefixes.some(p=>qid.startsWith(p)))continue;const row=rows.get(qid);assert.ok(row?.immutable&&sha(row.data).slice(0,32)===hash);pinned++;}
   const mine=[...rows].filter(([qid])=>qid.startsWith(fresh));assert.ok(mine.length===41&&mine.every(([qid,row])=>row.immutable&&!Object.hasOwn(pins,qid)));added+=mine.length;
   assert.ok([...rows.keys()].filter(qid=>prefixes.some(p=>qid.startsWith(p))).length===41*prefixes.length);
   const meta=JSON.parse(rows.get(`${fresh}meta/0`).data),priorMeta=JSON.parse(rows.get(`rd:${slug}@${prior}/meta/0`).data);
   assert.ok(meta.keyRevision===r.revision&&meta.page===r.page(ci));assert.deepEqual({...meta,keyRevision:prior},priorMeta);
   // Every question row is the previous row, byte for byte.
   for(let i=0;i<40;i++){stage=`${slug} question ${i+1}`;assert.ok(rows.get(`${fresh}fill/${i}`).data===rows.get(`rd:${slug}@${prior}/fill/${i}`).data);}
   if(built){
    stage=`${slug} built reviews`;
    const roomFile=`ta/${r.page(ci)}.html`,room=fs.readFileSync(`dist/${roomFile}`,'utf8');
    let moved=0;
    for(const lang of r.languages){
     const file=`dist/assets/exam-review/${slug}@${r.revision}.${lang}.json`,bytes=fs.readFileSync(file),d=JSON.parse(bytes);
     assert.ok(d.slug===slug&&d.keyRevision===r.revision&&d.questions.length===40);
     if(later)assert.ok(bytes.equals(later.reviews[lang].bytes));
     const before=prev.reviews[lang].data;
     // A translated introduction: English before, the page's own language now, on the same page.
     for(const[i,q]of d.questions.entries()){
      const name=`${slug}/${lang}/${i+1}`;if(!translated.has(name))continue;
      stage=`${name} translated introduction`;
      const b=before.questions[i],[oldPath,oldId]=b.href.split('#'),[newPath,newId]=q.href.split('#');
      const file=`${lang}/${r.page(ci)}.html`,page=fs.readFileSync(`dist/${file}`,'utf8');
      assert.ok(b.lang==='en'&&q.lang===lang&&q.kind===b.kind&&q.paragraphs.length===b.paragraphs.length);
      assert.ok(oldPath===`/${file}`&&newPath===oldPath&&allAliases[file]?.[oldId]);
      assert.ok(page.includes(`id="${oldId}"`)&&page.includes(`id="${newId}"`));
      if(aliases[file])usedAliases.add(file+'#'+oldId);usedTranslated.add(name);d.questions[i]=b;
     }
     stage=`${slug} built reviews`;
     if(lang!=='ta'){
      // Other languages: unchanged, except a paragraph the alias list names as corrected (Creole) or
      // restored from English (French). Only the shown passage may differ, never the question or room.
      const otherRoom=`${lang}/${r.page(ci)}.html`,named=allAliases[otherRoom]||{};
      assert.deepEqual({...d,keyRevision:prior,questions:0},{...before,questions:0});
      for(const[i,q]of d.questions.entries()){
       stage=`${slug} ${lang} review ${i+1}`;
       const b=before.questions[i];
       if(JSON.stringify(q)===JSON.stringify(b))continue;
       const[oldPath,oldId]=b.href.split('#'),[newPath,newId]=q.href.split('#');
       assert.ok((lang==='ht'||lang==='fr')&&oldPath===`/${otherRoom}`&&newPath===oldPath&&Object.keys(named).length>0);
       assert.ok(newId===oldId||named[oldId]===newId);
       assert.deepEqual({...q,href:b.href,paragraphs:b.paragraphs,heading:b.heading,lang:b.lang},b);
       assert.ok(q.paragraphs.length===b.paragraphs.length&&(q.lang===b.lang||q.lang===lang));
      }
      reviews++;continue;}
     // Tamil: a question's teaching passage changes only to the corrected paragraph named by an alias
     // (its heading may be a corrected quotation too; its shown excerpt may be the same when a long
     // paragraph is focused away from the corrected verse).
     for(const[i,q]of d.questions.entries()){
      stage=`${slug} Tamil review ${i+1}`;
      const b=before.questions[i];
      if(JSON.stringify(q)===JSON.stringify(b))continue;
      const[oldPath,oldId]=b.href.split('#'),[newPath,newId]=q.href.split('#');
      assert.ok(oldPath===`/${roomFile}`&&newPath===oldPath&&aliases[roomFile]?.[oldId]===newId);
      assert.deepEqual({...q,href:b.href,paragraphs:b.paragraphs,heading:b.heading},b);
      assert.ok(q.paragraphs.length===b.paragraphs.length);
      assert.ok(room.includes(`id="${newId}"`));usedAliases.add(roomFile+'#'+oldId);moved++;
     }
     reviews++;
    }
    stage=`${slug} Tamil review count`;assert.equal(moved,r.changed[slug]);tamilMoved+=moved;
    stage=`${slug} frozen reviews`;
    for(const old of olds)for(const[lang,review]of Object.entries(old.reviews)){
     assert.ok(fs.readFileSync(`dist/assets/exam-review/${slug}@${old.reading.keyRevision}.${lang}.json`).equals(review.bytes));priorReviews++;
     for(const q of review.data.questions){const[p,id]=q.href.split('#');assert.ok(fs.readFileSync(`dist${p}`,'utf8').includes(`id="${id}"`));anchors++;}
    }
    const html=fs.readFileSync(`dist/ta/${r.page(ci)}Test.html`,'utf8'),m=html.match(/window\.CTS_TEXTBOOK_TEST\s*=\s*(\{[^<]*\})\s*;/);assert.ok(m);const data=JSON.parse(m[1]);
    assert.ok(data.scope===`rd:${slug}@${current}`&&data.revision===current&&data.questions.length===0);
   }
   banks++;
  }
 }
 stage='totals';
 assert.ok(banks===7&&added===287);
 if(built){stage='every translated introduction used';assert.equal(usedTranslated.size,translated.size);stage='every alias used';assert.equal(usedAliases.size,Object.values(aliases).reduce((n,m)=>n+Object.keys(m).length,0));}
 console.log(`PASS: Tamil Bible pinned release: ${banks} banks on ta2-bap-20261207/ta2-pc-20261207/ta2-pc2-20261207; banks, keys and question rows unchanged; ${pinned} retained rows match pins; ${added} new rows${built?`; ${reviews} current reviews (only ${tamilMoved} Tamil passages moved to the corrected paragraph, ${usedTranslated.size} translated introductions), ${priorReviews} byte-exact prior reviews, ${anchors} frozen anchors resolve`:''}.`);
}catch{console.error('FAIL: Tamil Bible pinned release at '+stage);process.exitCode=1;}
