const {chromium}=require('playwright');const sp=null;const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox']});
const p=await b.newPage({viewport:{width:1920,height:1080}});p.on('pageerror',e=>console.log('ERR',e.message));
const cases=[['nba-final','postgame','BOSTON CELTICS WIN','NBA-BOS.webp'],['nfl-final','postgame','BUFFALO BILLS WIN','NFL-DEN.webp'],['nfl-pre','pregame',null,'NFL-NE.webp'],['nba-pre','pregame',null,'NBA-BOS.webp']];
for(const [fixture,phase,winner,art] of cases){await p.goto('http://127.0.0.1:8902/stadium-nfl-nba-phase-review.html?fixture='+fixture);
await p.waitForFunction(a=>document.querySelector('#stadium').style.backgroundImage.includes(a)&&document.querySelectorAll('.phase-team').length===2&&[...document.querySelectorAll('.phase-logo')].every(i=>i.naturalWidth>0),art);
assert.equal(await p.locator('#stadium').getAttribute('data-artwork-kind'),'legacy-artwork');
if(winner)assert.equal(await p.locator('.phase-winner').textContent(),winner);else assert.equal(await p.locator('.phase-winner').count(),0);
assert.equal(await p.locator('#stadium').evaluate((el,art)=>el.style.backgroundImage.includes(art),art),true);
assert.equal(await p.locator('.phase-score').count(),phase==='postgame'?2:0);
const overflow=await p.locator('.phase-team').evaluateAll(x=>x.map(v=>v.scrollWidth-v.clientWidth)); console.log(fixture,phase,'art',art,'overflow',overflow);
assert.equal(overflow.every(v=>v<=2),true);
await p.screenshot({path:'/tmp/combined-'+fixture+'.png'});}
const q=await b.newPage({viewport:{width:390,height:844}});await q.goto('http://127.0.0.1:8902/stadium-nfl-nba-phase-review.html?fixture=nba-final');await q.waitForFunction(()=>document.querySelector('.phase-winner')?.textContent.includes('CELTICS'));assert.equal(await q.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);await b.close();console.log('4 layout cases plus 390px mobile passed; exact legacy artwork, home/away winners, score absence pregame.');})().catch(e=>{console.error(e);process.exit(1)})
