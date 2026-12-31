import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';

const base=(process.env.TEST_BASE_URL||'http://127.0.0.1:8877').replace(/\/$/,'');
const manifest=JSON.parse(fs.readFileSync(new URL('../assets/scenes/manifest.json',import.meta.url)));
const sides=['left','right','analytics'];
for(const scene of manifest.scenes)for(const [screen,asset] of Object.entries(scene.assets)){
 const bytes=fs.readFileSync(new URL('../'+asset.path,import.meta.url));
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),asset.sha256,scene.id+'/'+screen);
 assert.equal(bytes.length,asset.bytes);
}
assert.equal(manifest.scenes.length,5);assert.equal(manifest.displayFit,'fill');
const original={left:{type:'team',game:'nfl-401999001',team:'Denver Broncos',eventId:'401999001',updatedAt:1},right:{type:'team',game:'nfl-401999001',team:'Kansas City Chiefs',eventId:'401999001',updatedAt:1},analytics:{type:'analytics',league:'NFL',eventId:'401999001',updatedAt:1},third:{type:'rotation',updatedAt:1},main:{type:'cable',source:'Center'}};
let database={screens:structuredClone(original),receiverStatus:{}};
const writes=[],contexts=[],pages=[],errors=[];
const firebase=`
window.__DB__=await window.__FIREBASE_DB__();
export const db={},auth={currentUser:{uid:'scene-fixture',email:'fixture@example.invalid',isAnonymous:false}};
export const ref=(db,path)=>({path});
export const set=(location,value)=>window.__FIREBASE_WRITE(location.path,value,false);
export const update=(location,value)=>window.__FIREBASE_WRITE(location.path,value,true);
export function onValue(location,callback){const path=location.path;(window.__SUBSCRIPTIONS__[path]??=[]).push(callback);queueMicrotask(()=>callback({val:()=>window.__READ_DB__(path)}));return ()=>{window.__SUBSCRIPTIONS__[path]=window.__SUBSCRIPTIONS__[path].filter(fn=>fn!==callback)};}
export function onAuthStateChanged(auth,callback){queueMicrotask(()=>callback(auth.currentUser));return ()=>{};}
export async function signInAnonymously(){return {user:auth.currentUser};}
export async function signInWithEmailAndPassword(){return {user:auth.currentUser};}
export async function signOut(){}
`;
const board='<!doctype html><html><head><style>html,body{margin:0;width:100%;height:100%;background:#234}</style></head><body>Original sports board</body></html>';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
function mutate(path,value){const parts=path.split('/');let target=database;for(const key of parts.slice(0,-1))target=target[key]??={};if(value===null)delete target[parts.at(-1)];else target[parts.at(-1)]=structuredClone(value)}
async function publish(path,value,patch){
 writes.push({path,value:structuredClone(value),patch});
 if(patch)for(const [key,v] of Object.entries(value))mutate(path+'/'+key,v);else mutate(path,value);
 const snapshot=structuredClone(database);
 await Promise.all(pages.filter(p=>!p.isClosed()).map(page=>page.evaluate(snapshot=>{window.__DB__=snapshot;for(const [path,callbacks] of Object.entries(window.__SUBSCRIPTIONS__||{}))if(!path.startsWith('.info/'))for(const fn of [...callbacks])fn({val:()=>window.__READ_DB__(path)})},snapshot).catch(e=>{if(!/Execution context was destroyed/.test(e.message))throw e})));
}
async function context(viewport){
 const ctx=await browser.newContext({viewport,serviceWorkers:'block'});contexts.push(ctx);
 await ctx.addInitScript(data=>{window.__DB__=data;window.__SUBSCRIPTIONS__={};window.__READ_DB__=path=>path==='.info/serverTimeOffset'?0:path==='.info/connected'?true:path.split('/').reduce((v,k)=>v?.[k],window.__DB__)??null},database);
 await ctx.route('**/firebase.js',route=>route.fulfill({status:200,contentType:'application/javascript',body:firebase}));
 await ctx.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.pathname.endsWith('/firebase.js'))return route.fallback();
  if(url.origin===new URL(base).origin){
   if(/\/(team-board(?:-basketball-fx-v1-test)?|analytics-32-inch-[^/]+|nhl-six-panel-live-review-v1)\.html$/.test(url.pathname))return route.fulfill({status:200,contentType:'text/html',body:board});
   return route.continue();
  }
  if(url.pathname==='/clock')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({serverNow:Date.now()})});
  if(route.request().resourceType()==='image')return route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'});
  return route.fulfill({status:200,contentType:'application/json',body:'{"events":[]}'});
 });
 const page=await ctx.newPage();await page.addInitScript(()=>{window.alert=()=>{};window.open=()=>null;});pages.push(page);page.on('pageerror',e=>errors.push(e.message));
 await page.exposeFunction('__FIREBASE_WRITE',publish);
 await page.exposeFunction('__FIREBASE_DB__',()=>structuredClone(database));
 return {ctx,page};
}
async function loaded(page,scene,screen,{offline=false}={}){
 await page.waitForFunction(({scene,screen})=>{const s=window.ManCaveSceneReceiver?.status();return s?.stage==='loaded'&&s.scene===scene&&s.screen===screen},{scene,screen},{timeout:15000});
 const frame=page.frameLocator('#board'),img=frame.locator('#artwork');
 await img.waitFor();
 assert.equal(await img.evaluate(img=>getComputedStyle(img).objectFit),'fill');
 assert.equal(await img.getAttribute('src'),'./'+manifest.scenes.find(s=>s.id===scene).assets[screen].path);
 assert.deepEqual(await img.evaluate(img=>({width:img.getBoundingClientRect().width,height:img.getBoundingClientRect().height})),await img.evaluate(()=>({width:innerWidth,height:innerHeight})));
 assert.equal(await page.locator('html').getAttribute('data-static-scene'),scene);
 if(!offline)await page.waitForFunction(()=>!!window.ManCaveGameDayFX);
 assert.equal(await page.evaluate(()=>window.ManCaveStaticScene),true);
 assert.equal(await page.evaluate(()=>window.ManCaveGameDayFX?.getState().enabled??false),false);
 assert.equal(await page.locator('#fallback:visible,#waiting:visible,#alert:visible').count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth),false);
}
try{
 const tvs={};for(const side of sides){const h=await context(side==='analytics'?{width:1280,height:720}:{width:1920,height:1080});tvs[side]=h;await h.page.goto(base+'/'+(side==='analytics'?'analytics-tv.html':side+'.html')+(side==='right'?'?rotate=ccw':''));}
 const controller=await context({width:390,height:844});await controller.page.goto(base+'/command-center-2-controls.html?tab=presets');
 await controller.page.locator('[data-custom-scene]:enabled').first().waitFor();
 assert.deepEqual((await controller.page.locator('[data-custom-scene]').evaluateAll(nodes=>nodes.map(n=>n.dataset.customScene).sort())),["first-amendment-audits","gta6","madden-franchise","nba-2k27","play-madden","playstation-5","watch-wwe","xbox-and-chill"]);assert.equal(await controller.page.locator('[data-custom-scene-sports]').count(),2);assert.equal(await controller.page.locator('.customSceneTile img').count(),10);
 for(const scene of manifest.scenes){
  const before=writes.filter(w=>w.path==='screens').length;
  await controller.page.locator('[data-custom-scene="'+scene.id+'"]').click();
  await Promise.all(sides.map(side=>loaded(tvs[side].page,scene.id,manifest.receivers[side])));
  const commands=writes.filter(w=>w.path==='screens');assert.equal(commands.length,before+1);
  const patch=commands.at(-1).value;assert.deepEqual(Object.keys(patch).sort(),[...sides].sort());
  assert.equal(new Set(Object.values(patch).map(v=>v.transitionAt)).size,1);
  assert.equal(new Set(Object.values(patch).map(v=>v.transitionId)).size,1);
  for(const side of sides){assert.equal(patch[side].screen,manifest.receivers[side]);assert.equal(patch[side].scene,scene.id)}
  assert.deepEqual(database.screens.third,original.third);assert.deepEqual(database.screens.main,original.main);
  console.log('PASS scene:',scene.label,'— three correct assignments, shared deadline, full-screen originals, no FX');
 }
 assert.match(await tvs.left.page.locator('#board').evaluate(e=>getComputedStyle(e).transform),/^matrix\(0, 1, -1, 0,/);
 assert.match(await tvs.right.page.locator('#board').evaluate(e=>getComputedStyle(e).transform),/^matrix\(0, -1, 1, 0,/);
 for(const side of sides){await tvs[side].page.reload();await loaded(tvs[side].page,'play-madden',manifest.receivers[side]);}
 console.log('PASS refresh restores each receiver without a new controller command');
 // Regression: a legacy GTA route immediately after a static scene must unhide
 // the actual iframe, not merely change its src or remove the CSS class.
 const maddenAssignments=Object.fromEntries(sides.map(side=>[side,structuredClone(database.screens[side])]));
 const gtaTime=Date.now();
 await publish('screens',{left:{type:'gta6',updatedAt:gtaTime},right:{type:'gta6',updatedAt:gtaTime},analytics:{type:'gta-map',map:'leonida',updatedAt:gtaTime}},true);
 for(const side of ['left','right']){
  const page=tvs[side].page;
  await page.waitForFunction(side=>{const f=document.getElementById('board');return f.getAttribute('src')?.includes('gta-vi-wing-fullscreen.html?side='+side)&&!f.hidden&&!f.classList.contains('hidden')},side);
  await page.locator('#board').waitFor({state:'visible'});
  const image=page.frameLocator('#board').locator('.wing img');
  await image.waitFor({state:'visible'});
  assert.equal(await image.getAttribute('src'),'./assets/gamecenter/gta-vi-'+side+'-original.jpeg');
  assert.equal(await image.evaluate(async img=>{await img.decode();return img.naturalWidth>0}),true);
 }
 await tvs.analytics.page.waitForFunction(()=>document.getElementById('board').getAttribute('src')?.includes('gta-vi-leonida-map.html?display=landscape'));
 await publish('screens',maddenAssignments,true);
 await Promise.all(sides.map(side=>loaded(tvs[side].page,'play-madden',manifest.receivers[side])));
 console.log('PASS visible original GTA wing images after a static scene, then return to Madden');

 await controller.page.reload();await controller.page.locator('[data-custom-scene-restore]:enabled').waitFor();await controller.page.locator('[data-custom-scene-restore]').click();
 for(const side of sides){
  await tvs[side].page.waitForFunction(()=>!document.documentElement.hasAttribute('data-static-scene'));
  const src=await tvs[side].page.locator('#board').getAttribute('src');assert.match(src,side==='analytics'?/analytics-32-inch-football-v5-live\.html/:/team-board\.html/);
  assert.equal(await tvs[side].page.evaluate(()=>window.ManCaveStaticScene),false);
  const {updatedAt,...value}=database.screens[side],{updatedAt:old,...expected}=original[side];assert.deepEqual(value,expected);
 }
 console.log('PASS return to previous sports layout after controller refresh');
 const gtaBefore=structuredClone(database.screens);
 await controller.page.locator('[data-custom-scene="gta6"]:enabled').click();
 await controller.page.waitForFunction(()=>document.querySelector('[data-custom-scene="gta6"]')?.getAttribute('aria-pressed')==='true');
 const gtaPatch=writes.filter(w=>w.path==='screens').at(-1).value;
 assert.deepEqual(Object.keys(gtaPatch).sort(),['analytics','left','right']);
 for(const side of ['left','right']){assert.equal(gtaPatch[side].type,'gta-gallery');assert.equal(gtaPatch[side].view,'random');assert.equal(gtaPatch[side].seconds,7);await tvs[side].page.waitForFunction(()=>{const f=document.getElementById('board');return f.getAttribute('src')?.includes('gta-vi-gallery.html?mode=random')&&!f.hidden&&!f.classList.contains('hidden')});await tvs[side].page.locator('#board').waitFor({state:'visible'});}
 assert.equal(gtaPatch.analytics.type,'gta-map');assert.equal(gtaPatch.analytics.map,'leonida');
 assert.equal(new Set(Object.values(gtaPatch).map(v=>v.updatedAt)).size,1);
 await tvs.analytics.page.waitForFunction(()=>document.getElementById('board').getAttribute('src')?.includes('gta-vi-leonida-map.html?display=landscape'));
 assert.deepEqual(database.screens.third,gtaBefore.third);assert.deepEqual(database.screens.main,gtaBefore.main);
 await controller.page.locator('[data-custom-scene-restore]:enabled').click();
 await controller.page.waitForFunction(()=>document.querySelector('[data-custom-scene="gta6"]')?.getAttribute('aria-pressed')==='false');
 for(const side of sides){const {updatedAt,...actual}=database.screens[side],{updatedAt:old,...expected}=gtaBefore[side];assert.deepEqual(actual,expected);}
 console.log('PASS GTA 6: both wing showcases, landscape Leonida map, previous layout restored');
 // Sports scenes must leave entertainment without selecting a new matchup.
 const audit=await controller.page.evaluate(()=>ManCaveSceneCatalog.assignments('first-amendment-audits',{now:Date.now(),transitionId:'scene-audit-to-sports',transitionAt:Date.now()}));
 await publish('screens',audit,true);
 await Promise.all(sides.map(side=>loaded(tvs[side].page,'first-amendment-audits',manifest.receivers[side])));
 await controller.page.locator('[data-custom-scene-sports="game-time"]').click();
 await controller.page.waitForFunction(()=>['left','right','analytics'].every(side=>window.__DB__.screens[side]?.type!=='scene-artwork'));
 for(const side of sides){
  const {updatedAt,...actual}=database.screens[side],{updatedAt:old,...expected}=original[side];
  // FX settings may be applied separately; assert the prior matchup is preserved.
  for(const key of Object.keys(expected))assert.deepEqual(actual[key],expected[key]);
  await tvs[side].page.locator('#board').waitFor({state:'visible'});
 }
 console.log('PASS Game Time restores existing sports receivers from audit without choosing new games');


 // A later sports command must cancel an artwork transition still waiting to start.
 const patch=await controller.page.evaluate(()=>ManCaveSceneCatalog.assignments('nba-2k27',{now:Date.now(),transitionId:'scene-stale-transition-check',transitionAt:Date.now()+400}));
 await publish('screens',patch,true);await publish('screens',Object.fromEntries(sides.map(s=>[s,original[s]])),true);
 await new Promise(r=>setTimeout(r,650));for(const side of sides)assert.equal(await tvs[side].page.locator('html').getAttribute('data-static-scene'),null);
 const hub=await context({width:390,height:844});await hub.page.goto(base+'/command-center-2-preview.html?view=scenes');await hub.page.locator('[data-custom-scene]:enabled').first().waitFor();assert.deepEqual((await hub.page.locator('[data-custom-scene]').evaluateAll(nodes=>nodes.map(n=>n.dataset.customScene).sort())),["first-amendment-audits","gta6","madden-franchise","nba-2k27","play-madden","playstation-5","watch-wwe","xbox-and-chill"]);assert.equal(await hub.page.locator('[data-custom-scene-sports]').count(),2);
 if(await hub.page.locator('#skip').isVisible())await hub.page.locator('#skip').click();
 await publish('receiverStatus',Object.fromEntries(sides.map(side=>[side,{revision:'R8',seenAt:Date.now()}])),false);
 await hub.page.locator('[data-custom-scene="nba-2k27"]').click();await Promise.all(sides.map(side=>loaded(tvs[side].page,'nba-2k27',manifest.receivers[side])));
 const upgrade=writes.filter(w=>w.path==='screens').at(-1).value;
 for(const side of sides){assert.match(upgrade[side].receiverRefresh.id,/^refresh-scene-/);assert.equal(upgrade[side].receiverRefresh.expires-upgrade[side].receiverRefresh.at,90000);assert.ok(new URL(tvs[side].page.url()).searchParams.has('receiverRefresh'))}
 assert.equal(new URL(tvs.right.page.url()).searchParams.get('rotate'),'ccw');
 if(process.env.SCENE_SCREENSHOT_PATH)await hub.page.screenshot({path:process.env.SCENE_SCREENSHOT_PATH,fullPage:true});
 console.log('PASS Command Center 2.0 one-tap scenes, automatic player upgrade and cancellation of stale transitions');
 // Test real service-worker caching independently of Firebase fixtures.
 const offline=await browser.newContext({viewport:{width:720,height:1280},serviceWorkers:'allow'});contexts.push(offline);
 const cached={type:'scene-artwork',scene:'xbox-and-chill',screen:'left-wing',transitionId:'scene-offline-recovery-check',transitionAt:1};
 await offline.addInitScript(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),{key:'mcsb-static-scene-v1:'+new URL(base+'/').pathname+':left',value:cached});
 await offline.route('**/firebase.js',route=>route.abort());
 const offpage=await offline.newPage();await offpage.goto(base+'/left.html');await loaded(offpage,'xbox-and-chill','left-wing');
 await offpage.evaluate(()=>navigator.serviceWorker.ready);await offpage.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await offline.setOffline(true);await offpage.reload({waitUntil:'domcontentloaded'});await loaded(offpage,'xbox-and-chill','left-wing',{offline:true});
 assert.equal(await offpage.frameLocator('#board').locator('#artwork').evaluate(img=>img.complete&&img.naturalWidth>0),true);
 console.log('PASS fully offline refresh uses cached receiver and exact approved artwork');
 assert.deepEqual(errors,[]);
 console.log('PASS all 15 original SHA-256 checksums and all scene browser checks');
}finally{await browser.close()}
