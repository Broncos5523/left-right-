const { chromium }=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'upper-screen-integrated-review.html'),'utf8');
const loader=fs.readFileSync(path.join(root,'upper-artwork-loader-v2.mjs'),'utf8')
 .replace('ATTEMPT_MS=10000, RETRY_MS=2000','ATTEMPT_MS=500, RETRY_MS=80');
const routeJS=fs.readFileSync(path.join(root,'upper-board-route-review.mjs'),'utf8');
const catalog=fs.readFileSync(path.join(root,'review-data/upper-scene-artwork-v1.json'),'utf8');
const art=fs.readFileSync(path.join(root,'assets/scenes/xbox-and-chill/upper-right.png'));
const firebase=`export const db={},auth={};export const ref=(_,p)=>p;export const onAuthStateChanged=(_,f)=>{queueMicrotask(()=>f({uid:'fixture'}));return()=>{}};export const signInAnonymously=async()=>{};const callbacks={};export const onValue=(p,f)=>{callbacks[p]=f;const val=p==='.info/serverTimeOffset'?0:p==='screens/analytics'?{upperLibrary:{'top-right':{scene:'xbox-and-chill',at:Date.now()+(window.__future||0)}}}:null;queueMicrotask(()=>f({val:()=>val}));return()=>delete callbacks[p]};window.__sports=()=>callbacks['screens/analytics']({val:()=>({type:'analytics',league:'NBA',eventId:'401234567'})});`;
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{}),headless:true,args:['--no-sandbox']});
 try{
  for(const mode of ['normal','decode-hangs','fetch-hangs','bad-hash','stale-scene','future-clock']){
   const page=await browser.newPage();let calls=0;
   const errors=[]; page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(mode=>{
    window.__future=mode==='future-clock'?86400000:0;
    if(mode==='decode-hangs')Image.prototype.decode=()=>new Promise(()=>{});
    if(mode==='fetch-hangs'||mode==='stale-scene'){
     const original=window.fetch;let first=true;
     window.fetch=(url,opts)=>{
      if(first&&String(url).includes('upper-right.png')){first=false;window.__hung=true;return new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>reject(new Error('fixture aborted')),{once:true}))}
      return original(url,opts);
     };
    }
   },mode);
   await page.route('**/*',async r=>{
    const p=new URL(r.request().url()).pathname;
    if(p.endsWith('upper-screen-integrated-review.html'))return r.fulfill({contentType:'text/html',body:html});
    if(p.endsWith('upper-artwork-loader-v2.mjs'))return r.fulfill({contentType:'text/javascript',body:loader});
    if(p.endsWith('upper-board-route-review.mjs'))return r.fulfill({contentType:'text/javascript',body:routeJS});
    if(p.endsWith('cinematic-receiver.mjs'))return r.fulfill({contentType:'text/javascript',body:'export const makeCinematicFollower=({apply})=>({cancel(){},load({baseUrl}){apply(baseUrl)}});'});
    if(p.endsWith('firebase.js'))return r.fulfill({contentType:'text/javascript',body:firebase});
    if(p.endsWith('upper-scene-artwork-v1.json'))return r.fulfill({contentType:'application/json',body:catalog});
    if(p.endsWith('takeover-branding-manifest-v1.json'))return r.fulfill({contentType:'application/json',body:'{}'});
    if(p.endsWith('upper-right.png')){calls++;return r.fulfill({contentType:'image/png',body:mode==='bad-hash'&&calls===1?Buffer.from('bad'):art})}
    return r.fulfill({contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html',body:''});
   });
   await page.goto('http://localhost/upper-screen-integrated-review.html?side=top-right');
   if(mode==='stale-scene'){
    await page.waitForFunction(()=>window.__hung);
    await page.evaluate(()=>window.__sports());
    await page.waitForFunction(()=>!document.querySelector('#board').hidden);
    await page.waitForTimeout(800);
    assert.equal(await page.locator('#art').evaluate(e=>e.hidden),true);
    assert.equal(calls,0);
   }else{
    await page.waitForFunction(()=>{const e=document.querySelector('#art');return !e.hidden&&e.naturalWidth===1672&&e.naturalHeight===941},null,{timeout:5000});
    assert.equal(await page.locator('#wait').evaluate(e=>e.hidden),true);
    assert.equal(calls,mode==='bad-hash'?2:1);
   }
   assert.deepEqual(errors,[]);
   console.log('PASS',mode);await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
