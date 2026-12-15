import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1600,height:900}});
const base='http://127.0.0.1:8765';
const mockFirebase=`
export const db={},auth={},ref=(db,path)=>path;
export const signInAnonymously=async()=>{};
export const onAuthStateChanged=(auth,cb)=>{queueMicrotask(()=>cb({uid:'fixture-only'}));return()=>{}};
export function onValue(path,cb){if(path!=='screens/analytics')throw Error('Unexpected database path '+path);window.__fixtureAssignment=v=>cb({val:()=>v});return()=>{delete window.__fixtureAssignment}};
`;
const expectedPaths={NHL:'hockey/nhl',NFL:'football/nfl',NCAAF:'football/college-football',NBA:'basketball/nba',WNBA:'basketball/wnba',NCAAB:'basketball/mens-college-basketball',MLB:'baseball/mlb'};
const requests=[];
await context.route('**/*',async route=>{
 const u=new URL(route.request().url());
 if(u.origin===base){
  if(u.pathname.endsWith('/firebase.js'))return route.fulfill({contentType:'application/javascript',body:mockFirebase});
  return route.continue();
 }
 if(u.hostname==='site.api.espn.com'){
  const id=u.searchParams.get('event'),path=u.pathname.split('/sports/')[1]?.split('/summary')[0];requests.push({id,path});
  const f={header:{id,season:{type:2},competitions:[{date:'2026-12-15T21:00:00Z',competitors:[{homeAway:'away',score:'1',team:{id:'1',displayName:'Fixture Away '+id,abbreviation:'AWY'}},{homeAway:'home',score:'2',team:{id:'2',displayName:'Fixture Home '+id,abbreviation:'HME'}}],status:{type:{state:'in',shortDetail:'LIVE FIXTURE'},displayClock:'10:00'},situation:{}}]},gameInfo:{venue:{fullName:'Fixture Arena '+id,address:{city:'Test City',state:'MA'}}},plays:[{id:'10',text:'Fixture play '+id}],boxscore:{players:[]}};
  return route.fulfill({json:f,headers:{'access-control-allow-origin':'*'}});
 }
 if(u.hostname==='man-cave-nhl-preview-relay.onrender.com')return route.fulfill({status:503,headers:{'access-control-allow-origin':'*'}});
 return route.abort();
});
try{
 const left=await context.newPage(),right=await context.newPage(),errors=[];
 for(const p of [left,right])p.on('pageerror',e=>errors.push(e.message));
 await Promise.all([left.goto(base+'/stadium-seven-league-review.html'),right.goto(base+'/top-right-surface-router-review.html')]);
 for(const p of [left,right])await p.waitForFunction(()=>typeof window.__fixtureAssignment==='function');
 let i=0;
 for(const [league,path] of Object.entries(expectedPaths)){
  const id=String(123450+i++),v={type:'analytics',eventId:id,league};
  await Promise.all([left,right].map(p=>p.evaluate(x=>window.__fixtureAssignment(x),v)));
  await left.waitForFunction(id=>document.querySelector('#stadium .venue h2')?.textContent==='FIXTURE ARENA '+id,id);
  await right.waitForFunction(id=>document.querySelector('#view').src.includes('eventId='+id),id);
  const src=await right.locator('#view').getAttribute('src');
  assert.equal(src.includes('nhl-virtual-arena-pbp-review-v1.html'),league==='NHL');
  assert.ok(src.includes('roomSync=1'));
  const frame=right.frameLocator('#view');
  if(league!=='NHL'){
   await frame.locator('#latest').filter({hasText:'Fixture play '+id}).waitFor();
   assert.equal(await frame.locator('#scorewash').isHidden(),true);
  }else{
   await frame.locator('#clock').filter({hasText:'LIVE FIXTURE'}).waitFor();
  }
  assert.ok(requests.some(r=>r.id===id&&r.path===path),'Expected ESPN path '+path);
  console.log('PASS '+league+' '+id+' '+path);
 }
 await Promise.all([left,right].map(p=>p.evaluate(()=>window.__fixtureAssignment({type:'other',eventId:'123999',league:'NFL'}))));
 await left.locator('#wait').waitFor({state:'visible'});
 await right.locator('#waiting').waitFor({state:'visible'});
 assert.equal(await right.locator('#view').isHidden(),true);
 assert.equal(await left.locator('#stadiumFrame').isHidden(),true);
 assert.deepEqual(errors,[]);
 console.log('PASS all seven assignments, alias mapping, fixture rendering and invalid assignment clearing; no production connections');
}finally{await browser.close()}
