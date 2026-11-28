import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
import {test} from 'node:test';import {parse} from 'node-html-parser';
const root=process.env.BUILT_SITE||'dist';
const declaredDrafts=JSON.parse(fs.readFileSync('src/data/interface/pt.json'))['@draftPages'];
const html=file=>fs.readFileSync(path.join(root,'pt',file),'utf8');
test('built OTS readers keep complete Portuguese prose and English source controls',()=>{
 const files=fs.readdirSync('public').filter(f=>/^CTS_OTS_.*_digest\.html$/.test(f));assert.equal(files.length,10);
 for(const file of [...files,'CTSOTSMasters.html']) {
  const page=parse(html(file));assert.equal(page.querySelector('html').getAttribute('lang'),'pt');assert.ok(page.querySelector('#cts-show-source'));assert.ok(page.querySelectorAll('.cts-source').length>0);
  assert.equal(page.querySelectorAll('.cts-reading[lang=en]').length,0,`${file}: untranslated reader fragment`);
  const ptWords=page.querySelectorAll('.cts-reading[lang=pt]').reduce((n,p)=>n+p.text.trim().split(/\s+/).length,0);
  const english=parse(fs.readFileSync('public/'+file,'utf8')).querySelector('.lang-en').text.trim().split(/\s+/).length;
  assert.ok(ptWords>english*0.8,`${file}: translated prose unexpectedly short`);
 }
 assert.ok(html('CTSOTSMasters.html').includes('https://courses.shepherdsglobal.org/portuguese/exploring-the-old-testament'));
});
test('built assessment schema retains six PT topics and14finalprompts; copied clients are current',()=>{
 const paper=JSON.parse(html('CTSOTSPaper.html').match(/window\.CTS_PAPER\s*=\s*(\{[\s\S]*?\});/)[1]);assert.equal(paper.topics.filter(t=>t.pt?.trim()).length,6);assert.equal(paper.criteria.filter(c=>c.name.pt?.trim()&&c.look.pt?.trim()).length,5);
 const final=JSON.parse(html('CTSOTSFinal.html').match(/window\.CTS_FINAL\s*=\s*(\{[\s\S]*?\});/)[1]);assert.equal([...final.fill,...final.sa].filter(q=>q.prompt.pt?.trim()).length,14);
 for(const file of ['cts-paper.js','cts-fill.js','cts-textbook.js'])assert.equal(fs.readFileSync(path.join(root,'assets/js',file),'utf8'),fs.readFileSync('public/assets/js/'+file,'utf8'),file+' stale build');
});

test('every declared Portuguese OTS draft displays an explicit reader-facing draft notice',()=>{
 assert.equal(declaredDrafts.length,17);
 for(const file of declaredDrafts)assert.ok(parse(html(file)).querySelectorAll('.cts-translation-pending[lang=pt]').some(n=>n.text.includes('tradução preliminar')),file+' missing draft notice');
});
