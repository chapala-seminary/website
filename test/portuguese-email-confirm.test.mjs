// Actual confirmation client, local synthetic replies; no real mail or sign-in.
import assert from 'node:assert/strict';import fs from 'node:fs';
import {createServer} from 'node:http';import {chromium} from 'playwright';
const steps=new Map();
const server=createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname==='/client.js'){res.setHeader('content-type','text/javascript');return res.end(fs.readFileSync('public/assets/js/cts-email-confirm.js'));}
 if(u.pathname.startsWith('/api/')){
  let raw='';for await(const c of req)raw+=c;const b=raw?JSON.parse(raw):{};let status=200,data={email:'synthetic@example.test'};
  if(u.pathname==='/api/email/start'){const n=steps.get('start')||0;steps.set('start',n+1);if(n===0)status=429;}
  if(u.pathname==='/api/email/confirm'){const n=steps.get('confirm')||0;steps.set('confirm',n+1);status=[410,400,503,200][n]||200;}
  res.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(data));return;
 }
 const lang=u.searchParams.get('lang')||'pt';const held=u.searchParams.has('held');res.setHeader('content-type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="${lang}"><body data-page-lang="${lang}"><div id="email-student-code"><input id="email-student"></div><input id="email-address" type="email"><button id="email-send">Send</button><section id="email-code-step" hidden><input id="email-code"><button id="email-code-confirm">Confirm code</button></section><section id="email-link" hidden><button id="email-link-confirm">Confirm link</button></section><section id="email-request"></section><p id="email-note"></p><script>window.restored=0;window.CTS_SYNC={code:()=>${held?"'SYNTHETIC-CODE'":"null"},restore:()=>{window.restored++}};</script><script src="/client.js"></script></body></html>`);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
try{
 const origin=`http://127.0.0.1:${server.address().port}`;const context=await browser.newContext();const page=await context.newPage();await page.goto(origin+'/?lang=pt');
 await page.locator('#email-send').click();assert.match(await page.locator('#email-note').innerText(),/^Digite primeiro/);await page.locator('#email-student').fill('SYNTHETIC-CODE');await page.locator('#email-address').fill('synthetic@example.test');await page.locator('#email-send').click();await page.waitForFunction(()=>document.querySelector('#email-note').innerText.startsWith('Aguarde antes'));
 await page.locator('#email-send').click();await page.waitForSelector('#email-code-step:not([hidden])');assert.match(await page.locator('#email-note').innerText(),/^Enviado/);await page.locator('#email-code').fill('1');await page.locator('#email-code-confirm').click();assert.match(await page.locator('#email-note').innerText(),/^Digite o código/);
 for(const prefix of ['Esta confirmação expirou','Verifique o endereço','A confirmação não está disponível','E-mail confirmado:']){await page.locator('#email-code').fill('123456');await page.locator('#email-code-confirm').click();await page.waitForFunction(p=>document.querySelector('#email-note').innerText.startsWith(p),prefix);}
 assert.equal(await page.evaluate(()=>window.restored),0,'Typed code never signs in a new record');
 const link=await context.newPage();await link.goto(origin+'/?lang=pt&held=1#token=SYNTHETIC-TOKEN');assert.equal(new URL(link.url()).hash,'');await link.locator('#email-link-confirm').click();await link.waitForFunction(()=>document.querySelector('#email-note').innerText.startsWith('E-mail confirmado:'));assert.equal(await link.evaluate(()=>window.restored),0,'Link confirmation never restores/signs in');
 for(const [lang,prefix]of [['en','Enter your student code first.'],['es','Escriba primero su código'],['fr','Saisissez d’abord votre code']]){const p=await context.newPage();await p.goto(origin+'/?lang='+lang);await p.locator('#email-send').click();assert.ok((await p.locator('#email-note').innerText()).startsWith(prefix));await p.close();}
 await context.close();console.log('PASS — PT confirmation enrollment,throttle,sent,code,expiry,validation,unavailable,success/token privacy; EN/ES/FR preserved; no real mail or recipient sign-in.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
