'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm');
const {createServer,normalizeAssignment,followPage,HOST,PORT}=require('./upper-tv-gateway.cjs');
test('normalize controller aliases; other approved modes require opt-in',()=>{
 assert.equal(HOST,'192.168.4.27');assert.equal(PORT,8794);
 for(const [raw,league] of [['NBA','NBA'],['WNBA','WNBA'],['NCAAM','CBB'],['NCAAB','CBB']])assert.deepEqual(normalizeAssignment({type:'analytics',league:raw,eventId:401921737}),{mode:'sports',league,event:'401921737'});
 for(const league of ['NHL','NFL','NCAAF','MLB']) assert.equal(normalizeAssignment({type:'analytics',league,eventId:401921737}).mode,'integrated');
 for(const scene of ['play-madden','nba-2k27','xbox-and-chill','first-amendment-audits','watch-wwe'])assert.equal(normalizeAssignment({type:'scene-artwork',scene,screen:'landscape-32'}).mode,'integrated');
 assert.equal(normalizeAssignment({type:'gta-map',map:'leonida'}).mode,'integrated');
 assert.equal(normalizeAssignment({type:'analytics',league:'NBA',eventId:'bad'}).mode,'wait');
});
test('HTTP contract keeps LAN/default gate, expected ESPN event, allowlist and no writes',async()=>{
 let requestCount=0;
 const s=createServer({accept:req=>req.headers['x-fixture']==='yes',readAssignment:async()=>({mode:'integrated'}),request:async url=>{
  requestCount++;assert.ok(url.startsWith('https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event='));
  return {body:Buffer.from(JSON.stringify({header:{id:'401921737'}}))};
 }});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+s.address().port;
 const req=(path,method='GET')=>fetch(base+path,{method,headers:{'x-fixture':'yes'},redirect:'manual'});
 try{
  assert.equal((await fetch(base+'/follow.html')).status,403);
  assert.match(await (await req('/follow.html')).text(),/#000/);
  assert.equal((await req('/assignment','POST')).status,403);
  assert.deepEqual(await (await req('/assignment')).json(),{mode:'integrated',enabled:false});
  assert.equal((await req('/integrated-upper.html')).status,404);
  assert.equal((await req('/firebase.js')).status,404);
  assert.equal((await req('/summary?league=NFL&event=401921737')).status,400);
  assert.equal((await req('/summary?league=CBB&event=401921738')).status,502);
  assert.equal((await req('/summary?league=CBB&event=401921737')).status,200);
  assert.equal(requestCount,2);
 }finally{await new Promise(r=>s.close(r));}
});
test('outer follow player does not replace the iframe for unchanged assignment, shows outages and recovers',async()=>{
 let next, scheduled, changes=0;
 const frame={hidden:true,removeAttribute(){this.url=null},set src(v){changes++;this.url=v}};
 const status={hidden:false,textContent:''};
 const sandbox={document:{getElementById:id=>id==='board'?frame:status},fetch:async()=>next instanceof Error?Promise.reject(next):({ok:true,json:async()=>next}),setTimeout:fn=>{scheduled=fn}};
 next={mode:'wait'};
 vm.runInNewContext(followPage.match(/<script>([\s\S]*?)<\/script>/)[1],sandbox);await new Promise(setImmediate);
 assert.equal(frame.hidden,true);assert.match(status.textContent,/Waiting/);
 const tick=async value=>{next=value;scheduled();await new Promise(setImmediate)};
 const a={mode:'sports',league:'CBB',event:'401921737'};
 await tick(a);assert.equal(frame.hidden,false);assert.equal(status.hidden,true);assert.equal(changes,1);
 await tick(a);assert.equal(changes,1);
 await tick(Error('Controller unavailable'));assert.equal(status.hidden,false);assert.equal(frame.hidden,true);assert.match(status.textContent,/unavailable/);
 await tick(a);assert.equal(status.hidden,true);assert.equal(changes,2);
});
test('extension mode only exposes the fixed integration receiver when enabled',async()=>{
 const s=createServer({accept:()=>true,allowIntegrated:true,readAssignment:async()=>({mode:'integrated'})});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+s.address().port;
 try{
 assert.deepEqual(await (await fetch(base+'/assignment')).json(),{mode:'integrated',enabled:true});
 const r=await fetch(base+'/integrated-upper.html?target=https://example.com',{redirect:'manual'});
 assert.equal(r.status,302);assert.equal(r.headers.get('location'),'https://broncos5523.github.io/left-right-/upper-screen-integrated-review.html?side=top-right');
 }finally{await new Promise(r=>s.close(r));}
});

test('default gateway can construct and rejects requests from outside its LAN',async()=>{
 const s=createServer();
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 try{assert.equal((await fetch('http://127.0.0.1:'+s.address().port+'/follow.html')).status,403)}
 finally{await new Promise(r=>s.close(r))}
});
