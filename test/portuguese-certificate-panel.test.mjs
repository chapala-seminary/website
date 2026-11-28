// Actual certificate panel, synthetic local API only; sends no real email.
import assert from 'node:assert/strict';import fs from 'node:fs';
import {createServer} from 'node:http';import {chromium} from 'playwright';
const counts=new Map();
const server=createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname==='/assets/js/cts-certify.js'){res.setHeader('content-type','text/javascript');return res.end(fs.readFileSync('public/assets/js/cts-certify.js'));}
 if(u.pathname.startsWith('/api/')){
  let raw='';for await(const c of req)raw+=c;const b=raw?JSON.parse(raw):{};
  let status=200,data=u.pathname.startsWith('/api/student/')?{student:{name:'Synthetic certificate tester'}}:{};
  if(u.pathname==='/api/email/confirm'){const n=(counts.get(b.lang)||0)+1;counts.set(b.lang,n);status=[410,429,503][n-1]||500;if(n===4)return res.destroy();}
  res.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(data));return;
 }
 const lang=u.pathname.split('/')[1];res.setHeader('content-type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="${lang}"><body data-page-lang="${lang}" data-course="CTSOTS"><div id="diploma">Synthetic diploma</div><script>localStorage.setItem('cts_student',JSON.stringify({name:'Synthetic certificate tester'}));window.CTS_SYNC={code:()=> 'SYNTHETIC-CODE',available:()=>Promise.resolve(true),sync:()=>Promise.resolve()};</script><script src="/assets/js/cts-certify.js"></script></body></html>`);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
try{
 const expected={pt:['Este endereço de e-mail não parece válido.','Este código não está correto.'],en:['That does not look like an email address.','That code is not right.'],es:['Eso no parece un correo electrónico.','Ese código no es correcto.'],fr:['Cette adresse e-mail ne semble pas valide.','Ce code n’est pas correct.']};
 for(const lang of Object.keys(expected)){
  const context=await browser.newContext();const page=await context.newPage();await page.goto(`http://127.0.0.1:${server.address().port}/${lang}/CTSOTSCertificate.html`);await page.waitForSelector('#cts-cert-email');await page.locator('#cts-cert-email').fill('invalid');await page.locator('[data-act=send]').click();assert.equal(await page.locator('.cc-msg.err').innerText(),expected[lang][0]);
  await page.locator('#cts-cert-email').fill('synthetic@example.test');await page.locator('[data-act=send]').click();await page.waitForSelector('#cts-cert-code');await page.locator('#cts-cert-code').fill('1');await page.locator('[data-act=confirm]').click();assert.equal(await page.locator('.cc-msg.err').innerText(),expected[lang][1]);
  if(lang==='pt')for(const phrase of ['Este código expirou.','Aguarde um momento','O e-mail ainda não está configurado','Não foi possível contatar']){await page.locator('#cts-cert-code').fill('123456');await page.locator('[data-act=confirm]').click();await page.waitForFunction(p=>document.querySelector('.cc-msg.err')?.innerText.includes(p),phrase);}
  await context.close();
 }
 console.log('PASS — Portuguese certificate invalid email/code, expiry, throttle, unavailable mail and network messages; EN/ES/FR validation preserved; no real messages sent.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
