import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {parse} from 'node-html-parser';

const book=JSON.parse(fs.readFileSync('src/content/textbooks/doctrines.json'));
const root=process.env.BUILT_SITE||'dist';
const page=parse(fs.readFileSync(path.join(root,'pt',book.page+'.html'),'utf8'));
const portugueseText=node=>node.querySelectorAll('.cts-reading[lang=pt]').map(p=>p.structuredText).join(' ').replace(/\s+/g,' ').trim();

test('Systematic Theology textbook draft covers every source paragraph with fresh provenance',()=>{
 for(const field of ['title','subtitle','credits','body']) {
  assert.ok(book[field].pt?.trim());
  assert.deepEqual(book.tr[field].pt,{status:'machine',from:createHash('sha1').update(book[field].en).digest('hex').slice(0,12)});
 }
 const source=parse(book.body.en),translated=parse(book.body.pt);
 for(const tag of ['p','h2','em'])assert.equal(translated.querySelectorAll(tag).length,source.querySelectorAll(tag).length,tag);
 assert.deepEqual(translated.querySelectorAll('h2').map(n=>n.id),['pt-1','pt-2','pt-3','pt-4','pt-5']);
});

test('Systematic Theology textbook masthead uses Portuguese source metadata, not an English fallback',()=>{
 assert.ok(portugueseText(page.querySelector('h1')).includes(book.title.pt));
 assert.ok(portugueseText(page.querySelector('.cts-masthead h2')).includes(book.subtitle.pt));
 assert.ok(portugueseText(page.querySelector('.credits')).includes(book.credits.pt));
});

test('Systematic Theology textbook retains its draft notice, complete article and English source control',()=>{
 assert.equal(page.querySelector('html').getAttribute('lang'),'pt');
 assert.ok(page.querySelector('#cts-show-source'));
 assert.ok(page.querySelectorAll('.cts-source').length>0);
 assert.ok(page.querySelectorAll('.cts-translation-pending[lang=pt]').some(n=>n.text.includes('tradução preliminar')));
 assert.equal(page.querySelectorAll('h2[id^=pt-]').length,5);
 assert.equal(page.querySelectorAll('.cts-reading[lang=en]').length,0);
});

test('Systematic Theology paper retains Portuguese topics through the content schema and remains a draft',()=>{
 const paper=parse(fs.readFileSync(path.join(root,'pt','CTSSTPaper.html'),'utf8'));
 const data=JSON.parse(paper.toString().match(/window\.CTS_PAPER\s*=\s*(\{[\s\S]*?\});/)[1]);
 assert.equal(data.topics.filter(t=>t.pt?.trim()).length,6);
 assert.equal(data.criteria.filter(c=>c.name.pt?.trim()&&c.look.pt?.trim()).length,5);
 assert.ok(paper.querySelectorAll('.cts-translation-pending[lang=pt]').some(n=>n.text.includes('tradução preliminar')));
});

test('Systematic Theology Part I standalone readers include translated notes, reflection, source credits and notices',()=>{
 const names=['Doctrine-of-God','Person-Work-of-Christ','Sin-and-Salvation','Holy-Spirit','Last-Things'];
 const inline=JSON.parse(fs.readFileSync('src/data/interface/rooms/pt/CTSSTReadings.json'));
 const norm=n=>n.structuredText.replace(/\s+/g,' ').trim();
 for(let i=0;i<names.length;i++){
  const filename=`CTS_ST_${names[i]}_digest.html`;
  const packet=JSON.parse(fs.readFileSync(`src/data/interface/rooms/pt/${filename.replace('.html','.json')}`));
  const en=parse(fs.readFileSync('public/'+filename,'utf8')).querySelector('.lang-en');
  assert.equal(packet.tr[0].from,createHash('sha1').update(en.toString()).digest('hex').slice(0,12));
  const draft=parse(packet.blocks[0]);const room=parse(inline.blocks[i]);
  const built=parse(fs.readFileSync(path.join(root,'pt',filename),'utf8'));
  for(const cls of ['note','reflect'])assert.equal(norm(draft.querySelector('.'+cls)),norm(room.querySelector('.dg-'+cls)));
  const quotes=draft.querySelectorAll('blockquote'),originalQuotes=room.querySelectorAll('blockquote');
  assert.equal(quotes.length,originalQuotes.length);
  for(let j=0;j<quotes.length;j++)assert.equal(norm(quotes[j]),norm(originalQuotes[j]));
  assert.equal(draft.querySelectorAll('p').length,en.querySelectorAll('p').length);
  assert.match(draft.querySelector('.src').text,/(?:[Ee]laborado|[Aa]daptado|[Cc]ompilado) por IA sob a supervisão/);
  assert.ok(built.querySelector('#cts-show-source'));
  assert.ok(built.querySelector('.cts-translation-pending[lang=pt]'));
  assert.ok(built.querySelector('title').text.includes('— CTS'));
 }
});

test('Systematic Theology Part II draft packets preserve complete structure and Scripture references',()=>{
 const names=['Doctrine-of-God','Person-Work-of-Christ','Sin-and-Salvation','Holy-Spirit','Last-Things'];
 const refs=node=>[...node.text.matchAll(/\b\d+[.:]\d+(?:[–—-]\d+(?:[.:]\d+)?)?/g)].map(m=>m[0].replace(/[—-]/g,'–').replaceAll('.',':')).sort();
 for(const name of names){
  const file=`CTS_ST_${name}_Part2_digest.html`;
  const packet=JSON.parse(fs.readFileSync(`src/data/interface/rooms/pt/${file.replace('.html','.json')}`));
  const original=fs.readFileSync(packet.source.file,'utf8');const en=parse(original).querySelector('.lang-en'),pt=parse(packet.blocks[0]);
  assert.equal(packet.source.sha256,createHash('sha256').update(original).digest('hex'));
  assert.equal(packet.tr[0].from,createHash('sha1').update(en.toString()).digest('hex').slice(0,12));
  for(const tag of ['h1','h2','p','li','em','b'])assert.equal(pt.querySelectorAll(tag).length,en.querySelectorAll(tag).length,file+': '+tag);
  assert.deepEqual(refs(pt),refs(en),file+': Scripture references');
  const built=parse(fs.readFileSync(path.join(root,'pt',file),'utf8'));
  assert.ok(built.querySelector('.cts-translation-pending[lang=pt]'));
  assert.ok(built.querySelector('#cts-show-source'));
  assert.ok(built.querySelector('title').text.includes('Parte II — CTS'));
 }
});

test('Systematic Theology masters guidance preserves links, scoring and current submission-language policy',()=>{
 const packet=JSON.parse(fs.readFileSync('src/data/interface/rooms/pt/CTSSTMasters.json'));
 const original=fs.readFileSync(packet.source.file,'utf8');const en=parse(original).querySelector('.lang-en'),pt=parse(packet.blocks[0]);
 assert.equal(packet.source.sha256,createHash('sha256').update(original).digest('hex'));
 assert.equal(packet.tr[0].from,createHash('sha1').update(en.toString()).digest('hex').slice(0,12));
 for(const tag of ['h1','h2','p','li','th','td'])assert.equal(pt.querySelectorAll(tag).length,en.querySelectorAll(tag).length,'masters '+tag);
 const links=n=>n.querySelectorAll('a').map(a=>a.getAttribute('href')).sort();assert.deepEqual(links(pt),links(en));
 assert.deepEqual(pt.querySelectorAll('tr').slice(1).map(n=>n.querySelectorAll('td')[1].text),['30','20','15','25','10']);
 assert.ok(pt.querySelector('.note').text.includes('80 de 100'));
 assert.ok(pt.text.includes('inglês, espanhol, francês ou suaíli'));
 assert.equal(pt.querySelector('[data-track-note="m"] b').text,'Seu navegador indica uma modalidade de mestrado.');
 assert.equal(pt.querySelector('[data-track-note="o"] b').text,'Seu navegador não indica uma modalidade de mestrado.');
 for(const note of pt.querySelectorAll('[data-track-note]'))assert.ok(note.text.includes('registro estudantil do Seminário'));
 assert.equal(packet.status,'machine');
 const built=parse(fs.readFileSync(path.join(root,'pt',packet.page),'utf8'));
 assert.ok(built.querySelector('.cts-translation-pending[lang=pt]'));
 assert.ok(built.querySelector('#cts-show-source'));
 assert.equal(built.querySelector('[data-track-note="m"] .cts-reading[lang=pt] b').text,pt.querySelector('[data-track-note="m"] b').text);
 assert.equal(built.querySelector('[data-track-note="o"] .cts-reading[lang=pt] b').text,pt.querySelector('[data-track-note="o"] b').text);
});

test('Systematic Theology final draft renders all fourteen public Portuguese prompts and keeps private data absent',()=>{
 const original=JSON.parse(fs.readFileSync('src/content/finals/stfinal.json'));
 const file=fs.readFileSync(path.join(root,'pt','CTSSTFinal.html'),'utf8');
 const schema=JSON.parse(file.match(/window\.CTS_FINAL\s*=\s*(\{[\s\S]*?\});/)[1]);
 const qs=[...schema.fill,...schema.sa],source=[...original.fill,...original.sa];
 assert.equal(qs.length,14);
 for(let i=0;i<qs.length;i++){
  assert.equal(qs[i].prompt.pt,source[i].prompt.pt);
  assert.ok(!['answer','accept','model','rubric','tr'].some(k=>Object.hasOwn(qs[i],k)));
 }
 for(const filename of ['CTSSTFinal.html','CTSSTReadingsTest.html','CTSTextbookFundamentalDoctrinesTest.html']){
  const page=parse(fs.readFileSync(path.join(root,'pt',filename),'utf8'));
  assert.ok(page.querySelector('.cts-translation-pending[lang=pt]'),filename);
  assert.ok(page.querySelector('#cts-show-source'),filename);
 }
});

test('Systematic Theology room has Portuguese card copy and retains the live honors date hook',()=>{
 const room=parse(fs.readFileSync(path.join(root,'pt','CTSSTReadings.html'),'utf8'));
 assert.equal(room.querySelectorAll('article.entry .byline .cts-reading[lang=pt]').length,5);
 const packet=JSON.parse(fs.readFileSync('src/data/interface/rooms/pt/CTSSTReadings.json'));
 const source=parse(fs.readFileSync(packet.source.file,'utf8'));
 const original=source.querySelectorAll('article.entry .byline');
 const built=room.querySelectorAll('article.entry .byline');
 for(let i=0;i<5;i++){
  const en=original[i].querySelector('.lang-en')||original[i];
  assert.equal(packet.bylines[i].en,en.innerHTML);
  assert.equal(built[i].querySelector('.cts-reading[lang=pt]').structuredText,packet.bylines[i].pt);
  assert.equal(built[i].querySelector('.cts-source[lang=en]').structuredText,en.structuredText);
 }
 assert.deepEqual(packet.bylines.map(x=>!!x.marked),[false,false,false,false,false]);
 const shelves=room.querySelectorAll('.cts-shelf-byline');
 assert.equal(shelves.length,14);
 for(let i=0;i<14;i++){
  assert.equal(shelves[i].querySelector('.cts-reading[lang=pt]').structuredText,packet.shelfBylines[i].pt);
  assert.equal(shelves[i].querySelector('.cts-source[lang=en]').innerHTML,packet.shelfBylines[i].en);
 }
 assert.equal(room.querySelectorAll('#recDateEn').length,1);
 assert.ok(room.querySelector('#recDateEn').closest('.cts-source[lang=en]'));
 assert.equal(room.querySelectorAll('#recDatePt').length,1);
 assert.ok(room.querySelector('#recDatePt').closest('.cts-reading[lang=pt]'));
 assert.equal(room.querySelectorAll('main .cts-reading[lang=en][data-cts-fallback]').filter(n=>n.structuredText.trim()).length,0);
 assert.ok(room.querySelector('.cts-translation-pending[lang=pt]'));
});

// Canonical ST has empty instructor placeholders; only nonempty text can be untranslated.
test('All thirty Systematic Theology study routes have Portuguese fallback markers resolved',()=>{
 const routes=[...Array.from({length:13},(_,i)=>`CTSSTUnit${i+1}.html`),'CTSTextbookFundamentalDoctrines.html','CTSTextbookFundamentalDoctrinesTest.html','CTSSTReadings.html','CTSSTReadingsTest.html','CTSSTMasters.html','CTSSTPaper.html','CTSSTFinal.html',...fs.readdirSync('public').filter(f=>/^CTS_ST_.*\.html$/.test(f))];
 assert.equal(routes.length,30);
 for(const route of routes){const d=parse(fs.readFileSync(path.join(root,'pt',route),'utf8'));assert.equal(d.querySelectorAll('.cts-reading[lang=en][data-cts-fallback]').filter(n=>n.structuredText.trim()).length,0,route);}
});

test('Systematic Theology room masthead translates the text inside the shared choose-three pattern',()=>{
 const room=parse(fs.readFileSync(path.join(root,'pt','CTSSTReadings.html'),'utf8'));
 const translated=portugueseText(room);
 assert.ok(translated.includes('Obras da grande tradição — escolha quaisquer três'));
 assert.ok(!translated.includes('Works from the great tradition'));
});

test('Systematic Theology paper draft notice leaves submission-language approval to Wayne',()=>{
 const paper=parse(fs.readFileSync(path.join(root,'pt','CTSSTPaper.html'),'utf8'));
 const notices=paper.querySelectorAll('.cts-translation-pending[lang=pt]').map(n=>n.text).join(' ');
 assert.ok(notices.includes('Uma tradução preliminar foi publicada para revisão'));
 assert.ok(!notices.includes('Suas respostas são aceitas'));
 assert.ok(!notices.includes('Este texto ainda não foi traduzido'));
 assert.ok(!notices.includes('é exibido em inglês'));
 assert.ok(paper.querySelector('#cts-show-source'));
 for(const file of ['CTSSTReadingsTest.html','CTSTextbookFundamentalDoctrinesTest.html','CTSSTFinal.html']){
  const page=parse(fs.readFileSync(path.join(root,'pt',file),'utf8'));
  assert.ok(page.querySelectorAll('.cts-translation-pending[lang=pt]').some(n=>n.text.includes('Suas respostas são aceitas')),file+' retains its assessment notice');
 }
});
