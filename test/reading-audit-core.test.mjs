import assert from'node:assert/strict';import fs from'node:fs';import os from'node:os';import path from'node:path';import{spawnSync}from'node:child_process';import{test}from'node:test';
const audit=(args)=>{const r=spawnSync(process.execPath,['tools/audit-elective-readings.mjs',...args,'--json'],{encoding:'utf8'});return{status:r.status,report:r.stdout?JSON.parse(r.stdout):null}};
test('explicit CE audit covers all five independent readings while default scope stays the 20 electives',()=>{
 const ce=audit(['--course','CTSCE','--strict']);assert.equal(ce.status,0);assert.equal(ce.report.courses.length,1);assert.equal(ce.report.courses[0].readings.length,5);assert.deepEqual(ce.report.courses[0].warnings,[]);
 const standard=audit([]);assert.equal(standard.status,0);assert.equal(standard.report.courses.length,20);assert.ok(standard.report.courses.every(c=>c.course.startsWith('CTSElec')));
});
test('explicit core audit still detects textbook source reuse and copied passages',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cts-ce-audit-'));try{
 for(const dir of ['src/content/textbooks','src/content/readings','src/body/rooms'])fs.mkdirSync(path.join(root,dir),{recursive:true});
 const text=Array.from({length:200},(_,i)=>`truth${i} lesson${i}`).join(' ');
 fs.writeFileSync(path.join(root,'src/content/textbooks/book.json'),JSON.stringify({course:'CTSCE',title:{en:'Reference Volume'},body:{en:'<p>'+text+'</p>'}}));
 fs.writeFileSync(path.join(root,'src/content/readings/reading.json'),JSON.stringify({course:'CTSCE',page:'CTSCEReadings'}));
 const block='<div class="lang-en block dg-block"><h1>Copied reading</h1><p class="dg-src">Reference Volume</p><p>'+text+'</p></div><div class="lang-es block">otra lectura</div>';
 fs.writeFileSync(path.join(root,'src/body/rooms/CTSCEReadings.html'),block.repeat(5));
 const bad=audit(['--root',root,'--course','CTSCE','--strict']);assert.equal(bad.status,2);assert.ok(bad.report.courses[0].warnings.includes('READING_1_SAME_SOURCE_AS_TEXTBOOK'));assert.ok(bad.report.courses[0].warnings.includes('READING_1_DUPLICATES_TEXTBOOK'));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
