// Compare explicit exam-heading counts with the actual published unit banks.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {parse} from 'node-html-parser';
const dir=process.argv[2]||'dist', failures=[];
let units=0, headings=0;
for(const course of fs.readdirSync('src/content/units')) {
 for(const file of fs.readdirSync(`src/content/units/${course}`).filter(f=>f.endsWith('.json'))) {
  const unit=JSON.parse(fs.readFileSync(`src/content/units/${course}/${file}`,'utf8'));
  const page=`${course}Unit${unit.unit}.html`;
  if(!fs.existsSync(`${dir}/${page}`))continue;
  units++;
  for(const lang of ['en','es','fr']) {
   const route=`${dir}/${lang==='en'?'':lang+'/'}${page}`;
   const root=parse(fs.readFileSync(route,'utf8'));
   for(const heading of root.querySelectorAll('h2,h3,h4')) {
    const text=heading.text.replace(/\s+/g,' ');
    if(!/Multiple Choice|Opción Múltiple|choix multiple/i.test(text))continue;
    const stated=/\((\d+)\s*[·:]/.exec(text);
    if(!stated)continue;
    headings++;
    if(Number(stated[1])!==unit.mc.length)failures.push(`${route}: ${stated[1]} stated, ${unit.mc.length} questions`);
   }
  }
 }
}
assert.equal(units,755,'all standard units checked');  // 466 + the 200 denominational elective units (24 Oct 2026) + 12 Islam (7 Nov 2026) + 2 Presbyterian History (24 Nov 2026) + 12 Systematic Theology II (9 Dec 2026) + 50 Anglican elective units (11 Dec 2026) + Church History Unit 11 (15 Dec 2026) + 12 Systematic Theology II: Contextual (23 Dec 2026)
assert.deepEqual(failures,[]);
console.log(`PASS — ${units} unit banks in three languages; ${headings} explicit MC headings match actual question counts.`);
