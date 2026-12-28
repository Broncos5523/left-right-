'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const patcher=require('../scripts/gateway-nfl-nba-patcher.cjs');
const g=require('../scripts/upgrade-nfl-nba-cinematic-gateway.cjs');
const reference=fs.readFileSync(path.join(__dirname,'fixtures/nfl-nba-gateway-reference.cjs'),'utf8');
const original=patcher.patch(reference),upgraded=g.patchInstalled(original),target='d'.repeat(40);
const before={identity:'100:77',source:original,pointer:g.CURRENT_RELEASE,revision:g.CURRENT_RELEASE,fallback:g.FALLBACK,pointerBytes:Buffer.from(g.CURRENT_RELEASE+'\n')};
function mockIO(options={}){
 let state={...before};let calls=[];
 return {calls,
 inspect:async()=>{calls.push('inspect');if(options.changed&&calls.filter(x=>x==='inspect').length>1)return {...state,identity:'101:88'};return {...state};},
 health:async(revision,cinematic,identity)=>{calls.push('health:'+revision.slice(0,7)+':'+cinematic);assert.ok(identity);if(options.unhealthy&&cinematic)throw Error('candidate route unhealthy');},
 checkRelease:async revision=>{calls.push('candidate');assert.equal(revision,target);if(options.badRelease)throw Error('asset missing');},
 backup:async prior=>{calls.push('backup');assert.equal(prior.pointer,g.CURRENT_RELEASE);return {source:'source.bak',pointer:'pointer.bak'};},
 stop:async identity=>{calls.push('stop:'+identity);if(options.stopFail)throw Error('stop failed');assert.equal(state.identity,identity);state.identity=null;},
 install:async(source,revision)=>{calls.push('install');assert.equal(state.identity,null);state.source=source;state.pointer=revision;state.revision=revision;if(options.installFail)throw Error('pointer write failed');},
 restore:async(backup,prior)=>{calls.push('restore');assert.equal(backup.source,'source.bak');state={...prior,identity:null};},
 start:async prior=>{calls.push('start:'+prior.revision.slice(0,7));assert.equal(state.identity,null);state.identity=prior.revision===target?'200:88':'201:99';return state.identity;},
 recoverStoppedOriginal:async()=>{calls.push('recover-original');},
 state:()=>state,
 set:s=>{state={...state,...s};}
 };
}
test('patched installed gateway remains narrow, preserves old endpoints, accepts only known V1 identity',()=>{
 assert.throws(()=>g.patchInstalled(reference),/identity/);
 assert.throws(()=>g.patchInstalled(original.replace("PORT=8794","PORT=1234")),/identity/);
 assert.ok(g.validateCandidate(upgraded));assert.equal(g.patchInstalled(upgraded),upgraded);
 assert.ok(upgraded.includes("const HOST='192.168.4.27',PORT=8794"));
 assert.ok(upgraded.includes("if(!accept(req)||req.method!=='GET')"));
 assert.ok(upgraded.includes('scene-art'));assert.ok(upgraded.includes('/espn-image'));
 assert.ok(upgraded.includes('/shared-feed'));
});
test('read-only preflight checks exact release and no writes or restarts',async()=>{
 const io=mockIO(),r=await g.runUpgrade(io,{revision:target});
 assert.equal(r.status,'ready');assert.deepEqual(io.calls,['inspect','health:'+g.CURRENT_RELEASE.slice(0,7)+':false','candidate','inspect']);
 assert.equal(io.state().pointer,g.CURRENT_RELEASE);
});
test('bad candidate or mismatched fallback/pointer/identity stops before backup',async()=>{
 for(const option of [{badRelease:true},{changed:true}]){
  const io=mockIO(option);await assert.rejects(g.runUpgrade(io,{revision:target,apply:true}));assert.ok(!io.calls.includes('backup'));
 }
 for(const state of [{fallback:'f'.repeat(40)},{pointer:target},{revision:'e'.repeat(40),pointer:'e'.repeat(40)}]){
  const io=mockIO();io.set(state);await assert.rejects(g.runUpgrade(io,{revision:target,apply:true}));assert.ok(!io.calls.includes('backup'));
 }
 await assert.rejects(g.runUpgrade(mockIO(),{revision:'main',apply:true}),/exact tested/);
});
test('upgrade retains backups and accepts verified active revision',async()=>{
 const io=mockIO(),r=await g.runUpgrade(io,{revision:target,apply:true});
 assert.equal(r.status,'installed');assert.equal(io.state().pointer,target);assert.equal(io.state().source,upgraded);
 assert.ok(io.calls.includes('health:'+target.slice(0,7)+':true'));assert.ok(!io.calls.includes('restore'));
 const again=await g.runUpgrade(io,{revision:target,apply:true});assert.equal(again.status,'already-installed');
 assert.equal(io.calls.filter(x=>x==='backup').length,1);
});
test('unhealthy candidate stops candidate and restores previous pointer and source before restart',async()=>{
 const io=mockIO({unhealthy:true});
 await assert.rejects(g.runUpgrade(io,{revision:target,apply:true}),/previous release restored and verified/);
 assert.deepEqual(io.calls.slice(-4),['stop:200:88','restore','start:'+g.CURRENT_RELEASE.slice(0,7),'health:'+g.CURRENT_RELEASE.slice(0,7)+':false']);
 assert.equal(io.state().pointer,g.CURRENT_RELEASE);assert.equal(io.state().source,original);
});
test('partial install restores both files; failed stop does not write either file',async()=>{
 const io=mockIO({installFail:true});
 await assert.rejects(g.runUpgrade(io,{revision:target,apply:true}),/previous release restored and verified/);
 assert.equal(io.state().pointer,g.CURRENT_RELEASE);assert.equal(io.state().source,original);
 const stop=mockIO({stopFail:true});await assert.rejects(g.runUpgrade(stop,{revision:target,apply:true}),/before install/);
 assert.ok(!stop.calls.includes('install'));assert.ok(stop.calls.includes('recover-original'));
});
function fakeLoad(source,env={}){
 // In-memory server request adapter: never bind any address or fetch real data.
 const fakeHttp={createServer(handler){return {handler}}};
 const localModule={exports:{}},req=n=>n==='http'?fakeHttp:require(n);
 new Function('module','exports','require','process','__dirname',source)(localModule,localModule.exports,req,{env},process.cwd());
 return localModule.exports;
}
async function request(server,url,method='GET'){
 return new Promise((resolve,reject)=>{
  let status,headers;
  const res={headersSent:false,writeHead(s,h){status=s;headers=h;this.headersSent=true;},end(body){resolve({status,headers,body:Buffer.isBuffer(body)?body:Buffer.from(body||'')});}};
  try{server.handler({url,method,headers:{host:'192.168.4.27:8794'},socket:{remoteAddress:'192.168.4.5'}},res);}catch(e){reject(e)}
 });
}
test('mock HTTP gateway serves exact cinematic files with MIME, guards LAN GET, preserves assignment and old fallback',async()=>{
 const calls=[],serverModule=fakeLoad(upgraded,{UPPER_TV_REVISION:g.FALLBACK,UPPER_TV_NFL_NBA_REVISION:target});
 const a={mode:'sports',league:'NBA',event:'401909098',fx:{liveSync:5}};
 const stub=async url=>{calls.push(url);
  if(url.endsWith('.jpg'))return {body:Buffer.from([255,216,255,217]),type:'image/jpeg'};
  if(url.endsWith('/nba-review/nba-model.mjs'))return {body:Buffer.from("const url='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=';const cdn=u=>ok?u:'';")};
  return {body:Buffer.from('/* immutable test asset */')};
 };
 const server=serverModule.createServer({accept:()=>true,readAssignment:async()=>a,request:stub,allowFootballPreview:true,allowLocalFX:true,allowLocalScenes:true,allowIntegrated:true});
 const status=await request(server,'/nfl-nba-release-status');assert.deepEqual(JSON.parse(status.body),{enabled:true,revision:target,cinematic:true});
 const assignment=await request(server,'/assignment');assert.deepEqual(JSON.parse(assignment.body),a);
 const page=await request(server,'/follow.html');assert.match(String(page.body),/cinematic-gateway-fx-bootstrap\.mjs/);assert.match(String(page.body),/syncFX\(a\)/);
 for(const p of g.EXTRA){const r=await request(server,'/'+p);assert.equal(r.status,200);assert.match(r.headers['Content-Type'],p.endsWith('.css')?/text\/css/:p.endsWith('.ttf')?/font\/ttf/:/javascript/);}
 assert.equal((await request(server,'/five-board-fx.mjs','POST')).status,403);const coachStatus=await request(server,'/private-coach/status');assert.equal(coachStatus.status,200);assert.equal(typeof JSON.parse(coachStatus.body).installed,'boolean');
 assert.equal((await request(server,'/five-board-unknown.mjs')).status,404);
 assert.equal((await request(server,'/nba-review/asset/courts/non-team.jpg')).status,404);
 const nba=await request(server,'/nba-review/nba-model.mjs');assert.match(String(nba.body),/\/summary\?league=NBA&event=/);
 const old=await request(server,'/virtual-playing-surface-review-v2.html');assert.equal(old.status,200);assert.ok(calls.some(x=>x.includes('/'+g.FALLBACK+'/virtual-playing-surface-review-v2.html')));
 assert.ok(g.EXTRA.every(p=>calls.some(x=>x.includes('/'+target+'/'+p))));
 const deny=serverModule.createServer({accept:()=>false,allowFootballPreview:true});assert.equal((await request(deny,'/five-board-fx.mjs')).status,403);
});
test('receiver keeps direct child, accepts delayed pregame, transitions monotonically and rejects stale assignment',async()=>{
 const m=fakeLoad(upgraded,{UPPER_TV_NFL_NBA_REVISION:target}),frame={hidden:true,src:'',getAttribute(k){return this[k]},removeAttribute(k){delete this[k]}},status={classList:{remove(){},add(){}},hidden:false};
 let elapsed=100000,a={mode:'sports',league:'NBA',event:'401909098'},d={header:{id:a.event,competitions:[{status:{type:{state:'pre',name:'STATUS_DELAYED'}}}]}},timers=[];
 const context={document:{getElementById:n=>n==='board'?frame:status},location:{search:''},Date:{now:()=>elapsed},URLSearchParams,encodeURIComponent,console,setTimeout:f=>timers.push(f),fetch:async u=>({ok:true,json:async()=>u==='/assignment'?a:u==='/nfl-nba-release-status'?{enabled:true}:d})};
 context.window=context;vm.runInNewContext(m.followPage.match(/<script>([\s\S]*?)<\/script>/)[1],context);
 const flush=()=>new Promise(r=>setImmediate(r));await flush();await flush();
 assert.match(frame.src,/basketball-phase-preview.*phase=pre/);
 const live={header:{id:a.event,competitions:[{status:{type:{state:'in',name:'STATUS_IN_PROGRESS'}}}]}};
 context.ManCaveGatewayRouteSnapshot(a,live);assert.match(frame.src,/court-preview/);
 context.ManCaveGatewayRouteSnapshot(a,d);assert.match(frame.src,/court-preview/);
 const final={header:{id:a.event,competitions:[{status:{type:{state:'post',name:'STATUS_FINAL',completed:true}}}]}};
 context.ManCaveGatewayRouteSnapshot(a,final);assert.match(frame.src,/basketball-phase-preview.*phase=post/);
 context.ManCaveGatewayRouteSnapshot(a,live);assert.match(frame.src,/basketball-phase-preview.*phase=post/);
 a={mode:'sports',league:'CFB',event:'401873143'};elapsed+=14000;timers.shift()();await flush();await flush();
 assert.match(frame.src,/upper-football-dark-turf-live-review/);
 context.ManCaveGatewayRouteSnapshot({mode:'sports',league:'NBA',event:'401909098'},live);assert.match(frame.src,/upper-football-dark-turf-live-review/);
 context.location.search='?boardRelease=legacy';a={mode:'sports',league:'NBA',event:'401909098'};elapsed+=14000;timers.shift()();await flush();await flush();
 assert.match(frame.src,/virtual-playing-surface-review-v2/);
});

test('bootstrap uses shared journal, lowercase league, local fallback, one adapter per assignment and no old engine on active NFL/NBA',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../cinematic-gateway-fx-bootstrap.mjs'),'utf8').replace(/^import .*;\r?\n/gm,'');
 const listeners=new Map(),instances=[],routes=[],requests=[];
 let a={mode:'sports',league:'NFL',event:'401873142',fx:{touchdownFX:{enabled:true},liveSync:4}};
 const ctx={URLSearchParams,location:{search:''},document:{body:{}},Event:class{constructor(type){this.type=type;}},ManCaveCinematicAssignment:a,ManCaveSharedSports:{journal(){}},ManCaveSync:{managed:true,delay:5},
 cinematicBranding:{},nbaRecord:{points:100},addEventListener(n,cb){listeners.set(n,cb)},dispatchEvent(e){if(e.type!=='mancave-td-config')listeners.get(e.type)?.(e)},
 ManCaveGatewayRouteSnapshot(a,d){routes.push({a,d})},fetch:async(url,opts)=>{requests.push({url,opts});return {ok:true,json:async()=>({header:{id:'401873142'}})}},
 createFiveBoardFX(options){const instance={options,ops:null,disposed:0,startJournal(ops){this.ops=ops},dispose(){this.disposed++}};instances.push(instance);return instance}
 };
 vm.runInNewContext(source,ctx);
 assert.equal(instances.length,1);assert.equal(instances[0].options.league,'nfl');assert.equal(instances[0].options.role,'top-right');
 assert.equal(instances[0].options.delaySeconds(),5);assert.equal(instances[0].options.config.enabled(),true);
 assert.equal(ctx.ManCaveCinematicReady,true);assert.equal(ctx.ManCaveTDConfig.enabled,false);
 assert.equal(instances[0].ops.shared,ctx.ManCaveSharedSports);
 await instances[0].ops.fallbackRead();assert.equal(requests[0].url,'/summary?league=NFL&event=401873142');
 instances[0].ops.onSnapshot({header:{id:a.event}},{});assert.equal(routes.length,1);
 ctx.ManCaveCinematicAssignment={...a,fx:{touchdownFX:{enabled:false},liveSync:4}};listeners.get('mancave-cinematic-assignment')();
 assert.equal(instances.length,1);assert.equal(instances[0].options.config.enabled(),false);
 ctx.ManCaveCinematicAssignment={mode:'sports',league:'NBA',event:'401909098',fx:{touchdownFX:{enabled:true}}};listeners.get('mancave-cinematic-assignment')();
 assert.equal(instances[0].disposed,1);assert.equal(instances[1].options.league,'nba');assert.equal(instances[1].options.verifiedLeagueRecord,100);
 instances[0].ops.onSnapshot({header:{id:a.event}},{});assert.equal(routes.length,1); // stale callback
 ctx.ManCaveCinematicAssignment={mode:'sports',league:'CFB',event:'401873143',fx:{touchdownFX:{enabled:true}}};listeners.get('mancave-cinematic-assignment')();
 assert.equal(instances[1].disposed,1);assert.equal(ctx.ManCaveCinematicReady,false);assert.equal(ctx.ManCaveTDConfig.enabled,true);
 listeners.get('pagehide')();
});
