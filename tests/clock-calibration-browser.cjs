const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');const {chromium}=require('playwright');
const firebase=`export const db={},auth={currentUser:{uid:'mock',isAnonymous:false}};
export const ref=(d,p)=>p;export const onAuthStateChanged=(a,fn)=>{setTimeout(()=>fn(auth.currentUser),0);return ()=>{}};
const state={'screens/left':{type:'team',game:'nba-42',liveSync:10},'screens/right':{type:'team',game:'nba-42',liveSync:10},'screens/analytics':{type:'analytics',league:'NBA',eventId:'42',liveSync:10,masterLiveSync:10,boardSyncOffsets:{'top-right':5}}};
export const onValue=(p,fn)=>{setTimeout(()=>fn({val:()=>p==='.info/serverTimeOffset'?0:state[p]||null}),0);return ()=>{}};
window.testWrites=[];export async function update(p,v){window.testWrites.push({p,v})}export async function set(p,v){window.testWrites.push({p,v})}export async function signInWithEmailAndPassword(){}export async function signOut(){}`;
(async()=>{
 const cfg=process.env.SP_CHROMIUM==='1'?{executablePath:await require('@sparticuz/chromium').executablePath(),args:require('@sparticuz/chromium').args}:{};
 const b=await chromium.launch({headless:true,...cfg}),p=await b.newPage({viewport:{width:390,height:844}}),errors=[];p.on('pageerror',e=>errors.push(e.message));let count=0;
 await p.route('**/*',async r=>{const u=new URL(r.request().url());
 if(u.hostname==='site.api.espn.com'){count++;return r.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:JSON.stringify({header:{id:'42',competitions:[{status:{period:2,displayClock:count===1?'5:40':'5:32',type:{state:'in',name:'STATUS_IN_PROGRESS'}}}]}})});}
 if(u.origin!=='http://sync.test')return r.abort();if(u.pathname==='/controller')return r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><section id="masterLiveSync"></section><script type="module" src="/game-wall-v41-remote.js"></script>'});if(u.pathname==='/firebase.js')return r.fulfill({contentType:'application/javascript',body:firebase});
 const f=path.join(process.cwd(),u.pathname);return fs.existsSync(f)?r.fulfill({path:f,contentType:'application/javascript'}):r.fulfill({status:404})});
 await p.goto('http://sync.test/controller');
 await p.waitForSelector('[data-clock-start]');assert.equal(await p.locator('[data-sync-role]').count(),30);assert.equal(count,0);
 await p.locator('[data-clock-start]').click();await p.locator('[data-clock-reference]:enabled').waitFor({timeout:10000});
 await p.locator('[data-clock-reference]').click();assert.equal(await p.locator('[data-clock-value]').inputValue(),'5:32');
 await p.locator('[data-clock-value]').fill('5:33');await p.locator('[data-clock-capture]').click();
 assert.match(await p.locator('[data-clock-status]').innerText(),/No recent observed/);assert.equal(await p.locator('[data-clock-apply]').isVisible(),false);
 await p.locator('[data-clock-reference]').click();await p.waitForTimeout(1250);await p.locator('[data-clock-capture]').click();
 assert.match(await p.locator('[data-clock-status]').innerText(),/Estimated delay: [12]s/);
 await p.locator('[data-clock-apply]').click();await p.waitForFunction(()=>window.testWrites.length===1);
 const patch=await p.evaluate(()=>window.testWrites[0]);const v=patch.v;
 assert.equal(patch.p,'screens');assert.equal(v['left/liveSync'],v['analytics/liveSync']);assert.equal(v['right/liveSync'],v['analytics/liveSync']);assert.equal(v['analytics/topLeftLiveSync'],v['analytics/liveSync']);assert.equal(v['analytics/topRightLiveSync'],v['analytics/liveSync']+5);
 assert.equal(Object.keys(v).some(k=>/eventId|game|updatedAt|type/i.test(k)),false);assert.deepEqual(errors,[]);
 await p.screenshot({path:'/tmp/clock-calibration-controller.png',fullPage:true});await b.close();console.log('PASS actual 390px Live Sync module: sample, choose reference, reject missing clock, capture, master write, five board offsets preserved, no assignment writes');
})().catch(e=>{console.error(e);process.exit(1)});
