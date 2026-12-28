const {chromium}=require('playwright');const sp=null;const fs=require('node:fs'),assert=require('node:assert/strict');
const fixtures=Object.fromEntries(['nfl-final','nfl-pre','nba-final','nba-pre'].map(n=>{let d=JSON.parse(fs.readFileSync('fixtures/'+n+'.json'));return [d.header.id,d]}));
const nflId='401873142',nbaId='401909098';const nflLive=structuredClone(fixtures[nflId]);nflLive.header.competitions[0].status.type={name:'STATUS_IN_PROGRESS',state:'in',completed:false};const nbaLive=structuredClone(fixtures[nbaId]);nbaLive.header.competitions[0].status.type={name:'STATUS_IN_PROGRESS',state:'in',completed:false};
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox']});
async function run({page,path,assignment,payload,expected,fallback=false,phaseChange}){let errors=[];page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(a=>{window.fixtureAssignment=a;window.fakeCallbacks={};window.fakeEmit=(key,value)=>{window.fixtureAssignment[key]=value;for(const f of window.fakeCallbacks[key]||[])f({val:()=>value})};},assignment);let current=payload,remoteRequests=0;
 await page.route('**/*',async route=>{let u=new URL(route.request().url()),name=u.pathname.split('/').at(-1);
 if(u.hostname==='site.api.espn.com'){remoteRequests++;if(fallback)return route.fulfill({status:503,body:'offline'});return route.fulfill({json:current});}
 if(u.hostname!=='127.0.0.1')return route.abort();
 if(name==='firebase.js'){return route.fulfill({contentType:'application/javascript',body:`export const db={},auth={currentUser:{uid:'mock'}},ref=(db,key)=>key,onValue=(key,next,err)=>{(window.fakeCallbacks[key]??=[]).push(next);queueMicrotask(()=>next({val:()=>window.fixtureAssignment[key]??null}));return()=>{window.fakeCallbacks[key]=window.fakeCallbacks[key].filter(f=>f!==next)}};export const signInAnonymously=async()=>({user:{uid:'mock'}}),onAuthStateChanged=(auth,next)=>{queueMicrotask(()=>next({uid:'mock'}));return()=>{}};`})}
 if(name==='broncos-legends-shared.js')return route.fulfill({contentType:'application/javascript',body:'export const legendsPlayerURL=()=>"/legacy.html";'});
 if(name==='nfl-nba-phase-router.mjs'||name==='upper-board-route-review.mjs')return route.continue();
 if(name.endsWith('.js'))return route.fulfill({contentType:'application/javascript',body:''});
 if(name.endsWith('.json'))return route.fulfill({json:{}});
 if(route.request().resourceType()==='document'&&route.request().isNavigationRequest()&&route.request().frame().parentFrame())return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Mocked child renderer</title><body>Isolated child target</body>'});
 return route.continue()});
 await page.goto('http://127.0.0.1:8903/'+path);await page.waitForFunction(v=>(document.querySelector('#board')?.getAttribute('src')||'').includes(v),expected);const got=await page.locator('#board').getAttribute('src');
 assert.ok(got.includes(expected),got);assert.equal(errors.length,0,errors.join(';'));
 if(phaseChange){current=phaseChange.payload;await page.waitForFunction(v=>(document.querySelector('#board')?.getAttribute('src')||'').includes(v),phaseChange.expected,{timeout:25000});}
 return {got,remoteRequests,errors}
}
const A=(league,id)=>({type:'analytics',league,eventId:id});
const T=(sport,id,team)=>({type:'team',game:sport+'-'+id,team,eventId:id});
const upper=a=>({'screens/analytics':a,'screens/left':null,'screens/right':null});
const cases=[
 {path:'analytics-tv-nfl-nba-integration-review.html?boardRelease=nfl-nba-v1',assignment:{'screens/analytics':A('NFL',nflId)},payload:nflLive,expected:'analytics-32-inch-football-v5-live.html',phaseChange:{payload:fixtures[nflId],expected:'nfl-phase-review.html'}},
 {path:'analytics-tv-nfl-nba-integration-review.html?boardRelease=nfl-nba-v1',assignment:{'screens/analytics':A('NFL',nflId)},payload:nflLive,expected:'analytics-32-inch-football-v5-live.html',fallback:true},
 {path:'analytics-tv-nfl-nba-integration-review.html',assignment:{'screens/analytics':A('NFL',nflId)},payload:fixtures[nflId],expected:'analytics-32-inch-football-v5-live.html'},
 {path:'analytics-tv-nfl-nba-integration-review.html?boardRelease=nfl-nba-v1',assignment:{'screens/analytics':A('WNBA','401918018')},payload:fixtures[nbaId],expected:'analytics-32-inch-wnba-v1.html'},
 {path:'left-nfl-nba-integration-review.html?boardRelease=nfl-nba-v1',assignment:{'screens/left':T('nfl',nflId,'Denver Broncos')},payload:fixtures[nflId],expected:'teamSide=home'},
 {path:'right-nfl-nba-integration-review.html?boardRelease=nfl-nba-v1',assignment:{'screens/right':T('nba',nbaId,'Miami Heat')},payload:fixtures[nbaId],expected:'teamSide=away'},
 {path:'left-nfl-nba-integration-review.html?boardRelease=nfl-nba-v1',assignment:{'screens/left':T('nba',nbaId,'Miami Heat')},payload:nbaLive,expected:'wingArt=arena-v1'},
 {path:'right-nfl-nba-integration-review.html?boardRelease=nfl-nba-v1',assignment:{'screens/right':T('nfl',nflId,'Denver Broncos')},payload:nflLive,expected:'wingArt=stadium-v1'},
 {path:'upper-screen-nfl-nba-integration-review.html?boardRelease=nfl-nba-v1&side=top-left',assignment:upper(A('NFL',nflId)),payload:fixtures[nflId],expected:'stadium-nfl-nba-phase-review.html'},
 {path:'upper-screen-nfl-nba-integration-review.html?boardRelease=nfl-nba-v1&side=top-right',assignment:upper(A('NFL',nflId)),payload:nflLive,expected:'nfl-field-art-review.html'},
 {path:'upper-screen-nfl-nba-integration-review.html?boardRelease=nfl-nba-v1&side=top-right',assignment:upper(A('NBA',nbaId)),payload:nbaLive,expected:'nba-review/court-preview.html'},
 {path:'upper-screen-nfl-nba-integration-review.html?boardRelease=nfl-nba-v1&side=top-right',assignment:upper(A('NCAAB','401909748')),payload:fixtures[nbaId],expected:'top-right-surface-router-review-v2.html'},
 {path:'left.html',assignment:{'screens/left':T('nfl',nflId,'Denver Broncos')},payload:nflLive,expected:'wingArt=stadium-v1'},
 {path:'right.html',assignment:{'screens/right':T('nba',nbaId,'Miami Heat')},payload:fixtures[nbaId],expected:'teamSide=away'},
 {path:'left.html?boardRelease=legacy',assignment:{'screens/left':T('nfl',nflId,'Denver Broncos')},payload:fixtures[nflId],expected:'team-board.html'},
 {path:'analytics-tv.html',assignment:{'screens/analytics':A('NBA',nbaId)},payload:fixtures[nbaId],expected:'nba-review/analytics-phase-six-tile-preview.html'},
 {path:'analytics-tv.html?boardRelease=legacy',assignment:{'screens/analytics':A('NBA',nbaId)},payload:fixtures[nbaId],expected:'analytics-32-inch-nba-v3-locked.html'},
 {path:'upper-screen-integrated-review.html?side=top-left',assignment:upper(A('NFL',nflId)),payload:fixtures[nflId],expected:'stadium-nfl-nba-phase-review.html'},
 {path:'upper-screen-integrated-review.html?side=top-right',assignment:upper(A('NBA',nbaId)),payload:nbaLive,expected:'nba-review/court-preview.html'},
 {path:'upper-screen-integrated-review.html?side=top-right&boardRelease=legacy',assignment:upper(A('NBA',nbaId)),payload:nbaLive,expected:'top-right-surface-router-review-v2.html'}
];
const ctx=await b.newContext({viewport:{width:1280,height:720}});const anchor=await ctx.newPage();for(let i=0;i<cases.length;i++){const page=await ctx.newPage();const r=await run({page,...cases[i]});console.log(i+1,cases[i].expected,r.got,r.remoteRequests);await page.close();}
await b.close();console.log('20 mocked parent entrypoint scenarios passed (including existing TV URLs and legacy rollback). No Firebase or device writes. Live V5 direct route survives; transitions and disabled flag preserved.');})().catch(e=>{console.error(e);process.exit(1)})
