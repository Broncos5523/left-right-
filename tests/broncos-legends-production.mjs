// The production URLs and artwork are real. Firebase is intercepted before any app code runs.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';

const root=(process.env.PRODUCTION_ROOT||'https://broncos5523.github.io/left-right-').replace(/\/$/,'');
const release=encodeURIComponent(process.env.GITHUB_SHA||String(Date.now()));
const expected=JSON.parse(fs.readFileSync('broncos-legends-manifest.json','utf8'));
const checksums=new Map(fs.readFileSync('broncos-legends-checksums.sha256','utf8').trim().split('\n').map(line=>{
 const match=line.match(/^([a-f0-9]{64})\s+(.+)$/i);
 assert.ok(match);return [match[2],match[1]];
}));
assert.equal(expected.length,50);assert.equal(checksums.size,51);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function download(path){
 const response=await fetch(root+'/'+path+'?release='+process.env.GITHUB_SHA+'&verify='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(20000)});
 assert.equal(response.status,200,path+' HTTP status');
 return Buffer.from(await response.arrayBuffer());
}
let published=false;
for(let attempt=0;attempt<40;attempt++){
 try{
  const actual=JSON.parse((await download('broncos-legends-manifest.json')).toString());
  assert.deepEqual(actual,expected);
  const html=(await download('game-wall-v47-home-screen.html')).toString();
  assert.ok(html.includes("id:'broncos-legends'"));
  assert.ok(html.includes('assets/gamecenter/broncos-legends-banner.png'));
  assert.equal(hash(Buffer.from(html)),hash(fs.readFileSync('game-wall-v47-home-screen.html')),'Current controller HTML release');
  const remote=(await download('game-wall-v41-remote.js')).toString();
  assert.ok(remote.includes('installBroncosLegends'));
  assert.ok(remote.includes('installBroncosMomentsBoard'));
  assert.equal(hash(Buffer.from(remote)),hash(fs.readFileSync('game-wall-v41-remote.js')),'Current controller command source');
  assert.equal(hash(await download('broncos-legends-tv.html')),hash(fs.readFileSync('broncos-legends-tv.html')),'Current full-screen poster player');
  published=true;break;
 }catch(error){console.log('Waiting for existing Pages deployment',attempt+1,String(error).slice(0,150));await delay(6000);}
}
assert.ok(published,'Updated production controller/manifest did not publish');
const entries=[...checksums];
for(let i=0;i<entries.length;i+=6){
 await Promise.all(entries.slice(i,i+6).map(async ([path,digest])=>{
  const bytes=await download(path);assert.equal(hash(bytes),digest,path+' original bytes');
 }));
}
for(const path of ['broncos-legends-tv.html','broncos-legends-player.js','broncos-legends-shared.js','broncos-legends-picker.css','left.html','right.html']){
 assert.equal(hash(await download(path)),hash(fs.readFileSync(path)),path+' deployed source');
}
console.log('PASS production: all 50 poster URLs and approved banner return the exact source bytes; current receiver/player sources published');

const mockFirebase=`
export const db={},auth={currentUser:{uid:'fixture',email:'fixture@example.invalid',isAnonymous:false}};
export const ref=(db,path)=>({path});
export async function set(location,value){window.__MOCK_WRITES__.push({path:location.path,value});}
export async function update(location,value){window.__MOCK_WRITES__.push({path:location.path,value});}
export function onValue(location,callback){window.__MOCK_ASSIGN__[location.path]=value=>callback({val:()=>value});queueMicrotask(()=>callback({val:()=>null}));return ()=>{};}
export function onAuthStateChanged(auth,callback){queueMicrotask(()=>callback(auth.currentUser));return ()=>{};}
export async function signInAnonymously(){return {user:auth.currentUser};}
export async function signInWithEmailAndPassword(){return {user:auth.currentUser};}
export async function signOut(){}
`;
const browser=await chromium.launch({headless:true});
const issues=[];
async function context(viewport){
 const ctx=await browser.newContext({viewport});
 await ctx.addInitScript(()=>{window.__MOCK_WRITES__=[];window.__MOCK_ASSIGN__={};});
 await ctx.route('**/*',route=>{
  if(route.request().url().startsWith(root+'/'))return route.continue();
  return route.fulfill({status:200,contentType:'application/json',body:'{"events":[]}'});
 });
 await ctx.route('**/firebase.js',route=>route.fulfill({status:200,contentType:'text/javascript',body:mockFirebase}));
 return ctx;
}
try{
 const ctx=await context({width:390,height:844});
 const phone=await ctx.newPage();phone.on('pageerror',error=>issues.push(String(error)));
 await phone.goto(root+'/game-wall-v47-home-screen.html?legends='+release);
 await phone.waitForFunction(()=>window.ManCaveBridge?.wingStatus?.()?.connected===true);
 await phone.locator('button.tab[data-nav="boards"]').click();
 await phone.locator('[data-board="broncos-legends"]').click();
 await phone.waitForSelector('[data-legend="john-elway"]',{state:'attached'});
 assert.equal(await phone.locator('[data-legend]').count(),50);
 await phone.locator('input[name="legendsMode"][value="static"]').check();
 for(const id of expected.map(x=>x.id)){
  const tile=phone.locator('[data-legend="'+id+'"]');
  await tile.scrollIntoViewIfNeeded();
  await tile.locator('img').evaluate(image=>image.decode());
  assert.ok(await tile.locator('img').evaluate(image=>image.naturalWidth>0&&image.naturalHeight>0),id+' thumbnail');
 }
 await phone.locator('input[name="legendsMode"][value="random"]').check();
 await phone.locator('[data-legends-target="left"]').check();
 await phone.locator('[data-legends-target="right"]').check();
 await phone.locator('[data-legends-target="third"]').check();
 await phone.locator('#liveModalSend').click();
 await phone.waitForFunction(()=>window.__MOCK_WRITES__.length===1);
 const write=await phone.evaluate(()=>window.__MOCK_WRITES__[0]);
 assert.deepEqual(Object.keys(write.value),['left','right','third']);
 for(const side of ['left','right','third']){assert.equal(write.value[side].view,'random');assert.equal(write.value[side].seconds,30);}
 await ctx.close();
 console.log('PASS production controller: all 50 original thumbnails decode on the mobile picker; three-portrait-TV mock assignment is isolated');
 for(const side of ['left','right']){
  const ctx=await context({width:1920,height:1080});
  const tv=await ctx.newPage();tv.on('pageerror',error=>issues.push(String(error)));
  await tv.goto(root+'/'+side+'.html?legends='+release);
  await tv.waitForFunction(path=>!!window.__MOCK_ASSIGN__[path],'screens/'+side);
  await tv.evaluate(side=>window.__MOCK_ASSIGN__['screens/'+side]({type:'broncos-legends',view:'static',legend:'karl-mecklenburg',seconds:30,updatedAt:20261209}),side);
  const frame=tv.frameLocator('#board');
  await frame.locator('#gallery[data-legend="karl-mecklenburg"]').waitFor();
  const poster=frame.locator('.slide.visible .poster');
  assert.ok(await poster.evaluate(image=>image.complete&&image.naturalWidth>0));
  assert.equal(await poster.evaluate(image=>getComputedStyle(image).objectFit),'fill');
  assert.equal(await tv.evaluate(()=>document.documentElement.dataset.boardMode),'team');
  await ctx.close();
 }
 assert.deepEqual(issues,[]);
 console.log('PASS production wing receivers: left/right load the complete wider Karl Mecklenburg poster edge to edge at their existing URLs; no real Firebase writes');
}finally{await browser.close();}


