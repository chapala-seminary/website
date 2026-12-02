import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync('public/assets/js/cts-wisespeak-display.js','utf8');
function fixture(lang='pt',showSource=true,readyState='complete'){
 const option=(value,text,id)=>({value,textContent:text,parentNode:{id},attrs:{},getAttribute(k){return this.attrs[k];},setAttribute(k,v){this.attrs[k]=v;}});
 const country=option('BR','Brazil','studentCountry'),track=option('mdiv','Master of Divinity','programTrack');
 const events={},alerts=[];const language={lang,bi:map=>map.pt};
 const original=()=>42;const window={CTSLanguage:language,alert:m=>alerts.push(m),updateProgress:original};
 const document={readyState,body:{dataset:{showSource:String(showSource)}},querySelectorAll:()=>[country,track],getElementById:()=>null,addEventListener:(k,v)=>events[k]=v};
 const prohibited=()=>{throw Error('Display must not touch student storage or network');};
 vm.runInNewContext(source,{window,document,Intl,localStorage:{getItem:prohibited,setItem:prohibited},fetch:prohibited});
 return{window,country,track,events,alerts,original,language};
}
test('WiseSpeak display honors saved English source preference and preserves option values and handlers',()=>{
 const f=fixture();assert.equal(f.country.textContent,'Brasil / Brazil');assert.equal(f.track.textContent,'Mestrado em Divindade / Master of Divinity');
 assert.equal(f.country.value,'BR');assert.equal(f.track.value,'mdiv');assert.equal(f.window.updateProgress(),42);
 f.events['cts-source']({detail:false});assert.equal(f.country.textContent,'Brasil');assert.equal(f.track.textContent,'Mestrado em Divindade');
 f.events['cts-source']({detail:true});assert.equal(f.country.textContent,'Brasil / Brazil');
 f.window.alert('Register first');assert.equal(f.alerts.at(-1),'Registre-se primeiro');
 f.window.alert('Other message');assert.equal(f.alerts.at(-1),'Other message');
 f.language.lang='en';f.window.alert('Register first');assert.equal(f.alerts.at(-1),'Register first');
});
test('other page languages keep original display handlers and labels',()=>{
 const f=fixture('en');assert.equal(f.window.updateProgress,f.original);assert.equal(f.country.textContent,'Brazil');assert.equal(Object.keys(f.events).length,0);
});

test('deferred display waits until the legacy country menu is initialized',()=>{
 const f=fixture('pt',true,'interactive');assert.equal(f.country.textContent,'Brazil');
 assert.equal(typeof f.events.DOMContentLoaded,'function');f.events.DOMContentLoaded();
 assert.equal(f.country.textContent,'Brasil / Brazil');
});
