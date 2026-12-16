import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import cloudAssets from '../cloudflare/upper-tv/assets.mjs';
const cloud='https://man-cave-upper-basketball.broncos5523.workers.dev';
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1920,height:1080}});
const base='http://127.0.0.1:8765',errors=[];
const analyticsRoutes={NFL:'analytics-32-inch-football-v5-live.html',NCAAF:'analytics-32-inch-football-v5-live.html',NBA:'analytics-32-inch-nba-v3-locked.html',WNBA:'analytics-32-inch-wnba-v1.html',NCAAB:'analytics-32-inch-ncaab-v4-full-lineup-preview.html',MLB:'analytics-32-inch-mlb-v1.html',NHL:'nhl-five-panel-review-v2.html'};
const paths={NFL:'football/nfl',NCAAF:'football/college-football',NBA:'basketball/nba',WNBA:'basketball/wnba',NCAAB:'basketball/mens-college-basketball',MLB:'baseball/mlb',NHL:'hockey/nhl'};
let revision=0;
const mockFirebase='export const db={},auth={},ref=(db,path)=>path;export const signInAnonymously=async()=>{};export const onAuthStateChanged=(auth,cb)=>{queueMicrotask(()=>cb({uid:"fixture-only"}));return()=>{}};export function onValue(path,cb){if(path!=="screens/analytics")throw Error("Unexpected DB path");window.__fixtureAssignment=v=>cb({val:()=>v});return()=>{delete window.__fixtureAssignment}};';
const shot=(id,teamId,playId,make=true)=>({id:playId,team:{id:teamId},participants:[{athlete:{id}}],shootingPlay:true,scoringPlay:make,pointsAttempted:2,scoreValue:make?2:0,text:'two-point jump shot',coordinate:{x:25,y:4}});
await context.route('**/*',async route=>{
 const u=new URL(route.request().url());
 const cloudSummary=u.origin===cloud&&/^\/upper-tv\/summary\/(nba|cbb|wnba)\/\d+$/.test(u.pathname);
 if(u.origin===cloud&&!cloudSummary){const name=u.pathname.slice('/upper-tv/'.length);if(Object.hasOwn(cloudAssets,name))return route.fulfill({contentType:name.endsWith('.html')?'text/html':'text/javascript',body:cloudAssets[name]});return route.fulfill({status:404});}
 if(u.origin===base){if(u.pathname.endsWith('/firebase.js'))return route.fulfill({contentType:'application/javascript',body:mockFirebase});if(Object.values(analyticsRoutes).filter(n=>n!=='nhl-five-panel-review-v2.html').some(n=>u.pathname.endsWith('/'+n)))return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Existing analytics route fixture</title><p id="existing">Existing analytics route fixture</p>'});return route.continue();}
 if(u.hostname==='site.api.espn.com'||cloudSummary){
  const id=cloudSummary?u.pathname.split('/').at(-1):u.searchParams.get('event'),path=cloudSummary?'basketball/'+u.pathname.split('/').at(-2):u.pathname.split('/sports/')[1]?.split('/summary')[0],basket=path?.startsWith('basketball'),football=path?.startsWith('football'),hockey=path==='hockey/nhl',r=revision;
  const clubs=[{id:'1',displayName:'Fixture Away',abbreviation:hockey?'BOS':'AWY'},{id:'2',displayName:'Fixture Home',abbreviation:hockey?'MTL':'HME'}];
  const blocks=clubs.map((t,i)=>({team:t,statistics:[{keys:['fieldGoalsMade','threePointFieldGoalsMade','points'],labels:['FG','3PT','PTS'],athletes:Array.from({length:6},(_,j)=>({athlete:{id:String(i*10+j+1),displayName:'Player '+(i*10+j+1),jersey:String(j+1)},active:i===0&&r===1?j>0:j<5,stats:['2-5','1-3','7']}))}]}));
  const plays=basket?[shot('1','1','a'),shot('6','1','b',false),...(r===1?[shot('6','1','c')]:r===2?[shot('1','1','d',false)]:[])]:football?[{id:'run',type:{text:'Rush'},text:'Player 1 rushes for 5 yards',statYardage:5,participants:[{athlete:{id:'1'},type:{text:'Rusher'}}]}]:hockey?[{id:'1',team:{id:'1'},type:{text:'Shot On Goal'},coordinate:{x:-75,y:12},period:{number:1},clock:{displayValue:'10:00'}}]:[{id:'last',text:'Fixture play'}];
  const situation=football?{possession:'1',possessionText:'AWY 20',distance:8,downDistanceText:'2nd & 8'}:{};
  const f={header:{id,competitions:[{competitors:clubs.map((team,i)=>({homeAway:i?'home':'away',score:'1',team})),status:{type:{state:'in',shortDetail:'LIVE FIXTURE'},displayClock:'10:00'},situation}]},gameInfo:{venue:{fullName:'Fixture Arena'}},plays,boxscore:{players:blocks},drives:{current:{team:{id:'1'},plays:[{start:{yardLineText:'AWY 15'},end:{yardLineText:'AWY 20'}}]}}};
  if(cloudSummary&&u.searchParams.has('callback'))return route.fulfill({contentType:'application/javascript',body:u.searchParams.get('callback')+'('+JSON.stringify(f)+');'});
  return route.fulfill({json:f,headers:{'access-control-allow-origin':'*'}});
 }
 return route.fulfill({status:503,headers:{'access-control-allow-origin':'*'}});
});
try{
 const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
 const left=await context.newPage(),analytics=await context.newPage();for(const v of [left,analytics])v.on('pageerror',e=>errors.push(e.message));
 await Promise.all([p.goto(base+'/top-right-surface-router-review-v2.html'),left.goto(base+'/stadium-seven-league-no-crop-review.html'),analytics.goto(base+'/analytics-tv-upper-board-review.html')]);for(const v of [p,left,analytics])await v.waitForFunction(()=>typeof window.__fixtureAssignment==='function');
 let index=0;
 for(const [league,path] of Object.entries(paths)){
  const id=String(123450+index++);revision=0;await Promise.all([p,left,analytics].map(v=>v.evaluate(v=>window.__fixtureAssignment(v),{type:'analytics',eventId:id,league})));
  await left.waitForFunction(()=>document.querySelector('#stadium .venue h2')?.textContent==='FIXTURE ARENA');await left.locator('#stadiumFrame').waitFor();
  await analytics.waitForFunction(({id,path})=>{const u=new URL(document.querySelector('#view').src);return u.pathname.endsWith('/'+path)&&u.searchParams.get('event')===id},{id,path:analyticsRoutes[league]});
  if(league==='NHL'){const af=analytics.frameLocator('#view');await af.locator('.board.fivepanel').waitFor();assert.equal(await af.locator('.panel:visible').count(),5);}else await analytics.frameLocator('#view').locator('#existing').waitFor();
  await p.waitForFunction(id=>document.querySelector('#view').src.includes('eventId='+id),id);
  const src=await p.locator('#view').getAttribute('src'),f=p.frameLocator('#view');
  if(path.startsWith('basketball')){
   assert.equal(new URL(src,base).origin,base);
   await f.locator('.shotcard').nth(9).waitFor();
   assert.equal(await f.locator('.shotcard').count(),10);
   const card=f.locator('.shotcard').filter({has:f.locator('strong',{hasText:/^Player 1$/})});
   assert.ok((await card.locator('.statline').innerText()).includes('2–5'));
   assert.ok((await card.locator('.statline').innerText()).includes('1–3'));
   assert.ok((await card.locator('.statline').innerText()).includes('7'));
   assert.equal(await f.locator('#surface').isHidden(),true);
   if(league==='NBA'){
    revision=1;const incoming=f.locator('.shotcard').filter({has:f.locator('strong',{hasText:/^Player 6$/})});await incoming.waitFor({timeout:15000});
    assert.equal(await card.count(),0);assert.equal(await incoming.locator('.mini svg g.shot-dot[data-points="2"]').count(),2);
    revision=2;await card.waitFor({timeout:15000});assert.equal(await incoming.count(),0);assert.equal(await card.locator('.mini svg g.shot-dot[data-points="2"]').count(),2);
   }
  }else if(path.startsWith('football')){
   await f.locator('.featured .resulttile').filter({hasText:'RUN'}).waitFor();
   assert.equal(await f.locator('.featured .resulttile b').innerText(),'+5 YDS');
   assert.equal(await f.locator('#driveCall').isHidden(),true);
   assert.equal(await f.locator('#surface pattern#turf-grain').count(),1);
   assert.equal(await f.locator('#detail .down').innerText(),'2nd & 8');
   assert.equal(await f.locator('.footer .latest small').innerText(),'PLAY BY PLAY');
   assert.equal(await f.locator('#footballPersonnel').isHidden(),true);
   assert.ok((await f.locator('#detail').innerText()).includes('2nd & 8'));
   assert.ok((await f.locator('#featured').textContent()).includes('Player 1'));
   assert.ok((await f.locator('#surface').textContent()).includes('FIRST DOWN'));
  }else if(league==='MLB'){
   assert.ok(src.includes('virtual-playing-surface-review-v1.html'));await f.locator('#latest').filter({hasText:'Fixture play'}).waitFor();
  }else{
   assert.ok(src.includes('mode=shots'));await f.locator('#status').filter({hasText:'LIVE'}).waitFor({timeout:20000});assert.equal(await f.locator('.board.shotonly .panel:visible').count(),1);
   const rink=f.locator('#shoot > rect[width="564"]').first();await rink.waitFor();assert.equal(await rink.getAttribute('height'),String(564*85/200));
  }
  console.log('PASS '+league);
 }
 await Promise.all([p,left,analytics].map(v=>v.evaluate(()=>window.__fixtureAssignment({type:'other',eventId:'123999',league:'NFL'}))));for(const v of [p,analytics]){await v.locator('#waiting').waitFor();assert.equal(await v.locator('#view').isHidden(),true);}await left.locator('#wait').waitFor();assert.equal(await left.locator('#stadiumFrame').isHidden(),true);
 const nh=await context.newPage();nh.on('pageerror',e=>errors.push(e.message));await nh.goto(base+'/nhl-five-panel-review-v2.html?event=123999&tv=1');await nh.locator('.board.fivepanel').waitFor();assert.equal(await nh.locator('.panel:visible').count(),5);assert.equal(await nh.locator('#shoot').isHidden(),true);
 assert.deepEqual(errors,[]);console.log('PASS shared three-screen assignments across all seven leagues, original analytics route selection (six route stubs), real NHL five-panel review, and top-right behavior.');
}finally{await browser.close()}
