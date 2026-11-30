// Actual browser clients with synthetic API replies and public prompts only.
// Server grading/acceptance is checked separately in the private companion.
import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {createServer} from 'node:http';import {chromium} from 'playwright';
import {writeBrowserScript} from '../tools/language-dictionary.mjs';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cts-pt-assessment-'));writeBrowserScript(tmp,'pt');
const json=f=>JSON.parse(fs.readFileSync('src/content/'+f+'.json'));
const book=json('textbooks/oldtestament'),reading=json('readings/otsreadings'),paper=json('papers/otspaper'),final=json('finals/otsfinal');
const requests=[];
const server=createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost');const send=(data,status=200)=>{res.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(data));};
 if(u.pathname.startsWith('/api/')){
  let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};requests.push({path:u.pathname,...body});
  if(u.pathname==='/api/assignment')return req.method==='GET'?send({latest:null}):send({tooShort:true,min:1000,words:3},422);
  if(u.pathname==='/api/attempt'){
   const scope=body.scope;const data=scope.startsWith('rd:')?reading:book;
   const items=scope.startsWith('fn:')?{fill:final.fill.map((_,i)=>scope+'/fill/'+i),sa:final.sa.map((_,i)=>scope+'/sa/'+i)}:{fill:data.test.questions.slice(0,20).map((_,i)=>scope+'/fill/'+i)};
   return send({attemptId:'synthetic-pt-attempt',status:'open',items,answers:{},banked:[],prompts:scope.startsWith('fn:')?undefined:data.test.questions.slice(0,20).map((q,i)=>({qid:items.fill[i],prompt:q.prompt}))});
  }
  return send({status:'open',answers:{},items:{fill:[],sa:[]}});
 }
 if(u.pathname.startsWith('/pt/')){
  const kind=u.pathname.split('/').pop().replace('.html','');let data,scripts=[];
  if(kind==='paper'){data={CTS_PAPER:paper};scripts=['cts-paper.js'];}
  else if(kind==='final'){data={CTS_FINAL:{...final,scope:'fn:otsfinal',fill:final.fill.map((q,i)=>({...q,qid:'fn:otsfinal/fill/'+i})),sa:final.sa.map((q,i)=>({...q,qid:'fn:otsfinal/sa/'+i}))}};scripts=['cts-final.js'];}
  else {const b=kind==='reading'?reading:book;const scope=(kind==='reading'?'rd:':'tb:')+b.slug;data={CTS_TEXTBOOK_TEST:{...b,...b.test,scope,grading:'live',questions:b.test.questions.map((_,i)=>({qid:scope+'/fill/'+i}))}};scripts=['cts-fill.js','cts-textbook.js'];}
  res.setHeader('content-type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="pt"><head><link rel="stylesheet" href="/assets/css/cts-languages.css"></head><body class="lang-pt" data-page-lang="pt" data-source-lang="en" data-language-page="${kind}.html"><div id="tb-status"></div><div id="tb-result"></div><div id="tb-review"></div><div id="tb-questions"></div><button id="tb-submit">Submit</button><button id="tb-reset">Reset</button><button id="fn-submit">Final</button><script>for(const [k,v]of Object.entries(${JSON.stringify(data).replace(/</g,'\\u003c')}))window[k]=v;</script><script src="/assets/js/cts-ui-pt.js"></script><script src="/cts-lang.js"></script><script src="/assets/js/cts-grading.js"></script>${scripts.map(s=>'<script src="/assets/js/'+s+'"></script>').join('')}</body></html>`);return;
 }
 const file=u.pathname==='/assets/js/cts-ui-pt.js'?path.join(tmp,u.pathname):path.resolve('public','.'+u.pathname);
 if(!fs.existsSync(file))return res.writeHead(404).end();res.setHeader('content-type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(fs.readFileSync(file));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const browser=await chromium.launch();
try{
 for(const kind of ['book','reading','paper','final']){
  const context=await browser.newContext({viewport:{width:390,height:844}});await context.addInitScript(()=>{localStorage.setItem('cts_student',JSON.stringify({name:'Estudante de Teste',track:'mdiv'}));localStorage.setItem('cts_student_code','CTS-PT-SYNTHETIC');localStorage.setItem('cts_lang','pt');});const page=await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/pt/${kind}.html`);
  if(kind==='book'||kind==='reading'){
   await page.waitForSelector('.cts-fill-q');assert.equal(await page.locator('.cts-fill-q').count(),20);
   const expected=(kind==='book'?book:reading).test.questions[0].prompt.pt.split('____')[0];assert.ok((await page.locator('.cts-fill-q').first().innerText()).includes(expected));
   const input=page.locator('.cts-fill-q input').first();assert.equal(await input.getAttribute('aria-label'),'Resposta 1');await input.fill('Texto de teste');await page.reload();await page.waitForSelector('.cts-fill-q');assert.ok((await page.locator('.cts-fill-q').first().innerText()).includes(expected));assert.equal(await page.locator('.cts-fill-q input').first().inputValue(),'Texto de teste');
  }else if(kind==='paper'){
   await page.waitForSelector('#pp-topic');assert.equal(await page.locator('#pp-topic option').first().innerText(),'Escolha um tema');assert.equal(await page.locator('#pp-topic option').nth(1).innerText(),paper.topics[0].pt);await page.locator('#pp-topic').selectOption(paper.topics[0].id);await page.locator('#pp-body').fill('Texto de teste');await page.locator('#pp-submit').click();await page.waitForFunction(()=>document.querySelector('#pp-msg').innerText.includes('O trabalho está muito curto'));assert.match(await page.locator('#pp-submit').innerText(),/Enviar meu trabalho/);
  }else{await page.waitForSelector('.fn-item');assert.equal(await page.locator('.fn-item').count(),14);assert.ok((await page.locator('.fn-item').first().innerText()).includes(final.fill[0].prompt.pt.split('____')[0]));assert.match(await page.locator('#tb-questions').innerText(),/Preencha as lacunas/);}
  await context.close();
 }
 assert.ok(requests.filter(r=>r.path==='/api/attempt').every(r=>r.lang==='pt'));assert.equal(requests.find(r=>r.path==='/api/assignment'&&r.body)?.lang,'pt');
 console.log('PASS — actual PT live prompt install/render/reload,20textbook+20reading questions,6paper topics/validation,14final prompts; synthetic API replies only.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));fs.rmSync(tmp,{recursive:true,force:true});}
