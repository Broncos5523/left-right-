'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test'),http=require('node:http'),{patch,allowed}=require('../scripts/gateway-nfl-nba-patcher.cjs');
const src=fs.readFileSync(path.join(__dirname,'fixtures/nfl-nba-gateway-reference.cjs'),'utf8'),output=patch(src);
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'mancave-gateway-test-')),candidate=path.join(scratch,'candidate.cjs');fs.writeFileSync(candidate,output);
process.env.UPPER_TV_NFL_NBA_REVISION='a'.repeat(40);
const g=require(candidate);delete process.env.UPPER_TV_NFL_NBA_REVISION;
const legacyPath=path.join(scratch,'legacy.cjs');fs.writeFileSync(legacyPath,output);const disabled=require(legacyPath);
test.after(()=>fs.rmSync(scratch,{recursive:true,force:true}));
test('narrow source checks and exact static allowlist',()=>{
 assert.throws(()=>patch('random gateway'),/identity/);assert.throws(()=>patch(output),/already patched/);
 assert.equal(allowed.filter(x=>x.startsWith('nfl-field-assets')).length,33);assert.equal(allowed.filter(x=>x.startsWith('nba-review/asset/courts')).length,30);
 assert.ok(g.fxPage().includes('syncFX(a)'));for(const h of [g.followPage,g.fxPage()])for(const m of h.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))if(m[1])new vm.Script(m[1]);
});
test('server serves only exact release assets, binary bytes, transformed summary and old routes',async()=>{
 const calls=[],image=Buffer.from([255,216,255,217]);
 const request=async url=>{calls.push(url);if(url.endsWith('.jpg'))return {body:image};if(url.endsWith('nba-model.mjs'))return {body:Buffer.from("const url='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=';const cdn=u=>ok?u:'';")};if(url.includes('/schedule?'))return {body:Buffer.from('{"events":[]}')};if(url.endsWith('.html'))return {body:Buffer.from('<html>unchanged</html>')};throw Error('unmapped test URL '+url)};
 let a={mode:'sports',league:'NBA',event:'401909098'};
 const server=g.createServer({accept:()=>true,readAssignment:async()=>a,request,allowFootballPreview:true,allowLocalFX:true,allowLocalScenes:true,allowIntegrated:true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port;
 try{
  let r=await fetch(url+'/follow.html');assert.equal(r.status,200);assert.match(await r.text(),/releasePhase\(a\)/);
  r=await fetch(url+'/nfl-nba-release-status');assert.deepEqual(await r.json(),{enabled:true});
  r=await fetch(url+'/assignment');assert.deepEqual(await r.json(),a);
  r=await fetch(url+'/nba-review/asset/courts/bos.jpg');assert.equal(r.headers.get('content-type'),'image/jpeg');assert.deepEqual(Buffer.from(await r.arrayBuffer()),image);
  r=await fetch(url+'/nfl-field-assets/den.jpg');assert.deepEqual(Buffer.from(await r.arrayBuffer()),image);
  r=await fetch(url+'/nba-review/nba-model.mjs');const js=await r.text();assert.match(js,/\/summary\?league=NBA&event=/);assert.match(js,/espn-image/);
  r=await fetch(url+'/nba-release-schedule?team=2&season=2026');assert.equal(r.status,200);assert.deepEqual(await r.json(),{events:[]});
  assert.equal((await fetch(url+'/nba-release-schedule?team=bad&season=2026')).status,400);
  assert.equal((await fetch(url+'/nba-review/asset/courts/not-a-team.jpg')).status,404);
  assert.ok(calls.find(x=>x.includes('/'+ 'a'.repeat(40) + '/nba-review/asset/courts/bos.jpg')));
  
  assert.equal((await fetch(url+'/nfl-field-art-review.html',{method:'POST'})).status,403);
  r=await fetch(url+'/virtual-playing-surface-review-v2.html');assert.equal(r.status,200);assert.equal(await r.text(),'<html>unchanged</html>');assert.ok(calls.find(x=>x.includes('/cb75561900f984c082c8b4d5ebb737bb878bdf70/virtual-playing-surface-review-v2.html')));
  a={mode:'integrated',league:'CFB',event:'401909099'};r=await fetch(url+'/assignment');assert.deepEqual(await r.json(),{...a,mode:'sports'});
  a={mode:'scene',scene:'gta6',key:'test',at:1};r=await fetch(url+'/assignment');assert.deepEqual(await r.json(),a);
 }finally{await new Promise(r=>server.close(r))}
});
test('direct child switches from old route to NBA/NFL phase, with stale game and rollback guards',async()=>{
 let elapsed=100000,assignment={mode:'sports',league:'NBA',event:'401909098'},summary={header:{id:'401909098',competitions:[{status:{type:{state:'in',name:'STATUS_IN_PROGRESS'}}}]}},timers=[];
 const frame={hidden:true,src:'',getAttribute(k){return this[k]},removeAttribute(k){delete this[k]}};const status={classList:{remove(){},add(){}},hidden:false};
 const context=vm.createContext({document:{getElementById:n=>n==='board'?frame:status},location:{search:''},Date:{now:()=>elapsed},URLSearchParams,encodeURIComponent,console,setTimeout:f=>timers.push(f),fetch:async u=>({ok:true,json:async()=>u==='/assignment'?assignment:u==='/nfl-nba-release-status'?{enabled:true}:summary})});
 const code=g.followPage.match(/<script>([\s\S]*?)<\/script>/)[1];vm.runInContext(code,context);
 const flush=()=>new Promise(r=>setImmediate(r));await flush();await flush();assert.match(frame.src,/nba-review\/court-preview/);
 summary={header:{id:'401909098',competitions:[{status:{type:{state:'post',name:'STATUS_FINAL',completed:true}}}]}};elapsed+=13000;timers.shift()();await flush();await flush();assert.match(frame.src,/basketball-phase-preview/);
 assignment={mode:'sports',league:'NFL',event:'401873142'};summary={header:{id:'401873142',competitions:[{status:{type:{state:'in',name:'STATUS_IN_PROGRESS'}}}]}};elapsed+=13000;timers.shift()();await flush();await flush();assert.match(frame.src,/nfl-field-art-review/);
 assignment={mode:'sports',league:'CFB',event:'401873143'};elapsed+=13000;timers.shift()();await flush();await flush();assert.match(frame.src,/upper-football-dark-turf-live-review/);
 context.location.search='?boardRelease=legacy';assignment={mode:'sports',league:'NBA',event:'401909098'};elapsed+=13000;timers.shift()();await flush();await flush();assert.match(frame.src,/virtual-playing-surface-review-v2/);
});

test('missing release pointer keeps old server and disables new asset access',async()=>{
 const server=disabled.createServer({accept:()=>true,readAssignment:async()=>({mode:'sports',league:'NBA',event:'401909098'}),request:async()=>({body:Buffer.from('<html>legacy</html>')}),allowFootballPreview:true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 try{let r=await fetch(url+'/nfl-nba-release-status');assert.deepEqual(await r.json(),{enabled:false});assert.equal((await fetch(url+'/nba-review/asset/courts/bos.jpg')).status,404);r=await fetch(url+'/virtual-playing-surface-review-v2.html');assert.equal(await r.text(),'<html>legacy</html>')}finally{await new Promise(r=>server.close(r))}
});
