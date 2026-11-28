import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {parse} from 'node-html-parser';
const packet = JSON.parse(fs.readFileSync('src/data/interface/rooms/pt/CTSOTSReadings.json'));
const source = parse(fs.readFileSync(packet.source.file, 'utf8'));
const english = source.querySelectorAll(packet.after);

test('five complete Portuguese digest drafts retain English block structure and source stamps', () => {
  assert.equal(packet.status, 'machine');
  assert.equal(packet.blocks.length, english.length);
  assert.equal(packet.blocks.length, 5);
  for (let i = 0; i < english.length; i++) {
    const pt = parse(packet.blocks[i]);
    assert.equal(packet.tr[i].status, 'machine');
    assert.equal(packet.tr[i].from, createHash('sha1').update(english[i].toString()).digest('hex').slice(0, 12));
    for (const tag of ['h1', 'h2', 'p', 'li', 'blockquote', 'em', 'b']) assert.equal(pt.querySelectorAll(tag).length, english[i].querySelectorAll(tag).length, `reading ${i + 1}: ${tag}`);
    assert.ok(pt.querySelectorAll('p,h1,h2,li').every(n => n.text.trim()));
  }
});

test('all existing room/card English fragments have a nonblank PT display pair', () => {
  const store = JSON.parse(fs.readFileSync('src/data/interface/static/pt/CTSOTSReadings.json'));
  const pairs = new Map(store.pairs);
  const plain = s => parse(s).text.replace(/\s+/g, ' ').trim();
  for (const node of source.querySelectorAll('.lang-en').filter(n => !n.closest('.dg-block'))) assert.ok(pairs.get(plain(node.innerHTML))?.trim(), plain(node.innerHTML));
  const bylines=source.querySelectorAll('article.entry .byline');
  assert.equal(packet.bylines.length,5);assert.equal(bylines.length,5);
  for(let i=0;i<5;i++){
    assert.equal(packet.bylines[i].en,bylines[i].innerHTML);
    assert.equal(packet.bylines[i].pt,'Um panorama da CTS · fundamentado em '+packet.bylines[i].en.replace('A CTS survey · anchored in ',''));
  }
});

test('all ten standalone readers and masters guidance have fresh complete draft packets', () => {
  const files=fs.readdirSync('src/data/interface/rooms/pt').filter(f=>f==='CTSOTSMasters.json'||/^CTS_OTS_.*_digest\.json$/.test(f));
  assert.equal(files.length,11);
  for(const file of files) {
    const packet=JSON.parse(fs.readFileSync('src/data/interface/rooms/pt/'+file));
    const english=parse(fs.readFileSync(packet.source.file,'utf8')).querySelectorAll(packet.after);
    assert.equal(packet.status,'machine');assert.equal(english.length,packet.blocks.length);
    for(let i=0;i<english.length;i++) {
      assert.equal(packet.tr[i].from,createHash('sha1').update(english[i].toString()).digest('hex').slice(0,12));
      const translated=parse(packet.blocks[i]);
      for(const tag of ['h1','h2','h3','p','li','th','td']) assert.equal(translated.querySelectorAll(tag).length,english[i].querySelectorAll(tag).length,`${file}: ${tag}`);
      assert.ok(translated.querySelectorAll('p,li,th,td').every(n=>n.text.trim()));
      if(file!=='CTSOTSMasters.json'&&!file.includes('Part2')) assert.ok(packet.reuse.matchedLeaves>=33);
    }
  }
});
