import fs from'node:fs';import path from'node:path';import assert from'node:assert/strict';import{test}from'node:test';import{parse}from'node-html-parser';
const dir=process.env.BUILT_SITE||'dist';
const page=n=>parse(fs.readFileSync(path.join(dir,'pt',n+'.html'),'utf8'));
test('All CE study routes retain Portuguese, source controls and honest draft notices without marked English fallback',()=>{
 const routes=[...Array.from({length:10},(_,i)=>'CTSCEUnit'+(i+1)),'CTSTextbookTeaching','CTSTextbookTeachingTest','CTSCEReadings','CTSCEReadingsTest','CTSCEMasters','CTSCEPaper','CTSCEFinal',...fs.readdirSync('public').filter(x=>/^CTS_CE_.*_digest\.html$/.test(x)).map(x=>x.slice(0,-5))];assert.equal(routes.length,27);
 for(const n of routes){const p=page(n);assert.equal(p.querySelector('html').getAttribute('lang'),'pt',n);assert.ok(p.querySelector('#cts-show-source'),n);assert.ok(p.querySelector('.cts-translation-pending[lang=pt]'),n);const fallback=p.querySelectorAll('.cts-reading[lang=en][data-cts-fallback]').filter(e=>e.text.trim());assert.equal(fallback.length,0,n+': '+fallback.map(e=>e.text.slice(0,110)).join(' | '));}
});
test('CE paper form retains Portuguese topics and the English original; scores and language policy stay separate',()=>{
 const p=page('CTSCEPaper'),data=JSON.parse(p.toString().match(/window\.CTS_PAPER\s*=\s*(\{[\s\S]*?\});/)[1]);assert.equal(data.topics.filter(x=>x.pt?.trim()&&x.en?.trim()).length,6);assert.equal(data.criteria.filter(x=>x.name.pt?.trim()&&x.look.pt?.trim()).length,5);assert.equal(data.criteria.reduce((n,x)=>n+x.points,0),100);
 const masters=page('CTSCEMasters');assert.match(masters.text,/português/);assert.match(masters.text,/1 de dezembro de 2026/);
});
test('CE honors display retains original handler IDs alongside Portuguese slots',()=>{
 const room=page('CTSCEReadings');for(const id of ['cnt-en','cnt-es','cnt-pt','recDateEn','recDateEs','recDatePt'])assert.equal(room.querySelectorAll('#'+id).length,1,'Original legacy hook retained once: '+id);
});
test('CE display changes leave other legacy reading-room handler hooks intact',()=>{
 for(const name of ['CTSNTReadings','CTSPMReadings','CTSOTSReadings']){const r=page(name);for(const id of ['cnt-en','recDateEn'])assert.equal(r.querySelectorAll('#'+id).length,1,name+': '+id);}
 assert.match(page('CTSCEReadings').querySelector('.cts-masthead').text,/A arte de ensinar — escolha quaisquer três/);
});
