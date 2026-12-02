import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {measureSingleQuestions} from '../tools/portuguese-coverage.mjs';
test('legacy Portuguese prompts/options are measured without grading data',()=>{
 const packet=JSON.parse(fs.readFileSync('src/data/interface/questions/pt/WiseSpeak.json'));
 const measured=measureSingleQuestions(packet);
 assert.equal(measured.length,600);
 assert.ok(measured.every(m=>m.state==='present-unreviewed'));
 assert.ok(measured.every(m=>!m.pointer.includes('source')));
 assert.ok(!JSON.stringify(measured).includes(packet.sections[0].mc[0].stem));
});
