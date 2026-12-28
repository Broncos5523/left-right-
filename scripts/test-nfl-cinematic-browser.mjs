// Browser fixture integration; no controller/Firebase writes. Use npm i --no-save playwright and
// npx playwright install chromium; node scripts/test-nfl-cinematic-browser.mjs PRE.json FINAL.json
import {createServer} from 'node:http';import {gunzipSync} from 'node:zlib';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const pre=JSON.parse(await fs.readFile(process.argv[2],'utf8')),final=JSON.parse(await fs.readFile(process.argv[3],'utf8'));
const root=process.cwd(),files={pre,post:final},recent=JSON.parse(gunzipSync(await fs.readFile('fixtures/nfl-pre-recent.json.gz')));
const fixture=structuredClone(final),c=fixture.header.competitions[0];c.status={period:3,displayClock:'0:00',type:{state:'in',name:'STATUS_END_PERIOD',shortDetail:'End of 3rd'}};
for(const t of c.competitors)t.score=String(t.linescores.slice(0,3).reduce((a,b)=>a+Number(b.value??b.displayValue),0));
fixture.drives.previous=fixture.drives.previous.filter(d=>d.start?.period?.number<=3).map(d=>({...d,plays:d.plays.filter(p=>p.period?.number<=3)}));delete fixture.drives.current;files.break=fixture;
const live=structuredClone(fixture);live.header.competitions[0].status={period:3,displayClock:'2:30',type:{name:'STATUS_IN_PROGRESS',state:'in',shortDetail:'2:30 - 3rd'}};
let plays=live.drives.previous.flatMap(d=>d.plays).filter(p=>p.period?.number===3&&p.type?.text==='Pass Incompletion');const pass=plays.at(-1);
if(pass){const idx=live.drives.previous.findIndex(d=>d.plays.some(p=>p.id===pass.id));if(idx>=0){const drive=live.drives.previous[idx];live.drives.previous=live.drives.previous.slice(0,idx);live.drives.current={...drive,plays:drive.plays.slice(0,drive.plays.findIndex(p=>p.id===pass.id)+1),offensivePlays:null,yards:null,timeElapsed:null};}}
files.live=live;
const server=createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost');try{
 if(url.pathname==='/upper-summary-feed.mjs'){res.setHeader('Content-Type','text/javascript');res.end("export async function upperSummary(league,id){const k=new URLSearchParams(location.search).get('fixture');const d=await (await fetch('/fixture/'+k)).json();if(String(d.header.id)===String(id))return d;const prev=await fetch('/recent/'+id);if(!prev.ok)throw Error('Fixture prior unavailable');return prev.json();}");return;}
 if(url.pathname.startsWith('/recent/')){const d=recent[url.pathname.split('/').pop()];if(!d)throw Error('prior fixture missing');res.setHeader('Content-Type','application/json');res.end(JSON.stringify(d));return;}
 if(url.pathname.startsWith('/fixture/')){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(files[url.pathname.split('/').pop()]));return;}
 const f=path.resolve(root,'.'+url.pathname);if(!f.startsWith(root+path.sep))throw Error('out of root');
 const mime=({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.json':'application/json'})[path.extname(f)]||'application/octet-stream';
 res.setHeader('Content-Type',mime);res.end(await fs.readFile(f));
 }catch(e){res.statusCode=404;res.end('not found')}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
let count=0;
try{
 for(const phase of ['pre','post'])for(const view of ['top-right','left-wing','right-wing','32-inch']){
  const d=files[phase],wing=view.endsWith('wing'),team=d.header.competitions[0].competitors.find(t=>t.homeAway===(view==='right-wing'?'home':'away')),page=await browser.newPage({viewport:wing?{width:720,height:1280}:{width:1280,height:720}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('https://**/*',r=>r.abort());
  const q=new URLSearchParams({eventId:d.header.id,view,fixture:phase,teamId:team.team.id});
  await page.goto(url+'/nfl-phase-review.html?'+q);await page.locator('main .pane').first().waitFor({timeout:15000});
  assert.equal(errors.length,0,errors.join('; '));
  assert.equal(await page.locator('main .pane').count(),wing?(phase==='pre'?5:4):view==='32-inch'?6:phase==='post'?3:5);
  if(wing&&phase==='pre'){await page.waitForFunction(()=>document.querySelector('.meter-labels')?.textContent.includes('%'));assert.equal(await page.locator('.last5 .formcard').count(),5);assert.equal(await page.locator('.four-metrics').count(),1);assert.equal(await page.locator('.availability').count(),1);assert.match(await page.locator('.coach-record').textContent(),view==='left-wing'?/5-3/:/4-2/);}
  if(wing&&phase==='post'){assert.equal(await page.locator('.turn-tile').count(),4);assert.equal(await page.locator('.down-row').count(),4);assert.equal(await page.locator('.sideline-title').textContent(),'THE SIDELINE');}
  if(phase==='post'&&view==='top-right'){assert.equal(await page.locator('.post-support').count(),6);assert.equal(await page.locator('.post-leader').count(),2);assert.equal(await page.locator('.post-recap').count(),1);}
  if(wing){await page.waitForFunction(expected=>{const h=document.querySelector('#stage header'),a=h?.querySelector('.logo-group')?.getBoundingClientRect(),b=h?.querySelector('.wing-value')?.getBoundingClientRect();return a?.width>0&&b?.width>0&&(a.x<b.x)===expected;},view==='left-wing');const header=await page.evaluate(()=>{const h=document.querySelector('#stage header');return {a:h.querySelector('.logo-group').getBoundingClientRect().x,b:h.querySelector('.wing-value').getBoundingClientRect().x}});assert.equal(header.a<header.b,view==='left-wing','score mirrors toward center');}
  const o=await page.locator('#stage').evaluate(el=>{const s=el.getBoundingClientRect();return [...el.querySelectorAll('main .pane')].filter(p=>{const r=p.getBoundingClientRect();return r.bottom>s.bottom+2||r.top<s.top-2||r.right>s.right+2||r.left<s.left-2}).length;});assert.equal(o,0);if(view==='32-inch'&&phase==='pre')await page.waitForFunction(()=>document.body.textContent.includes('57/57')&&document.body.textContent.includes('54/54'));if(view==='32-inch'){const excess=await page.locator('main .pane').evaluateAll(nodes=>nodes.map(n=>n.scrollHeight-n.clientHeight));assert.ok(excess.every(v=>v<=2),'analytics content overflow: '+JSON.stringify(excess));}
  console.log('PASS',phase,view);count++;await page.close();
 }
 for(const type of ['break','live']){
  const page=await browser.newPage({viewport:{width:1280,height:720}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('https://**/*',r=>r.abort());
  await page.goto(url+'/nfl-field-art-review.html?eventId='+final.header.id+'&screen=tv&fixture='+type);
  if(type==='break'){await page.locator('#nflCinematicRecap:not([hidden])').waitFor({timeout:15000});assert.equal(await page.locator('#nflCinematicRecap .recap-stat').count(),9);}
  else {await page.locator('#latest').getByText(pass?.text||'Waiting for reported plays',{exact:false}).waitFor({timeout:15000}).catch(async()=>assert.notEqual(await page.locator('#latest').innerText(),'Waiting for game data'));}
  assert.equal(errors.length,0,errors.join('; '));console.log('PASS',type,'field original route');count++;await page.close();
 }
 console.log(count+' actual receiver browser fixture scenarios passed');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
