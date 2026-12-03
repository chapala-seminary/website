// Check paired source coverage, stale-source rejection and private revision preservation.
// sw-pc-20261201 may be the selected revision or a version retained by a later
// release (ta-pc-20261203 adds Tamil); its prompts, rows and reviews stay exact.
// Diagnostics name stages only; answer text must never reach CI logs.
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';import {parse} from 'node-html-parser';
import {validateRoomTranslationSource} from '../tools/room-translation-source.mjs';
import {leaves,translatable,tagProblem} from '../tools/french-readings-lib.mjs';
import {readingKeyRows,resolveKeysRoot} from '../tools/grading-keys-lib.mjs';
import {previousReadingBanks} from '../tools/legacy-reading-bank.mjs';
const revision='sw-pc-20261201',prior='wayne-20261130',slugs=['elecpctworeadings','elecpcthreereadings','elecpcfourreadings','elecpcfivereadings'];
const sha=b=>createHash('sha256').update(b).digest('hex');let stage='setup';
try {
 const keys=resolveKeysRoot('.'),history=path.join(keys,'reading-releases',revision,'history',prior),manifest=JSON.parse(fs.readFileSync(path.join(history,'manifest.json')));
 const raw=fs.readFileSync(path.join(history,'row-hashes.json'));assert.ok(sha(raw)===manifest.files['row-hashes.json']);const pins=JSON.parse(raw),rows=readingKeyRows({root:'.',keysRoot:keys,catalog:JSON.parse(fs.readFileSync('worker/catalog.json'))});
 stage='immutable old PC rows';
 const retainedPrefixes=slugs.flatMap(slug=>[`rd:${slug}/`,`rd:${slug}@${prior}/`]),newPrefixes=slugs.map(slug=>`rd:${slug}@${revision}/`);
 const belongs=(qid,prefixes)=>prefixes.some(prefix=>qid.startsWith(prefix));
 // The full snapshot is release provenance. Other owners may legitimately
 // update unrelated, unversioned banks; freeze only this task's exact scopes.
 const retained=Object.entries(pins).filter(([qid])=>belongs(qid,retainedPrefixes));assert.ok(retained.length===328);
 for(const[qid,hash]of retained)assert.ok(rows.get(qid)?.immutable&&sha(rows.get(qid).data).slice(0,32)===hash);
 const added=[...rows].filter(([qid])=>belongs(qid,newPrefixes));assert.ok(added.length===164&&added.every(([qid,row])=>row.immutable&&!Object.hasOwn(pins,qid)));
 assert.ok([...rows.keys()].filter(qid=>belongs(qid,[...retainedPrefixes,...newPrefixes])).length===492);
 let leafCount=0,questions=0,numericChecks=0;
 for(const[ci,slug]of slugs.entries()){
  const page=`CTSElecPC${ci+2}Readings`,store=JSON.parse(fs.readFileSync(`src/data/interface/rooms/sw/${page}.json`)),pub=JSON.parse(fs.readFileSync(`src/content/readings/${slug}.json`));
  stage=page+' paired source';const source=parse(fs.readFileSync(`src/body/rooms/${page}.html`,'utf8')),articles=source.querySelectorAll('article.reading'),anchors=articles.map(a=>a.querySelector('.lang-en.dg-block'));
  assert.ok(store.translation.sourceLeafKeys?.length===5&&store.translation.sourceBlockKeys?.length===5&&store.translation.sourceCardKeys?.length===5);
  validateRoomTranslationSource(anchors,articles,store.translation,page);assert.ok(store.blocks.length===5&&store.cards.length===5&&store.translation.status==='machine');
  for(let i=0;i<5;i++){const en=leaves(anchors[i]).filter(translatable),sw=leaves(parse(store.blocks[i]).firstChild).filter(translatable);assert.ok(en.length===sw.length);leafCount+=en.length;for(let j=0;j<en.length;j++)assert.ok(tagProblem(en[j].innerHTML,sw[j].innerHTML)===null);assert.ok(store.blocks[i].includes('Swahili Union Version (SUV)'));}
  // Changing a running sentence OR a shelf title must stop the build.
  const first=leaves(anchors[0]).filter(translatable)[0],original=first.innerHTML;first.set_content(original+' changed');assert.throws(()=>validateRoomTranslationSource(anchors,articles,store.translation,page),/source changed/);first.set_content(original);
  const numeric=anchors.flatMap(a=>leaves(a)).find(l=>/^\s*\d{4}(?:–\d{4})?\s*$/.test(l.textContent));if(numeric){numericChecks++;const before=numeric.innerHTML;numeric.set_content('2099');assert.throws(()=>validateRoomTranslationSource(anchors,articles,store.translation,page),/source changed/);numeric.set_content(before);}
  const card=articles[0].querySelector('h3 .lang-en'),title=card.innerHTML;card.set_content(title+' changed');assert.throws(()=>validateRoomTranslationSource(anchors,articles,store.translation,page),/card source changed/);card.set_content(title);
  stage=slug+' current and historical identity';const current=pub.keyRevision;assert.ok(pub.test.revision===current);const later=current===revision?null:previousReadingBanks(keys,current,slug).find(p=>p.reading.keyRevision===revision);assert.ok(current===revision||later);const[old]=previousReadingBanks(keys,revision,slug);assert.ok(old.reading.test.questions.length===40);for(let i=0;i<40;i++){const q=pub.test.questions[i],before=old.reading.test.questions[i];questions++;assert.ok(q.reading===before.reading);for(const l of ['en','es','fr'])assert.ok(q.prompt[l]===before.prompt[l]);assert.ok(typeof q.prompt.sw==='string'&&(q.prompt.sw.match(/____/g)||[]).length===1);assert.ok(!('answer'in q)&&!('accept'in q)&&!('tr'in q));}
  if(process.argv.includes('--built')){
   stage=page+' built Swahili';const html=fs.readFileSync(`dist/sw/${page}.html`,'utf8');assert.ok(!html.includes('data-cts-release-english-fallback'));assert.ok(html.includes('data-cts-wayne-draft'));for(const card of store.cards)assert.ok(html.includes(card.title));
   for(const lang of ['en','es','fr','sw']){const file=`dist/assets/exam-review/${slug}@${revision}.${lang}.json`,r=JSON.parse(fs.readFileSync(file));assert.ok(r.keyRevision===revision&&r.questions.length===40&&r.questions.every(q=>q.lang===lang&&q.paragraphs.length));if(later)assert.ok(fs.readFileSync(file).equals(later.reviews[lang].bytes));}
   for(const lang of ['en','es','fr'])assert.ok(fs.readFileSync(`dist/assets/exam-review/${slug}@${prior}.${lang}.json`).equals(old.reviews[lang].bytes));
  }
 }
 assert.ok(leafCount===619&&questions===160&&numericChecks>0);console.log(`PASS: 20 complete source-paired Swahili readings (${leafCount} leaves), 160 prompts, ${retained.length} unchanged PC reading rows and 164 additions; stale prose/cards rejected${process.argv.includes('--built')?'; 16 current reviews and 12 byte-exact prior reviews':''}.`);
}catch {console.error('FAIL: Swahili Pentecostal release at '+stage);process.exitCode=1;}
