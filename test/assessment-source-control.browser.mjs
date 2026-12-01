// Actual language client: translated assessment text can arrive after page load.
import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';import {chromium} from 'playwright';
const js=fs.readFileSync('public/cts-lang.js');const css=fs.readFileSync('public/assets/css/cts-languages.css');
const paper={slug:'synthetic-source-paper',formats:['study'],topics:[{id:'one',en:'First English topic.',es:'Primer tema en español.',pt:'Primeiro tema em português.'},{id:'two',en:'Second English topic.',es:'Segundo tema en español.',pt:'Segundo tema em português.'}],criteria:[],maxChars:10000,maxNotesChars:5000};
const server=http.createServer((req,res)=>{
 if(req.url.startsWith('/api/')){assert.equal(req.method,'GET','this regression never submits a paper');res.setHeader('content-type','application/json');return res.end(JSON.stringify({latest:null}));}
 if(['/cts-paper.js','/cts-grading.js'].includes(req.url)){res.setHeader('content-type','text/javascript');return res.end(fs.readFileSync('public/assets/js'+req.url));}
 if(req.url==='/es/paper.html'){res.setHeader('content-type','text/html; charset=utf-8');return res.end(`<!doctype html><html lang="es"><head><link rel="stylesheet" href="/style.css"></head><body data-page-lang="es" data-source-lang="en" data-language-page="paper.html"><input type="checkbox" id="cts-show-source" disabled><div id="tb-status"></div><div id="tb-result"></div><section id="tb-questions"></section><script>window.CTS_PAPER=${JSON.stringify(paper)};</script><script src="/cts-lang.js"></script><script src="/cts-grading.js"></script><script src="/cts-paper.js"></script></body></html>`);}

 if(req.url==='/cts-lang.js'){res.setHeader('content-type','text/javascript');return res.end(js);}
 if(req.url==='/style.css'){res.setHeader('content-type','text/css');return res.end(css);}
 const lang=req.url.startsWith('/fr/')?'fr':'pt';res.setHeader('content-type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="${lang}"><head><link rel="stylesheet" href="/style.css"></head><body data-page-lang="${lang}" data-source-lang="en" data-language-page="dynamic.html"><label><input type="checkbox" id="cts-show-source" disabled>English source</label><div id="chrome" data-cts-chrome></div><section id="tb-questions"></section><script src="/cts-lang.js"></script></body></html>`);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const browser=await chromium.launch();let checks=0;
try{for(const lang of ['pt','fr']){
 const context=await browser.newContext();await context.addInitScript(l=>{localStorage.setItem('cts_lang',l);localStorage.setItem('cts_fixture_progress','unchanged');},lang);const page=await context.newPage();
 const open=()=>page.goto(`http://127.0.0.1:${server.address().port}/${lang}/dynamic.html`);
 await open();await page.waitForLoadState('load');assert.equal(await page.locator('#cts-show-source').isDisabled(),true);checks++;
 await page.evaluate(l=>{document.querySelector('#chrome').innerHTML=window.CTSLanguage.bi({en:'English interface',pt:'Interface em português',fr:'Interface en français'});document.querySelector('#tb-questions').innerHTML=window.CTSLanguage.bi({en:'English-only fallback question'});},lang);
 await page.waitForTimeout(30);assert.equal(await page.locator('#cts-show-source').isDisabled(),true,'chrome and untranslated questions cannot enable the source control');checks++;
 const insert=()=>page.evaluate(()=>{document.querySelector('#tb-questions').innerHTML='<input id="answer" value="typed draft" data-qid="synthetic/fill/0">'+window.CTSLanguage.bi({en:'English source question',pt:'Pergunta em português',fr:'Question en français'});});
 await insert();await page.waitForFunction(()=>!document.querySelector('#cts-show-source').disabled);checks++;
 assert.equal(await page.locator('#tb-questions .cts-source:visible').count(),0);checks++;
 await page.locator('#cts-show-source').check();assert.equal(await page.locator('#tb-questions .cts-source:visible').count(),1);checks++;
 assert.equal(await page.locator('#tb-questions .cts-source').innerText(),'English source question');checks++;
 assert.equal(await page.locator('#answer').inputValue(),'typed draft');assert.equal(await page.locator('#answer').getAttribute('data-qid'),'synthetic/fill/0');checks+=2;
 await page.reload();await insert();await page.waitForFunction(()=>!document.querySelector('#cts-show-source').disabled);assert.equal(await page.locator('#cts-show-source').isChecked(),true);assert.equal(await page.locator('#tb-questions .cts-source:visible').count(),1);checks+=2;
 await page.locator('#cts-show-source').uncheck();assert.equal(await page.locator('#tb-questions .cts-source:visible').count(),0);assert.equal(await page.evaluate(()=>localStorage.getItem('cts_fixture_progress')),'unchanged');checks+=2;
 await context.close();
}
 const context=await browser.newContext();await context.addInitScript(()=>{localStorage.setItem('cts_lang','es');localStorage.setItem('cts_student_code','CTS-SOURCE-SYNTHETIC');localStorage.setItem('cts_student',JSON.stringify({name:'Synthetic learner',track:'mdiv'}));});const page=await context.newPage();
 await page.goto(`http://127.0.0.1:${server.address().port}/es/paper.html`);await page.waitForSelector('#pp-topic');await page.locator('#pp-topic').selectOption('one');
 assert.equal(await page.locator('#pp-topic option:checked').innerText(),paper.topics[0].es);checks++;
 assert.equal(await page.locator('#pp-topic-source').count(),1,'selected paper topic needs its actual English source');checks++;
 assert.equal(await page.locator('#pp-topic-source:visible').count(),0);checks++;
 await page.waitForFunction(()=>!document.querySelector('#cts-show-source').disabled);await page.locator('#cts-show-source').check();assert.equal(await page.locator('#pp-topic-source').innerText(),paper.topics[0].en);assert.equal(await page.locator('#pp-topic-source:visible').count(),1);checks+=2;
 await page.locator('#pp-body').fill('Typed synthetic draft');await page.locator('#pp-topic').selectOption('two');assert.equal(await page.locator('#pp-topic-source').innerText(),paper.topics[1].en);checks++;
 const saved=await page.evaluate(()=>localStorage.getItem('cts_paper_synthetic-source-paper_draft'));assert.ok(saved);checks++;
 await page.reload();await page.waitForSelector('#pp-topic');assert.equal(await page.locator('#pp-topic').inputValue(),'two');assert.equal(await page.locator('#pp-body').inputValue(),'Typed synthetic draft');assert.equal(await page.locator('#pp-topic-source:visible').innerText(),paper.topics[1].en);checks+=3;
 await page.locator('#cts-show-source').uncheck();assert.equal(await page.locator('#pp-topic-source:visible').count(),0);assert.equal(await page.evaluate(()=>localStorage.getItem('cts_paper_synthetic-source-paper_draft')),saved);checks+=2;
 await context.close();console.log('PASS — '+checks+' delayed assessment/paper source-control checks in PT/FR/ES; actual clients, synthetic content only.');}
finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
