import assert from 'node:assert/strict';
import {parse} from 'node-html-parser';
import {addDisciplineGuidance} from '../tools/discipline-restoration.mjs';
const canonical='<html><body><main><p>Historical church discipline and excommunication.</p></main></body></html>';
for(const lang of ['en','es','fr','sw','pt','ta']){
 const root=parse(canonical);assert(addDisciplineGuidance(root,canonical,'CTSExampleUnit1.html',lang));
 const guide=root.querySelector('[data-cts-discipline-guidance]');assert.equal(guide.getAttribute('lang'),lang);assert(guide.text.length>300);
 assert.equal(addDisciplineGuidance(root,canonical,'CTSExampleUnit1.html',lang),false);assert.equal(root.querySelectorAll('[data-cts-discipline-guidance]').length,1);
 assert(root.text.includes('Historical church discipline and excommunication.'));
}
assert.equal(addDisciplineGuidance(parse(canonical),canonical,'CTSExampleTest.html','en'),false);
assert.equal(addDisciplineGuidance(parse(canonical),'<html><body><script>church discipline</script><main>Arithmetic.</main></body></html>','Example.html','en'),false);
const indirect='<html><body><main>The church’s doctrine or discipline.</main></body></html>';
assert(addDisciplineGuidance(parse(indirect),indirect,'CTSElecRef4Unit1.html','en'));
console.log('PASS: six locales, restoration guidance once per teaching page, historical text retained, tests and script-only false positives excluded.');
