// Exercise the actual beta flag, D1 cutoff and completion policy in isolation.
// The main suite continues to use its production-like, inactive configuration.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {execFileSync} from './lib/d1-exec.mjs';
import {chromium} from 'playwright';
import catalog from '../worker/catalog.json' with {type:'json'};
const port=Number(new URL(process.env.API_BASE||'http://127.0.0.1:8798').port)+100;
const base=`http://127.0.0.1:${port}`;
const dir=fs.mkdtempSync(path.resolve('.wrangler-activation-'));
const config='test/wrangler.local.jsonc';
const sql=file=>execFileSync('npx',['wrangler','d1','execute','chapala-students','--local','--persist-to',dir,'--config',config,'--file',file],{stdio:'pipe'});
let worker,log,browser,checks=0;
/* Dr. Cook, 20 Dec 2026: every textbook and reading test now carries its own
   date (src/data/required-from.json), so none is left to the beta cutoff. The
   suite's Worker holds each dated test at 2099 (test/wrangler.local.jsonc); here
   the tests the cutoff used to activate are put in force from a past moment,
   as the cutoff did, so the same gates are exercised. The eight reading tests
   stay held, as in the rest of the suite. */
const SUITE_HELD=(()=>{const line=fs.readFileSync(config,'utf8').split('\n').find(l=>/^\s*"TEST_REQUIRED_FROM":/.test(l));return JSON.parse(JSON.parse(line.trim().replace(/^"TEST_REQUIRED_FROM":\s*/,'').replace(/,$/,'')));})();
const CUTOFF='2026-10-13T00:00:00Z';
const DATED_NOW=Object.entries(JSON.parse(fs.readFileSync('src/data/required-from.json','utf8'))).filter(([slug,at])=>at==='2026-12-21T06:00:00Z'&&catalog.textbooks[slug]&&slug!=='pentecostalreadings').map(([slug])=>slug);
const HELD=JSON.stringify({...SUITE_HELD,...Object.fromEntries(DATED_NOW.map(slug=>[slug,CUTOFF]))});
const check=(value,label)=>{assert.ok(value,label);checks++;};
const post=async(route,body)=>{const r=await fetch(base+route,{method:'POST',headers:{'content-type':'application/json','x-test-grading-mode':'shadow'},body:JSON.stringify(body)});return{status:r.status,body:await r.json()};};
const get=async(route)=>(await (await fetch(base+route)).json());
async function start(){
 log=fs.openSync(path.join(dir,'dev.log'),'a');
 worker=spawn('npx',['wrangler','dev','--config',config,'--port',String(port),'--persist-to',dir,'--var','MASTER_TESTS_ACTIVATION:beta','--var',`TEST_REQUIRED_FROM:${HELD}`],{stdio:['ignore',log,log],detached:true});
 for(let i=0;i<60;i++){
  try{const r=await fetch(base+'/api/health');if(r.ok)return;}catch{}
  await new Promise(r=>setTimeout(r,500));
 }
 throw new Error('isolated activation Worker did not start');
}
async function stop(){if(worker){try{process.kill(-worker.pid,'SIGTERM');}catch{}if(worker.exitCode===null&&worker.signalCode===null)await new Promise(r=>worker.once('exit',r)); /* one that already died never says 'exit' again, and waiting hid the real error (26 Dec 2026) */worker=null;fs.closeSync(log);}}
try{
 const migration=path.join(dir,'setup.sql');
 fs.writeFileSync(migration,fs.readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort().map(f=>fs.readFileSync('migrations/'+f,'utf8')).join('\n')+`\n
 INSERT INTO students (id,name,email,track,created_at,updated_at) VALUES
 ('CTS-TEST-0000-0011','Synthetic Older Master','older-master@example.test','mdiv','2001-01-01T00:00:00Z','2001-01-01T00:00:00Z'),
 ('CTS-TEST-0000-0012','Synthetic Older Certificate','older-cert@example.test','mdiv','2001-01-01T00:00:00Z','2001-01-01T00:00:00Z');
 INSERT INTO course_completions(student_id,code,track,completed_at) VALUES
 ('CTS-TEST-0000-0011','CTSOTS','mdiv','2001-01-01T00:00:00Z'),
 ('CTS-TEST-0000-0012','CTSOTS','cert','2001-01-01T00:00:00Z');
 `);
 sql(migration);await start();
 // Ministry papers (catalog.assessments) carry their own dated holds in the local config; this test is about the staged reading/textbook tests.
 const policy=Object.fromEntries(Object.entries((await get('/api/health')).requiredFrom).filter(([slug])=>!(catalog.assessments||{})[slug]));
 const EIGHT=['otsreadings','ntreadings','streadings','evangelismreadings','pmreadings','chreadings','wisespeakreadings','hermeneuticsreadings'];
 check(Object.keys(policy).length===0,'no textbook or reading test is left to the beta cutoff: each has its own date');
 check(DATED_NOW.length===70&&DATED_NOW.includes('oldtestament')&&EIGHT.every(slug=>!DATED_NOW.includes(slug)),'the 70 tests the cutoff held are dated, the eight were dated before');
 const old=await get('/api/student/CTS-TEST-0000-0011');
 check(old.exemptions.includes('oldtestament'),'older master completion exempts the required textbook test');
 const cert=await get('/api/student/CTS-TEST-0000-0012');
 check(!cert.exemptions.includes('oldtestament'),'earlier Certificate work cannot exempt master work');
 // Old Testament Survey: its reading test is one of the eight, so the textbook alone completes it.
 // Cults keeps both tests required, so the both-test gate is still exercised.
 for(const [course,code0,bothRequired] of [['ots','CTSOTS',false],['cults','CTSCULTS',true]]){
 const c=catalog.courses[course];const tests=c.tests;
 const progress=c.units.map(unit=>({course,unit,completedAt:new Date().toISOString()}));
 for(const track of ['mdiv','thm','cert','assoc']){
  const reg=await post('/api/register',{name:'Synthetic Activation '+crypto.randomUUID(),email:`activation-${crypto.randomUUID()}@example.test`,track:track==='assoc'?'cert':track,...(track==='assoc'?{goal:'assoc'}:{})});
  check(reg.status===201,'synthetic student registers');const code=reg.body.code;
  const submit=async(passes)=>post('/api/sync',{code,progress,textbooks:passes.map(slug=>({slug,passedAt:new Date().toISOString()})),doneCodes:[code0],completionTracks:{[code0]:track}});
  let result=await submit([]);
  if(['mdiv','thm'].includes(track)){
   check(!result.body.doneCodes.includes(code0),course+' '+track+': units alone do not complete');
   result=await submit([tests[0]]);
   if(bothRequired){
    check(!result.body.doneCodes.includes(code0),course+' '+track+': book alone does not complete');
    result=await submit([tests[1]]);check(result.body.doneCodes.includes(code0),course+' '+track+': both passes complete');
   }else check(result.body.doneCodes.includes(code0),course+' '+track+': the book completes; the reading test is optional for now');
  }else check(result.body.doneCodes.includes(code0),course+' '+track+': tests remain optional');
  await fetch(base+'/api/student/'+code,{method:'DELETE'});
 }
 }
 const ots=catalog.courses.ots;const tests=ots.tests;
 const progress=ots.units.map(unit=>({course:'ots',unit,completedAt:new Date().toISOString()}));
 // Reading alone must also be insufficient; monotonic merges above tested book first.
 const reg=await post('/api/register',{name:'Synthetic Reading Only',email:'activation-reading-only@example.test',track:'mdiv'});
 const reading=await post('/api/sync',{code:reg.body.code,progress,textbooks:[{slug:tests[1],passedAt:new Date().toISOString()}],doneCodes:['CTSOTS'],completionTracks:{CTSOTS:'mdiv'}});
 check(!reading.body.doneCodes.includes('CTSOTS'),'reading alone does not complete');
 await fetch(base+'/api/student/'+reg.body.code,{method:'DELETE'});
 browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 const page=await browser.newPage();await page.goto(base+'/CTSUnit1.html?cts_lang=en');
 await page.waitForFunction(()=>localStorage.getItem('cts_required_from')!==null);
 check(await page.locator('#cts-master-requirements').count()===0,'activation policy loads without injecting a page-top notice');
 await page.evaluate(()=>window.CTS_SYNC.restore('CTS-TEST-0000-0011'));
 check(await page.evaluate(()=>!!localStorage.getItem('cts_textbook_oldtestament_exempt')),'older exemption follows recovery to another browser');
 await browser.close();browser=null;
 await stop();await start();check(!('oldtestament' in (await get('/api/health')).requiredFrom),'after a restart the cutoff still activates nothing dated');
 console.log(`PASS — ${checks} actual beta-activation checks: dated tests (eight held), both-test gates, earlier completions, recovery, nothing left to the cutoff.`);
}finally{
 if(browser)await browser.close();await stop();fs.rmSync(dir,{recursive:true,force:true});
}
