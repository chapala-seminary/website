import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';
import {previousReadingBanks,readingReviewLanguages} from '../tools/legacy-reading-bank.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
function fixture(){
 const keys=fs.mkdtempSync(path.join(os.tmpdir(),'cts-history-')),revision='second',prior='first',slug='fixturebank',root=path.join(keys,'reading-releases',revision),history=path.join(root,'history',prior);
 const write=(p,d)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(d));};
 const questions=[{prompt:{en:'Synthetic ____'},reading:1}],reading={slug,page:'FixtureReadings',keyRevision:prior,test:{revision:prior,questions}},bank={slug,keyRevision:prior,test:{questions:[{...questions[0],answer:{en:'CANARY_PRIVATE'}}]}};
 const files={};const put=(rel,d)=>{write(path.join(history,rel),d);files[rel]=sha(fs.readFileSync(path.join(history,rel)));};
 write(path.join(root,'manifest.json'),{revision,previousRevisions:[prior],reviewLanguages:['en','es','fr','sw']});
 put(`public/readings/${slug}.json`,reading);put(`keys/readings/${slug}.json`,bank);put('catalog.json',{textbooks:{[slug]:{kind:'reading',page:reading.page}}});
 for(const lang of ['en','es','fr'])put(`review/${slug}.${lang}.json`,{slug,keyRevision:prior,questions:[{lang,paragraphs:['Synthetic context'],href:'https://chapalaseminary.org/FixtureReadings.html#cts-review-abcdef'}]});
 const manifest={revision:prior,reviewLanguages:['en','es','fr'],files};const save=()=>write(path.join(history,'manifest.json'),manifest);save();
 return {keys,revision,prior,slug,history,manifest,put,save,write,load:()=>previousReadingBanks(keys,revision,slug),close:()=>fs.rmSync(keys,{recursive:true,force:true})};
}
test('second release loads only checked frozen previous prompts, keys and exact review bytes',()=>{const f=fixture();try{const [prior]=f.load();assert.equal(prior.reading.keyRevision,'first');assert.equal(prior.questions[0].answer.en,'CANARY_PRIVATE');for(const lang of ['en','es','fr'])assert.deepEqual(prior.reviews[lang].bytes,fs.readFileSync(path.join(f.history,`review/${f.slug}.${lang}.json`)));assert.deepEqual(readingReviewLanguages(f.keys,f.revision),['en','es','fr','sw']);}finally{f.close();}});
test('every required archived record fails closed when missing or corrupt, without leaking keys',()=>{for(const rel of ['catalog.json','public/readings/fixturebank.json','keys/readings/fixturebank.json','review/fixturebank.en.json','review/fixturebank.es.json','review/fixturebank.fr.json']){const f=fixture();try{const p=path.join(f.history,rel),raw=fs.readFileSync(p);fs.unlinkSync(p);assert.throws(f.load,/unavailable/);fs.writeFileSync(p,'CANARY_PRIVATE');assert.throws(f.load,e=>/checksum differs/.test(e.message)&&!e.message.includes('CANARY_PRIVATE'));fs.writeFileSync(p,raw);assert.equal(f.load().length,1);}finally{f.close();}}});
test('a correctly hashed but mismatched prior identity or prompt is rejected',()=>{for(const kind of ['revision','prompt','review']){const f=fixture();try{const rel=kind==='review'?'review/fixturebank.fr.json':'keys/readings/fixturebank.json',d=JSON.parse(fs.readFileSync(path.join(f.history,rel)));if(kind==='revision')d.keyRevision='other';if(kind==='prompt')d.test.questions[0].prompt.en='Different ____';if(kind==='review')d.questions[0].lang='sw';f.put(rel,d);f.save();assert.throws(f.load,/identity|questions differ/);}finally{f.close();}}});
test('a previous version keeps exactly its own release review languages, including Swahili; Tamil may be added to a later release',()=>{const f=fixture();try{
 f.write(path.join(f.keys,'reading-releases',f.prior,'manifest.json'),{revision:f.prior,reviewLanguages:['en','es','fr','sw']});
 assert.throws(f.load,/review languages differ/);
 f.put(`review/${f.slug}.sw.json`,{slug:f.slug,keyRevision:f.prior,questions:[{lang:'sw',paragraphs:['Synthetic context'],href:'https://chapalaseminary.org/sw/FixtureReadings.html#cts-review-abcdef'}]});
 f.manifest.reviewLanguages=['en','es','fr','sw'];f.save();
 const [prior]=f.load();assert.deepEqual(Object.keys(prior.reviews),['en','es','fr','sw']);
 f.manifest.reviewLanguages=['en','es','fr','sw','ta'];f.save();assert.throws(f.load,/review languages differ/);
 f.manifest.reviewLanguages=['en','es','fr','sw'];f.save();
 f.write(path.join(f.keys,'reading-releases',f.revision,'manifest.json'),{revision:f.revision,previousRevisions:[f.prior],reviewLanguages:['en','es','fr','sw','ta']});
 assert.deepEqual(readingReviewLanguages(f.keys,f.revision),['en','es','fr','sw','ta']);assert.equal(f.load().length,1);
 f.write(path.join(f.keys,'reading-releases',f.revision,'manifest.json'),{revision:f.revision,previousRevisions:[f.prior],reviewLanguages:['en','es','fr','xx']});
 assert.throws(()=>readingReviewLanguages(f.keys,f.revision),/Invalid reading review languages/);
}finally{f.close();}});
test('a previous review may keep a passage that was English text on the language page, as served; another language is still rejected',()=>{for(const [lang,ok] of [['en',true],['sw',false]]){const f=fixture();try{f.put(`review/${f.slug}.fr.json`,{slug:f.slug,keyRevision:f.prior,questions:[{lang,paragraphs:['Synthetic context'],href:'https://chapalaseminary.org/fr/FixtureReadings.html#cts-review-abcdef'}]});f.save();if(ok)assert.equal(f.load()[0].reviews.fr.data.questions[0].lang,'en');else assert.throws(f.load,/review identity differs/);}finally{f.close();}}});
test('Haitian Creole is a valid review language for a later release',()=>{const f=fixture();try{f.write(path.join(f.keys,'reading-releases',f.revision,'manifest.json'),{revision:f.revision,previousRevisions:[f.prior],reviewLanguages:['en','es','fr','ta','ht']});assert.deepEqual(readingReviewLanguages(f.keys,f.revision),['en','es','fr','ta','ht']);assert.equal(f.load().length,1);}finally{f.close();}});
