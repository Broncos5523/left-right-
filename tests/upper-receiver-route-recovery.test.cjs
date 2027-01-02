'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const p=require('../scripts/install-upper-receiver-route-recovery.cjs');
process.env.UPPER_TV_NFL_NBA_REVISION='a6edd2ddc464a4041e099d7ecad95d1cb0ee773c';
const os=require('node:os'),path=require('node:path');
const {patch:basePatch}=require('../scripts/gateway-nfl-nba-patcher.cjs');
const {patchInstalled}=require('../scripts/upgrade-nfl-nba-cinematic-gateway.cjs');
const {patchDirect,patch:scenePatch}=require('../scripts/install-local-upper-scene-recovery.cjs');
const source=fs.readFileSync(path.join(__dirname,'fixtures/nfl-nba-gateway-reference.cjs'),'utf8');
const installed=patchDirect(scenePatch(patchInstalled(basePatch(source))));
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'upper-route-test-'));
const fixture=path.join(folder,'candidate.cjs');
fs.writeFileSync(fixture,p.patch(installed));
const candidate=require(fixture);
process.on('exit',()=>fs.rmSync(folder,{recursive:true,force:true}));
const id='401910240';
const a=(league='NBA',event=id)=>({mode:'sports',league,event});
const data=(phase,event=id)=>({header:{id:event,competitions:[{status:{type:{state:phase,name:phase==='post'?'STATUS_FINAL':'STATUS_IN_PROGRESS',completed:phase==='post'}}}]}});
test('all 6 approved NBA/NFL phase targets, including verified live Celtics',()=>{
 for(const l of ['NBA','NFL'])for(const phase of ['pre','in','post'])assert.match(p.verifiedTarget(a(l),data(phase)),l==='NBA'?/\/nba-review\//:/\/nfl-/);
 assert.equal(p.verifiedTarget(a(),data('in')),'/nba-review/court-preview.html?event=401910240&tv=1');
});
test('mismatched, missing and cancelled game data never route',()=>{
 assert.equal(p.verifiedTarget(a(),data('in','123456789')),'');assert.equal(p.verifiedTarget(a(),null),'');
 const d=data('pre');d.header.competitions[0].status.type.name='STATUS_CANCELED';assert.equal(p.verifiedTarget(a(),d),'');assert.equal(p.verifiedTarget(a('NHL'),data('in')),'');
});
test('startup keeps original artwork, phase scripts and takeover hooks; no developer fallback for NBA',()=>{
 const html=candidate.fxPage();const r=p.verifiedInitialPage(html,a(),data('in'));assert.match(r,/iframe id="board" src="\/nba-review\/court-preview.html\?event=401910240&amp;tv=1"/);assert.match(r,/key="NBA:401910240"/);assert.match(r,/cinematic-gateway-fx-bootstrap.mjs/);assert.match(r,/syncFX\(a\)/);
 const missing=p.verifiedInitialPage(html,a(),null);assert.match(missing,/iframe id="board" hidden/);assert.match(missing,/Loading approved game board/);
 assert.equal(p.verifiedInitialPage(html,a('NHL'),data('in')),html);
});
test('source patch rejects unrecognized gateways and is idempotent',()=>{
 assert.throws(()=>p.patch('hello'));let orig=installed;let next=p.patch(orig);assert.equal(p.patch(next),next);
});
test('actual HTTP receiver: six scenes, sports, re-entry, and outage behavior',async()=>{
 let assigned=a(),phase='in',invalid=false;
 const pic=Buffer.from('fixture JPEG bytes'),hash=crypto.createHash('sha256').update(pic).digest('hex');
 const scenes=['gta6','play-madden','nba-2k27','xbox-and-chill','first-amendment-audits','watch-wwe'];
 const manifest={scenes:Object.fromEntries(scenes.map(s=>[s,{'top-right':{status:'approved',path:'assets/scenes/'+s+'/upper-right.jpg',width:1536,height:864,sha256:hash,bytes:pic.length}}]))};
 const request=async url=>{
  if(url.includes('/summary?event=')){if(invalid)throw Error('simulated outage');return {body:Buffer.from(JSON.stringify(data(phase,new URL(url).searchParams.get('event'))))}}
  if(url.endsWith('upper-scene-artwork-v1.json'))return {body:Buffer.from(JSON.stringify(manifest))};
  if(url.endsWith('upper-right.jpg'))return {body:pic,type:'image/jpeg'};
  throw Error('Unexpected fixture request '+url);
 };
 const server=candidate.createServer({readAssignment:async()=>assigned,request,allowLocalScenes:true,allowFootballPreview:true,allowLocalFX:true,accept:()=>true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));try{
 const get=async suffix=>{let r=await fetch('http://127.0.0.1:'+server.address().port+'/follow.html'+(suffix||''));assert.equal(r.status,200);return r.text()};
 assert.match(await get(),/iframe id="board" src="\/nba-review\/court-preview.html/);
 for(const scene of scenes){assigned={mode:'scene',scene,key:'scene-fixture',at:0};let html=await get();assert.match(html,/standalone-scene-follow-v5/);assert.match(html,/src="data:image\/jpeg;base64,/);assert.ok(!html.includes('<iframe'));assert.ok(html.includes(JSON.stringify(scene)))}
 assigned=a();phase='pre';assert.match(await get(),/iframe id="board" src="\/nba-review\/basketball-phase-preview.html/);
 phase='post';assert.match(await get(),/phase=post/);
 assigned=a('NFL');phase='in';assert.match(await get(),/iframe id="board" src="\/nfl-field-art-review.html/);
 invalid=true;assert.match(await get(),/Loading approved game board/);assert.match(await get(),/iframe id="board" hidden/);
 invalid=false;assert.match(await get(),/iframe id="board" src="\/nfl-field-art-review.html/);
 assert.match(await get('?boardRelease=legacy'),/iframe id="board" hidden/);
 for(const l of ['NHL','CBB','CFB','MLB','WNBA']){assigned=a(l);assert.match(await get(),/iframe id="board" hidden/);}
 }finally{server.close()}
});

const vm=require('node:vm');
const {verifiedInitialPage}=p;
const {fxPage}=candidate;
const next='401910241';
const runtimeAssignment=(event=id,league='NBA')=>({mode:'sports',event,league});
const d=(event=id,state='in')=>({header:{id:event,competitions:[{status:{type:{state,name:'STATUS_IN_PROGRESS'}}}]}});
async function flush(){for(let i=0;i<4;i++)await new Promise(r=>setImmediate(r))}
function setup(first){
 let assignment=first,phase='in',failSummary=false,now=100000,reloads=0,timers=[],history=[];
 const base=verifiedInitialPage(fxPage(),first,d(first.event));
 const url=base.match(/<iframe id="board" src="([^"]+)"/)?.[1].replaceAll('&amp;','&')||'';
 const frame={hidden:!url,source:url,getAttribute(){return this.source},removeAttribute(){this.source=''},set src(v){this.source=v;history.push(v)},get src(){return this.source}};
 const status={hidden:!!url,textContent:'',classList:{add(){},remove(){}}};
 const context={document:{getElementById(n){return n==='board'?frame:status}},location:{search:'',reload(){reloads++}},Date:{now:()=>now},URLSearchParams,Number,String,Math,Event:function(){},setTimeout(fn){timers.push(fn);return timers.length},clearTimeout(){},fetch:async u=>{
  if(u==='/assignment')return {ok:true,json:async()=>assignment};
  if(u==='/nfl-nba-release-status')return {ok:true,json:async()=>({enabled:true})};
  if(u.startsWith('/summary?')){if(failSummary)throw Error('test');return {ok:true,json:async()=>d(new URL(u,'http://test').searchParams.get('event'),phase)}};
  return {ok:true,json:async()=>({})};
 },dispatchEvent(){},addEventListener(){}};context.window=context;vm.createContext(context);
 for(const x of base.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(x[1]).runInContext(context);
 return {frame,status,history,update(x){assignment=x},fail(x){failSummary=x},reloads:()=>reloads,async advance(){now+=15000;const t=timers.shift();assert.ok(t,'timer exists');t();await flush()}};
}
test('current NFL/NBA startup and game changes do not load the legacy shell',async()=>{
 const t=setup(runtimeAssignment());await flush();assert.equal(t.frame.source,'/nba-review/court-preview.html?event='+id+'&tv=1');
 t.update(runtimeAssignment(next));t.fail(true);await t.advance();assert.equal(t.frame.source,'');assert.equal(t.frame.hidden,true);assert.equal(t.status.hidden,false);
 t.fail(false);await t.advance();assert.equal(t.frame.source,'/nba-review/court-preview.html?event='+next+'&tv=1');assert.equal(t.frame.hidden,false);assert.equal(t.status.hidden,true);
 assert.ok(t.history.every(x=>!x.includes('virtual-playing-surface-review-v2')));
 t.update({mode:'scene',scene:'play-madden',key:'scene-madden'});await t.advance();assert.equal(t.reloads(),1);
});
test('other sports retain their approved existing routing behavior',async()=>{
 const t=setup(runtimeAssignment());await flush();
 for(const [l,file] of [['NHL','nhl-five-panel-review-v2.html'],['CFB','upper-football-dark-turf-live-review.html'],['MLB','virtual-playing-surface-review-v1.html'],['WNBA','virtual-playing-surface-review-v2.html'],['CBB','virtual-playing-surface-review-v2.html']]){
  t.update(runtimeAssignment(next,l));await t.advance();assert.ok(t.frame.source.includes(file),l);assert.ok(t.frame.source.includes('league='+l));
 }
});
