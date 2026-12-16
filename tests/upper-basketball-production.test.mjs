import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {createRequire} from 'node:module';
import {basketballCourt,basketballAttempt,projectBasketballAttempt} from '../virtual-playing-surface-model-v2.mjs';
const event='401921737';
// Recorded ESPN event rows, independently cross-checked against Pac-12 PBP.
// Only numeric/categorical facts are retained. Rosters/updates below are fixtures.
const actual=[[event+'123021996','19:45',49,5],[event+'123022072','17:54',3,1],[event+'123022507','6:12',8,19]].map(([id,time,x,y])=>({
 id,clock:{displayValue:time},period:{number:2},text:'Xavion Staton made three-point jump shot',
 type:{id:'558',text:'Jump Shot'},team:{id:'204'},participants:[{athlete:{id:'5143304'}}],
 coordinate:{x,y},shootingPlay:true,scoringPlay:true,scoreValue:3,pointsAttempted:3
}));
test('ESPN Staton: three credits and three unchanged coordinate markers outside the NCAA arc',()=>{
 for(const p of actual){
  assert.equal(basketballAttempt(p).points,3);
  const result=projectBasketballAttempt(p,'CBB');
  assert.equal(result.reason,null);
  assert.ok(Math.abs(result.point.x-(160+(p.coordinate.x-25)*5.2))<1e-6);
  assert.ok(Math.abs(result.point.y-(169-p.coordinate.y*4.25))<1e-6);
 }
 assert.ok(basketballCourt('NBA').radius>basketballCourt('CBB').radius);
 assert.ok(basketballCourt('CBB').corner<basketballCourt('WNBA').corner);
 assert.equal(basketballCourt('NBA').corner,22);
});
test('only reported, class-consistent locations produce markers; miss classification uses attempt, not score',()=>{
 const p=actual[0];
 for(const [patch,reason] of [
  [{coordinate:{x:null,y:24}},'location-unavailable'],
  [{coordinate:{x:25,y:11}},'location-conflict'],
  [{scoreValue:2},'classification-conflict'],
  [{shootingPlay:false},'not-a-field-goal'],
  [{coordinate:{x:25,y:49}},'location-unavailable']
 ]){const r=projectBasketballAttempt({...p,...patch},'CBB');assert.equal(r.reason,reason);assert.equal(r.point,null);}
 for(const [league,coordinate] of [['NBA',{x:49,y:0}],['WNBA',{x:48,y:2}]]) {
  const missed={...p,coordinate,scoringPlay:false,scoreValue:0,pointsAttempted:3};
  assert.equal(projectBasketballAttempt(missed,league).points,3);
  assert.equal(projectBasketballAttempt(missed,league).reason,null);
 }
});
function fixture(step,league='CBB'){
 const teams=[{id:'204',displayName:'Oregon State',abbreviation:'OSU'},{id:'999',displayName:'Fixture opponent',abbreviation:'OPP'}];
 const stats=[step<1?0:step===1?1:3,step<1?0:step===1?1:3].join('-');
 return {header:{id:event,competitions:[{status:{type:{state:'in',shortDetail:'2nd · 6:12'}},competitors:teams.map((team,i)=>({homeAway:i?'home':'away',team,score:i?52:52+step}))}]},
  boxscore:{players:teams.map((team,i)=>({team,statistics:[{keys:['fg','3pt','pts'],athletes:Array.from({length:6},(_,slot)=>({
   active:i===0&&step===2?false:(slot<5&&!(step===3&&i===0&&slot===4)||step===3&&i===0&&slot===5),
   athlete:{id:i===0&&slot===0?'5143304':String(10000+i*10+slot),displayName:i===0&&slot===0?'Xavion Staton':'Fixture '+i+' '+slot,jersey:String(slot+1)},
   stats:i===0&&slot===0?[stats,stats,String(step===0?0:step===1?3:9)]:['0-0','0-0','0']
  }))}]}))},plays:step===0?[]:step===1?actual.slice(0,1):actual};
}
test('Chromium: locked ten-panel receiver; stats, shots and substitutions do not remount other portraits', {timeout:65000}, async()=>{
 const chromium=createRequire(import.meta.url)('playwright').chromium;
 const html=await readFile(new URL('../virtual-playing-surface-review-v2.html',import.meta.url));
 const model=await readFile(new URL('../virtual-playing-surface-model-v2.mjs',import.meta.url));
 let step=0,requests=0,blocked=[];
 const fixtureApi=new Map();
 fixtureApi.set('/', ['text/html',html]);
 fixtureApi.set('/virtual-playing-surface-model-v2.mjs',['text/javascript',model]);
 fixtureApi.set('/football-personnel.js',['text/javascript','']);
 fixtureApi.set('/upper-summary-feed.mjs',['text/javascript','export async function upperSummary(league,id,{signal}={}){const r=await fetch("/summary",{signal});if(!r.ok)throw Error("offline");return r.json()}']);
 const server=createServer((req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p==='/summary'){requests++; if(step===4)return res.writeHead(503).end(); return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(fixture(step)));}
  const f=fixtureApi.get(p);if(!f)return res.writeHead(404).end();res.writeHead(200,{'Content-Type':f[0]}).end(f[1]);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  const url='http://127.0.0.1:'+server.address().port;
  for(const league of ['CBB','NBA','WNBA']){
   step=0;
   const page=await browser.newPage({viewport:{width:1600,height:900}});
   const errs=[];page.on('pageerror',e=>errs.push(e.message));
   await page.route('**/*',async route=>{
    const u=route.request().url();
    if(u.startsWith(url+'/'))return route.continue();
    if(u.startsWith('https://a.espncdn.com/i/headshots/'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="#fff"/></svg>'});
    blocked.push(u);return route.abort();
   });
   await page.clock.install();
   await page.goto(url+'/?screen=tv&league='+league+'&eventId='+event);
   await page.waitForFunction(()=>document.querySelectorAll('.shotcard .portrait img').length===10);
   assert.equal(await page.locator('.shotrow').count(),2);
   await page.evaluate(()=>{
    window.originalCards=[...document.querySelectorAll('.shotcard')];window.originalImgs=[...document.querySelectorAll('.shotcard img')];
    window.originalBoxes=window.originalCards.map(x=>{const r=x.getBoundingClientRect();return [r.x,r.y,r.width,r.height]});
   });
   const colors=await page.evaluate(()=>['body','.frame','.stage','.surface','.shotcard','.shotgrid','.mini','.mast','.mast .team'].map(s=>getComputedStyle(document.querySelector(s)).backgroundColor));
   assert.ok(colors.every(c=>c==='rgb(0, 0, 0)'),JSON.stringify(colors));
   const same=async(n)=>assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.shotcard img')].filter((v,i)=>v===window.originalImgs[i]).length),n);
   step=1;await page.clock.runFor(5002);
   await page.waitForFunction(()=>document.querySelector('.shotcard .statline').textContent.includes('1–1'));
   await same(10);
   if(league==='CBB'){
    assert.equal(await page.locator('.shotcard').first().locator('.shot-dot[data-points="3"]').count(),1);
    assert.ok(await page.locator('.shotcard').first().evaluate(x=>x.classList.contains('fired')));
   }
   step=2;const before=requests;await page.clock.runFor(5002);await page.waitForTimeout(80);assert.ok(requests>before);
   await same(10);
   step=3;await page.clock.runFor(5002);
   await page.waitForFunction(()=>document.querySelectorAll('.shotcard')[4].textContent.includes('Fixture 0 5')&&document.querySelectorAll('.shotcard img').length===10);
   await same(9);
   assert.equal(await page.locator('.shotcard').nth(4).evaluate(x=>x.classList.contains('incoming')),true);
   const boxes=await page.evaluate(()=>[...document.querySelectorAll('.shotcard')].every((x,i)=>{const r=x.getBoundingClientRect();const original=window.originalBoxes[i];return Math.abs(r.y-original[1])<0.01&&r.width===original[2]&&r.height===original[3]}));
   assert.equal(boxes,true);
   if(league==='CBB'){
    assert.equal(await page.locator('.shotcard').first().locator('.shot-dot[data-points="3"]').count(),3);
    assert.equal(await page.locator('.shotcard').first().locator('.shot-dot[data-points="2"]').count(),0);
    assert.match(await page.locator('.shotcard').first().locator('.statline').textContent(),/3–3.*3–3.*9/);
   }
   step=4;await page.clock.runFor(5002);
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('FEED RETRYING'));
   await same(9);assert.deepEqual(errs,[]);
   await page.close();
  }
  assert.deepEqual(blocked,[]);
 } finally {await browser?.close();server.close();}
});
