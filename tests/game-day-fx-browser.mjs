import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {football,hockey} from './game-day-fx-fixtures.mjs';
const base=(process.env.TEST_BASE_URL||'http://127.0.0.1:8878').replace(/\/$/,'');
const release=encodeURIComponent(process.env.GITHUB_SHA||'fixture');
const firebase=`
export const db={},auth={currentUser:{uid:'fx-fixture',email:'fixture@example.invalid',isAnonymous:false}};
export const ref=(db,path)=>({path});
export async function set(location,value){window.__MOCK_WRITES__.push({path:location.path,value});}
export async function update(location,value){window.__MOCK_WRITES__.push({path:location.path,value});}
export function onValue(location,callback){const all=window.__MOCK_SUBSCRIPTIONS__??={},listeners=all[location.path]??=[];listeners.push(callback);window.__MOCK_ASSIGN__[location.path]=value=>{for(const listener of [...listeners])listener({val:()=>value})};queueMicrotask(()=>callback({val:()=>window.__INITIAL_ASSIGNMENTS__[location.path.split('/').at(-1)]||null}));return ()=>{const index=listeners.indexOf(callback);if(index>=0)listeners.splice(index,1)};}
export function onAuthStateChanged(auth,callback){queueMicrotask(()=>callback(auth.currentUser));return ()=>{};}
export async function signInAnonymously(){return {user:auth.currentUser};}
export async function signInWithEmailAndPassword(){return {user:auth.currentUser};}
export async function signOut(){}
`;
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#f80"/></svg>';
const board='<!doctype html><html><head><style>html,body{margin:0;width:100%;height:100%;background:#123;color:white}</style></head><body><div id="original-board">Original assigned board</div></body></html>';
const feeds=new Map([['401999001',football()],['401999002',hockey()]]);
let failed=false,requests=0,mockNow=Date.parse('2026-12-09T15:00:01Z');
const journal=new Map();
function packet(event){let h=journal.get(event)||[],d=feeds.get(event)||{};if(!h.length||h.at(-1).summary!==d){h.push({seq:mockNow,releaseAt:mockNow+6500,summary:d});journal.set(event,h);}return h;}
const due=event=>journal.get(event).at(-1).releaseAt+10000;
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
const errors=[];
async function context(viewport={width:1920,height:1080},initial={}){
 const ctx=await browser.newContext({viewport});
 await ctx.addInitScript(initial=>{window.__MOCK_WRITES__=[];window.__MOCK_ASSIGN__={};window.__INITIAL_ASSIGNMENTS__=initial;window.__FX_STARTS__=[];},initial);
 await ctx.route('**/*',route=>{
  const url=new URL(route.request().url());
  const shared=url.pathname.match(/^\/(fx|sync)\/(\w+)\/(\d+)$/);
  if(url.hostname==='man-cave-room-feed.broncos5523.workers.dev'){
   const headers={'Access-Control-Allow-Origin':'*'},respond=(data,status=200)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(data)});
   if(url.pathname==='/clock')return respond({serverNow:mockNow});
   const match=url.pathname.match(/^\/(feed|fx|sync)\/(\w+)\/(\d+)$/);
   if(!match)return respond({ok:false},404);
   requests++;
   const [,kind,league,event]=match;
   if(failed)return respond({ok:false,league,event,serverNow:mockNow},503);
   const h=packet(event).slice(-6),latest=h.at(-1),since=Number(url.searchParams.get('since')||0);
   const reset=since>0&&(since<h[0].seq||since>latest.seq);
   const snapshots=since&&!reset?h.filter(x=>x.seq>since):[latest];
   return respond({ok:true,league,event,serverNow:mockNow,snapshotValidatedAt:mockNow,latestSeq:latest.seq,baseline:!since||reset,reset,pollAfterMs:4000,provider:{mode:'primary',source:'espn-summary'},...(kind==='sync'?latest:{snapshots})});
  }
  if(url.hostname==='man-cave-nhl-preview-relay.onrender.com'&&shared){
   requests++;const [,kind,league,event]=shared,h=packet(event),since=Number(url.searchParams.get('since')||0),data=kind==='fx'?{snapshots:since?h.filter(x=>x.seq>since):h.slice(-1)}:h.at(-1);
   return route.fulfill({status:failed?503:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({league,event,serverNow:mockNow,...data})});
  }
  if(url.hostname==='site.api.espn.com'&&url.pathname.endsWith('/summary')){
   requests++;return route.fulfill({status:failed?503:200,contentType:'application/json',body:JSON.stringify(feeds.get(url.searchParams.get('event'))||{})});
  }
  if(url.origin===new URL(base).origin)return route.continue();
  if(route.request().resourceType()==='image')return url.pathname.includes('/headshots/')?route.fulfill({status:404,body:''}):route.fulfill({status:200,contentType:'image/svg+xml',body:svg});
  return route.fulfill({status:200,contentType:'application/json',body:'{"events":[]}'});
 });
 await ctx.route('**/firebase.js',route=>route.fulfill({status:200,contentType:'application/javascript',body:firebase}));
 for(const pattern of ['**/team-board.html?*','**/analytics-32-inch-*.html?*','**/nhl-six-panel-live-review-v1.html?*','**/broncos-legends-tv.html?*','**/broncos-greatest-moments-photo.html?*'])await ctx.route(pattern,route=>route.fulfill({status:200,contentType:'text/html',body:board}));
 return ctx;
}
async function until(page,condition,arg){
 for(let n=0;n<150;n++){if(await page.evaluate(condition,arg))return;await new Promise(resolve=>setTimeout(resolve,20));}
 throw Error('Timed out waiting for FX fixture state: '+await page.evaluate(()=>JSON.stringify({game:window.ManCaveGameDayFX?.getState(),test:window.ManCaveTakeoverTest?.testReceipt?.(),revision:window.ManCaveTakeoverTest?.revision,localNow:Date.now(),mounted:window.__ManCaveTakeoverTest,location:location.pathname})));
}
async function advance(pages,ms){
 while(ms>0){const step=Math.min(ms,1000);mockNow+=step;await Promise.all(pages.map(p=>p.clock.fastForward(step)));await new Promise(resolve=>setTimeout(resolve,12));ms-=step;}
}
const footballAssignment=side=>side==='analytics'?{type:'analytics',league:'NFL',eventId:'401999001',away:'Las Vegas Raiders',home:'Denver Broncos',touchdownFX:{enabled:true},liveSync:10}:{type:'team',game:'nfl-401999001',eventId:'401999001',team:side==='left'?'Las Vegas Raiders':'Denver Broncos',touchdownFX:{enabled:true},liveSync:10,updatedAt:1};
const hockeyAssignment=side=>side==='analytics'?{type:'analytics',league:'NHL',eventId:'401999002',away:'New York Rangers',home:'Boston Bruins',nhlGoalFX:{enabled:true},liveSync:10}:{type:'team',game:'nhl-401999002',eventId:'401999002',team:side==='left'?'New York Rangers':'Boston Bruins',nhlGoalFX:{enabled:true},liveSync:10,updatedAt:2};
const pages=[],contexts=[];
async function assign(page,side,value){await page.evaluate(({side,value})=>window.__MOCK_ASSIGN__['screens/'+side](value),{side,value});}
try{
 // Exercise the production default transport independently of legacy Render fixtures.
 {
  const edgeEvent='401999098',edgePages=[],edgeContexts=[],savedNow=mockNow;
  feeds.set(edgeEvent,football({event:edgeEvent}));
  try{
   for(const side of ['left','right','analytics']){
    const ctx=await context();contexts.push(ctx);edgeContexts.push(ctx);
    const page=await ctx.newPage();edgePages.push(page);page.on('pageerror',e=>errors.push(String(e)));
    const time=new Date(mockNow);await page.clock.install({time});await page.clock.pauseAt(time);
    await page.goto(base+'/'+(side==='analytics'?'analytics-tv.html':side+'.html')+'?cinematicFx=0&fxRelease='+release);
    await until(page,side=>!!window.__MOCK_ASSIGN__['screens/'+side],side);
    await page.evaluate(()=>{const fx=window.ManCaveTouchdownFX,original=fx.mount;fx.mount=(...args)=>{window.__FX_STARTS__.push({at:Date.now(),event:args[2].id});return original(...args);};});
    const assignment=footballAssignment(side);assignment.eventId=edgeEvent;if(side!=='analytics')assignment.game='nfl-'+edgeEvent;
    // Do not advance the mocked server clock while the initial clock request is in flight.
    await page.clock.setSystemTime(new Date(mockNow));
    await assign(page,side,assignment);
    await until(page,()=>window.ManCaveGameDayFX.getState().status==='watching'&&window.ManCaveRealtimeFeed.diagnostics().sourceTransport==='cloudflare-shared-json');
    assert.equal(await page.evaluate(()=>window.ManCaveRealtimeFeed.diagnostics().clockOffsetMs),0,'Frozen browser/server clock baseline');
    assert.equal(await page.evaluate(()=>window.ManCaveSync.delay),10,'Preserve the configured broadcast delay');
    assert.equal(await page.evaluate(()=>window.ManCaveEventDiagnostics.snapshot().feed.sourceTransport),'cloudflare-shared-json','Receiver reports actual Cloudflare source');
   }
   await advance(edgePages,5000);
   feeds.set(edgeEvent,football({event:edgeEvent,score:6,plays:['edge-td']}));
   await advance(edgePages,5000);
   for(const p of edgePages)await until(p,()=>window.ManCaveGameDayFX.getState().queued===1);
   const target=due(edgeEvent);
   await advance(edgePages,Math.max(0,target-mockNow-2));
   for(const p of edgePages)assert.equal(await p.evaluate(()=>window.__FX_STARTS__.length),0,'Cloudflare celebration must not start early');
   await advance(edgePages,2);
   for(const p of edgePages)await until(p,()=>window.ManCaveGameDayFX.getState().showing);
   const starts=await Promise.all(edgePages.map(p=>p.evaluate(()=>window.__FX_STARTS__[0].at)));
   assert.equal(new Set(starts).size,1,'Cloudflare default: identical three-screen release');
   for(const p of edgePages){assert.equal(await p.frameLocator('#board').locator('.tdfx').count(),1);assert.equal(await p.frameLocator('#board').locator('#original-board').count(),1);}
   await advance(edgePages,8005);
   for(const p of edgePages){assert.equal(await p.frameLocator('#board').locator('.tdfx').count(),0);assert.equal(await p.evaluate(()=>window.__FX_STARTS__.length),1);}
   console.log('PASS default Cloudflare receiver: three-screen touchdown release, original boards retained, no early start or duplicates');
   const analytics=edgePages[2];
   await assign(analytics,'analytics',hockeyAssignment('analytics'));
   await until(analytics,()=>document.getElementById('board').getAttribute('src')?.includes('nhl-six-panel-live-review-v1.html'));
   const nhlSrc=await analytics.locator('#board').getAttribute('src');
   assert.equal(new URL(nhlSrc,base+'/').searchParams.get('nhlFeed'),'cloudflare');
   assert.equal(await analytics.evaluate(()=>window.ManCaveSync.delay),10);
   console.log('PASS normal Analytics assignment activates official NHL Cloudflare route with Live Sync');
  }finally{for(const ctx of edgeContexts){await ctx.close();contexts.splice(contexts.indexOf(ctx),1);}feeds.delete(edgeEvent);journal.delete(edgeEvent);mockNow=savedNow;}
 }
 // Historical SSE and polling fixtures intentionally select the rollback transport.
 for(const side of ['left','right','analytics']){
  const ctx=await context();contexts.push(ctx);const page=await ctx.newPage();pages.push(page);page.on('pageerror',e=>errors.push(String(e)));
  const time=new Date('2026-12-09T15:00:00Z');await page.clock.install({time});await page.clock.pauseAt(new Date(time.getTime()+1000));
  await page.goto(base+'/'+(side==='analytics'?'analytics-tv.html':side+'.html')+'?cinematicFx=0&feed=render&realtime=0&fxRelease='+release);
  await until(page,side=>!!window.__MOCK_ASSIGN__['screens/'+side],side);
  await page.evaluate(()=>{
   for(const name of ['ManCaveTouchdownFX','ManCaveNHLGoalFX']){
    const original=window[name].mount;
    window[name].mount=(...args)=>{window.__FX_STARTS__.push({kind:name,at:Date.now(),event:args[2].id});return original(...args);};
   }
  });
  await assign(page,side,footballAssignment(side));
 }
 await advance(pages,4001);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().status==='watching');
 feeds.set('401999001',football({score:6,plays:['td-1']}));
 await advance(pages,5000);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().queued===1);
 await advance(pages,Math.max(0,due('401999001')-mockNow-2));
 for(const p of pages)assert.equal((await p.evaluate(()=>window.__FX_STARTS__)).length,0,'No celebration before shared delay');
 await advance(pages,2);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().showing);
 const starts=await Promise.all(pages.map(p=>p.evaluate(()=>window.__FX_STARTS__[0].at)));
 assert.equal(new Set(starts).size,1,'All three receivers start on the same UTC slot plus master delay');
 for(const p of pages){const d=await p.evaluate(()=>window.ManCaveEventDiagnostics.snapshot());assert.ok(d.events.some(x=>x.stage==='detected'&&x.event==='td-1'));assert.ok(d.events.some(x=>x.stage==='mounted'&&x.event==='td-1'&&Number.isFinite(x.lateMs)));}
 for(let i=0;i<pages.length;i++){
  const p=pages[i],frame=p.frameLocator('#board');
  assert.equal(await frame.locator('.tdfx').count(),1);
  assert.equal(await frame.locator('#original-board').count(),1,'Underlying board is retained');
  if(i===2){
   assert.match(await frame.locator('.tdfx-name').textContent(),/Courtland\s*Sutton/i);
   await until(p,()=>document.getElementById('board').contentDocument.querySelector('.tdfx-player')?.src.includes('/teamlogos/'));
  }else assert.equal(await frame.locator('.tdfx-wing-logo img').count(),1);
 }
 await advance(pages,8005);
 for(const p of pages){assert.equal(await p.frameLocator('#board').locator('.tdfx').count(),0);assert.equal((await p.evaluate(()=>window.__MOCK_WRITES__)).length,0);}
 console.log('PASS touchdown receivers: matched UTC start across both wings and Analytics, master delay, scoring receiver headshot fallback, eight-second cleanup, original boards and zero real Firebase writes');

 feeds.set('401999001',football({score:12,plays:['td-1','td-2']}));await advance(pages,2000);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().queued===1);
 for(let i=0;i<pages.length;i++)await assign(pages[i],['left','right','analytics'][i],{...footballAssignment(['left','right','analytics'][i]),touchdownFX:{enabled:false}});
 await advance(pages,20000);
 for(const p of pages){assert.equal((await p.evaluate(()=>window.__FX_STARTS__)).length,1);assert.equal(await p.evaluate(()=>window.ManCaveGameDayFX.getState().queued),0);}
 console.log('PASS disable: pending football effects cancel immediately and do not replay');

 for(let i=0;i<pages.length;i++)await assign(pages[i],['left','right','analytics'][i],hockeyAssignment(['left','right','analytics'][i]));
 await until(pages[2],()=>document.getElementById('board').getAttribute('src')?.includes('nhl-six-panel-live-review-v1.html'));
 assert.equal(new URL(await pages[2].locator('#board').getAttribute('src'),base+'/').searchParams.has('nhlFeed'),false,'Explicit Render rollback retains legacy NHL route');
 await advance(pages,5000);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().status==='watching');
 feeds.set('401999002',hockey({score:1,plays:['reversed-goal']}));await advance(pages,5000);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().queued===1);
 feeds.set('401999002',hockey());await advance(pages,5000);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().queued===0);
 await advance(pages,10000);
 for(const p of pages)assert.equal((await p.evaluate(()=>window.__FX_STARTS__)).length,1,'Overturned goals must cancel during broadcast delay');
 feeds.set('401999002',hockey({score:1,plays:['goal-2']}));await advance(pages,5000);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().queued===1);
 await advance(pages,Math.max(0,due('401999002')-mockNow)+1);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().showing);
 const hockeyStarts=await Promise.all(pages.map(p=>p.evaluate(()=>window.__FX_STARTS__.at(-1).at)));
 assert.equal(new Set(hockeyStarts).size,1);
 for(let i=0;i<pages.length;i++){
  const root=pages[i].frameLocator('#board');assert.equal(await root.locator('.nhlgfx').count(),1);
  assert.equal(await root.locator('.goalLamp').count(),1);assert.equal(await root.locator('.coneLights').count(),1);
  if(i<2)assert.equal(await root.locator('.teamLogo').evaluate(el=>getComputedStyle(el).animationName),'none');
  assert.equal(await root.locator('audio,video').count(),0);
 }
 await advance(pages,8000);
 for(const p of pages)assert.equal(await p.frameLocator('#board').locator('.nhlgfx').count(),0);
 console.log('PASS NHL receivers: score-correction cancellation, common delayed start, stationary centered team logos, moving spotlights, goal lamps, no audio, eight-second return');

 failed=true;await advance(pages,5000);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().status==='feed-retrying');
 failed=false;await advance(pages,5000);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().status==='watching');
 feeds.set('401999002',hockey({score:2,plays:['goal-2','goal-3']}));await advance(pages,5000);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().queued===1);
 for(let i=0;i<pages.length;i++)await assign(pages[i],['left','right','analytics'][i],i===2?{type:'broncos-moments',mode:'single',moment:0,updatedAt:3}:{type:'broncos-legends',view:'static',legend:'john-elway',updatedAt:3});
 const before=requests;await advance(pages,20000);
 assert.equal(requests,before,'Idle artwork must not keep polling game scores');
 for(const p of pages){assert.equal(await p.evaluate(()=>window.ManCaveGameDayFX.getState().queued),0);assert.equal((await p.evaluate(()=>window.__FX_STARTS__)).length,2);}
 assert.deepEqual(errors,[]);
 console.log('PASS runtime: network retry, no duplicate goals, no polling or delayed effects after switching to Legends/Moments');

 // Full three-receiver interception regression: no next drive yet, scores unchanged.
 const intBase=football({abbr:'NE'});
 intBase.drives={previous:[],current:{id:'live-drive',team:{id:'13'},plays:[]}};
 feeds.set('401999001',intBase);
 // Reassignment from a legacy sender can omit touchdownFX. It must stay enabled by default.
 for(let i=0;i<pages.length;i++){const value=footballAssignment(['left','right','analytics'][i]);delete value.touchdownFX;await assign(pages[i],['left','right','analytics'][i],value);}
 await advance(pages,5000);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().status==='watching');
 const intPlay={id:'live-interception',type:{text:'Interception'},text:'Pass intercepted by J. Jones',period:{number:1},clock:{displayValue:'08:21'}};
 const intNext=structuredClone(intBase);
 intNext.drives={previous:[{id:'live-drive',team:{id:'13'},result:'Interception',plays:[intPlay]}]};
 const countBefore=await Promise.all(pages.map(p=>p.evaluate(()=>window.__FX_STARTS__.length)));
 feeds.set('401999001',intNext);
 await advance(pages,5000);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().queued===1);
 await advance(pages,Math.max(0,due('401999001')-mockNow)+1);
 for(const p of pages)await until(p,()=>window.ManCaveGameDayFX.getState().showing);
 const intStarts=await Promise.all(pages.map(p=>p.evaluate(()=>window.__FX_STARTS__.at(-1).at)));
 assert.equal(new Set(intStarts).size,1,'Interception synchronized on three receivers');
 for(let i=0;i<pages.length;i++){
  const f=pages[i].frameLocator('#board');assert.equal(await f.locator('.tdfx-turnover').count(),1);
  if(i===2)assert.match(await f.locator('.tdfx-turnover h2').textContent(),/INTERCEPTION/);
  else assert.equal(await f.locator('.tdfx-turnover svg[aria-label="PICKED OFF!"]').count(),1);
  assert.equal((await pages[i].evaluate(()=>window.__FX_STARTS__.length)),countBefore[i]+1);
 }
 await advance(pages,8005);
 for(const p of pages)assert.equal(await p.frameLocator('#board').locator('.tdfx-turnover').count(),0);
 assert.deepEqual(errors,[]);
 console.log('PASS interception receivers: same shared start, approved wing FX, analytics detail, eight-second cleanup, no next drive required');

 // Exercise every remaining scoring/turnover renderer and NHL special at the actual shared release.
 for(const [i,spec] of [
  ['nfl','pick6',6,'Interception Return Touchdown','Courtland Sutton 32 Yd Interception Return',8000],
  ['nfl','fieldgoal',3,'Field Goal','Courtland Sutton 42 Yd Field Goal',8000],
  ['nfl','safety',2,'Safety','Safety',8000],
  ['nfl','fum',0,'Fumble Recovery','Fumble recovered by defense',8000],
  ['nfl','downs',0,'Pass Incompletion','Incomplete on fourth down',8000],
  ['cfb','touchdown',6,'Rushing Touchdown','Courtland Sutton 12 Yd Run',8000],
  ['cfb','pick6',6,'Interception Return Touchdown','Courtland Sutton 32 Yd Interception Return',8000],
  ['cfb','fieldgoal',3,'Field Goal','Courtland Sutton 42 Yd Field Goal',8000],
  ['cfb','safety',2,'Safety','Safety',8000],
  ['cfb','int',0,'Interception','Pass intercepted by defense',8000],
  ['cfb','fum',0,'Fumble Recovery','Fumble recovered by defense',8000],
  ['cfb','downs',0,'Pass Incompletion','Incomplete on fourth down',8000],
  ['nhl','pp',1,'Goal','David Pastrnak scores power play goal',5000],
  ['nhl','hat',3,'Goal','David Pastrnak scores wrist shot goal',10000],
  ['nhl','goal',1,'Goal','David Pastrnak scores wrist shot goal',8000,1300],
  ['nhl','pp',1,'Goal','David Pastrnak scores power play goal',5000,1300],
  ['nhl','hat',3,'Goal','David Pastrnak scores wrist shot goal',10000,1300],
  ['nfl','touchdown',6,'Rushing Touchdown','Courtland Sutton 12 Yd Run',8000,750],
  ['nfl','fum',0,'Fumble Recovery','Fumble recovered by defense',8000,750],
  ['cfb','fieldgoal',3,'Field Goal','Courtland Sutton 42 Yd Field Goal',8000,1200],
  ['cfb','int',0,'Interception','Pass intercepted by defense',8000,1200]
 ].entries()){
  const [league,kind,points,type,description,duration,offset=0]=spec,ev=String(401999100+i),hockeyGame=league==='nhl',abbr=league==='cfb'?'ARIZ':'DEN';
  const baseData=hockeyGame?hockey({event:ev,score:kind==='hat'?2:0,plays:kind==='hat'?['first','second']:[]}):football({event:ev,league,abbr});
  if(!hockeyGame)baseData.drives={previous:[],current:{id:'a',team:{id:'13'},plays:[]}};
  feeds.set(ev,baseData);
  for(let j=0;j<pages.length;j++){
   const side=['left','right','analytics'][j],assignment=hockeyGame?hockeyAssignment(side):footballAssignment(side);
   assignment.eventId=ev;if(side==='analytics')assignment.league=league==='cfb'?'NCAAF':league.toUpperCase();else assignment.game=league+'-'+ev;
   assignment.nhlGoalFX={enabled:true,analyticsOffsetMs:hockeyGame?offset:1300};
   assignment.touchdownFX={enabled:true,nflAnalyticsOffsetMs:league==='nfl'?offset:league==='cfb'?750:2000,cfbAnalyticsOffsetMs:league==='cfb'?offset:league==='nfl'?1200:2000};
   await assign(pages[j],side,assignment);
  }
  await advance(pages,5000);
  for(const page of pages)await until(page,()=>window.ManCaveGameDayFX.getState().status==='watching');
  let next;
  if(hockeyGame){
   next=hockey({event:ev,score:points,plays:kind==='hat'?['first','second','third']:[kind]});
   next.scoringPlays.at(-1).text=description;
   if(kind==='hat')next.scoringPlays.forEach((p,j)=>p.clock={displayValue:['12:00','10:00','08:00'][j]});
  }else if(points){
   next=football({event:ev,league,abbr,score:points,plays:[kind]});Object.assign(next.scoringPlays[0],{type:{text:type},text:description,scoreValue:points});
  }else{
   next=structuredClone(baseData);next.drives={previous:[{id:'a',team:{id:'13'},result:kind==='fum'?'Fumble':kind==='int'?'INT':'Downs',plays:[{id:kind,type:{text:type},text:description,start:{down:4},period:{number:2},clock:{displayValue:'03:45'}}]}],current:{id:'b',team:{id:'7'}}};
  }
  const counts=await Promise.all(pages.map(p=>p.evaluate(()=>window.__FX_STARTS__.length)));
  feeds.set(ev,next);await advance(pages,5000);
  for(const page of pages)await until(page,()=>window.ManCaveGameDayFX.getState().queued===1);
  await advance(pages,Math.max(0,due(ev)-mockNow-1));
  for(let j=0;j<pages.length;j++)assert.equal(await pages[j].evaluate(()=>window.__FX_STARTS__.length),counts[j],league+' '+kind+' early');
  await advance(pages,1);
  for(const page of pages.slice(0,2))await until(page,()=>window.ManCaveGameDayFX.getState().showing);
  if(offset){assert.equal(await pages[2].evaluate(()=>window.ManCaveGameDayFX.getState().showing),false);await advance(pages,offset);}
  await until(pages[2],()=>window.ManCaveGameDayFX.getState().showing);
  const starts=await Promise.all(pages.map(p=>p.evaluate(()=>window.__FX_STARTS__.at(-1).at)));assert.equal(starts[0],starts[1]);assert.equal(starts[2]-starts[0],offset,league+' '+kind+' calibrated release');
  for(const page of pages)assert.equal(await page.evaluate(()=>window.ManCaveSync.delay),10);
  const selector=hockeyGame?'.nhlgfx':'.tdfx';
  for(const page of pages)assert.equal(await page.frameLocator('#board').locator(selector).count(),1);
  await advance(pages,duration-100-offset);
  for(const page of pages)assert.equal(await page.frameLocator('#board').locator(selector).count(),1,league+' '+kind+' duration');
  await advance(pages,110);
  if(offset){for(const page of pages.slice(0,2))assert.equal(await page.frameLocator('#board').locator(selector).count(),0);assert.equal(await pages[2].frameLocator('#board').locator(selector).count(),1);await advance(pages,offset);}
  for(let j=0;j<pages.length;j++){assert.equal(await pages[j].frameLocator('#board').locator(selector).count(),0);assert.equal(await pages[j].evaluate(()=>window.__FX_STARTS__.length),counts[j]+1);}
  console.log('PASS takeover timing',league,kind,duration+'ms','Analytics offset '+offset+'ms; all three receivers, no early start, no duplicate, automatic cleanup');
 }




 // Fast-path regression: no intentional delay, exact real ESPN interception type,
 // and one receiver briefly between documents when the celebration is due.
 const zeroEvent='401999299',zeroBase=football({event:zeroEvent,abbr:'NE'});
 zeroBase.drives={previous:[],current:{id:'zero-drive',team:{id:'13'},plays:[]}};
 feeds.set(zeroEvent,zeroBase);
 for(let j=0;j<pages.length;j++){
  const side=['left','right','analytics'][j],assignment=footballAssignment(side);assignment.eventId=zeroEvent;assignment.liveSync=0;if(side!=='analytics')assignment.game='nfl-'+zeroEvent;await assign(pages[j],side,assignment);
 }
 await advance(pages,5000);
 for(const page of pages)await until(page,()=>window.ManCaveGameDayFX.getState().status==='watching');
 const zeroNext=structuredClone(zeroBase);
 zeroNext.drives.current.plays=[{id:'zero-int',type:{text:'Pass Interception Return'},text:'Pass intercepted by defense',period:{number:2},clock:{displayValue:'07:09'}}];
 const zeroCounts=await Promise.all(pages.map(p=>p.evaluate(()=>window.__FX_STARTS__.length)));
 feeds.set(zeroEvent,zeroNext);await advance(pages,3000);
 for(const page of pages)await until(page,()=>window.ManCaveGameDayFX.getState().queued===1);
 const releaseAt=journal.get(zeroEvent).at(-1).releaseAt;
 await pages[0].evaluate(()=>Object.defineProperty(document.getElementById('board'),'contentDocument',{configurable:true,get:()=>null}));
 await advance(pages,Math.max(0,releaseAt-mockNow)+1);
 for(const page of pages.slice(1))await until(page,()=>window.ManCaveGameDayFX.getState().showing);
 assert.equal(await pages[0].evaluate(()=>window.ManCaveGameDayFX.getState().queued),1,'Temporarily unavailable iframe retains event');
 await pages[0].evaluate(()=>delete document.getElementById('board').contentDocument);
 await advance(pages,250);
 await until(pages[0],()=>window.ManCaveGameDayFX.getState().showing);
 for(let j=0;j<pages.length;j++)assert.equal(await pages[j].evaluate(()=>window.__FX_STARTS__.length),zeroCounts[j]+1);
 await advance(pages,8000);
 for(const page of pages)assert.equal(await page.frameLocator('#board').locator('.tdfx-turnover').count(),0);
 console.log('PASS zero-delay actual ESPN interception type and receiver-ready retry within original shared window');


 // Run actual NFL board frames with a mocked push transport, not placeholder frames.
 const realtimeEvent='401999001',realtimePages=[];
 for(const side of ['left','right','analytics']){
  const ctx=await context({width:1920,height:1080},{[side]:{...footballAssignment(side),liveSync:0}});contexts.push(ctx);
  await ctx.unroute('**/team-board.html?*');await ctx.unroute('**/analytics-32-inch-*.html?*');
  await ctx.addInitScript(()=>{
   window.__PUSH_STREAMS__=[];
   window.EventSource=class{
    constructor(url){this.url=url;this.handlers={};window.__PUSH_STREAMS__.push(this)}
    addEventListener(name,fn){this.handlers[name]=fn}
    close(){this.closed=true}
   };
  });
  await ctx.route('https://man-cave-realtime-engine.onrender.com/realtime/v1/clock',r=>r.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({serverNow:mockNow})}));
  const page=await ctx.newPage();realtimePages.push(page);const t=new Date(mockNow);await page.clock.install({time:t});await page.clock.pauseAt(t);
  await page.goto(base+'/'+(side==='analytics'?'analytics-tv.html':side+'.html')+'?cinematicFx=0&feed=render&fxRelease='+release);
  await until(page,()=>window.__PUSH_STREAMS__.some(x=>!x.closed&&x.handlers.football));
  await page.frameLocator('#board').locator('body').waitFor({state:'attached'});
  await page.waitForFunction(()=>{const w=document.getElementById('board').contentWindow;return w?.ManCaveSync?.managed===true});
 }
 const push=async(d,seq)=>{for(const page of realtimePages)await page.evaluate(({d,seq,event})=>{
  const packet={league:'nfl',event,serverNow:seq,provider:{mode:'primary'},snapshots:[{seq,releaseAt:seq+2000,summary:d}]};
  window.__PUSH_STREAMS__.filter(s=>!s.closed).forEach(s=>s.handlers.football?.({data:JSON.stringify(packet)}));
 },{d,seq,event:realtimeEvent})};
 const matchNames=d=>{
  const comp=d.header.competitions[0];comp.date='2026-12-09T15:00:00Z';comp.status.period=3;comp.status.displayClock='0:19';
  for(const x of comp.competitors)x.team.displayName=x.homeAway==='home'?'Denver Broncos':'Las Vegas Raiders';
  d.situation={possession:'7',down:1,distance:10};
  const home=d.boxscore.players[0];home.statistics[0].name='passing';home.statistics[0].keys=['passingYards'];home.statistics[0].athletes.forEach((x,i)=>{x.athlete.position={abbreviation:i===0?'QB':'WR'};x.stats=['20']});
  const away=comp.competitors.find(x=>x.homeAway==='away').team;
  d.boxscore.players.push({team:away,statistics:[{name:'defensive',keys:['totalTackles'],athletes:[{athlete:{id:'101',displayName:'Fixture Defender',position:{abbreviation:'LB'}},stats:['2']}]}]});
  d.boxscore.teams=comp.competitors.map(x=>({team:x.team,statistics:[]}));
  d.drives.previous=[];d.drives.current.id='fixture-drive';d.drives.current.team={id:'7'};
  return d;
 };
 const b=matchNames(football());await push(b,mockNow);await advance(realtimePages,2100);
 const newSeq=mockNow;const n=matchNames(football({score:6,plays:['push-td']}));await push(n,newSeq);await advance(realtimePages,2100);
 for(let i=0;i<realtimePages.length;i++){
  const page=realtimePages[i];await until(page,({i,seq})=>{const w=document.getElementById('board').contentWindow;return (i===2?w.__ManCaveAnalyticsSync:w.__LR_NFL_SYNC__)?.snapshotSeq===seq},{i,seq:newSeq});
  assert.equal(await page.evaluate(()=>window.__PUSH_STREAMS__.filter(x=>!x.closed).length),1,'One shared push stream per receiver');
  assert.equal(await page.evaluate(()=>window.ManCaveGameDayFX.getState().transport),'push');
 }
 console.log('PASS NFL real board frames: identical push snapshot sequence across wings and Analytics, one stream per receiver');
 // Real ESPN opponent-recovery shape: first published during current drive,
 // timestamp is deliberately older than 30s, next drive has not started.
 await advance(realtimePages,8000);
 const fum=structuredClone(n);fum.drives.current={id:'opponent-drive',team:{id:'13'},plays:[{id:'4018731092955',type:{id:'29',text:'Fumble Recovery (Opponent)'},text:'(Shotgun) K.Cousins FUMBLES (Aborted) at MIN 36, RECOVERED by NE-K.Byard at MIN 39.',period:{number:3},clock:{displayValue:'0:19'},start:{down:3,distance:3,team:{id:'13'}},end:{down:1,distance:10,team:{id:'7'}},wallclock:new Date(mockNow-45000).toISOString()}]};
 await push(fum,mockNow);await advance(realtimePages,2100);
 for(const p of realtimePages){await until(p,()=>window.ManCaveGameDayFX.getState().lastEvent==='4018731092955'&&window.ManCaveGameDayFX.getState().showing);assert.equal(await p.frameLocator('#board').locator('.tdfx-turnover').count(),1)}
 console.log('PASS actual opponent recovery schema: delayed wallclock, no next drive, all three receivers display fumble takeover');
 await advance(realtimePages,8000);
 const fourth=structuredClone(fum);
 fourth.scoreboardSituation={down:4,distance:4,possession:'7',downDistanceText:'4th & 4 at LV 30',lastPlay:{id:'new-run',type:{text:'Rush'},text:'Rushing play'}};
 fourth.scoreboardStatus={period:3,displayClock:'3:45',type:{state:'in'}};
 fourth.situation=fourth.scoreboardSituation;
 await push(fourth,mockNow);await advance(realtimePages,2100);
 for(const p of realtimePages.slice(0,2))assert.equal(await p.frameLocator('#board').locator('.band').textContent(),'4TH DOWN');
 const fg=structuredClone(fourth);fg.header.competitions[0].competitors.find(x=>x.homeAway==='home').score='9';
 fg.scoringPlays.push({id:'4018731093089',type:{id:'59',text:'Field Goal Good',abbreviation:'FG'},text:'Andy Borregales 60 Yd Field Goal',team:{id:'7'},scoringPlay:true,scoreValue:3,period:{number:4},clock:{displayValue:'14:56'}});
 await push(fg,mockNow);await advance(realtimePages,2100);
 for(const p of realtimePages){await until(p,()=>window.ManCaveGameDayFX.getState().lastEvent==='4018731093089'&&window.ManCaveGameDayFX.getState().showing);assert.equal(await p.frameLocator('#board').locator('.tdfx').count(),1)}
 console.log('PASS live fourth-down scoreboard situation and actual field-goal scoring schema on shared push feed');
 await advance(realtimePages,8000);
 const coreBase=structuredClone(fg);coreBase.coreConfirmedEvents=[];
 await push(coreBase,mockNow);await advance(realtimePages,2100);
 const core=structuredClone(coreBase);core.scoreboardScores={'7':'12','13':'0'};
 core.coreConfirmedEvents=[{kind:'score',team:'7',play:{id:realtimeEvent+'9920',type:{text:'Field Goal Good'},text:'Fixture Kicker 45 Yd Field Goal',team:{id:'7'},homeScore:12,awayScore:0,scoreValue:3,wallclock:new Date(mockNow).toISOString()}}];
 await push(core,mockNow);await advance(realtimePages,2100);
 for(const p of realtimePages)await until(p,()=>window.ManCaveGameDayFX.getState().lastEvent==='4019990019920'&&window.ManCaveGameDayFX.getState().showing);
 await advance(realtimePages,8000);
 const catchup=structuredClone(core);catchup.coreConfirmedEvents=[];catchup.header.competitions[0].competitors.find(x=>x.homeAway==='home').score='12';catchup.scoringPlays.push({...core.coreConfirmedEvents[0].play,scoringPlay:true});
 await push(catchup,mockNow);await advance(realtimePages,2100);
 for(const p of realtimePages)assert.equal(await p.frameLocator('#board').locator('.tdfx').count(),0,'Summary catchup must not replay Core field goal');
 console.log('PASS verified Core field goal before summary and no duplicate on summary catchup');
 // Real football receivers must recover automatically without replaying a missed touchdown.
 feeds.set(realtimeEvent,catchup);
 for(const page of realtimePages)await page.evaluate(event=>{const p={league:'nfl',event,provider:{mode:'degraded'},snapshots:[]};window.__PUSH_STREAMS__.filter(x=>!x.closed).forEach(x=>x.handlers.football?.({data:JSON.stringify(p)}));},realtimeEvent);
 for(const page of realtimePages)await until(page,event=>window.ManCaveRealtimeFeed.health('nfl',event)==='fallback',realtimeEvent);
 await advance(realtimePages,6500);
 for(const page of realtimePages)await until(page,()=>window.__PUSH_STREAMS__.length>=2&&window.__PUSH_STREAMS__.filter(x=>!x.closed).length===1);
 const missed=structuredClone(catchup);missed.header.competitions[0].competitors.find(x=>x.homeAway==='home').score='18';
 missed.scoringPlays.push({id:realtimeEvent+'9991',type:{text:'Rushing Touchdown'},text:'Fixture Runner 12 Yd Run',team:{id:'7'},homeScore:18,awayScore:0,scoreValue:6,scoringPlay:true,period:{number:4},clock:{displayValue:'10:00'}});
 const restoredSeq=mockNow;await push(missed,restoredSeq);await advance(realtimePages,2400);
 for(let i=0;i<realtimePages.length;i++){const page=realtimePages[i];await until(page,({i,seq})=>{const w=document.getElementById('board').contentWindow;return (i===2?w.__ManCaveAnalyticsSync:w.__LR_NFL_SYNC__)?.snapshotSeq===seq},{i,seq:restoredSeq});assert.equal(await page.evaluate(()=>window.ManCaveGameDayFX.getState().transport),'push');assert.equal(await page.frameLocator('#board').locator('.tdfx').count(),0,'Recovery baseline cannot replay missed TD');}
 const nextTD=structuredClone(missed);nextTD.header.competitions[0].competitors.find(x=>x.homeAway==='home').score='24';nextTD.scoringPlays.push({...missed.scoringPlays.at(-1),id:realtimeEvent+'9992',homeScore:24,clock:{displayValue:'09:30'}});
 await push(nextTD,mockNow);await advance(realtimePages,2400);
 for(const page of realtimePages)await until(page,event=>window.ManCaveGameDayFX.getState().lastEvent===event+'9992'&&window.ManCaveGameDayFX.getState().showing,realtimeEvent);
 console.log('PASS NFL actual three-receiver recovery: missed touchdown stays silent, next touchdown animates');
 const footballFinal=structuredClone(nextTD);footballFinal.header.competitions[0].status={period:4,displayClock:'0:00',type:{state:'post',completed:true}};delete footballFinal.scoreboardStatus;delete footballFinal.scoreboardSituation;
 await push(footballFinal,mockNow);await advance(realtimePages,8500);
 assert.equal(await realtimePages[0].frameLocator('#board').locator('.band').textContent(),'RAIDER NATION');
 assert.equal(await realtimePages[1].frameLocator('#board').locator('.band').textContent(),'BRONCOS COUNTRY');
 // Explicitly reproduce the Vikings final-game banner from the reported TV.
 const vikingsRally=await realtimePages[0].evaluate(d=>{const w=document.getElementById('board').contentWindow;w.setFootballBand(d,null,{team:{abbreviation:'MIN',name:'Vikings'}},'final');return w.document.querySelector('.band').textContent;},footballFinal);
 assert.equal(vikingsRally,'SKOL VIKINGS');
 console.log('PASS completed NFL game retains team rally, including SKOL VIKINGS');



 // Actual college football wings, six-panel Analytics and Game Day FX on one shared stream.
 const collegeEvent='401999126',collegePages=[];
 for(const side of ['left','right','analytics']){
  const a={...footballAssignment(side),eventId:collegeEvent,liveSync:0};
  if(side==='analytics'){a.league='NCAAF';a.home='Arizona Wildcats';a.away='Arizona State Sun Devils';}
  else {a.game='cfb-'+collegeEvent;a.team=side==='left'?'Arizona State Sun Devils':'Arizona Wildcats';}
  const ctx=await context({width:1920,height:1080},{[side]:a});contexts.push(ctx);
  await ctx.unroute('**/team-board.html?*');await ctx.unroute('**/analytics-32-inch-*.html?*');
  await ctx.addInitScript(()=>{window.__PUSH_STREAMS__=[];window.EventSource=class{constructor(url){this.url=url;this.handlers={};window.__PUSH_STREAMS__.push(this)}addEventListener(name,fn){this.handlers[name]=fn}close(){this.closed=true}}});
  await ctx.route('https://man-cave-realtime-engine.onrender.com/realtime/v1/clock',r=>r.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({serverNow:mockNow})}));
  const page=await ctx.newPage();collegePages.push(page);const t=new Date(mockNow);await page.clock.install({time:t});await page.clock.pauseAt(t);
  await page.goto(base+'/'+(side==='analytics'?'analytics-tv.html':side+'.html')+'?cinematicFx=0&feed=render&fxRelease='+release);
  await until(page,()=>window.__PUSH_STREAMS__.some(x=>!x.closed&&x.handlers.football&&x.url.includes('/college-football/')));
  await page.waitForFunction(()=>{const w=document.getElementById('board').contentWindow;return w?.ManCaveSync?.managed===true});
 }
 const collegeFixture=(score=0)=>{const d=football({event:collegeEvent,league:'cfb',abbr:'ARIZ',score,plays:score?['college-td']:[]});const comp=d.header.competitions[0];comp.date='2026-12-09T15:00:00Z';comp.status.period=2;comp.status.displayClock='03:45';
 for(const x of comp.competitors)x.team.displayName=x.homeAway==='home'?'Arizona Wildcats':'Arizona State Sun Devils';
 d.situation=d.scoreboardSituation={possession:'7',down:4,distance:2,downDistanceText:'4th & 2'};
 d.scoreboardStatus=comp.status;
 d.boxscore.teams=comp.competitors.map(x=>({team:x.team,statistics:[]}));
 d.drives.current.team={id:'7'};return d;};
 const pushCollege=async(d,seq)=>{for(const page of collegePages)await page.evaluate(({d,seq,event})=>{const packet={league:'cfb',event,serverNow:seq,provider:{mode:'primary'},snapshots:[{seq,releaseAt:seq+2000,summary:d}]};window.__PUSH_STREAMS__.filter(s=>!s.closed).forEach(s=>s.handlers.football?.({data:JSON.stringify(packet)}));},{d,seq,event:collegeEvent})};
 await pushCollege(collegeFixture(),mockNow);await advance(collegePages,2100);
 const collegeSeq=mockNow;await pushCollege(collegeFixture(6),collegeSeq);await advance(collegePages,2100);
 for(let i=0;i<collegePages.length;i++){const page=collegePages[i];await until(page,({i,seq})=>{const w=document.getElementById('board').contentWindow;return (i===2?w.__ManCaveAnalyticsSync:w.__LR_FOOTBALL_SYNC__)?.snapshotSeq===seq},{i,seq:collegeSeq});assert.equal(await page.evaluate(()=>window.__PUSH_STREAMS__.filter(x=>!x.closed).length),1);assert.equal(await page.evaluate(()=>window.ManCaveGameDayFX.getState().transport),'push');await until(page,()=>window.ManCaveGameDayFX.getState().showing);}
 console.log('PASS NCAA football actual three-board push snapshots and synchronized touchdown takeover');

 // MLB actual wings and analytics: shared inning, count, bases and scores.
 const mlbEvent='401999127',mlbPages=[];
 const baseballTeams=[{id:'2',abbreviation:'BOS',displayName:'Boston Red Sox',name:'Red Sox',color:'bd3039'},{id:'10',abbreviation:'NYY',displayName:'New York Yankees',name:'Yankees',color:'132448'}];
 function mlbFixture(score=0){
  const competitors=baseballTeams.map((team,i)=>({team,homeAway:i?'home':'away',score:String(i?0:score),linescores:[{value:i?0:score}]}));
  const status={period:5,type:{state:'in',shortDetail:'Top 5th'}};
  const batter={id:'100',displayName:'Fixture Batter'},pitcher={id:'200',displayName:'Fixture Pitcher'};
  const players=baseballTeams.map((team,i)=>({team,statistics:[{name:'batting',keys:['hits','atBats','homeRuns','runsBattedIn'],labels:['H','AB','HR','RBI'],athletes:[{athlete:{id:String(100+i),displayName:i?'Home Batter':'Fixture Batter'},stats:[String(i?0:score),'2','0','0']}]},{name:'pitching',keys:['inningsPitched','strikeouts','earnedRunAverage'],labels:['IP','K','ERA'],athletes:[{athlete:{id:String(199+i),displayName:i?'Fixture Pitcher':'Away Pitcher'},stats:['4.1','3','1.50']}]}]}));
  return {header:{id:mlbEvent,competitions:[{id:mlbEvent,date:'2026-12-09T15:00:00Z',status,competitors}]},boxscore:{players,teams:baseballTeams.map(team=>({team,statistics:[]}))},plays:[],scoreboardSituation:{balls:score?2:0,strikes:1,outs:1,onFirst:!!score,onSecond:false,onThird:false,batter:{athlete:batter},pitcher:{athlete:pitcher}},scoreboardStatus:status};
 }
 for(const side of ['left','right','analytics']){
  const a=side==='analytics'?{type:'analytics',league:'MLB',eventId:mlbEvent,away:baseballTeams[0].displayName,home:baseballTeams[1].displayName,liveSync:0}:{type:'team',game:'mlb-'+mlbEvent,eventId:mlbEvent,team:baseballTeams[side==='left'?0:1].displayName,liveSync:0,updatedAt:1};
  const c=await context({width:1920,height:1080},{[side]:a});contexts.push(c);
  await c.unroute('**/team-board.html?*');await c.unroute('**/analytics-32-inch-*.html?*');
  await c.addInitScript(()=>{window.__PUSH_STREAMS__=[];window.EventSource=class{constructor(url){this.url=url;this.handlers={};window.__PUSH_STREAMS__.push(this)}addEventListener(n,f){this.handlers[n]=f}close(){this.closed=true}}});
  await c.route('https://man-cave-realtime-engine.onrender.com/realtime/v1/clock',r=>r.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({serverNow:mockNow})}));
  const page=await c.newPage();mlbPages.push(page);const t=new Date(mockNow);await page.clock.install({time:t});await page.clock.pauseAt(t);
  await page.goto(base+'/'+(side==='analytics'?'analytics-tv.html':side+'.html')+'?cinematicFx=0&feed=render&fxRelease='+release);
  await until(page,()=>window.__PUSH_STREAMS__.some(x=>!x.closed&&x.handlers.baseball&&x.url.includes('/baseball/')));
 }
 const pushMLB=async(d,seq)=>{for(const page of mlbPages)await page.evaluate(({d,seq,event})=>{const packet={league:'mlb',event,serverNow:seq,provider:{mode:'primary'},snapshots:[{seq,releaseAt:seq+2000,summary:d}]};window.__PUSH_STREAMS__.filter(x=>!x.closed).forEach(x=>x.handlers.baseball?.({data:JSON.stringify(packet)}));},{d,seq,event:mlbEvent})};
 await pushMLB(mlbFixture(),mockNow);await advance(mlbPages,2400);
 const mlbSeq=mockNow;await pushMLB(mlbFixture(1),mlbSeq);await advance(mlbPages,2400);
 for(const page of mlbPages){await until(page,seq=>document.getElementById('board').contentWindow.__ManCaveMLBSync?.snapshotSeq===seq,mlbSeq);assert.equal(await page.evaluate(()=>window.__PUSH_STREAMS__.filter(x=>!x.closed).length),1);}
 assert.equal(await mlbPages[0].frameLocator('#board').locator('.score').textContent(),'1');
 assert.equal(await mlbPages[1].frameLocator('#board').locator('.score').textContent(),'0');
 for(const page of mlbPages.slice(0,2)){const frame=page.frameLocator('#board');assert.match(await frame.locator('.mlb-count').textContent(),/B 2\s+S 1\s+O 1/);assert.equal(await frame.locator('.mlb-base[data-base="1"].on').count(),1);assert.match(await frame.locator('.mlb-inning').textContent(),/TOP 5TH/);}
 console.log('PASS MLB actual three-board synchronized push snapshots, scores, count and occupied bases');
 // NBA: actual assigned locked wing and analytics documents, identical release clock.
 const nbaEvent='401999123',nbaPages=[];
 const nbaTeam=(id,abbr,name)=>({id,abbreviation:abbr,displayName:name,name:name.split(' ').at(-1),color:'224488'});
 const awayNBA=nbaTeam('2','BOS','Boston Celtics'),homeNBA=nbaTeam('13','LAL','Los Angeles Lakers');
 function nbaFixture(score=0){
  const teams=[awayNBA,homeNBA];
  const competitors=teams.map((team,i)=>({team,homeAway:i?'home':'away',score:String(i?0:score),linescores:[{value:i?0:score}]}));
  const players=teams.map((team,i)=>({team,statistics:[{name:'players',keys:['points','rebounds','assists'],labels:['PTS','REB','AST'],athletes:Array.from({length:5},(_,j)=>({active:true,athlete:{id:String(100+i*10+j),displayName:'Fixture Player '+(i*5+j),position:{abbreviation:'G'}},stats:[String(j===0&&!i?score:0),'0','0']}))}]}));
  const plays=score?[{id:nbaEvent+'1',sequenceNumber:'1',team:{id:'2'},type:{text:'Jump Shot'},text:'Fixture Player 0 makes two point jump shot',period:{number:1},clock:{displayValue:'11:40'},shootingPlay:true,scoringPlay:true,scoreValue:2,pointsAttempted:2,coordinate:{x:25,y:12},participants:[{athlete:{id:'100'}}],homeScore:0,awayScore:2}]:[];
  return {header:{id:nbaEvent,competitions:[{id:nbaEvent,date:'2026-12-09T15:00:00Z',status:{period:1,displayClock:score?'11:40':'12:00',type:{state:'in',shortDetail:'1st Quarter'}},competitors}]},boxscore:{players,teams:teams.map(team=>({team,statistics:[]}))},plays};
 }
 for(const side of ['left','right','analytics']){
  const assignment=side==='analytics'?{type:'analytics',league:'NBA',eventId:nbaEvent,away:awayNBA.displayName,home:homeNBA.displayName,liveSync:0}:{type:'team',game:'nba-'+nbaEvent,eventId:nbaEvent,team:side==='left'?awayNBA.displayName:homeNBA.displayName,liveSync:0,updatedAt:1};
  const c=await context({width:1920,height:1080},{[side]:assignment});contexts.push(c);
  await c.unroute('**/analytics-32-inch-*.html?*');
  await c.addInitScript(()=>{window.__PUSH_STREAMS__=[];window.EventSource=class{constructor(url){this.url=url;this.handlers={};window.__PUSH_STREAMS__.push(this)}addEventListener(n,f){this.handlers[n]=f}close(){this.closed=true}}});
  await c.route('https://man-cave-realtime-engine.onrender.com/realtime/v1/clock',r=>r.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({serverNow:mockNow})}));
  const page=await c.newPage();nbaPages.push(page);const t=new Date(mockNow);await page.clock.install({time:t});await page.clock.pauseAt(t);
  await page.goto(base+'/'+(side==='analytics'?'analytics-tv.html':side+'.html')+'?cinematicFx=0&feed=render&syncdebug=1&fxRelease='+release);
  await until(page,()=>window.__PUSH_STREAMS__.some(x=>!x.closed&&x.handlers.basketball));
 }
 const pushNBA=async(d,seq)=>{for(const page of nbaPages)await page.evaluate(({d,seq,event})=>{const packet={league:'nba',event,serverNow:seq,provider:{mode:'primary'},snapshots:[{seq,releaseAt:seq+2000,summary:d}]};window.__PUSH_STREAMS__.filter(x=>!x.closed).forEach(x=>x.handlers.basketball?.({data:JSON.stringify(packet)}));},{d,seq,event:nbaEvent})};
 await pushNBA(nbaFixture(),mockNow);await advance(nbaPages,2400);
 const nbaSeq=mockNow;await pushNBA(nbaFixture(2),nbaSeq);await advance(nbaPages,2400);
 for(const page of nbaPages){await until(page,seq=>document.getElementById('board').contentWindow.__ManCaveNBASync?.snapshotSeq===seq,nbaSeq);assert.equal(await page.evaluate(()=>window.__PUSH_STREAMS__.filter(x=>!x.closed).length),1);}
 assert.equal(await nbaPages[0].frameLocator('#board').locator('.score').textContent(),'2');
 assert.equal(await nbaPages[1].frameLocator('#board').locator('.score').textContent(),'0');
 assert.equal(await nbaPages[0].frameLocator('#board').locator('#nbaFlash.active').count(),1);
 assert.equal(await nbaPages[1].frameLocator('#board').locator('#nbaFlash.active').count(),0);
 console.log('PASS NBA actual three-board synchronized push snapshots, team scores and correct scoring wing flash');
 // Cup final banner: both wing orientations, exact championship event, normal NBA unaffected.
 for(const side of ['left','right']){
  const page=nbaPages[side==='left'?0:1];
  assert.equal(await page.frameLocator('#board').locator('.band.nba-cup-final').count(),0);
  assert.ok(!(await page.frameLocator('#board').locator('.header .logo').evaluate(el=>getComputedStyle(el).filter)).includes('cup-gold-metal'));
  const ctx=await context({width:600,height:1067});contexts.push(ctx);
  const cup=await ctx.newPage();
  // Allow the actual renderer rather than the generic iframe fixture.
  await ctx.unroute('**/team-board.html?*');
  await cup.goto(base+'/team-board-basketball-fx-v1-test.html?sport=nba&team='+encodeURIComponent(side==='left'?'San Antonio Spurs':'Boston Celtics')+'&eventId=401909456&side='+side+'&tv=1&preview=1');
  await cup.locator('.band.nba-cup-final').waitFor();
  assert.equal(await cup.locator('.band').textContent(),'BATTLE FOR THE CUP');
  const style=await cup.locator('.band').evaluate(el=>({bg:getComputedStyle(el).backgroundImage,rect:el.getBoundingClientRect().toJSON(),rows:document.querySelectorAll('.row').length}));
  assert.ok(style.bg.includes('data:image/webp;base64,'));
  assert.ok(style.rect.height>=75&&style.rows===5);
  const rules=await cup.locator('#app').evaluate(el=>{const css=s=>getComputedStyle(el.querySelector(s));return {theme:el.classList.contains('nba-cup-final-theme'),top:css('.band').borderTopWidth,header:css('.header').borderBottomColor,band:css('.band').borderBottomColor,row:css('.row').borderBottomColor,stats:css('.stats').borderLeftColor};});
  assert.equal(rules.theme,true);assert.equal(rules.top,'0px');for(const k of ['header','band','row','stats'])assert.equal(rules[k],'rgb(212, 175, 55)',k);
  const logoStyle=await cup.locator('.header .logo').evaluate(el=>({filter:getComputedStyle(el).filter,metal:!!document.getElementById('cup-gold-metal')?.querySelector('feSpecularLighting'),playerFilter:getComputedStyle(document.querySelector('.portrait')).filter}));
  assert.ok(logoStyle.filter.includes('cup-gold-metal')&&logoStyle.metal);
  assert.ok(!logoStyle.playerFilter.includes('cup-gold-metal'));
  assert.equal(await cup.evaluate(async()=>{const bg=getComputedStyle(document.querySelector('.band')).backgroundImage;const img=new Image();img.src=bg.slice(5,-2);try{await img.decode();return img.naturalWidth>0}catch{return false}}),true);
 }
 console.log('PASS championship-specific original banner: both wings, decoded image, five rows preserved, normal NBA unaffected');

 // Recover from a provider outage without reloading or replaying missed baskets.
 for(const page of nbaPages)await page.evaluate(event=>{const p={league:'nba',event,provider:{mode:'degraded'},snapshots:[]};window.__PUSH_STREAMS__.filter(x=>!x.closed).forEach(x=>x.handlers.basketball?.({data:JSON.stringify(p)}));},nbaEvent);
 for(const page of nbaPages)await until(page,event=>window.ManCaveRealtimeFeed.health('nba',event)==='fallback',nbaEvent);
 await advance(nbaPages,6500);
 for(const page of nbaPages)await until(page,()=>window.__PUSH_STREAMS__.length>=2&&window.__PUSH_STREAMS__.filter(x=>!x.closed).length===1);
 const cumulativeNBA=score=>{const d=nbaFixture(score);d.plays=Array.from({length:score/2},(_,i)=>({...d.plays[0],id:nbaEvent+String(i+1),sequenceNumber:String(i+1),awayScore:(i+1)*2}));return d};
 const recoverySeq=mockNow;await pushNBA(cumulativeNBA(4),recoverySeq);await advance(nbaPages,2400);
 for(const page of nbaPages){await until(page,seq=>document.getElementById('board').contentWindow.__ManCaveNBASync?.snapshotSeq===seq,recoverySeq);assert.equal(await page.evaluate(event=>window.ManCaveRealtimeFeed.health('nba',event),nbaEvent),'push');}
 assert.equal(await nbaPages[0].frameLocator('#board').locator('.score').textContent(),'4');
 assert.equal(await nbaPages[0].frameLocator('#board').locator('#nbaFlash.active').count(),0,'Recovered history must not flash');
 await pushNBA(cumulativeNBA(6),mockNow);await advance(nbaPages,2400);
 assert.equal(await nbaPages[0].frameLocator('#board').locator('.score').textContent(),'6');
 assert.equal(await nbaPages[0].frameLocator('#board').locator('#nbaFlash.active').count(),1,'New post-recovery score must flash');
 assert.equal(await nbaPages[1].frameLocator('#board').locator('#nbaFlash.active').count(),0);
 for(const page of nbaPages){const d=await page.evaluate(()=>window.ManCaveRealtimeFeed.diagnostics());assert.equal(d.transport,'push');assert.equal(d.latestSeq,d.board.seq);assert.ok(Number.isFinite(d.receiveAfterObservationMs));assert.ok(Number.isFinite(d.clockRttMs));assert.ok(Number.isFinite(d.board.renderObservationMs));assert.match(await page.locator('#manCaveRealtimeDiagnostics').textContent(),/LOCAL TIMING/);}
 console.log('PASS opt-in receiver timing diagnostics: actual shared sequence, receipt, clock RTT and render observation');
 console.log('PASS NBA three-receiver fallback and automatic recovery: no historical flash, next basket animates');
 // Explicit roster-resolved substitution despite a temporarily incomplete active five.
 const subNBA=cumulativeNBA(6),roster=subNBA.boxscore.players[0].statistics[0].athletes;
 roster[0].active=false;roster.push({active:false,athlete:{id:'199',displayName:'Fixture Reserve'},stats:['0','0','0']});
 subNBA.plays.push({id:nbaEvent+'99',sequenceNumber:'99',team:{id:'2'},type:{text:'Substitution'},text:'Fixture Reserve enters the game for Fixture Player 0',period:{number:1},clock:{displayValue:'11:40'}});
 await pushNBA(subNBA,mockNow);await advance(nbaPages,5000);
 assert.equal(await nbaPages[0].frameLocator('#board').locator('#wingFxTakeover').count(),1);
 assert.match(await nbaPages[0].frameLocator('#board').locator('#wingFxTakeover').textContent(),/SUBSTITUTION.*Fixture Player 0.*Fixture Reserve/);
 assert.equal(await nbaPages[1].frameLocator('#board').locator('#wingFxTakeover').count(),0);
 await advance(nbaPages,6000);
 const batchNBA=cumulativeNBA(10);
 await pushNBA(batchNBA,mockNow);await advance(nbaPages,2400);
 assert.equal(await nbaPages[0].frameLocator('#board').locator('#nbaFlash.active .f-pts').textContent(),'8PTS');
 await advance(nbaPages,2000);
 assert.equal(await nbaPages[0].frameLocator('#board').locator('#nbaFlash.active .f-pts').textContent(),'10PTS');
 console.log('PASS NBA grouped scoring plays and explicit substitution despite incomplete active flags');
 await advance(nbaPages,5000);
 const earlyNBA=cumulativeNBA(12).plays.at(-1);
 const earlyAt=mockNow;
 for(const page of nbaPages)await page.evaluate(({event,play,at})=>{
  const record={id:play.id,source:'espn-core',play,scoreboard:{away:12,home:0},boxscoreStatus:'not-yet-reconciled',observedAt:at,releaseAt:at+2000,expiresAt:at+10000};
  window.__PUSH_STREAMS__.filter(x=>!x.closed).forEach(x=>x.handlers.basketball?.({data:JSON.stringify({league:'nba',event,serverNow:at,provider:{mode:'primary',nbaCoreShadow:{earlyBasketEvents:[record]}},snapshots:[]})}));
 },{event:nbaEvent,play:earlyNBA,at:earlyAt});
 await advance(nbaPages,2400);
 assert.equal(await nbaPages[0].frameLocator('#board').locator('#nbaFlash.active').count(),1,'Core event animates before Summary');
 assert.equal(await nbaPages[0].frameLocator('#board').locator('.score').textContent(),'12','Corroborated early team score');
 assert.equal(await nbaPages[1].frameLocator('#board').locator('.score').textContent(),'0');
 assert.match(await nbaPages[2].frameLocator('#board').locator('#flowNote').textContent(),/VERIFIED EARLY SHOT/);
 assert.equal(await nbaPages[1].frameLocator('#board').locator('#nbaFlash.active').count(),0);
 await advance(nbaPages,8500);
 await pushNBA(cumulativeNBA(12),mockNow);await advance(nbaPages,2400);
 assert.equal(await nbaPages[0].frameLocator('#board').locator('.score').textContent(),'12');
 assert.equal(await nbaPages[0].frameLocator('#board').locator('#nbaFlash.active').count(),0,'Summary catch-up must not replay Core event');
 console.log('PASS opt-in Core basket event, synchronized confirmed score and shot chart, correct wing and deduplication');
 const subAt=mockNow,subId=nbaEvent+'100';
 // Refresh the reserve roster via a normal snapshot before testing the early channel.
 const rosterNBA=cumulativeNBA(12);rosterNBA.boxscore.players[0].statistics[0].athletes.push({active:false,didNotPlay:true,athlete:{id:'198',displayName:'New Fixture Reserve'},stats:['0','0','0']});
 await pushNBA(rosterNBA,mockNow);await advance(nbaPages,2400);
 for(const page of nbaPages)await page.evaluate(({event,id,at})=>{
  const r={id,source:'espn-core',kind:'substitution',teamId:'2',outId:'101',inId:'198',play:{id,text:'New Fixture Reserve enters the game for Fixture Player 1'},observedAt:at,releaseAt:at+2000,expiresAt:at+10000};
  window.__PUSH_STREAMS__.filter(x=>!x.closed).forEach(x=>x.handlers.basketball?.({data:JSON.stringify({league:'nba',event,serverNow:at,provider:{mode:'primary',nbaCoreShadow:{earlySubstitutionEvents:[r]}},snapshots:[]})}));
 },{event:nbaEvent,id:subId,at:mockNow});
 await advance(nbaPages,2700);
 assert.match(await nbaPages[0].frameLocator('#board').locator('#wingFxTakeover').textContent(),/SUBSTITUTION.*Fixture Player 1.*New Fixture Reserve/);
 assert.equal(await nbaPages[1].frameLocator('#board').locator('#wingFxTakeover').count(),0);
 await advance(nbaPages,5200);
 rosterNBA.plays.push({id:subId,sequenceNumber:'100',team:{id:'2'},type:{text:'Substitution'},text:'New Fixture Reserve enters the game for Fixture Player 1',period:{number:1},clock:{displayValue:'11:40'}});
 await pushNBA(rosterNBA,mockNow);await advance(nbaPages,2700);
 assert.equal(await nbaPages[0].frameLocator('#board').locator('#wingFxTakeover').count(),0,'Summary catch-up cannot replay early substitution');
 console.log('PASS opt-in Core substitution, reserve identity, correct wing and summary deduplication');




 // WNBA: actual assigned locked wing and analytics documents, identical release clock.
 const wnbaEvent='401999125',wnbaPages=[];
 const wnbaTeam=(id,abbr,name)=>({id,abbreviation:abbr,displayName:name,name:name.split(' ').at(-1),color:'224488'});
 const awayWNBA=wnbaTeam('5','IND','Indiana Fever'),homeWNBA=wnbaTeam('17','LV','Las Vegas Aces');
 function wnbaFixture(score=0){
  const teams=[awayWNBA,homeWNBA];
  const competitors=teams.map((team,i)=>({team,homeAway:i?'home':'away',score:String(i?0:score),linescores:[{value:i?0:score}]}));
  const players=teams.map((team,i)=>({team,statistics:[{name:'players',keys:['points','rebounds','assists'],labels:['PTS','REB','AST'],athletes:Array.from({length:5},(_,j)=>({active:true,athlete:{id:String(100+i*10+j),displayName:'Fixture Player '+(i*5+j),position:{abbreviation:'G'}},stats:[String(j===0&&!i?score:0),'0','0']}))}]}));
  const plays=score?[{id:wnbaEvent+'1',sequenceNumber:'1',team:{id:'5'},type:{text:'Jump Shot'},text:'Fixture Player 0 makes two point jump shot',period:{number:1},clock:{displayValue:'9:40'},shootingPlay:true,scoringPlay:true,scoreValue:2,pointsAttempted:2,coordinate:{x:25,y:12},participants:[{athlete:{id:'100'}}],homeScore:0,awayScore:2}]:[];
  return {header:{id:wnbaEvent,competitions:[{id:wnbaEvent,date:'2026-12-09T15:00:00Z',status:{period:1,displayClock:score?'9:40':'10:00',type:{state:'in',shortDetail:'1st Quarter'}},competitors}]},boxscore:{players,teams:teams.map(team=>({team,statistics:[]}))},plays};
 }
 for(const side of ['left','right','analytics']){
  const assignment=side==='analytics'?{type:'analytics',league:'WNBA',eventId:wnbaEvent,away:awayWNBA.displayName,home:homeWNBA.displayName,liveSync:0}:{type:'team',game:'wnba-'+wnbaEvent,eventId:wnbaEvent,team:side==='left'?awayWNBA.displayName:homeWNBA.displayName,liveSync:0,updatedAt:1};
  const c=await context({width:1920,height:1080},{[side]:assignment});contexts.push(c);
  await c.unroute('**/analytics-32-inch-*.html?*');
  await c.addInitScript(()=>{window.__PUSH_STREAMS__=[];window.EventSource=class{constructor(url){this.url=url;this.handlers={};window.__PUSH_STREAMS__.push(this)}addEventListener(n,f){this.handlers[n]=f}close(){this.closed=true}}});
  await c.route('https://man-cave-realtime-engine.onrender.com/realtime/v1/clock',r=>r.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({serverNow:mockNow})}));
  const page=await c.newPage();wnbaPages.push(page);const t=new Date(mockNow);await page.clock.install({time:t});await page.clock.pauseAt(t);
  await page.goto(base+'/'+(side==='analytics'?'analytics-tv.html':side+'.html')+'?cinematicFx=0&feed=render&fxRelease='+release);
  await until(page,()=>window.__PUSH_STREAMS__.some(x=>!x.closed&&x.handlers.basketball));
 }
 const pushWNBA=async(d,seq)=>{for(const page of wnbaPages)await page.evaluate(({d,seq,event})=>{const packet={league:'wnba',event,serverNow:seq,provider:{mode:'primary'},snapshots:[{seq,releaseAt:seq+2000,summary:d}]};window.__PUSH_STREAMS__.filter(x=>!x.closed).forEach(x=>x.handlers.basketball?.({data:JSON.stringify(packet)}));},{d,seq,event:wnbaEvent})};
 await pushWNBA(wnbaFixture(),mockNow);await advance(wnbaPages,2400);
 const wnbaSeq=mockNow;await pushWNBA(wnbaFixture(2),wnbaSeq);await advance(wnbaPages,2400);
 for(const page of wnbaPages){await until(page,seq=>document.getElementById('board').contentWindow.__ManCaveNBASync?.snapshotSeq===seq,wnbaSeq);assert.equal(await page.evaluate(()=>window.__PUSH_STREAMS__.filter(x=>!x.closed).length),1);}
 assert.equal(await wnbaPages[0].frameLocator('#board').locator('.score').textContent(),'2');
 assert.equal(await wnbaPages[1].frameLocator('#board').locator('.score').textContent(),'0');
 assert.equal(await wnbaPages[0].frameLocator('#board').locator('#nbaFlash.active').count(),1);
 assert.equal(await wnbaPages[1].frameLocator('#board').locator('#nbaFlash.active').count(),0);
 console.log('PASS WNBA actual three-board synchronized push snapshots, team scores and correct scoring wing flash');
 // NCAA basketball: actual assigned locked wing and analytics documents, identical release clock.
 const cbbEvent='401999124',cbbPages=[];
 const cbbTeam=(id,abbr,name)=>({id,abbreviation:abbr,displayName:name,name:name.split(' ').at(-1),color:'224488'});
 const awayCBB=cbbTeam('12','ARIZ','Arizona Wildcats'),homeCBB=cbbTeam('248','HOU','Houston Cougars');
 function cbbFixture(score=0){
  const teams=[awayCBB,homeCBB];
  const competitors=teams.map((team,i)=>({team,homeAway:i?'home':'away',score:String(i?0:score),linescores:[{value:i?0:score}]}));
  const players=teams.map((team,i)=>({team,statistics:[{name:'players',keys:['points','rebounds','assists'],labels:['PTS','REB','AST'],athletes:Array.from({length:5},(_,j)=>({active:true,athlete:{id:String(100+i*10+j),displayName:'Fixture Player '+(i*5+j),position:{abbreviation:'G'}},stats:[String(j===0&&!i?score:0),'0','0']}))}]}));
  const plays=score?[{id:cbbEvent+'1',sequenceNumber:'1',team:{id:'12'},type:{text:'Jump Shot'},text:'Fixture Player 0 makes two point jump shot',period:{number:1},clock:{displayValue:'19:40'},shootingPlay:true,scoringPlay:true,scoreValue:2,pointsAttempted:2,coordinate:{x:25,y:12},participants:[{athlete:{id:'100'}}],homeScore:0,awayScore:2}]:[];
  return {header:{id:cbbEvent,competitions:[{id:cbbEvent,date:'2026-12-09T15:00:00Z',status:{period:1,displayClock:score?'19:40':'20:00',type:{state:'in',shortDetail:'1st Half'}},competitors}]},boxscore:{players,teams:teams.map(team=>({team,statistics:[]}))},plays};
 }
 for(const side of ['left','right','analytics']){
  const assignment=side==='analytics'?{type:'analytics',league:'NCAAB',eventId:cbbEvent,away:awayCBB.displayName,home:homeCBB.displayName,liveSync:0}:{type:'team',game:'cbb-'+cbbEvent,eventId:cbbEvent,team:side==='left'?awayCBB.displayName:homeCBB.displayName,liveSync:0,updatedAt:1};
  const c=await context({width:1920,height:1080},{[side]:assignment});contexts.push(c);
  await c.unroute('**/analytics-32-inch-*.html?*');
  await c.addInitScript(()=>{window.__PUSH_STREAMS__=[];window.EventSource=class{constructor(url){this.url=url;this.handlers={};window.__PUSH_STREAMS__.push(this)}addEventListener(n,f){this.handlers[n]=f}close(){this.closed=true}}});
  await c.route('https://man-cave-realtime-engine.onrender.com/realtime/v1/clock',r=>r.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({serverNow:mockNow})}));
  const page=await c.newPage();cbbPages.push(page);const t=new Date(mockNow);await page.clock.install({time:t});await page.clock.pauseAt(t);
  await page.goto(base+'/'+(side==='analytics'?'analytics-tv.html':side+'.html')+'?cinematicFx=0&feed=render&fxRelease='+release);
  await until(page,()=>window.__PUSH_STREAMS__.some(x=>!x.closed&&x.handlers.basketball));
 }
 const pushCBB=async(d,seq)=>{for(const page of cbbPages)await page.evaluate(({d,seq,event})=>{const packet={league:'cbb',event,serverNow:seq,provider:{mode:'primary'},snapshots:[{seq,releaseAt:seq+2000,summary:d}]};window.__PUSH_STREAMS__.filter(x=>!x.closed).forEach(x=>x.handlers.basketball?.({data:JSON.stringify(packet)}));},{d,seq,event:cbbEvent})};
 await pushCBB(cbbFixture(),mockNow);await advance(cbbPages,2400);
 const cbbSeq=mockNow;await pushCBB(cbbFixture(2),cbbSeq);await advance(cbbPages,2400);
 for(const page of cbbPages){await until(page,seq=>document.getElementById('board').contentWindow.__ManCaveNBASync?.snapshotSeq===seq,cbbSeq);assert.equal(await page.evaluate(()=>window.__PUSH_STREAMS__.filter(x=>!x.closed).length),1);}
 assert.equal(await cbbPages[0].frameLocator('#board').locator('.score').textContent(),'2');
 assert.equal(await cbbPages[1].frameLocator('#board').locator('.score').textContent(),'0');
 assert.equal(await cbbPages[0].frameLocator('#board').locator('#nbaFlash.active').count(),1);
 assert.equal(await cbbPages[1].frameLocator('#board').locator('#nbaFlash.active').count(),0);
 console.log('PASS NCAA basketball actual three-board synchronized push snapshots, team scores and correct scoring wing flash');





 const initial={left:footballAssignment('left'),right:footballAssignment('right'),analytics:footballAssignment('analytics'),third:{type:'broncos-legends',view:'random'}};
 const ctx=await context({width:390,height:844},initial);contexts.push(ctx);const phone=await ctx.newPage();phone.on('pageerror',e=>errors.push(String(e)));
 // A fractional estimate is inevitable when measuring odd-millisecond RTTs.
 // Force one here so the command-ID validation regression cannot pass by chance.
 await phone.route('https://man-cave-room-feed.broncos5523.workers.dev/clock',route=>route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({serverNow:mockNow+0.25})}));
 await phone.goto(base+'/command-center-2-controls.html?feed=render&fxRelease='+release);await phone.waitForFunction(()=>window.ManCaveBridge?.wingStatus?.().connected);
 await phone.locator('button.tab[data-nav="settings"]').click();
 assert.match(await phone.locator('#content').textContent(),/GAME DAY FX/);
 await phone.locator('#tdfxEnable').check();await phone.locator('#tdfxSave').click();
 await phone.waitForFunction(()=>window.__MOCK_WRITES__.length===1);
 let write=await phone.evaluate(()=>window.__MOCK_WRITES__[0]);
 assert.equal(write.path,'screens');assert.deepEqual(Object.keys(write.value),['left/touchdownFX','right/touchdownFX','analytics/touchdownFX']);
 for(const value of Object.values(write.value))assert.equal(value.enabled,true);
 // The master is distinct from five individual board trim buttons.
 await phone.locator('[data-sync-role="master"][data-sync-step="5"]').click();await phone.waitForFunction(()=>window.__MOCK_WRITES__.length===2);
 write=await phone.evaluate(()=>window.__MOCK_WRITES__[1]);
 assert.deepEqual(write.value,{
  'left/liveSync':15,'left/masterLiveSync':15,'left/liveSyncOffset':0,
  'right/liveSync':15,'right/masterLiveSync':15,'right/liveSyncOffset':0,
  'analytics/liveSync':15,'analytics/masterLiveSync':15,'analytics/liveSyncOffset':0,
  'analytics/boardSyncOffsets':{'left':0,'right':0,'top-left':0,'top-right':0,'analytics':0},
  'analytics/topLeftLiveSync':15,'analytics/topRightLiveSync':15
 });
 await phone.evaluate(()=>window.ManCaveBridge.sendWingGame({league:'NFL',eventId:'401999003',away:{fullName:'Denver Broncos'},home:{fullName:'New York Jets'}},{left:true,right:false}));
 write=await phone.evaluate(()=>window.__MOCK_WRITES__.at(-1));assert.deepEqual(Object.keys(write.value),['left']);assert.equal(write.value.left.touchdownFX.enabled,true);assert.equal(write.value.left.liveSync,15);
 for(const side of ['left','right','analytics'])await phone.evaluate(({side,value})=>window.__MOCK_ASSIGN__['screens/'+side](value),{side,value:hockeyAssignment(side)});
 await phone.locator('#nhlfxEnable').uncheck();await phone.waitForFunction(()=>window.__MOCK_WRITES__.length===4);
 write=await phone.evaluate(()=>window.__MOCK_WRITES__.at(-1));assert.deepEqual(Object.keys(write.value),['left/nhlGoalFX','right/nhlGoalFX','analytics/nhlGoalFX']);assert.ok(Object.values(write.value).every(x=>x.enabled===false));
 await phone.locator('#fxTestLeague').selectOption('nhl');await phone.locator('#fxTestEffect').selectOption('hat');await phone.locator('#fxTestSend').click();
 await phone.waitForFunction(()=>window.__MOCK_WRITES__.length===5);
 write=await phone.evaluate(()=>window.__MOCK_WRITES__.at(-1));assert.deepEqual(Object.keys(write.value),['left/fxTest','right/fxTest','analytics/fxTest']);
 assert.ok(Object.values(write.value).every(x=>x.league==='nhl'&&x.effect==='hat'&&x.eventId==='401999002'&&x.expires>x.at));
 assert.ok(Object.values(write.value).every(x=>/^[a-z0-9-]{8,80}$/i.test(x.id)&&Number.isInteger(x.at)&&Number.isInteger(x.expires)&&x.clock==='room'),'Fractional clock estimate must generate valid integer-time commands');
 // Deliver to freshly loaded receivers on a common clock; no live effect may obscure the test.
 const testPages=[];
 feeds.set('401999002',hockey());
 for(const side of ['left','right','analytics']){
  const value={...hockeyAssignment(side),nhlGoalFX:{enabled:false},liveSync:0};
  const testCtx=await context({width:1920,height:1080},{[side]:value});contexts.push(testCtx);
  const p=await testCtx.newPage();testPages.push(p);const t=new Date(mockNow);await p.clock.install({time:t});await p.clock.pauseAt(t);
  await p.goto(base+'/'+(side==='analytics'?'analytics-tv.html':side+'.html')+'?cinematicFx=0&feed=render&realtime=0&fxRelease='+release);
  await until(p,side=>!!window.__MOCK_ASSIGN__['screens/'+side]&&!!window.ManCaveTakeoverTest,side);
  await until(p,()=>document.getElementById('board')?.contentDocument?.querySelector('#original-board'));
  // Deliberately wrong local clocks and inaccurate Firebase offsets.
  const skew=[-4200,0,3800][testPages.length-1];
  await p.clock.setSystemTime(new Date(mockNow+skew));
  await p.evaluate(()=>window.__MOCK_ASSIGN__['.info/serverTimeOffset'](0));
  await assign(p,side,{...value,fxTest:{...write.value[side+'/fxTest'],at:mockNow+2000,expires:mockNow+17000}});
  // Network clock calibration is asynchronous; observe receipt stage, not a fake-timer advance.
  console.log('R6 COMMAND',side,JSON.stringify({...write.value[side+'/fxTest'],at:mockNow+2000,expires:mockNow+17000}));
  await until(p,()=>!!window.ManCaveTakeoverTest.testReceipt());
  console.log('R6 INITIAL',side,JSON.stringify(await p.evaluate(()=>window.ManCaveTakeoverTest.testReceipt())));
  await until(p,()=>['scheduled','clock-unavailable','expired'].includes(window.ManCaveTakeoverTest.testReceipt()?.stage));
  const receipt=await p.evaluate(()=>window.ManCaveTakeoverTest.testReceipt());
  console.log('R6 CLOCK RECEIPT',side,JSON.stringify(receipt),'server',mockNow);
  assert.equal(receipt.stage,'scheduled',side+' calibration/assignment must succeed');
 }
 await advance(testPages,2000);
 for(const p of testPages){await until(p,()=>!!window.__ManCaveTakeoverTest);assert.equal(await p.frameLocator('#board').locator('.nhlgfx').count(),1);assert.match(await p.frameLocator('#board').locator('#mancaveTakeoverTestBadge').textContent(),/TEST ONLY/);assert.equal(await p.evaluate(()=>window.__ManCaveTakeoverTest.effect),'hat');}
 const serverStarts=await Promise.all(testPages.map(p=>p.evaluate(()=>window.__ManCaveTakeoverTest.at)));assert.ok(Math.max(...serverStarts)-Math.min(...serverStarts)<=100,'Shared room-clock test start despite inaccurate device clocks');
 for(const p of testPages){const receipt=await p.evaluate(()=>window.ManCaveEventDiagnostics.snapshot().test);assert.equal(receipt.stage,'mounted');assert.equal(receipt.clock,'room');assert.ok(receipt.lateMs<=100);}
 await advance(testPages,10100);
 for(const p of testPages)assert.equal(await p.frameLocator('#board').locator('#mancaveTakeoverTestBadge').count(),0);
 // NHL test without an assigned NHL game; preserve the football assignment.
 const cross=footballAssignment('left');
 await phone.evaluate(value=>window.__MOCK_ASSIGN__['screens/left'](value),cross);
 await phone.locator('#fxTestTarget').selectOption('left');
 await phone.locator('#fxTestEffect').selectOption('goal');
 await phone.locator('#fxTestSend').click();
 await phone.waitForFunction(()=>window.__MOCK_WRITES__.length===6);
 const crossWrite=await phone.evaluate(()=>window.__MOCK_WRITES__.at(-1));
 assert.deepEqual(Object.keys(crossWrite.value),['left/fxTest']);
 assert.equal(crossWrite.value['left/fxTest'].preview,true);
 const crossCtx=await context({width:1920,height:1080},{left:cross});contexts.push(crossCtx);
 const cp=await crossCtx.newPage();const ct=new Date(mockNow);await cp.clock.install({time:ct});await cp.clock.pauseAt(ct);
 await cp.goto(base+'/left.html?feed=render&realtime=0&fxRelease='+release);
 await until(cp,()=>!!window.__MOCK_ASSIGN__['screens/left']&&!!window.ManCaveTakeoverTest);
 await until(cp,()=>document.getElementById('board')?.contentDocument?.querySelector('#original-board'));
 const prior=await cp.locator('#board').getAttribute('src');
 await assign(cp,'left',{...cross,fxTest:{...crossWrite.value['left/fxTest'],at:mockNow+2000,expires:mockNow+17000}});
 await until(cp,()=>window.ManCaveTakeoverTest.testReceipt()?.stage==='scheduled');
 await advance([cp],2600);
 assert.equal(await cp.frameLocator('#board').locator('.nhlgfx').count(),1);
 assert.equal(await cp.locator('#board').getAttribute('src'),prior);
 await advance([cp],8100);
 assert.equal(await cp.frameLocator('#board').locator('#mancaveTakeoverTestBadge').count(),0);
 // Real renderer under conflicting player-board CSS; explicit geometry must work without aspect-ratio.
 await cp.evaluate(()=>{const d=document.getElementById('board').contentDocument;const st=d.createElement('style');st.textContent='.logo{max-width:130px;width:100%;aspect-ratio:1}.tdfx-defense-emblem{aspect-ratio:auto}';d.head.appendChild(st);});
 await cp.evaluate(()=>{const d=document.getElementById('board').contentDocument;window.__defenseRemove=window.ManCaveTouchdownFX.mount(d.body,'wing',{id:'visual',league:'nfl',kind:'int',turnover:true,abbr:'DEN',team:'Denver Broncos',logo:'https://a.espncdn.com/i/teamlogos/nfl/500/den.png',name:'TEST PLAYER'},8000);});
 const emblem=await cp.frameLocator('#board').locator('.tdfx-defense-emblem').evaluate(el=>({box:el.getBoundingClientRect().toJSON(),w:el.ownerDocument.documentElement.clientWidth,h:el.ownerDocument.documentElement.clientHeight}));
 assert.ok(emblem.box.width>emblem.w*.5&&emblem.box.height>emblem.h*.25);
 assert.ok(Math.abs(emblem.box.x+emblem.box.width/2-emblem.w/2)<2);
 await cp.evaluate(()=>window.__defenseRemove());
 console.log('PASS defense emblem isolated from legacy player-board CSS and centered');
 console.log('PASS NHL independent sample test over football board; assignment preserved');
 console.log('PASS iPhone test command: scoped writes only, three actual receiver renderers, TEST ONLY label and automatic cleanup');
 assert.deepEqual(errors,[]);
 console.log('PASS iPhone controller: Game Day FX settings, scoped enable/disable writes, shared delay, inherited future-game settings, and unchanged third-TV assignment; mocked Firebase only');
 // Missing master delay must not retain a previous assignment's intentional delay.
 for(let j=0;j<pages.length;j++){
  const side=['left','right','analytics'][j],value=footballAssignment(side);value.liveSync=35;await assign(pages[j],side,value);
  assert.equal(await pages[j].evaluate(()=>window.ManCaveSync.delay),35);
  delete value.liveSync;await assign(pages[j],side,value);
  assert.equal(await pages[j].evaluate(()=>window.ManCaveSync.delay),0);
 }
 console.log('PASS Live Sync assignment readback: explicit delay preserved; missing delay clears stale receiver setting');
 // Scoped refresh and actual receiver navigation; no reassignment, no real Firebase writes.
 await phone.locator('#receiverManagement').waitFor();
 await phone.evaluate(()=>{window.confirm=()=>true});
 await phone.locator('[data-receiver-refresh="left"]').click();
 await phone.waitForFunction(()=>window.__MOCK_WRITES__.length===7);
 let refresh=await phone.evaluate(()=>window.__MOCK_WRITES__.at(-1));
 assert.deepEqual(Object.keys(refresh.value),['left/receiverRefresh']);
 await phone.locator('#receiverRefreshAll').click();
 await phone.waitForFunction(()=>window.__MOCK_WRITES__.length===8);
 refresh=await phone.evaluate(()=>window.__MOCK_WRITES__.at(-1));
 assert.deepEqual(Object.keys(refresh.value),['left/receiverRefresh','right/receiverRefresh','analytics/receiverRefresh']);
 assert.equal(new Set(Object.values(refresh.value).map(v=>v.id)).size,1);
 const cmd=refresh.value['left/receiverRefresh'];
 const rc=await context({width:1920,height:1080},{left:cross});contexts.push(rc);const rp=await rc.newPage();
 await rp.goto(base+'/left.html?feed=render&realtime=0&rotate=off&fxRelease='+release);
 await until(rp,()=>!!window.__MOCK_ASSIGN__['screens/left']&&!!window.ManCaveReceiverMaintenance);
 await until(rp,()=>document.getElementById('board')?.contentDocument?.querySelector('#original-board'));
 const oldSrc=await rp.locator('#board').getAttribute('src');
 const local=await rp.evaluate(()=>Date.now());const valid={...cmd,at:local,expires:local+90000};
 const expired={...valid,id:'refresh-expired-test',at:local-100000,expires:local-1000};
 assert.equal(await rp.evaluate(c=>window.ManCaveReceiverMaintenance.receive({receiverRefresh:c}),expired),false);
 await Promise.all([rp.waitForURL(u=>u.searchParams.get('receiverRefresh')===valid.id),assign(rp,'left',{...cross,receiverRefresh:valid})]);
 await until(rp,()=>!!window.__MOCK_ASSIGN__['screens/left']&&!!window.ManCaveReceiverMaintenance);
 await until(rp,()=>document.getElementById('board')?.contentDocument?.querySelector('#original-board'));
 assert.equal(new URL(rp.url()).searchParams.get('rotate'),'off');
 assert.equal(await rp.locator('#board').getAttribute('src'),oldSrc);
 assert.equal(await rp.evaluate(c=>window.ManCaveReceiverMaintenance.receive({receiverRefresh:c}),valid),false);
 await rp.evaluate(()=>window.__MOCK_ASSIGN__['.info/connected'](true));
 await until(rp,()=>window.__MOCK_WRITES__.some(x=>x.path==='receiverStatus/left'));
 const report=await rp.evaluate(()=>window.__MOCK_WRITES__.find(x=>x.path==='receiverStatus/left').value);
 assert.equal(report.revision,'R8');assert.equal(report.refreshId,valid.id);assert.equal(report.diagnostics.schema,1);
 await phone.evaluate(report=>window.__MOCK_ASSIGN__['receiverStatus']({left:report}),report);
 assert.match(await phone.locator('#receiverManagement').textContent(),/Refresh confirmed/);
 await phone.evaluate(report=>window.__MOCK_ASSIGN__['receiverStatus']({left:{...report,diagnostics:{schema:1,feed:{game:'nfl:401999001',transport:'push'},events:[{at:Date.now(),stage:'mounted',league:'nfl',kind:'touchdown',event:'fixture-diag',lateMs:15}]}}}),report);
 assert.match(await phone.locator('#liveEventDiagnostics').textContent(),/NFL touchdown · Displayed/);
 assert.match(await phone.locator('#liveEventDiagnostics').textContent(),/15 ms after target/);
 const testLog=await cp.evaluate(()=>window.ManCaveEventDiagnostics.snapshot().events);assert.ok(!testLog.some(x=>x.event===undefined||x.event==='visual'||x.event?.startsWith('fx-')),'Manual takeover excluded');
 console.log('PASS diagnostics: real detected/mounted milestones, scoped history report, controller rendering and manual exclusion');
 console.log('PASS remote maintenance: scoped individual/all commands, real cache-busting navigation, rotation and board restored, expired/duplicate ignored, optional receipt verified in mock');


 // Explicitly exercise the opt-in physical-display correction. Only test timestamps
 // may change; the actual assigned game and Live Sync settings remain untouched.
 for(const side of ['left','right','analytics'])await phone.evaluate(({side,value})=>window.__MOCK_ASSIGN__['screens/'+side](value),{side,value:hockeyAssignment(side)});
 await phone.locator('#fxTestLeague').selectOption('nhl');
 await phone.locator('#fxTestEffect').selectOption('hat');
 await phone.locator('#fxTestTarget').selectOption('all');
 await phone.locator('#fxTestAnalyticsOffset').selectOption('1300');
 await phone.locator('#fxTestSend').click();
 await phone.waitForFunction(()=>window.__MOCK_WRITES__.length===9);
 const compensated=await phone.evaluate(()=>window.__MOCK_WRITES__.at(-1));
 assert.deepEqual(Object.keys(compensated.value),['left/fxTest','right/fxTest','analytics/fxTest']);
 const l=compensated.value['left/fxTest'],rr=compensated.value['right/fxTest'],a=compensated.value['analytics/fxTest'];
 assert.equal(l.at,rr.at);assert.equal(a.at-l.at,1300);assert.equal(a.expires-l.expires,1300);
 assert.equal(new Set([l.id,rr.id,a.id]).size,1);
 const commonTarget=mockNow+2000;
 for(let j=0;j<testPages.length;j++){
  const side=['left','right','analytics'][j],p=testPages[j],command=compensated.value[side+'/fxTest'],shift=command.at-l.at;
  await p.clock.setSystemTime(new Date(mockNow+[-4200,0,3800][j]));
  await assign(p,side,{...hockeyAssignment(side),nhlGoalFX:{enabled:false},liveSync:0,fxTest:{...command,at:commonTarget+shift,expires:commonTarget+shift+15000}});
  await until(p,id=>window.ManCaveTakeoverTest.testReceipt()?.id===id&&window.ManCaveTakeoverTest.testReceipt()?.stage==='scheduled',command.id);
 }
 await advance(testPages,2000);
 for(const p of testPages.slice(0,2))assert.equal(await p.frameLocator('#board').locator('.nhlgfx').count(),1);
 assert.equal(await testPages[2].frameLocator('#board').locator('.nhlgfx').count(),0);
 await advance(testPages,1300);
 assert.equal(await testPages[2].frameLocator('#board').locator('.nhlgfx').count(),1);
 const correctedStarts=await Promise.all(testPages.map(p=>p.evaluate(()=>window.ManCaveTakeoverTest.testReceipt().at)));
 assert.ok(Math.abs(correctedStarts[2]-correctedStarts[0]-1300)<=100);
 for(const p of testPages)assert.equal(await p.evaluate(()=>window.ManCaveSync.delay),0);
 await advance(testPages,10100);
 for(const p of testPages)assert.equal(await p.frameLocator('#board').locator('#mancaveTakeoverTestBadge').count(),0);
 console.log('PASS opt-in Analytics +1300ms test compensation: both wings unchanged, delayed actual renderer, shared ID and automatic cleanup; Live Sync unchanged');
 await phone.locator('#nhlLiveAnalyticsOffset').selectOption('1300');
 await phone.waitForFunction(()=>window.__MOCK_WRITES__.length===10);
 const savedCalibration=await phone.evaluate(()=>window.__MOCK_WRITES__.at(-1));
 assert.deepEqual(Object.keys(savedCalibration.value),['left/nhlGoalFX','right/nhlGoalFX','analytics/nhlGoalFX']);
 assert.ok(Object.values(savedCalibration.value).every(v=>v.analyticsOffsetMs===1300&&v.enabled===false));
 assert.equal(await phone.evaluate(()=>localStorage.getItem('mancave-nhl-analytics-offset-v1')),'1300');
 console.log('PASS live NHL calibration controller saves only NHL FX settings and retains enable state');
 for(const side of ['left','right','analytics'])await phone.evaluate(({side,value})=>window.__MOCK_ASSIGN__['screens/'+side](value),{side,value:footballAssignment(side)});
 await phone.locator('[data-td-offset="nflAnalyticsOffsetMs"]').selectOption('750');
 await phone.locator('[data-td-offset="cfbAnalyticsOffsetMs"]').selectOption('1200');
 await phone.locator('#tdfxSave').click();
 await phone.waitForFunction(()=>window.__MOCK_WRITES__.length===11);
 const footballCalibration=await phone.evaluate(()=>window.__MOCK_WRITES__.at(-1));
 assert.deepEqual(Object.keys(footballCalibration.value),['left/touchdownFX','right/touchdownFX','analytics/touchdownFX']);
 assert.ok(Object.values(footballCalibration.value).every(v=>v.nflAnalyticsOffsetMs===750&&v.cfbAnalyticsOffsetMs===1200&&v.delay===0&&v.enabled===true));
 assert.equal(await phone.evaluate(()=>localStorage.getItem('mancave-nhl-analytics-offset-v1')),'1300');
 await phone.evaluate(()=>window.ManCaveBridge.sendWingGame({league:'NFL',eventId:'401999003',away:{fullName:'Denver Broncos'},home:{fullName:'New York Jets'}},{left:true,right:false}));
 const nextFootball=await phone.evaluate(()=>window.__MOCK_WRITES__.at(-1));
 assert.equal(nextFootball.value.left.touchdownFX.nflAnalyticsOffsetMs,750);
 assert.equal(nextFootball.value.left.touchdownFX.cfbAnalyticsOffsetMs,1200);
 console.log('PASS independent NFL and NCAA Football live calibration persistence and future assignment; NHL unchanged');

 // Off-season MLB receipt test over already assigned hockey boards. No fake
 // baseball score or celebration; the assignment must remain intact.
 for(const side of ['left','right','analytics'])await phone.evaluate(({side,value})=>window.__MOCK_ASSIGN__['screens/'+side](value),{side,value:hockeyAssignment(side)});
 await phone.locator('#fxTestLeague').selectOption('mlb');
 await phone.locator('#fxTestAnalyticsOffset').selectOption('0');
 await phone.locator('#fxTestTarget').selectOption('all');
 const previousWrites=await phone.evaluate(()=>window.__MOCK_WRITES__.length);
 await phone.locator('#fxTestSend').click();
 await phone.waitForFunction(n=>window.__MOCK_WRITES__.length===n+1,previousWrites);
 const delivery=await phone.evaluate(()=>window.__MOCK_WRITES__.at(-1));
 assert.deepEqual(Object.keys(delivery.value),['left/fxTest','right/fxTest','analytics/fxTest']);
 const deliveryId=delivery.value['left/fxTest'].id;
 assert.ok(Object.values(delivery.value).every(v=>v.id===deliveryId&&v.league==='mlb'&&v.effect==='receipt'&&v.preview===true));
 const oldReport={revision:'R8',seenAt:mockNow,diagnostics:{schema:1,test:{id:'old-test-id',stage:'mounted',lateMs:7,at:mockNow}}};
 await phone.evaluate(report=>window.__MOCK_ASSIGN__['receiverStatus']({left:report,right:report,analytics:report}),oldReport);
 assert.match(await phone.locator('#fxTestReceipts').textContent(),/Awaiting current test receipt/);
 assert.doesNotMatch(await phone.locator('#fxTestReceipts').textContent(),/7 ms late/);
 const delivered={};
 for(let j=0;j<testPages.length;j++){
  const side=['left','right','analytics'][j],p=testPages[j],command=delivery.value[side+'/fxTest'];
  const original=await p.locator('#board').getAttribute('src');
  await p.clock.setSystemTime(new Date(mockNow+[-4200,0,3800][j]));
  const assignment=hockeyAssignment(side);
  await assign(p,side,{...assignment,nhlGoalFX:{enabled:false},liveSync:0,fxTest:{...command,at:mockNow+2000,expires:mockNow+17000}});
  await until(p,id=>window.ManCaveTakeoverTest.testReceipt()?.id===id&&window.ManCaveTakeoverTest.testReceipt()?.stage==='scheduled',deliveryId);
  assert.equal(await p.locator('#board').getAttribute('src'),original);
 }
 await advance(testPages,2000);
 for(let j=0;j<testPages.length;j++){
  const side=['left','right','analytics'][j],p=testPages[j];
  assert.match(await p.frameLocator('#board').locator('#mancaveTakeoverTestBadge').textContent(),/MLB.*BOARD DELIVERY CHECK/);
  assert.equal(await p.frameLocator('#board').locator('.nhlgfx,.tdfx').count(),0);
  const t=await p.evaluate(()=>window.ManCaveTakeoverTest.testReceipt());
  assert.equal(t.id,deliveryId);assert.equal(t.stage,'mounted');assert.equal(t.mode,'delivery-only');
  delivered[side]={revision:'R8',seenAt:mockNow,diagnostics:{schema:1,test:t}};
 }
 await phone.evaluate(reports=>window.__MOCK_ASSIGN__['receiverStatus'](reports),delivered);
 assert.match(await phone.locator('#fxTestReceipts').textContent(),/Reported mount spread:/);
 assert.match(await phone.locator('#fxTestReceipts').textContent(),/delivery only/);
 await advance(testPages,4100);
 for(const p of testPages)assert.equal(await p.frameLocator('#board').locator('#mancaveTakeoverTestBadge').count(),0);
 await phone.locator('#fxTestTarget').selectOption('left');
 await phone.locator('#fxTestSend').click();
 await phone.waitForFunction(n=>window.__MOCK_WRITES__.length===n+2,previousWrites);
 const solo=await phone.evaluate(()=>window.__MOCK_WRITES__.at(-1));
 assert.deepEqual(Object.keys(solo.value),['left/fxTest']);
 const readback=await phone.locator('#fxTestReceipts').textContent();
 assert.match(readback,/Left wing: Awaiting current test receipt/);
 assert.match(readback,/Right wing: Not targeted/);
 assert.match(readback,/Analytics: Not targeted/);
 console.log('PASS off-season MLB delivery check over existing boards, current-command-only receipts, untargeted screen labels, no fake scoring, cleanup and unchanged assignments');


}finally{for(const ctx of contexts)await ctx.close();await browser.close();}
