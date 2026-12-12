// CTS Language Appreciation: ensure the two labs are reachable and announced as
// graded in the Master's reading test in place of Readings 3 and 4 (Dr. Cook,
// 11 Dec 2026), while the five digests and the honors attestation stay as they are.
// No network, credentials, or private examination keys needed.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const read = path => readFileSync(path,'utf8');
const room=read('src/body/rooms/CTSLAReadings.html');
const labs=[
 ['Greek', 'src/body/rooms/CTSLAJohn1FullChapterDemo.html', 'public/CTSLAJohn1GreekLab.html', 'chapter-data',51,826],
 ['Hebrew','src/body/rooms/CTSLAGenesis1HebrewFullChapterDemo.html','public/CTSLAGenesis1HebrewLab.html','genesis-data',31,434]
];
const grid=room.slice(room.indexOf('id="cts-readings"'),room.indexOf('<!-- CTS-OPTIONAL-ESSAYS'));
const optional=room.slice(room.indexOf('<!-- CTS-OPTIONAL-ESSAYS'),room.indexOf('<!-- /CTS-OPTIONAL-ESSAYS -->'));
assert.equal((grid.match(/<article class="reading/g)||[]).length,5,'Five honors selections: Readings 1, 2, 5 and the two labs');
assert.equal((grid.match(/data-pick=/g)||[]).length,5,'Keep five honors checkboxes, in the grid');
assert.equal((room.match(/data-pick=""/g)||[]).length,5,'No honors checkbox outside the five selections');
assert.equal((optional.match(/<article class="reading">/g)||[]).length,2,'Readings 3 and 4 stay as optional essays');
assert.ok(!/data-pick=""/.test(optional),'The optional essays no longer count toward honors');
for(const id of ['cts-lab-hebrew','cts-lab-greek'])assert.ok(grid.includes('id="'+id+'"'),'Lab card in the honors grid: '+id);
// The study notes are where tools/exam-review.mjs pins questions 17-32; they must not
// use dg-block, which the sw/ta/pt/ht room files count as digest anchors.
assert.ok(!/cts-study[^"]*dg-block|dg-block[^"]*cts-study/.test(room),'Study notes are not digest blocks');
assert.equal((room.match(/class="lang-en block dg-block"/g)||[]).length,5,'Five English digest blocks (language pages pair five)');
assert.equal((room.match(/<!-- CTS-ATTEST:/g)||[]).length,1,'Do not interfere with generated attestation');
assert.equal((room.match(/<!-- CTS-SHELF:/g)||[]).length,1,'Do not interfere with generated optional shelf');
assert.ok(room.indexOf('id="cts-language-labs"')<room.indexOf('<!-- CTS-ATTEST:'),'Show labs after digests and before attestation');
assert.ok(room.includes('The Master\'s reading test draws four questions on each laboratory'),'Say the labs are graded');
assert.ok(!room.includes('Both laboratories are optional and ungraded'),'The labs are no longer ungraded (lang-en)');
for(const lang of ['lang-en','lang-es','lang-fr'])assert.ok(room.includes(lang),'Missing language tag '+lang);
for(const [lang,sourcePath,publicPath,dataId,expectedVerses,expectedWords] of labs){
 const file=read(publicPath),source=read(sourcePath);
 assert.equal(file,source,lang+': published page must match prototype');
 assert.ok(room.includes('href="/'+publicPath.replace(/^public\//,'')+'"'),lang+': missing room link');
 const dataMatch=file.match(new RegExp('<script id="'+dataId+'" type="application/json">([\\s\\S]*?)</script>'));
 assert.ok(dataMatch,lang+': embedded chapter data missing');
 const data=JSON.parse(dataMatch[1]);
 assert.equal(data.verses.length,expectedVerses,lang+': incomplete chapter');
 assert.equal(data.verses.reduce((sum,v)=>sum+v.w.length,0),expectedWords,lang+': unexpected word count');
 for(const v of data.verses){
  for(const key of ['en','es','fr'])assert.ok(v.trans[key]?.trim(),lang+': missing '+key+' translation in verse '+v.v);
 }
 assert.ok(!/<script[^>]+src=|fetch\(|XMLHttpRequest|localStorage|sessionStorage/.test(file),lang+': must run without network requests or tracking');
}
console.log('PASS: both full-chapter labs match the published assets and are announced as graded; five digests and honors remain.');
