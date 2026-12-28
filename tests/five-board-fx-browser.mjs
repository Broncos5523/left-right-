import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:8903',event='401873142',playId='4018731423408';
const original=JSON.parse(readFileSync('fixtures/nfl-final.json','utf8'));
const td=original.drives.previous.flatMap(d=>d.plays).find(p=>p.id===playId);
assert.ok(td?.wallclock);
function cut(included){
 const d=structuredClone(original),c=d.header.competitions[0],limit=Number(playId)+(included?1:0);
 c.status={period:4,displayClock:included?'10:40':'10:41',type:{name:'STATUS_IN_PROGRESS',state:'in',completed:false}};
 c.competitors.forEach(t=>{t.score=t.homeAway==='home'?(included?'17':'9'):'10';delete t.winner;});
 d.drives.previous=d.drives.previous.filter(d=>d.plays.some(p=>Number(p.id)<limit)).map(d=>({...d,plays:d.plays.filter(p=>Number(p.id)<limit)}));
 delete d.drives.current;d.scoringPlays=d.scoringPlays.filter(p=>Number(p.id)<limit);return d;
}
let wall=Date.parse(td.wallclock),packets=[{seq:wall,releaseAt:wall+3000,summary:cut(false)}],phase=cut(false);
const assignment={analytics:{type:'analytics',league:'NFL',eventId:event,away:'Buffalo Bills',home:'Denver Broncos',touchdownFX:{enabled:true},liveSync:0},left:{type:'team',game:'nfl-'+event,eventId:event,team:'Buffalo Bills',touchdownFX:{enabled:true},liveSync:0,updatedAt:1},right:{type:'team',game:'nfl-'+event,eventId:event,team:'Denver Broncos',touchdownFX:{enabled:true},liveSync:0,updatedAt:1}};
const mockFirebase=`export const db={},auth={currentUser:{uid:'mock'}},ref=(db,key)=>key,onValue=(key,next)=>{queueMicrotask(()=>next({val:()=>window.__assignment[key.split('/').at(-1)]??null}));return()=>{};};export const signInAnonymously=async()=>({user:{uid:'mock'}}),onAuthStateChanged=(auth,next)=>{queueMicrotask(()=>next({uid:'mock'}));return()=>{};};`;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const pages=[],errs=[];
async function until(fn){for(let i=0;i<150;i++){if(await fn())return;await new Promise(r=>setTimeout(r,30))}throw Error('5-screen FX fixture timed out')}
async function advance(ms){while(ms>0){const step=Math.min(ms,1000);wall+=step;await Promise.all(pages.map(p=>p.clock.fastForward(step)));await new Promise(r=>setTimeout(r,40));ms-=step;}}
try{
 for(const [path,role,viewport] of [['left.html?rotate=off','left-wing',{width:720,height:1280}],['right.html?rotate=off','right-wing',{width:720,height:1280}],['analytics-tv.html','analytics',{width:1280,height:720}],['upper-screen-integrated-review.html?side=top-left','top-left',{width:1280,height:720}],['upper-screen-integrated-review.html?side=top-right','top-right',{width:1280,height:720}]]){
  const context=await browser.newContext({viewport});await context.addInitScript(a=>{window.__assignment=a;window.__mounts=[];window.__journalReads=0;new MutationObserver(entries=>{for(const entry of entries)for(const n of entry.addedNodes)if(n.nodeType===1&&n.classList.contains('fbfx'))window.__mounts.push({at:Date.now(),kind:n.dataset.kind})}).observe(document,{childList:true,subtree:true})},assignment);
  await context.route('**/*',route=>{
   const u=new URL(route.request().url()),name=u.pathname.split('/').at(-1);
   if(u.hostname==='site.api.espn.com')return route.fulfill({json:phase,headers:{'Access-Control-Allow-Origin':'*'}});
   if(u.origin!==base){if(route.request().resourceType()==='image')return route.fulfill({status:404,body:''});return route.abort();}
   if(u.pathname==='/__fx-fixture'){const since=Number(u.searchParams.get('since')||0);return route.fulfill({json:packets.filter(p=>p.seq>since)})}
   if(name==='firebase.js')return route.fulfill({contentType:'application/javascript',body:mockFirebase});
   if(name==='broncos-legends-shared.js')return route.fulfill({contentType:'application/javascript',body:'export const legendsPlayerURL=()=>"/legacy.html";'});
   if(name==='shared-sports-sync-v1.js')return route.fulfill({contentType:'application/javascript',body:'window.ManCaveSharedSports={localAt:v=>v,journal:async(l,e,s)=>{window.__journalReads++;return (await fetch("/__fx-fixture?since="+s)).json()}};'});
   if(name==='realtime-nfl-feed-v1.js')return route.fulfill({contentType:'application/javascript',body:'window.ManCaveRealtimeFeed={eligible:()=>false};'});
   if(route.request().isNavigationRequest()&&route.request().frame().parentFrame())return route.fulfill({contentType:'text/html',body:'<!doctype html><body><div id="original-board">Assigned board remains mounted</div></body>'});
   if(name.endsWith('.js'))return route.fulfill({contentType:'application/javascript',body:''});
   if(name.endsWith('.json'))return route.fulfill({json:{}});
   return route.continue();
  });
  const page=await context.newPage();pages.push(page);page.on('pageerror',e=>errs.push(role+': '+e.message));await page.clock.install({time:new Date(wall)});await page.clock.pauseAt(new Date(wall));await page.goto(base+'/'+path);
  await until(()=>page.evaluate(()=>window.ManCaveFiveBoardFXActive?.event==='401873142'&&window.__journalReads>0));
  assert.equal(await page.locator('.fbfx').count(),0);assert.ok(await page.locator('#board').getAttribute('src'));
 }
 const originalSources=await Promise.all(pages.map(p=>p.locator('#board').getAttribute('src')));
 await advance(4500);
 phase=cut(true);const due=wall+8000;packets.push({seq:wall,releaseAt:due,summary:phase});
 await advance(6000);
 for(const p of pages)assert.equal(await p.locator('.fbfx').count(),0,'no early takeover');
 await advance(due-wall);
 await until(async()=> (await Promise.all(pages.map(p=>p.locator('.fbfx[data-kind="touchdown"]').count()))).every(v=>v===1));
 const at=await Promise.all(pages.map(p=>p.evaluate(()=>window.__mounts)));
 for(const a of at){assert.equal(a.length,1);assert.equal(a[0].kind,'touchdown');assert.equal(a[0].at,due);}
 for(const [i,p] of pages.entries()){assert.equal(await p.locator('#board').getAttribute('src'),originalSources[i]);assert.equal(await p.locator('.fbfx .fbfx-face').count(),i===2?1:0,'headshot only on analytics');}
 await advance(2600);for(const p of pages)assert.equal(await p.locator('.fbfx').count(),0,'restore live board');
 await advance(4500);for(const p of pages)assert.equal((await p.evaluate(()=>window.__mounts)).length,1,'no replay');
 assert.equal(errs.length,0,errs.join('\n'));console.log('All five original receivers mounted the same real touchdown at the shared release, player only on 32; one takeover and original board restored.');
}finally{await browser.close()}
