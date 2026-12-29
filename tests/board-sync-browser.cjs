const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');const {chromium}=require('playwright');
const base='http://sync.test/';
const testFirebase=`export const db={},auth={currentUser:{uid:'mock',isAnonymous:false,email:'mock@example.test'}};
export const ref=(d,p)=>p;export const onAuthStateChanged=(a,fn)=>{setTimeout(()=>fn(auth.currentUser),0);return ()=>{}};
const state={'screens/left':{type:'team',game:'nba-401909098',liveSync:10},'screens/right':{type:'team',game:'nba-401909098',liveSync:10},'screens/analytics':{type:'analytics',league:'NBA',eventId:'401909098',liveSync:10}};
export const onValue=(p,fn)=>{setTimeout(()=>fn({val:()=>p==='.info/serverTimeOffset'?0:state[p]||null}),0);return ()=>{}};
window.testWrites=[];export async function update(p,v){window.testWrites.push({p,v});}export async function set(p,v){window.testWrites.push({p,v});}export async function signInWithEmailAndPassword(){}export async function signOut(){}`;
const fixture=JSON.parse(fs.readFileSync('fixtures/nba-final.json'));
function snap(period,score){let f=JSON.parse(JSON.stringify(fixture)),c=f.header.competitions[0];c.status={period,displayClock:'5:22',type:{state:'in',name:'STATUS_IN_PROGRESS'}};f.plays=f.plays.filter(p=>p.period.number<=period);for(const t of c.competitors)t.score=String(t.homeAway==='home'?score:score-5);return f}
async function launch(){const cfg=process.env.SP_CHROMIUM==='1'?{executablePath:await require('@sparticuz/chromium').executablePath(),args:require('@sparticuz/chromium').args}:{};return chromium.launch({headless:true,...cfg})}
(async()=>{
 let b=await launch(),page=await b.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!=='http://sync.test')return r.abort();if(u.pathname==='/controller')return r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><section id="masterLiveSync"></section><script type="module" src="/game-wall-v41-remote.js"></script>'});if(u.pathname==='/firebase.js')return r.fulfill({contentType:'application/javascript',body:testFirebase});const f=path.join(process.cwd(),u.pathname);return fs.existsSync(f)?r.fulfill({path:f,contentType:f.endsWith('.mjs')||f.endsWith('.js')?'application/javascript':'text/html'}):r.fulfill({status:404})});
 await page.goto(base+'controller');await page.waitForSelector('[data-sync-role=top-right]');
 assert.equal(await page.locator('[data-sync-role]').count(),30);
 await page.locator('[data-sync-role=top-right][data-sync-step="5"]').click();
 await page.waitForFunction(()=>window.testWrites.length===1);
 let patch=await page.evaluate(()=>window.testWrites[0]);assert.equal(patch.p,'screens');assert.equal(patch.v['analytics/topRightLiveSync'],15);assert.equal(patch.v['left/liveSync'],undefined);assert.equal(patch.v['analytics/liveSync'],undefined);
 await page.locator('[data-sync-role=left][data-sync-step="-1"]').click();await page.waitForFunction(()=>window.testWrites.length===2);patch=await page.evaluate(()=>window.testWrites[1]);assert.equal(patch.v['left/liveSync'],9);assert.equal(patch.v['right/liveSync'],undefined);assert.equal(patch.v['analytics/topRightLiveSync'],undefined);
 await page.locator('[data-sync-role=master][data-sync-step="5"]').click();await page.waitForFunction(()=>window.testWrites.length===3);patch=await page.evaluate(()=>window.testWrites[2]);assert.equal(patch.v['left/liveSync'],14);assert.equal(patch.v['right/liveSync'],15);assert.equal(patch.v['analytics/liveSync'],15);assert.equal(patch.v['analytics/topLeftLiveSync'],15);assert.equal(patch.v['analytics/topRightLiveSync'],20);assert.deepEqual(errors,[]);
 await page.screenshot({path:'/tmp/board-sync-controller.png',fullPage:true});await b.close();console.log('PASS 390px controller: six controls, real UI actions, isolated mock writes and preserved offsets');
 b=await launch();page=await b.newPage({viewport:{width:1280,height:720}});errors=[];page.on('pageerror',e=>errors.push(e.message));
 const frameHtml='<script>window.ManCaveSyncSeconds=3;window.packetSeq=1;window.current='+JSON.stringify(snap(1,33))+';window.releaseAt=Date.now();window.ManCaveSharedSports={snapshot:async()=>({seq:window.packetSeq,releaseAt:window.releaseAt,summary:window.current}),localAt:v=>v}</script><iframe id="board" src="/nba-review/court-preview.html?event='+fixture.header.id+'&tv=1" style="width:100vw;height:100vh;border:0"></iframe>';
 await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!=='http://sync.test'){if(u.pathname.includes('/i/'))return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWioAAAAASUVORK5CYII=','base64')});return r.abort()}if(u.pathname==='/tv')return r.fulfill({contentType:'text/html',body:frameHtml});const f=path.join(process.cwd(),u.pathname);return fs.existsSync(f)?r.fulfill({path:f,contentType:({'.html':'text/html','.mjs':'application/javascript','.js':'application/javascript','.jpg':'image/jpeg','.json':'application/json'})[path.extname(f)]||'application/octet-stream'}):r.fulfill({status:404})});
 await page.goto(base+'tv');const frame=page.frameLocator('#board');
 await frame.locator('#watermark').waitFor();assert.notEqual(await frame.locator('#homeScore').innerText(),'33');
 await frame.locator('#homeScore').filter({hasText:'33'}).waitFor({timeout:12000});assert.equal(await frame.locator('#homeScore').innerText(),'33');
 await page.evaluate(d=>{window.ManCaveSyncSeconds=8;window.current=d;window.packetSeq++;window.releaseAt=Date.now()},snap(2,50));
 await page.waitForTimeout(4500);assert.equal(await frame.locator('#homeScore').innerText(),'33');
 await page.evaluate(()=>window.ManCaveSyncSeconds=0);
 await frame.locator('#homeScore').filter({hasText:'50'}).waitFor({timeout:4000});assert.equal(await frame.locator('#homeScore').innerText(),'50');assert.deepEqual(errors,[]);
 await b.close();console.log('PASS actual NBA top-right page: held play and score, increased live delay, then caught up after lower setting');
})().catch(e=>{console.error(e);process.exit(1)});
