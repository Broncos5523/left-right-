// Uses real controller/receiver code with fake Firebase and synthetic image fixtures.
// No account access, live assignments, or original artwork is changed.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {legendsPlayerURL, legendsSeconds, shuffleLegends} from '../broncos-legends-shared.js';

const base=process.env.TEST_BASE_URL||'http://127.0.0.1:8877';
const roster=JSON.parse(fs.readFileSync(new URL('../broncos-legends-manifest.json',import.meta.url))).map(x=>({...x,published:true}));
assert.equal(roster.length,50);
let last='';
for(let i=0;i<100;i++){
 const cycle=shuffleLegends(roster,last);
 assert.equal(new Set(cycle.map(x=>x.id)).size,50);
 assert.notEqual(cycle[0].id,last);
 last=cycle.at(-1).id;
}
assert.equal(legendsSeconds(undefined),30);
assert.equal(legendsSeconds('Infinity'),30);
assert.equal(legendsSeconds(1),10);
assert.equal(legendsSeconds(999),300);
const customURL=new URL(legendsPlayerURL({view:'custom',legends:['john-elway','john-elway','von-miller'],updatedAt:123},'left'),base);
assert.equal(customURL.searchParams.get('legends'),'john-elway,von-miller');
assert.equal(customURL.searchParams.get('assignment'),'123');
if(process.argv.includes('--unit')){
 console.log('PASS shared behavior: 100 complete shuffle cycles, boundary repeat prevention, duration bounds, custom IDs, fresh assignment URL');
 process.exit(0);
}

const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
const errors=[];
const image='<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><rect width="1024" height="1536" fill="#15324a"/><rect x="20" y="20" width="984" height="1496" fill="none" stroke="#ff8a38" stroke-width="8"/></svg>';
const firebase=`
export const db={},auth={currentUser:{uid:'fixture-owner',email:'fixture@example.invalid',isAnonymous:false}};
export const ref=(db,path)=>({path});
export async function set(location,value){window.__WRITES__.push({path:location.path,value});}
export async function update(location,value){window.__WRITES__.push({path:location.path,value});}
export function onValue(location,callback){window.__ASSIGN__[location.path]=v=>callback({val:()=>v});queueMicrotask(()=>callback({val:()=>null}));return ()=>{};}
export function onAuthStateChanged(auth,callback){queueMicrotask(()=>callback(auth.currentUser));return ()=>{};}
export async function signInAnonymously(){return {user:auth.currentUser};}
export async function signInWithEmailAndPassword(){return {user:auth.currentUser};}
export async function signOut(){}
`;
async function setup(viewport={width:390,height:844}){
 const context=await browser.newContext({viewport});
 await context.addInitScript(()=>{window.__WRITES__=[];window.__ASSIGN__={};});
 await context.route('https://**/*',route=>route.fulfill({status:200,contentType:'application/json',body:'{"events":[]}'}));
 await context.route('**/firebase.js',route=>route.fulfill({status:200,contentType:'text/javascript',body:firebase}));
 await context.route('**/assets/broncos-legends/*',route=>route.fulfill({status:200,contentType:'image/svg+xml',body:image}));
 return context;
}

try{
 const context=await setup();
 let published=false;
 await context.route('**/broncos-legends-manifest.json',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(roster.map(x=>({...x,published})))}));
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(base+'/game-wall-v47-home-screen.html');
 await page.waitForFunction(()=>window.ManCaveBridge?.wingStatus?.()?.connected===true);
 await page.locator('button.tab[data-nav="boards"]').click();
 for(const id of ['live-lookin','upcoming','deep-dive','wrestling','gta-gallery','gta-leonida-map','broncos-greatest-moments','broncos-legends'])assert.equal(await page.locator('[data-board="'+id+'"]').count(),1);
 await page.locator('[data-board="broncos-legends"]').click();
 await page.waitForFunction(()=>document.getElementById('legendsLoading')?.textContent.includes('awaiting artwork'));
 assert.equal(await page.locator('#liveModalSend').isDisabled(),true);
 assert.equal((await page.evaluate(()=>window.__WRITES__)).length,0);
 await page.locator('#liveModalCancel').click();
 published=true;
 async function open(){await page.locator('[data-board="broncos-legends"]').click();await page.waitForSelector('[data-legends-target="left"]');}
 await open();
 assert.equal(await page.locator('[data-legend]').count(),50);
 assert.equal(await page.locator('[data-legends-target]').count(),3);
 assert.equal(await page.locator('[data-legends-target]:checked').count(),0);
 assert.equal(await page.locator('#legendsSeconds').inputValue(),'30');
 await page.locator('[data-legends-target="left"]').check();
 await page.locator('[data-legends-target="right"]').check();
 await page.locator('#liveModalSend').click();
 await page.waitForFunction(()=>window.__WRITES__.length===1);
 let write=await page.evaluate(()=>window.__WRITES__.at(-1));
 assert.equal(write.path,'screens');assert.deepEqual(Object.keys(write.value),['left','right']);
 for(const side of ['left','right']){assert.equal(write.value[side].type,'broncos-legends');assert.equal(write.value[side].view,'random');assert.equal(write.value[side].seconds,30);}
 await open();
 await page.locator('input[name="legendsMode"][value="static"]').check();
 await page.locator('#legendsSearch').fill('Elway');
 assert.equal(await page.locator('[data-legend]:visible').count(),1);
 await page.locator('[data-legend="john-elway"]').click();
 await page.locator('[data-legends-target="right"]').check();
 await page.locator('#liveModalSend').click();
 await page.waitForFunction(()=>window.__WRITES__.length===2);
 write=await page.evaluate(()=>window.__WRITES__.at(-1));
 assert.deepEqual(Object.keys(write.value),['right']);assert.equal(write.value.right.view,'static');assert.equal(write.value.right.legend,'john-elway');
 await open();
 await page.locator('input[name="legendsMode"][value="custom"]').check();
 await page.locator('[data-legend="john-elway"]').click();
 await page.locator('[data-legends-target="left"]').check();
 await page.locator('#liveModalSend').click();
 assert.match(await page.locator('#liveModalStatus').textContent(),/at least two/);
 assert.equal((await page.evaluate(()=>window.__WRITES__)).length,2);
 await page.locator('[data-legend="von-miller"]').click();
 await page.locator('#legendsSeconds').fill('45');
 await page.locator('#liveModalSend').click();
 await page.waitForFunction(()=>window.__WRITES__.length===3);
 write=await page.evaluate(()=>window.__WRITES__.at(-1));
 assert.deepEqual(Object.keys(write.value),['left']);assert.equal(write.value.left.view,'custom');assert.deepEqual(write.value.left.legends,['john-elway','von-miller']);assert.equal(write.value.left.seconds,45);
 // The third portrait uses its direct path when selected alone.
 await open();
 await page.locator('[data-legends-target="third"]').check();
 await page.locator('#liveModalSend').click();
 await page.waitForFunction(()=>window.__WRITES__.length===4);
 write=await page.evaluate(()=>window.__WRITES__.at(-1));
 assert.equal(write.path,'screens/third');assert.equal(write.value.type,'broncos-legends');assert.equal(write.value.view,'random');
 await open();
 await page.locator('input[name="legendsMode"][value="static"]').check();
 await page.locator('[data-legend="john-elway"]').click();
 await page.locator('[data-legends-target="third"]').check();
 await page.locator('#liveModalSend').click();
 await page.waitForFunction(()=>window.__WRITES__.length===5);
 write=await page.evaluate(()=>window.__WRITES__.at(-1));
 assert.equal(write.path,'screens/third');assert.equal(write.value.view,'static');assert.equal(write.value.legend,'john-elway');
 await open();
 await page.locator('input[name="legendsMode"][value="custom"]').check();
 await page.locator('[data-legend="john-elway"]').click();
 await page.locator('[data-legend="von-miller"]').click();
 await page.locator('[data-legends-target="left"]').check();
 await page.locator('[data-legends-target="third"]').check();
 await page.locator('#liveModalSend').click();
 await page.waitForFunction(()=>window.__WRITES__.length===6);
 write=await page.evaluate(()=>window.__WRITES__.at(-1));
 assert.equal(write.path,'screens');assert.deepEqual(Object.keys(write.value),['left','third']);
 for(const side of ['left','third']){assert.equal(write.value[side].view,'custom');assert.deepEqual(write.value[side].legends,['john-elway','von-miller']);}
 await open();
 for(const side of ['left','right','third'])await page.locator('[data-legends-target="'+side+'"]').check();
 await page.locator('#liveModalSend').click();
 await page.waitForFunction(()=>window.__WRITES__.length===7);
 write=await page.evaluate(()=>window.__WRITES__.at(-1));
 assert.equal(write.path,'screens');assert.deepEqual(Object.keys(write.value),['left','right','third']);
 for(const side of ['left','right','third'])assert.equal(write.value[side].view,'random');
 // Existing history and GTA picker hook chains must remain reachable.
 await page.locator('[data-board="broncos-greatest-moments"]').click();
 await page.waitForSelector('[data-broncos-moments-target="analytics"]');
 await page.locator('#liveModalCancel').click();
 await page.locator('[data-board="gta-gallery"]').click();
 await page.waitForSelector('[data-gallery-target="left"]');
 await context.close();
 console.log('PASS controller: unpublished gate, all 50 thumbnails, random/static/custom target isolation across all three portrait TVs, existing board hooks');

 // Receiver changes are additive, and the URL identifies every fresh assignment.
 for(const side of ['left','right']){
  const ctx=await setup({width:1920,height:1080});
  const tv=await ctx.newPage();tv.on('pageerror',e=>errors.push(String(e)));
  await tv.goto(base+'/'+side+'.html');
  await tv.waitForFunction(path=>!!window.__ASSIGN__[path],'screens/'+side);
  await tv.evaluate(({side})=>window.__ASSIGN__['screens/'+side]({type:'broncos-legends',view:'custom',legends:['john-elway','von-miller'],seconds:45,updatedAt:10}),{side});
  await tv.waitForFunction(()=>document.querySelector('#board').getAttribute('src')?.includes('broncos-legends-tv'));
  const state=await tv.evaluate(()=>({url:document.querySelector('#board').getAttribute('src'),mode:document.documentElement.dataset.boardMode,bounds:document.querySelector('#board').getBoundingClientRect().toJSON()}));
  const url=new URL(state.url,base);
  assert.equal(url.searchParams.get('mode'),'custom');assert.equal(url.searchParams.get('side'),side);assert.equal(url.searchParams.get('seconds'),'45');assert.equal(state.mode,'team');
  assert.ok(Math.abs(state.bounds.width-1920)<3&&Math.abs(state.bounds.height-1080)<3);
  await tv.evaluate(({side})=>window.__ASSIGN__['screens/'+side]({type:'broncos-legends',view:'static',legend:'john-elway',updatedAt:11}),{side});
  await tv.waitForFunction(()=>new URL(document.querySelector('#board').src).searchParams.get('assignment')==='11');
  await tv.evaluate(({side})=>window.__ASSIGN__['screens/'+side]({type:'gta-gallery',view:'static',photo:18}),{side});
  await tv.waitForFunction(()=>document.querySelector('#board').src.includes('gta-vi-gallery'));
  await ctx.close();
 }
 console.log('PASS receivers: left/right rotation geometry, fresh assignments, custom IDs, GTA compatibility');

 // Real image presentation with a virtual clock keeps the test fast.
 const ctx=await setup({width:720,height:1280});
 let broken=new Set();
 await ctx.route('**/broncos-legends-manifest.json',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(roster)}));
 await ctx.route('**/assets/broncos-legends/*',route=>broken.has(new URL(route.request().url()).pathname)?route.abort():route.fulfill({status:200,contentType:'image/svg+xml',body:image}));
 const tv=await ctx.newPage();tv.on('pageerror',e=>errors.push(String(e)));
 await tv.clock.install();
 await tv.goto(base+'/broncos-legends-tv.html?mode=random');
 await tv.waitForFunction(()=>document.querySelector('#gallery').dataset.legend);
 const seen=[];
 for(let i=0;i<50;i++){
  const id=await tv.locator('#gallery').getAttribute('data-legend');seen.push(id);
  const before=id;
  await tv.clock.fastForward(30001);
  await tv.waitForFunction(before=>document.querySelector('#gallery').dataset.legend!==before,before);
 }
 assert.equal(new Set(seen).size,50);
 assert.notEqual(await tv.locator('#gallery').getAttribute('data-legend'),seen.at(-1));
 assert.equal(await tv.locator('.poster').first().evaluate(el=>getComputedStyle(el).objectFit),'fill');
 await tv.goto(base+'/broncos-legends-tv.html?mode=static&legend=john-elway');
 await tv.waitForFunction(()=>document.querySelector('#gallery').dataset.legend==='john-elway');
 await tv.clock.fastForward(300000);
 assert.equal(await tv.locator('#gallery').getAttribute('data-legend'),'john-elway');
 await tv.goto(base+'/broncos-legends-tv.html?mode=custom&legends=john-elway,von-miller&seconds=10');
 await tv.waitForFunction(()=>document.querySelector('#gallery').dataset.legend);
 for(let i=0;i<4;i++){
  const id=await tv.locator('#gallery').getAttribute('data-legend');assert.ok(['john-elway','von-miller'].includes(id));
  await tv.clock.fastForward(10001);await tv.waitForFunction(id=>document.querySelector('#gallery').dataset.legend!==id,id);
 }
 // A missing selected asset is skipped and retried in later cycles.
 broken=new Set(['/assets/broncos-legends/john-elway.jpeg']);
 await tv.goto(base+'/broncos-legends-tv.html?mode=custom&legends=john-elway,von-miller&seconds=10');
 await tv.waitForFunction(()=>document.querySelector('#gallery').dataset.legend==='von-miller');
 await tv.clock.fastForward(10001);
 await tv.waitForFunction(()=>document.querySelector('.slide.visible .poster').complete);
 assert.equal(await tv.locator('#gallery').getAttribute('data-legend'),'von-miller');
 assert.equal(await tv.locator('#status').isVisible(),false);
 await ctx.close();
 console.log('PASS player: 50-poster cycle, cycle boundary, static hold, custom pool, missing-image recovery, full-screen complete-artwork fit for wider posters');
 assert.deepEqual(errors,[]);
}finally{await browser.close();}


