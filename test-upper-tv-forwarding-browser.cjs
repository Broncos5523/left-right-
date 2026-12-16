'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),path=require('node:path'),fs=require('node:fs/promises');
const {createServer,normalizeAssignment}=require('./upper-tv-gateway.cjs');
const chromium=require('playwright').chromium;
const remote='https://broncos5523.github.io/left-right-';
const wrapper=remote+'/upper-screen-integrated-review.html?side=top-right';
const interceptors=new Set(['live-sync-v1.js','shared-sports-sync-v1.js','touchdown-fx-v1.js','nhl-goal-fx-v1.js','core-shadow-receiver-v1.js','realtime-nfl-feed-v1.js','upper-takeover-render-review.js','upper-takeover-engine-review.js','takeover-test-v1.js','upper-takeover-test-review.js']);
const firebaseFixture=`
export const db={},auth={};const subs=new Map();
export const ref=(_,k)=>k;
export const onAuthStateChanged=(_,cb)=>{queueMicrotask(()=>cb({uid:'offline-fixture'}));return()=>{}};
export const signInAnonymously=()=>{throw Error('Live authentication forbidden in this fixture')};
export const onValue=(k,cb)=>{subs.set(k,cb);return()=>subs.delete(k)};
window.fixtureSet=o=>{for(const [k,v] of Object.entries(o))subs.get('screens/'+k)?.({val:()=>v})};
window.fixtureReady=()=>subs.has('screens/right');`;
const approvedScenes=['play-madden','nba-2k27','xbox-and-chill','first-amendment-audits','watch-wwe','gta6'];
test('Chromium opt-in: local follow hands off to the existing HTTPS seven-league/six-scene wrapper', {timeout:50000},async()=>{
 let assignment={type:'analytics',league:'NHL',eventId:'123456789'},remoteRequests=0;
 const server=createServer({accept:()=>true,readAssignment:async()=>normalizeAssignment(assignment),allowIntegrated:true,request:async()=>{throw Error('Unexpected unmocked upstream')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const localhost='http://127.0.0.1:'+server.address().port;
  const errors=[],unexpected=[];page.on('pageerror',e=>errors.push(e.message));
  const catalog=JSON.parse(await fs.readFile(path.join(__dirname,'review-data/upper-scene-artwork-v1.json'),'utf8'));
  const assets=new Set(approvedScenes.map(scene=>catalog.scenes[scene]['top-right'].path));
  await page.route('**/*',async r=>{
   const url=r.request().url();
   if(url===localhost+'/integrated-upper.html'){
    // Verify the real gateway redirect, then start a new navigation so the
    // browser test can intercept and fixture the HTTPS origin.
    const redirect=await fetch(url,{redirect:'manual'});
    assert.equal(redirect.status,302);
    assert.equal(redirect.headers.get('location'),wrapper);
    return r.fulfill({contentType:'text/html',body:'<script>location.replace('+JSON.stringify(wrapper)+')</script>'});
   }
   if(url.startsWith(localhost+'/'))return r.continue();
   if(!url.startsWith(remote+'/')){unexpected.push(url);return r.abort();}
   const file=new URL(url).pathname.slice('/left-right-/'.length);
   if(file==='firebase.js')return r.fulfill({contentType:'text/javascript',body:firebaseFixture});
   if(interceptors.has(file))return r.fulfill({contentType:'text/javascript',body:''});
   if(file==='top-right-surface-router-review-v2.html')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated sports board</title>'});
   if(file==='review-data/takeover-branding-manifest-v1.json')return r.fulfill({contentType:'application/json',body:'{}'});
   if(file==='upper-screen-integrated-review.html')remoteRequests++;
   if(['upper-screen-integrated-review.html','upper-board-route-review.mjs','review-data/upper-scene-artwork-v1.json'].includes(file)||assets.has(file)){
    const mime={'.html':'text/html','.mjs':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'}[path.extname(file)];
    return r.fulfill({contentType:mime,body:await fs.readFile(path.join(__dirname,file))});
   }
   if(file==='favicon.ico')return r.fulfill({status:404,body:''});
   unexpected.push(url);return r.abort();
  });
  await page.goto(localhost+'/follow.html');
  let frame;
  const deadline=Date.now()+8000;
  while(Date.now()<deadline&&!(frame=page.frames().find(f=>f.url()===wrapper)))await new Promise(r=>setTimeout(r,50));
  assert.ok(frame,JSON.stringify({frames:page.frames().map(x=>x.url()),unexpected,errors}));
  await frame.waitForFunction(()=>window.fixtureReady?.());
  // Keep gateway in the integrated mode while independently exercising all
  // seven routes supported by the wrapper. Normal basketball stays in local mode.
  for(const league of ['NFL','CFB','NHL','NBA','WNBA','CBB','MLB']){
   await frame.evaluate(league=>window.fixtureSet({analytics:{type:'analytics',league,eventId:'123456789'},left:{},right:{}}),league);
   await frame.waitForFunction(()=>window.ManCaveUpperGame&&!document.querySelector('#board').hidden);
   assert.equal(await frame.evaluate(()=>window.ManCaveUpperGame.league),league.toLowerCase());
  }
  for(const [i,scene] of approvedScenes.entries()){
   const at=Date.now()-10;
   const fixture=scene==='gta6'?{analytics:{type:'gta-map',map:'leonida',updatedAt:at},left:{type:'gta6',updatedAt:at},right:{type:'gta6',updatedAt:at}}:{analytics:{type:'scene-artwork',scene,screen:'landscape-32',transitionId:'scene-fixture000'+i,transitionAt:at},left:{},right:{}};
   await frame.evaluate(o=>window.fixtureSet(o),fixture);
   const a=catalog.scenes[scene]['top-right'];
   await frame.waitForFunction(([w,h])=>{const art=document.querySelector('#art');return !art.hidden&&art.complete&&art.naturalWidth===w&&art.naturalHeight===h;},[a.width,a.height]);
   assert.equal(await frame.evaluate(()=>document.querySelector('#board').hidden),true);
  }
  assert.equal(remoteRequests,1);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 }finally{await browser?.close();await new Promise(r=>server.close(r))}
});
