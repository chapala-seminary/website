// Real production handlers and SQLite; synthetic records and a deterministic
// AI binding only. No private answer banks, network, student data or paid calls.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {pathToFileURL}from'node:url';import {DatabaseSync}from'node:sqlite';import {buildSync}from'esbuild';
import {planKeySync} from '../tools/grading-key-plan.mjs';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cts-reading-transition-'));
const bundle=buildSync({stdin:{contents:"export {handle} from './worker/api.js'; export {runQueue} from './worker/grading/queue.js'; export {loadScope} from './worker/grading/attempts.js';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const file=path.join(dir,'production.mjs');fs.writeFileSync(file,bundle.outputFiles[0].contents);const {handle,runQueue,loadScope}=await import(pathToFileURL(file));fs.rmSync(dir,{recursive:true,force:true});
const slug='elecpconereadings',legacy=`rd:${slug}`,current=`${legacy}@fixture-current`,future=`${legacy}@fixture-future`,qid=(scope,i)=>`${scope}/fill/${i}`;
const stamp='2020-01-01T00:00:00.000Z';
function fixture(){
 const raw=new DatabaseSync(':memory:');for(const f of fs.readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort())raw.exec(fs.readFileSync('migrations/'+f,'utf8'));
 const statement=(sql,args=[])=>({bind:(...a)=>statement(sql,a),first:async()=>raw.prepare(sql).get(...args)??null,all:async()=>({results:raw.prepare(sql).all(...args)}),run:async()=>{const r=raw.prepare(sql).run(...args);return{meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}};}});
 const DB={prepare:sql=>statement(sql),batch:async stmts=>{raw.exec('BEGIN');try{const rs=[];for(const s of stmts)rs.push(await s.run());raw.exec('COMMIT');return rs;}catch(e){raw.exec('ROLLBACK');throw e;}}};
 const seen=[],pending=[];const env={DB,GRADING_MODE:'live',MASTERS_PACE:'off',EMAIL_MODE:'log',WELCOME_MODE:'off',OUTREACH_MODE:'off',AI:{run:async(_model,params)=>{const payload=JSON.parse(params.messages.find(m=>m.role==='user').content);seen.push(...payload.items);return{response:{items:payload.items.map(i=>({qid:i.qid,verdict:i.student_answer==='prior pending response'?'right':'wrong',reason:'Synthetic deterministic decision.',feedback:'Synthetic decision.',points:[]}))}};}}};
 const context={waitUntil:p=>pending.push(p)};
 const post=async(url,body)=>{const r=await handle(new Request('https://fixture.test'+url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),env,context);return{status:r.status,body:await r.json()};};
 const get=async(url)=>{const r=await handle(new Request('https://fixture.test'+url),env,context);return{status:r.status,body:await r.json()};};
 const add=(id,kind,data)=>raw.prepare('INSERT INTO grading_keys(qid,kind,source,data_json,content_hash,updated_at)VALUES(?,?,?,?,?,?)').run(id,kind,'reading',JSON.stringify(data),'fixture',stamp);
 for(const scope of [legacy,current,future]){
  add(scope+'/meta/0','meta',{draw:2,pass:1,perReading:null,perChapter:null,n:2,code:'CTSELECPC1',kind:'reading',page:'CTSElecPC1Readings',...(scope===legacy?{}:{keyRevision:scope.split('@')[1]})});
  for(let i=0;i<2;i++)add(qid(scope,i),'fill',{prompt:{en:`${scope===legacy?'Original':'Current'} question ${i} ____`},answer:{en:`${scope===legacy?'original':'current'}-${i}`},group:1});
 }
 const student=async()=>{const r=await post('/api/register',{name:'Synthetic transition '+crypto.randomUUID(),track:'thm'});assert.equal(r.status,201);return{code:r.body.code,id:raw.prepare('SELECT id FROM students ORDER BY rowid DESC LIMIT 1').get().id};};
 const attempt=(student,scope,status='open',extra={})=>{const id=crypto.randomUUID();raw.prepare(`INSERT INTO attempts(id,student_id,scope,track,lang,shadow,status,started_at,locked_until,lock_kind,fill_right,fill_total,submitted_at,graded_at)VALUES(?,?,?,'thm','en',0,?,?,?,?,?,?,?,?)`).run(id,student.id,scope,status,stamp,extra.lock??null,extra.lock?'full':null,status==='passed'?1:null,status==='passed'?2:null,status==='open'?null:stamp,status==='passed'?stamp:null);return id;};
 const grade=(student,id,scope,i,verdict='right',text='previously accepted')=>raw.prepare(`INSERT INTO answer_grades(attempt_id,student_id,qid,kind,lang,answer_text,verdict,graded_by,created_at)VALUES(?,?,?,'fill','en',?,?,'ai',?)`).run(id,student.id,qid(scope,i),text,verdict,stamp).lastInsertRowid;
 return{raw,env,seen,post,get,student,attempt,grade,close:async()=>{await Promise.allSettled(pending);raw.close();}};
}

test('old open answers stay on old prompts; current scope starts fresh and rejects old qids',async()=>{
 const f=fixture();try{const s=await f.student(),old=f.attempt(s,legacy);f.grade(s,old,legacy,0);
 const oldView=await f.post('/api/attempt',{code:s.code,scope:legacy});assert.equal(oldView.body.attemptId,old);assert.ok(oldView.body.prompts.every(q=>q.prompt.en.startsWith('Original')));
 const next=await f.post('/api/attempt',{code:s.code,scope:current});assert.equal(next.status,200);assert.notEqual(next.body.attemptId,old);assert.equal(next.body.scope,current);assert.ok(next.body.items.fill.every(q=>q.startsWith(current+'/')));assert.equal(Object.keys(next.body.answered).length,0);
 const bad=await f.post('/api/grade',{code:s.code,attemptId:next.body.attemptId,items:[{qid:qid(legacy,0),answer:'previously accepted'}]});assert.equal(bad.status,400);
 assert.equal(f.raw.prepare('SELECT verdict FROM answer_grades WHERE attempt_id=?').get(old).verdict,'right');
 }finally{await f.close();}
});

test('old cached and faculty-override decisions cannot grade current questions',async()=>{
 const f=fixture();try{const s=await f.student();f.raw.prepare(`INSERT INTO grade_cache(qid,lang,norm_answer,verdict,seen_count,first_seen,last_seen)VALUES(?,'en','obsolete cache','right',1,?,?)`).run(qid(legacy,0),stamp,stamp);f.raw.prepare(`INSERT INTO grade_overrides(qid,lang,norm_answer,verdict,decided_by,decided_at)VALUES(?,'en','obsolete override','right','synthetic',?)`).run(qid(legacy,1),stamp);
 const a=await f.post('/api/attempt',{code:s.code,scope:current});const r=await f.post('/api/grade',{code:s.code,attemptId:a.body.attemptId,items:[{qid:qid(current,0),answer:'obsolete cache'},{qid:qid(current,1),answer:'obsolete override'}]});assert.equal(r.status,200);assert.ok(r.body.items.every(q=>q.verdict==='wrong'));assert.equal(f.seen.length,2);assert.ok(f.seen.every(q=>q.sentence.startsWith('Current')));
 assert.equal(f.raw.prepare('SELECT verdict FROM grade_cache WHERE qid=?').get(qid(legacy,0)).verdict,'right');assert.equal(f.raw.prepare('SELECT verdict FROM grade_overrides WHERE qid=?').get(qid(legacy,1)).verdict,'right');
 }finally{await f.close();}
});

test('current-version cache and faculty rulings remain effective',async()=>{
 const f=fixture();try{const s=await f.student();f.raw.prepare(`INSERT INTO grade_cache(qid,lang,norm_answer,verdict,seen_count,first_seen,last_seen)VALUES(?,'en','current cached ruling','right',1,?,?)`).run(qid(current,0),stamp,stamp);f.raw.prepare(`INSERT INTO grade_overrides(qid,lang,norm_answer,verdict,decided_by,decided_at)VALUES(?,'en','current faculty ruling','right','synthetic',?)`).run(qid(current,1),stamp);const a=await f.post('/api/attempt',{code:s.code,scope:current});const r=await f.post('/api/grade',{code:s.code,attemptId:a.body.attemptId,items:[{qid:qid(current,0),answer:'current cached ruling'},{qid:qid(current,1),answer:'current faculty ruling'}]});assert.equal(r.status,200);assert.ok(r.body.items.every(q=>q.verdict==='right'));assert.equal(f.seen.length,0);
 }finally{await f.close();}
});

test('legacy, current and future locks apply across versions, including an already open old attempt',async()=>{
 for(const [blocked,locking]of[[current,legacy],[legacy,current],[current,future]]){const f=fixture();try{const s=await f.student();f.attempt(s,blocked);const until=new Date(Date.now()+600000).toISOString();const locked=f.attempt(s,locking,'failed',{lock:until});const r=await f.post('/api/attempt',{code:s.code,scope:blocked});assert.equal(r.status,423);assert.equal(r.body.lock.until,until);assert.equal(f.raw.prepare('SELECT locked_until FROM attempts WHERE id=?').get(locked).locked_until,until);}finally{await f.close();}}
});

test('an open old/current sitting cannot grade or submit directly around another version lock',async()=>{
 for(const[openScope,lockedScope]of[[legacy,current],[current,legacy],[current,future]]){const f=fixture();try{const s=await f.student(),old=f.attempt(s,openScope);f.grade(s,old,openScope,0);const until=new Date(Date.now()+600000).toISOString();f.attempt(s,lockedScope,'failed',{lock:until});const grade=await f.post('/api/grade',{code:s.code,attemptId:old,items:[{qid:qid(openScope,1),answer:openScope===legacy?'original-1':'current-1'}]});assert.equal(grade.status,423);const submit=await f.post('/api/attempt/'+old+'/submit',{code:s.code});assert.equal(submit.status,423);assert.equal(f.raw.prepare('SELECT COUNT(*)n FROM answer_grades WHERE attempt_id=?').get(old).n,1);assert.equal(f.raw.prepare('SELECT status FROM attempts WHERE id=?').get(old).status,'open');assert.equal(f.raw.prepare('SELECT COUNT(*)n FROM textbook_results WHERE student_id=?').get(s.id).n,0);
 }finally{await f.close();}}
});

test('passed history and original review keys survive; new pass keeps canonical slug and earliest credit',async()=>{
 const f=fixture();try{const s=await f.student(),old=f.attempt(s,legacy,'passed');f.grade(s,old,legacy,0);f.grade(s,old,legacy,1,'wrong');f.raw.prepare('INSERT INTO textbook_results(student_id,textbook,passed_at)VALUES(?,?,?)').run(s.id,slug,stamp);
 const saved=JSON.stringify(f.raw.prepare('SELECT * FROM attempts WHERE id=?').get(old));const assetPaths=[];f.env.ASSETS={fetch:async request=>{assetPaths.push(new URL(request.url).pathname);return new Response(JSON.stringify({slug,keyRevision:'fixture-current',questions:[{passage:'New source'},{passage:'New source'}]}),{headers:{'content-type':'application/json'}});}};
 const oldView=await f.get('/api/attempt/'+old+'?code='+s.code);assert.equal(oldView.body.status,'passed');assert.equal(oldView.body.answered[qid(legacy,1)].correctAnswer,'original-1');assert.equal(oldView.body.reviews,undefined);
 const a=await f.post('/api/attempt',{code:s.code,scope:current});await f.post('/api/grade',{code:s.code,attemptId:a.body.attemptId,items:[{qid:qid(current,0),answer:'current-0'},{qid:qid(current,1),answer:'current-1'}]});const done=await f.post('/api/attempt/'+a.body.attemptId+'/submit',{code:s.code});assert.equal(done.body.status,'passed');
 const reviewed=f.attempt(s,current,'passed');f.grade(s,reviewed,current,0);f.grade(s,reviewed,current,1,'wrong');const currentView=await f.get('/api/attempt/'+reviewed+'?code='+s.code);assert.equal(currentView.body.reviews[qid(current,1)].passage,'New source');assert.ok(assetPaths.some(p=>p.endsWith(slug+'@fixture-current.en.json')));assert.ok(assetPaths.some(p=>p.endsWith(slug+'.en.json')));
 assert.equal(f.raw.prepare('SELECT passed_at FROM textbook_results WHERE student_id=? AND textbook=?').get(s.id,slug).passed_at,stamp);assert.equal(f.raw.prepare('SELECT COUNT(*)n FROM textbook_results WHERE student_id=?').get(s.id).n,1);assert.equal(JSON.stringify(f.raw.prepare('SELECT * FROM attempts WHERE id=?').get(old)),saved);
 }finally{await f.close();}
});

test('pending queue uses retained original keys and keeps its old attempt identity',async()=>{
 const f=fixture();try{const s=await f.student(),old=f.attempt(s,legacy,'pending');const g=f.grade(s,old,legacy,0,'pending','prior pending response');f.grade(s,old,legacy,1,'wrong');f.raw.prepare('INSERT INTO grade_queue(grade_id,attempts,next_try_at,created_at)VALUES(?,0,?,?)').run(g,stamp,stamp);
 const next=await f.post('/api/attempt',{code:s.code,scope:current});assert.notEqual(next.body.attemptId,old);f.attempt(s,future,'failed',{lock:new Date(Date.now()+600000).toISOString()});const r=await runQueue(f.env);assert.equal(r.graded,1);assert.equal(f.seen[0].expected,'original-0');assert.ok(f.seen[0].sentence.startsWith('Original'));assert.equal(f.raw.prepare('SELECT status FROM attempts WHERE id=?').get(old).status,'passed');assert.equal(f.raw.prepare('SELECT status FROM attempts WHERE id=?').get(next.body.attemptId).status,'open');assert.equal(f.raw.prepare('SELECT COUNT(*)n FROM answer_grades WHERE attempt_id=?').get(next.body.attemptId).n,0);
 }finally{await f.close();}
});

test('a revisioned live attempt blocks client-imported canonical legacy credit',async()=>{
 const f=fixture();try{const s=await f.student();f.env.LEGACY_SYNC_UNTIL='2999-01-01T00:00:00Z';f.env.LEGACY_SYNC_COHORT_BEFORE='2999-01-01T00:00:00Z';await f.post('/api/attempt',{code:s.code,scope:current});const r=await f.post('/api/sync',{code:s.code,textbooks:[{slug,passedAt:stamp}]});assert.equal(r.status,200);assert.equal(f.raw.prepare('SELECT COUNT(*)n FROM textbook_results WHERE student_id=?').get(s.id).n,0);
 }finally{await f.close();}
});

test('new revision is unavailable at every sync prefix until all questions precede its metadata',async()=>{
 const f=fixture();try{
  f.raw.prepare('DELETE FROM grading_keys WHERE qid>=? AND qid<?').run(future+'/',future+'0');
  const row=(suffix,kind,data)=>({qid:future+'/'+suffix,kind,source:'reading',data:JSON.stringify(data),immutable:true});
  const entries=[row('meta/0','meta',{draw:2,pass:1,n:2,code:'CTSELECPC1',kind:'reading',page:'CTSElecPC1Readings',keyRevision:'fixture-future'}),...Array.from({length:2},(_,i)=>row('fill/'+i,'fill',{prompt:{en:'Synthetic ____'},answer:{en:'fixture-'+i},group:1}))];
  const plan=planKeySync(new Map(entries.map(r=>[r.qid,r])),new Map());
  assert.equal(plan.changed.at(-1).kind,'meta');
  for(const[r,i]of plan.changed.map((r,i)=>[r,i])){
   f.raw.prepare('INSERT INTO grading_keys(qid,kind,source,data_json,content_hash,updated_at)VALUES(?,?,?,?,?,?)').run(r.qid,r.kind,r.source,r.data,'fixture',stamp);
   if(i<plan.changed.length-1){
    // The already-deployed Worker needs only a matching metadata row. This
    // stronger assertion catches unsafe ordering even with the new guard.
    assert.equal(f.raw.prepare('SELECT count(*) AS n FROM grading_keys WHERE qid=?').get(future+'/meta/0').n,0);
    assert.equal(await loadScope(f.env,future),null);
   }
  }
  assert.equal((await loadScope(f.env,future)).qids.fill.length,2);
  f.raw.prepare('DELETE FROM grading_keys WHERE qid=?').run(qid(future,1));
  assert.equal(await loadScope(f.env,future),null,'a missing published question fails closed');
  f.raw.prepare('INSERT INTO grading_keys(qid,kind,source,data_json,content_hash,updated_at)VALUES(?,?,?,?,?,?)').run(qid(future,4),'fill','reading',entries[2].data,'fixture',stamp);
  assert.equal(await loadScope(f.env,future),null,'same count with a noncontiguous index fails closed');
 }finally{await f.close();}
});

test('Swahili revision uses current prompts and keys while a prior versioned sitting remains intact',async()=>{
 const f=fixture();try{
  for(let i=0;i<2;i++){
   const r=f.raw.prepare('SELECT data_json FROM grading_keys WHERE qid=?').get(qid(future,i));const data=JSON.parse(r.data_json);
   data.prompt.sw='Swali jipya '+i+' ____';data.answer.sw='jibu-jipya-'+i;
   f.raw.prepare('UPDATE grading_keys SET data_json=? WHERE qid=?').run(JSON.stringify(data),qid(future,i));
  }
  const s=await f.student(),old=f.attempt(s,current);f.grade(s,old,current,0);
  const saved=f.raw.prepare('SELECT * FROM answer_grades WHERE attempt_id=?').get(old);
  const a=await f.post('/api/attempt',{code:s.code,scope:future,lang:'sw'});
  assert.equal(a.status,200);assert.equal(a.body.scope,future);assert.ok(a.body.prompts.every(q=>q.prompt.sw.startsWith('Swali jipya')));
  assert.equal(Object.keys(a.body.answered).length,0);
  const g=await f.post('/api/grade',{code:s.code,attemptId:a.body.attemptId,items:[{qid:qid(future,0),answer:'jibu-jipya-0'}]});
  assert.equal(g.status,200);assert.equal(g.body.items[0].verdict,'right');assert.equal(f.seen.length,0);
  const paths=[];f.env.ASSETS={fetch:async request=>{paths.push(new URL(request.url).pathname);return new Response(JSON.stringify({slug,keyRevision:'fixture-future',questions:[{paragraphs:['Maelezo mapya'],lang:'sw'},{paragraphs:['Maelezo ya sasa'],lang:'sw'}]}),{headers:{'content-type':'application/json'}});}};
  const done=await f.post('/api/attempt/'+a.body.attemptId+'/submit',{code:s.code});
  assert.equal(done.body.status,'passed');assert.ok(paths.every(p=>p.includes('@fixture-future.sw.json')));
  assert.equal(done.body.reviews[qid(future,1)].lang,'sw');
  assert.deepEqual(f.raw.prepare('SELECT * FROM answer_grades WHERE attempt_id=?').get(old),saved);
  assert.equal(f.raw.prepare('SELECT status FROM attempts WHERE id=?').get(old).status,'open');
 }finally{await f.close();}
});
