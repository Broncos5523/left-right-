import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import cloudAssets from '../cloudflare/upper-tv/assets.mjs';
const cloud='https://man-cave-upper-basketball.broncos5523.workers.dev';
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1920,height:1080}});
const base='http://127.0.0.1:8765',errors=[];
const paths={NFL:'football/nfl',NCAAF:'football/college-football',NBA:'basketball/nba',WNBA:'basketball/wnba',NCAAB:'basketball/mens-college-basketball',MLB:'baseball/mlb',NHL:'hockey/nhl'};
let revision=0;
const mockFirebase='export const db={},auth={},ref=(db,path)=>path;export const signInAnonymously=async()=>{};export const onAuthStateChanged=(auth,cb)=>{queueMicrotask(()=>cb({uid:"fixture-only"}));return()=>{}};export function onValue(path,cb){if(path!=="screens/analytics")throw Error("Unexpected DB path");window.__fixtureAssignment=v=>cb({val:()=>v});return()=>{delete window.__fixtureAssignment}};';
const shot=(id,teamId,playId,make=true)=>({id:playId,team:{id:teamId},participants:[{athlete:{id}}],shootingPlay:true,scoringPlay:make,pointsAttempted:2,scoreValue:make?2:0,text:'two-point jump shot',coordinate:{x:25,y:4}});
await context.route('**/*',async route=>{
 const u=new URL(route.request().url());
 const cloudSummary=u.origin===cloud&&/^\/upper-tv\/summary\/(nba|cbb|wnba)\/\d+$/.test(u.pathname);
 if(u.origin===cloud&&!cloudSummary){const name=u.pathname.slice('/upper-tv/'.length);if(Object.hasOwn(cloudAssets,name))return route.fulfill({contentType:name.endsWith('.html')?'text/html':'text/javascript',body:cloudAssets[name]});return route.fulfill({status:404});}
 if(u.origin===base){if(u.pathname.endsWith('/firebase.js'))return route.fulfill({contentType:'application/javascript',body:mockFirebase});return route.continue();}
 if(u.hostname==='site.api.espn.com'||cloudSummary){
  const id=cloudSummary?u.pathname.split('/').at(-1):u.searchParams.get('event'),path=cloudSummary?'basketball/'+u.pathname.split('/').at(-2):u.pathname.split('/sports/')[1]?.split('/summary')[0],basket=path?.startsWith('basketball'),football=path?.startsWith('football'),hockey=path==='hockey/nhl',r=revision;
  if(id==='999991')return route.fulfill({status:503,headers:{'access-control-allow-origin':'*'}});
  const clubs=[{id:'1',displayName:'Fixture Away',abbreviation:hockey?'BOS':'AWY'},{id:'2',displayName:'Fixture Home',abbreviation:hockey?'MTL':'HME'}];
  const blocks=clubs.map((t,i)=>({team:t,statistics:[{keys:['fieldGoalsMade','threePointFieldGoalsMade','points'],labels:['FG','3PT','PTS'],athletes:Array.from({length:6},(_,j)=>({athlete:{id:String(i*10+j+1),displayName:'Player '+(i*10+j+1),jersey:String(j+1)},active:i===0&&r===3?j<4:i===0&&r===1?j>0:j<5,stats:['2-5','1-3','7']}))}]}));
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
 await p.goto(base+'/top-right-surface-router-review-v2.html');await p.waitForFunction(()=>typeof window.__fixtureAssignment==='function');
 let index=0;
 for(const [league,path] of Object.entries(paths)){
  const id=String(123450+index++);revision=0;await p.evaluate(v=>window.__fixtureAssignment(v),{type:'analytics',eventId:id,league});
  await p.waitForFunction(id=>document.querySelector('#view').src.includes('eventId='+id),id);
  const src=await p.locator('#view').getAttribute('src'),f=p.frameLocator('#view');
  if(path.startsWith('basketball')){
   assert.equal(new URL(src,base).origin,base);
   assert.ok(src.includes('virtual-playing-surface-review-v2.html'));
   await f.locator('.shotcard').nth(9).waitFor();
   assert.equal(await f.locator('.shotcard').count(),10);
   const card=f.locator('.shotcard').filter({has:f.locator('strong',{hasText:/^Player 1$/})});
   assert.ok((await card.locator('.statline').innerText()).includes('2–5'));
   assert.ok((await card.locator('.statline').innerText()).includes('1–3'));
   assert.ok((await card.locator('.statline').innerText()).includes('7'));
   assert.equal(await f.locator('#surface').isHidden(),true);
   if(['NBA','WNBA','NCAAB'].includes(league)){
    const stable=f.locator('.shotcard').filter({has:f.locator('strong',{hasText:/^Player 2$/})});await stable.evaluate(e=>{e.dataset.retainedTest='yes';e.querySelector('.portrait').dataset.retainedTest='yes'});
    revision=1;const incoming=f.locator('.shotcard').filter({has:f.locator('strong',{hasText:/^Player 6$/})});await incoming.waitFor({timeout:15000});
    assert.equal(await card.count(),0);assert.equal(await stable.getAttribute('data-retained-test'),'yes');assert.equal(await stable.locator('.portrait').getAttribute('data-retained-test'),'yes');assert.equal(await incoming.locator('.mini svg g.shot-dot[data-points="2"]').count(),2);
    revision=2;await card.waitFor({timeout:15000});assert.equal(await incoming.count(),0);assert.equal(await card.locator('.mini svg g.shot-dot[data-points="2"]').count(),2);
    const slot=await card.evaluate(el=>Array.from(el.parentElement.children).indexOf(el));revision=3;const poll=()=>p.waitForResponse(r=>r.url().startsWith(cloud+'/upper-tv/summary/')&&r.ok(),{timeout:15000});await poll();await poll();assert.equal(await f.locator('.shotcard').count(),10);assert.equal(await card.count(),1);assert.equal(await f.locator('.shotcard').filter({hasText:'LINEUP UNAVAILABLE'}).count(),0);revision=2;await poll();await card.waitFor({timeout:15000});assert.equal(await card.evaluate(el=>Array.from(el.parentElement.children).indexOf(el)),slot);
   }
  }else if(path.startsWith('football')){
   assert.ok(src.includes('upper-football-dark-turf-live-review.html'));
   await f.locator('.featured .resulttile').filter({hasText:'RUN'}).waitFor();
   assert.equal(await f.locator('.featured .resulttile b').innerText(),'+5 YDS');
   assert.equal(await f.locator('#driveCall').isHidden(),true);
   assert.equal(await f.locator('#surface pattern#turf-grain').count(),1);
   assert.equal(await f.locator('#natural-turf-layer').getAttribute('opacity'),'0.25');
   assert.equal(await f.locator('body').evaluate(b=>getComputedStyle(b).backgroundColor),'rgb(0, 0, 0)');
   assert.equal(await f.locator('#detail .down').innerText(),'2nd & 8');
   assert.equal(await f.locator('.footer .latest small').innerText(),'PLAY BY PLAY');
   assert.equal(await f.locator('#footballPersonnel').isHidden(),true);
   assert.ok((await f.locator('#detail').innerText()).includes('2nd & 8'));
   assert.ok((await f.locator('#featured').textContent()).includes('Player 1'));
   assert.ok((await f.locator('#surface').textContent()).includes('FIRST DOWN'));
  }else if(league==='MLB'){
   assert.ok(src.includes('virtual-playing-surface-review-v1.html'));await f.locator('#latest').filter({hasText:'Fixture play'}).waitFor();
  }else{
   assert.ok(src.includes('nhl-five-panel-review-v2.html'));assert.ok(src.includes('mode=shots'));await f.locator('#status').filter({hasText:'LIVE'}).waitFor({timeout:20000});assert.equal(await f.locator('.board.shotonly .panel:visible').count(),1);
   const rink=f.locator('#shoot > rect[width="564"]').first();await rink.waitFor();assert.equal(await rink.getAttribute('height'),String(564*85/200));
  }
  console.log('PASS '+league);
 }
 await p.evaluate(()=>window.__fixtureAssignment({type:'other',eventId:'123999',league:'NFL'}));await p.locator('#waiting').waitFor();assert.equal(await p.locator('#view').isHidden(),true);
 for(const league of ['NBA','WNBA','CBB']){const failed=await context.newPage();failed.on('pageerror',e=>errors.push(e.message));await failed.goto(base+'/virtual-playing-surface-review-v2.html?screen=tv&league='+league+'&eventId=999991');await failed.locator('#status').filter({hasText:'FEED UNAVAILABLE'}).waitFor();assert.equal(await failed.locator('.shotcard').count(),10);assert.equal(await failed.locator('#surface').isHidden(),true);assert.equal(await failed.locator('.shotcard .mini svg rect[fill="#000000"]').count(),10);assert.equal(await failed.locator('.shotcard .mini svg g.shot-dot[data-points="2"]').count(),0);await failed.close()}
 console.log('PASS all three basketball layouts retain ten empty panels during feed failure');
 for(const league of ['NFL','CFB']){const failed=await context.newPage();failed.on('pageerror',e=>errors.push(e.message));await failed.goto(base+'/upper-football-dark-turf-live-review.html?screen=tv&league='+league+'&eventId=999991');await failed.locator('#status').filter({hasText:'FEED UNAVAILABLE'}).waitFor();assert.equal(await failed.locator('#natural-turf-layer').getAttribute('opacity'),'0.25');assert.equal(await failed.locator('body').evaluate(b=>getComputedStyle(b).backgroundColor),'rgb(0, 0, 0)');await failed.close()}
 console.log('PASS both football leagues retain locked dark turf during feed failure');
 const nh=await context.newPage();nh.on('pageerror',e=>errors.push(e.message));await nh.goto(base+'/nhl-five-panel-review-v2.html?event=123999&tv=1');await nh.locator('.board.fivepanel').waitFor();assert.equal(await nh.locator('.panel:visible').count(),5);assert.equal(await nh.locator('#shoot').isHidden(),true);
 for(const league of ['NBA','WNBA','CBB']){const b=await context.newPage();b.on('pageerror',e=>errors.push(e.message));await b.goto(base+'/virtual-playing-surface-review-v2.html?demo=basketball&league='+league+'&screen=tv');await b.locator('.shotcard').nth(9).waitFor();assert.equal(await b.locator('.shotcard').count(),10);assert.match(await b.locator('#status').textContent(),/DEMO \/ NOT LIVE/);await b.close();}
 for(const mode of ['shots','panels']){const h=await context.newPage();h.on('pageerror',e=>errors.push(e.message));await h.goto(base+'/nhl-five-panel-review-v2.html?demo=1&mode='+mode+'&tv=1');await h.locator('#status').filter({hasText:'DEMO / NOT LIVE'}).waitFor();assert.equal(await h.locator('.panel:visible').count(),mode==='shots'?1:5);if(mode==='shots')assert.equal(await h.locator('#shoot rect[width="564"]').first().getAttribute('height'),String(564*85/200));await h.close();}
 const demo=await context.newPage();demo.on('pageerror',e=>errors.push(e.message));await demo.goto(base+'/virtual-playing-surface-review-v2.html?demo=football&picker=1');
 for(const [play,title] of Object.entries({pass:'PASS',run:'RUN',touchdown:'TOUCHDOWN',interception:'INTERCEPTION',sack:'SACK',fumble:'FUMBLE',fieldgoal:'FIELD GOAL GOOD',missedfg:'FIELD GOAL MISSED'})){await demo.locator('.demo-picker button[data-play="'+play+'"]').click();if(['sack','interception','fumble'].includes(play)){assert.equal(await demo.locator('#featured').isHidden(),true);assert.equal(await demo.locator('.featured .resulttile').count(),0);assert.match(await demo.locator('#latest').textContent(),{sack:/sacked/i,interception:/intercepted/i,fumble:/fumbles/i}[play]);}else{assert.equal(await demo.locator('.featured .resulttile strong').textContent(),title);assert.equal(await demo.locator('#featured').isVisible(),true);}assert.equal(await demo.locator('.demo-picker button[data-play="'+play+'"]').getAttribute('aria-pressed'),'true');}
 console.log('PASS all eight football demo selections without navigation');
 const review=await context.newPage();review.on('pageerror',e=>errors.push(e.message));await review.goto(base+'/upper-board-consolidated-review.html');for(const [league,selector] of [['NFL','.featured .resulttile'],['CFB','.featured .resulttile'],['NBA','.shotcard'],['WNBA','.shotcard'],['CBB','.shotcard'],['NHL','#shoot']]){await review.locator('button[data-league="'+league+'"]').click();await review.frameLocator('#view').locator(selector).first().waitFor();if(league==='CFB'){const f=review.frameLocator('#view');assert.match(await f.locator('#status').textContent(),/^CFB · DEMO/);assert.equal(await f.locator('#home').textContent(),'ARIZ');assert.equal(await f.locator('#away').textContent(),'ASU');assert.match(await f.locator('#latest').textContent(),/Arizona QB/);}}await review.locator('#panels').click();await review.frameLocator('#view').locator('.board.fivepanel').waitFor();await review.locator('button[data-league="MLB"]').click();await review.locator('#placeholder').waitFor();await review.locator('#event').fill('123999');await review.locator('#load').click();await review.frameLocator('#view').locator('#latest').filter({hasText:'Fixture play'}).waitFor();await review.close();console.log('PASS consolidated seven-league review dashboard');
 for(const league of ['NFL','CFB']){const shade=await context.newPage();shade.on('pageerror',e=>errors.push(e.message));await shade.goto(base+'/virtual-playing-surface-review-v2.html?demo=football&league='+league+'&shade=team');await shade.locator('#natural-turf-overlay').waitFor();assert.equal(await shade.locator('#natural-turf-light stop').count(),3);assert.equal(await shade.locator('#team-field-overlay').count(),0);assert.equal(await shade.locator('#paintedMidfieldLogo').count(),1);assert.equal(await shade.locator('#surface line[stroke="#36caff"]').count(),1);assert.equal(await shade.locator('#surface line[stroke="#ffcf38"]').count(),1);assert.match(await shade.locator('#status').textContent(),new RegExp('^'+league+' · DEMO'));await shade.goto(base+'/virtual-playing-surface-review-v2.html?demo=football&league='+league);await shade.locator('#paintedMidfieldLogo').waitFor();assert.equal(await shade.locator('#natural-turf-overlay').count(),0);await shade.close();}console.log('PASS natural dark turf preview on NFL and CFB; original V6 unchanged by default');
 assert.deepEqual(errors,[]);console.log('PASS all seven routing, basketball substitutions, football drive banners, NHL aspect ratio and five panels, MLB original receiver.');
}finally{await browser.close()}
