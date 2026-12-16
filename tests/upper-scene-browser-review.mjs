import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {scenes,sides} from '../upper-board-route-review.mjs';
const base='http://127.0.0.1:8878';
const manifest=JSON.parse(readFileSync(new URL('../review-data/upper-scene-artwork-v1.json',import.meta.url)));
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1920,height:1080}});
const firebase=`
export const db={},auth={},ref=(_,path)=>path;
export const signInAnonymously=async()=>{};
export const onAuthStateChanged=(_,fn)=>{queueMicrotask(()=>fn({uid:'offline-fixture'}));return()=>{}};
const listeners=new Map();
export function onValue(path,fn){listeners.set(path,fn);queueMicrotask(()=>fn({val:()=>path==='.info/serverTimeOffset'?0:null}));return()=>listeners.delete(path)}
window.__upperFixture=(values)=>{for(const [key,value] of Object.entries(values))listeners.get('screens/'+key)?.({val:()=>value})};
window.__upperReady=()=>['analytics','left','right'].every(k=>listeners.has('screens/'+k));
`;
const hardware=`
export async function request(device,key){window.__hardwareCalls.push([device,key]);return 'fixture-id'}
export async function waitForReceipt(){return {status:'accepted',verified:false}}
`;
await context.route('**/*',async r=>{
 const u=new URL(r.request().url());
 if(u.origin!==base)return r.abort();
 if(u.pathname==='/firebase.js')return r.fulfill({contentType:'application/javascript',body:firebase});
 if(u.pathname==='/hardware-device-client.mjs')return r.fulfill({contentType:'application/javascript',body:hardware});
 if(u.pathname==='/upper-ui-fixture.html')return r.fulfill({contentType:'text/html',body:'<!doctype html><html><body><div id="controls"></div></body></html>'});
 if(['/stadium-seven-league-no-crop-review.html'].includes(u.pathname))return r.fulfill({contentType:'text/html',body:'<!doctype html><body>Offline sports-route fixture</body>'});
 // Test the outer routing and actual image integrity; not the live FX network or inner sports renderers.
 if(['/shared-sports-sync-v1.js','/realtime-nfl-feed-v1.js','/core-shadow-receiver-v1.js','/upper-takeover-engine-review.js'].includes(u.pathname))return r.fulfill({contentType:'application/javascript',body:'/* isolated fixture */'});
 return r.continue();
});
try{
 const pages=await Promise.all(sides.map(()=>context.newPage()));const errors=[];
 for(const p of pages)p.on('pageerror',e=>errors.push(e.message));
 await Promise.all(pages.map((p,i)=>p.goto(base+'/upper-screen-integrated-review.html?side='+sides[i])));
 await Promise.all(pages.map(p=>p.waitForFunction(()=>window.__upperReady?.())));
 const send=values=>Promise.all(pages.map(p=>p.evaluate(v=>window.__upperFixture(v),values)));
 let seq=0;
 for(const scene of scenes){
  const at=Date.now()+100,transitionId='scene-fixture-'+(++seq)+'-12345678';
  const a=scene==='gta6'?{type:'gta-map',map:'leonida',updatedAt:at}:{type:'scene-artwork',scene,screen:'landscape-32',transitionId,transitionAt:at};
  const w=scene==='gta6'?{type:'gta-gallery',view:'random',updatedAt:at}:null;
  await send({left:w,right:w,analytics:a});
  await Promise.all(pages.map((p,i)=>p.waitForFunction(({w,h})=>{const img=document.getElementById('art');return !img.hidden&&img.complete&&img.naturalWidth===w&&img.naturalHeight===h&&document.getElementById('board').hidden&&window.ManCaveStaticScene===true},{w:manifest.scenes[scene][sides[i]].width,h:manifest.scenes[scene][sides[i]].height})));
  for(const [i,p] of pages.entries()){
   // Verify the visible decoded blob is the exact manifest original, not another same-sized scene.
   const hash=await p.evaluate(async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await (await fetch(document.getElementById('art').src)).arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join(''));
   assert.equal(hash,manifest.scenes[scene][sides[i]].sha256,scene+' '+sides[i]);
  }
  console.log('Both exact artworks visible:',scene);
 }
 for(const league of ['NFL','NCAAF','NHL','NBA','WNBA','NCAAB','MLB']){
  await send({left:null,right:null,analytics:{type:'analytics',league,eventId:'123456789'}});
  await Promise.all(pages.map((p,i)=>p.waitForFunction(path=>{const f=document.getElementById('board');return !f.hidden&&f.src.endsWith(path)&&document.getElementById('art').hidden&&!window.ManCaveStaticScene},i===0?'stadium-seven-league-no-crop-review.html':'top-right-surface-router-review-v2.html')));
 }
 await send({analytics:{type:'gta-map',map:'leonida',updatedAt:1234},left:null,right:null});
 await Promise.all(pages.map(p=>p.waitForFunction(()=>!document.getElementById('wait').hidden&&document.getElementById('art').hidden&&document.getElementById('board').hidden)));
 // Exercise the actual nested router separately with the fixture assignment.
 const router=await context.newPage();router.on('pageerror',e=>errors.push(e.message));
 await router.goto(base+'/top-right-surface-router-review-v2.html');
 await router.waitForFunction(()=>typeof window.__upperFixture==='function');
 for(const [league,path] of [['NFL','upper-football-dark-turf-live-review.html'],['CFB','upper-football-dark-turf-live-review.html'],['NBA','virtual-playing-surface-review-v2.html'],['WNBA','virtual-playing-surface-review-v2.html'],['CBB','virtual-playing-surface-review-v2.html'],['MLB','virtual-playing-surface-review-v1.html'],['NHL','nhl-five-panel-review-v2.html']]){
  await router.evaluate(league=>window.__upperFixture({analytics:{type:'analytics',league,eventId:'123456789'}}),league);
  await router.waitForFunction(path=>{const f=document.getElementById('view');return !f.hidden&&new URL(f.src).pathname.endsWith('/'+path)},path);
  const src=new URL(await router.locator('#view').getAttribute('src'),base);
  assert.equal(src.searchParams.get('roomSync'),'1');assert.equal(src.searchParams.get('eventId'),'123456789');
  if(['NFL','CFB'].includes(league)){
   const frame=router.frameLocator('#view');
   await frame.locator('body.team-tint-preview').waitFor();
   assert.equal(await frame.locator('#natural-turf-layer').getAttribute('opacity'),'0.25');
   assert.equal(await frame.locator('body').evaluate(b=>getComputedStyle(b).backgroundColor),'rgb(0, 0, 0)');
   assert.notEqual(await frame.locator('#status').textContent(),league+' · DEMO / NOT LIVE');
  }
 }
 await router.close();
 assert.deepEqual(errors,[]);
 const phone=await context.newPage();await phone.setViewportSize({width:390,height:844});await phone.goto(base+'/upper-ui-fixture.html');
 await phone.evaluate(async()=>{window.__ui=await import('/upper-tv-input-ui.mjs');window.__hardwareCalls=[];localStorage.clear()});
 for(const scene of ['game-time','nfl-game-day',...scenes]){
  await phone.evaluate(s=>{window.__choice=window.__ui.chooseUpperInput(s)},scene);
  await phone.getByRole('dialog').waitFor();
  await phone.getByRole('button',{name:'Keep Cable · HDMI 1'}).click();
  await phone.getByRole('button',{name:'Launch Scene'}).click();
  assert.equal(await phone.evaluate(()=>window.__choice),'cable');
 }
 await phone.evaluate(()=>{window.__choice=window.__ui.chooseUpperInput('play-madden')});
 assert.equal(await phone.getByRole('button',{name:'Keep Cable · HDMI 1'}).getAttribute('aria-pressed'),'true');
 await phone.getByRole('button',{name:'Display Boards · HDMI 3'}).click();
 await phone.getByRole('button',{name:'Cancel'}).click();
 assert.equal(await phone.evaluate(()=>window.__choice),null);
 assert.equal(await phone.evaluate(()=>localStorage.getItem('mcsb-upper-tv-input-v1')),'cable');
 assert.deepEqual(await phone.evaluate(()=>window.__hardwareCalls),[]);
 await phone.evaluate(()=>window.__ui.mountUpperInputControls(document.getElementById('controls')));
 await phone.getByRole('button',{name:'Display Boards · HDMI 3'}).click();
 await phone.waitForFunction(()=>document.querySelector('[role=status]').textContent.includes('Harmony acknowledged'));
 await phone.getByRole('button',{name:'Keep Cable · HDMI 1'}).click();
 await phone.waitForFunction(()=>window.__hardwareCalls.length===2);
 assert.deepEqual(await phone.evaluate(()=>window.__hardwareCalls),[['upper-samsung','InputHdmi3'],['upper-samsung','InputHdmi1']]);
 console.log('Eight scene choices, cancel, persistence and one command per manual switch verified using mock hardware.');
}finally{await browser.close()}
