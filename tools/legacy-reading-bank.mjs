import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
import {READING_REVISION} from '../src/lib/reading-bank-scope.mjs';
export function legacyReadingBank(keysRoot, revision, slug){
 if(typeof keysRoot!=='string'||typeof revision!=='string'||typeof slug!=='string'||!READING_REVISION.test(revision)||!/^[a-z0-9]{2,60}$/.test(slug))throw Error('Missing or invalid legacy reading archive');
 const root=path.join(keysRoot,'reading-releases',revision,'legacy');
 let manifest;try{manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));}catch{throw Error('Legacy reading archive manifest is unavailable or malformed');}
 const read=rel=>{let raw;try{raw=fs.readFileSync(path.join(root,rel));}catch{throw Error(`${slug}: required legacy archive is unavailable`);}
  if(createHash('sha256').update(raw).digest('hex')!==manifest.files?.[rel])throw Error(`${slug}: legacy archive checksum differs`);
  try{return JSON.parse(raw);}catch{throw Error(`${slug}: legacy archive is malformed`);}};
 const reading=read(`public/readings/${slug}.json`),bank=read(`keys/readings/${slug}.json`),catalog=read('catalog.json');
 const questions=bank.test?.questions||bank.questions,t=catalog.textbooks?.[slug];
 if(reading.slug!==slug||bank.slug!==slug||reading.keyRevision||!t||!Array.isArray(questions)||questions.length!==reading.test?.questions?.length||!questions.every(q=>q.answer?.en))throw Error(`${slug}: legacy archive identity or bank does not match`);
 return {root,manifest,reading,questions,catalogRecord:t};
}
