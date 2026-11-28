// Built-page interaction with synthetic honors data; no API or earned credit.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
import {parse} from 'node-html-parser';
const root = path.resolve(process.env.BUILT_SITE || 'dist');
const server = createServer((req,res) => {
  let file = path.resolve(root, '.' + new URL(req.url,'http://localhost').pathname);
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file,'index.html');
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  res.setHeader('content-type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream');
  res.end(fs.readFileSync(file));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch();
try {
  for (const lang of ['pt','en','es']) {
    const context=await browser.newContext({viewport:{width:390,height:844}});
    const page=await context.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/${lang==='en'?'':lang+'/'}CTSOTSReadings.html`);
    await page.waitForFunction(()=>typeof window.recordReading==='function');
    await page.evaluate(()=>window.recordReading());
    assert.match(await page.locator('#attMsg').innerText(),lang==='pt'?/Escolha exatamente três/:lang==='es'?/Elija exactamente tres/:/Choose exactly three/);
    for(let i=0;i<3;i++) await page.locator('input[data-pick]').nth(i).check();
    assert.equal(await page.locator('input[data-pick]:disabled').count(),2);
    if(lang==='pt') {
      assert.equal(await page.locator('#cnt-pt').innerText(),'3');
      assert.equal(await page.locator('.dg-block').count(),5);
      for (const toggle of await page.locator('article.entry details > summary').all()) await toggle.click();
      for (const digest of await page.locator('.dg-block').all()) {
        assert.match(await digest.innerText(),/Uma leitura/);
        assert.ok((await digest.innerText()).split(/\s+/).length > 1800);
        assert.doesNotMatch(await digest.innerText(),/A reading prepared/);
      }
      assert.match(await page.locator('#limitNote').innerText(),/Três selecionadas/);
      assert.doesNotMatch(await page.locator('.dg-block').first().innerText(),/The Story of the Old Testament/);
      await page.locator('#cts-show-source').check();
      assert.match(await page.locator('.dg-block').first().innerText(),/The Story of the Old Testament/);
      await page.locator('#cts-show-source').uncheck();
    }
    await page.locator('#stName').fill('Estudante de Teste Ação');
    await page.locator('#oath').check();
    await page.evaluate(()=>window.recordReading());
    assert.equal(await page.locator('#recName').innerText(),'Estudante de Teste Ação');
    assert.equal(await page.locator('#recList li').count(),3);
    const record=await page.evaluate(()=>JSON.parse(localStorage.getItem('cts_honors_v1:OTS')));
    assert.equal(record.course,'Old Testament Survey');
    assert.equal(record.works.length,3);
    assert.match(record.works[0],/^The Story of the Old Testament/);
    if(lang==='pt') {
      assert.match(await page.locator('#recList').innerText(),/A história do Antigo Testamento/);
      assert.match(await page.locator('#recDatePt').innerText(),/ de /);
      await page.screenshot({path:'/tmp/cts-portuguese-ots-room-phone.png',fullPage:false});
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await context.close();
  }
  const readers=fs.readdirSync('public').filter(file=>/^CTS_OTS_.*_digest\.html$/.test(file));
  for(const viewport of [{width:390,height:844},{width:1280,height:900}]) {
    const context=await browser.newContext({viewport});const page=await context.newPage();
    for(const file of [...readers,'CTSOTSMasters.html']) {
      await page.goto(`http://127.0.0.1:${server.address().port}/pt/${file}`);
      const sourceTitle=parse(fs.readFileSync('public/'+file,'utf8')).querySelector('h1').text;
      await page.locator('#cts-show-source').uncheck();
      assert.ok(!(await page.locator('h1').first().innerText()).includes(sourceTitle));
      await page.locator('#cts-show-source').check();
      assert.ok((await page.locator('h1').first().innerText()).includes(sourceTitle));
      await page.locator('#cts-show-source').uncheck();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),file+' overflow');
      if(file==='CTS_OTS_Story-of-the-OT_Part2_digest.html')await page.screenshot({path:'/tmp/cts-portuguese-ots-reader-'+viewport.width+'.png'});
    }
    await context.close();
  }
  console.log('PASS — PT/EN/ES phone honors/storage;10readers+masters phone/desktop English source toggles and no horizontal overflow.');
} finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
