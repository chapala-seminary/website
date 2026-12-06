import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
import {READING_REVISION} from '../src/lib/reading-bank-scope.mjs';
function releaseManifest(keysRoot,revision){
 if(typeof keysRoot!=='string'||typeof revision!=='string'||!READING_REVISION.test(revision))throw Error('Invalid reading history revision');
 const file=path.join(keysRoot,'reading-releases',revision,'manifest.json');
 if(!fs.existsSync(file))return {};
 let manifest;try{manifest=JSON.parse(fs.readFileSync(file,'utf8'));}catch{throw Error('Reading release manifest is malformed');}
 if(manifest.revision!==revision)throw Error('Reading release manifest identity differs');
 return manifest;
}
export function legacyReadingBank(keysRoot, revision, slug){
 if(typeof keysRoot!=='string'||typeof revision!=='string'||typeof slug!=='string'||!READING_REVISION.test(revision)||!/^[a-z0-9]{2,60}$/.test(slug))throw Error('Missing or invalid legacy reading archive');
 const config=releaseManifest(keysRoot,revision),source=config.legacySourceRevision??revision;
 if(typeof source!=='string'||!READING_REVISION.test(source))throw Error('Invalid legacy source revision');
 const root=path.join(keysRoot,'reading-releases',source,'legacy');
 let manifest;try{manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));}catch{throw Error('Legacy reading archive manifest is unavailable or malformed');}
 const read=rel=>{let raw;try{raw=fs.readFileSync(path.join(root,rel));}catch{throw Error(`${slug}: required legacy archive is unavailable`);}
  if(createHash('sha256').update(raw).digest('hex')!==manifest.files?.[rel])throw Error(`${slug}: legacy archive checksum differs`);
  try{return JSON.parse(raw);}catch{throw Error(`${slug}: legacy archive is malformed`);}};
 const reading=read(`public/readings/${slug}.json`),bank=read(`keys/readings/${slug}.json`),catalog=read('catalog.json');
 const questions=bank.test?.questions||bank.questions,t=catalog.textbooks?.[slug];
 if(reading.slug!==slug||bank.slug!==slug||reading.keyRevision||!t||!Array.isArray(questions)||questions.length!==reading.test?.questions?.length||!questions.every(q=>q.answer?.en))throw Error(`${slug}: legacy archive identity or bank does not match`);
 return {root,manifest,reading,questions,catalogRecord:t};
}

// Frozen previous versions are compiled too: saved clients and queued work
// must work on a fresh database, not only where old rows happen to survive.
export function previousReadingBanks(keysRoot,revision,slug){
 if(typeof slug!=='string'||!/^[a-z0-9]{2,60}$/.test(slug))throw Error('Invalid reading history slug');
 const config=releaseManifest(keysRoot,revision),previous=config.previousRevisions??[];
 if(!Array.isArray(previous)||new Set(previous).size!==previous.length||previous.some(r=>typeof r!=='string'||!READING_REVISION.test(r)||r===revision))throw Error('Invalid previous reading revisions');
 return previous.map(prior=>{
  const root=path.join(keysRoot,'reading-releases',revision,'history',prior);
  let manifest;try{manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));}catch{throw Error(`${slug}: previous reading manifest is unavailable or malformed`);}
  // A frozen version keeps exactly the review languages its own release
  // declared: English/Spanish/French for wayne-20261130, plus Swahili for
  // sw-pc-20261201. A later language never rewrites an older sitting's review.
  if(manifest.revision!==prior||!validReviewLanguages(manifest.reviewLanguages)||JSON.stringify(manifest.reviewLanguages)!==JSON.stringify(readingReviewLanguages(keysRoot,prior)))throw Error(`${slug}: previous reading identity or review languages differ`);
  const raw=rel=>{let bytes;try{bytes=fs.readFileSync(path.join(root,rel));}catch{throw Error(`${slug}: previous reading archive is unavailable`);}
   if(createHash('sha256').update(bytes).digest('hex')!==manifest.files?.[rel])throw Error(`${slug}: previous reading archive checksum differs`);return bytes;};
  const read=rel=>{try{return JSON.parse(raw(rel));}catch(error){if(/checksum|unavailable/.test(error.message))throw error;throw Error(`${slug}: previous reading archive is malformed`);}};
  const reading=read(`public/readings/${slug}.json`),bank=read(`keys/readings/${slug}.json`),catalog=read('catalog.json'),questions=bank.test?.questions,t=catalog.textbooks?.[slug];
  if(reading.slug!==slug||bank.slug!==slug||reading.keyRevision!==prior||bank.keyRevision!==prior||reading.test?.revision!==prior||!t||t.kind!=='reading'||t.page!==reading.page||!Array.isArray(questions)||questions.length!==reading.test.questions?.length||!questions.every((q,i)=>q.answer?.en&&JSON.stringify(q.prompt)===JSON.stringify(reading.test.questions[i].prompt)&&q.reading===reading.test.questions[i].reading))throw Error(`${slug}: previous reading identity, metadata or questions differ`);
  // A passage may still be English text on the language page (3 of the 160
  // Tamil Baptist passages were); that is what was served, so it is kept.
  const reviews=Object.fromEntries(manifest.reviewLanguages.map(lang=>{
   const bytes=raw(`review/${slug}.${lang}.json`);let data;try{data=JSON.parse(bytes);}catch{throw Error(`${slug}: previous review archive is malformed`);}
   if(data.slug!==slug||data.keyRevision!==prior||!Array.isArray(data.questions)||data.questions.length!==questions.length||data.questions.some(q=>(q.lang!==lang&&q.lang!=='en')||!Array.isArray(q.paragraphs)||!q.paragraphs.length||typeof q.href!=='string'))throw Error(`${slug}: previous review identity differs`);
   return [lang,{bytes,data}];
  }));
  return {root,manifest,reading,questions,catalogRecord:t,reviews};
 });
}

const REVIEW_LANGUAGES=['en','es','fr','sw','ta','ht','pt'];
const validReviewLanguages=languages=>Array.isArray(languages)&&new Set(languages).size===languages.length&&['en','es','fr'].every(l=>languages.includes(l))&&languages.every(l=>REVIEW_LANGUAGES.includes(l));
export function readingReviewLanguages(keysRoot,revision){
 const languages=releaseManifest(keysRoot,revision).reviewLanguages??['en','es','fr'];
 if(!validReviewLanguages(languages))throw Error('Invalid reading review languages');
 return languages;
}
