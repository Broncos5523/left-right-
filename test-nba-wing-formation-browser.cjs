const fs=require('fs'),assert=require('node:assert/strict'),path=require('path');
const {chromium}=require('playwright');
const fixture=JSON.parse(fs.readFileSync(process.env.NBA_FIXTURE||(fs.existsSync('fixtures/nba-final.json')?'fixtures/nba-final.json':'sample.json')));
const clone=x=>JSON.parse(JSON.stringify(x));
const group=(f,team)=>f.boxscore.players.find(x=>x.team.displayName===team).statistics[0];
function snap(period,half=false){
 const f=clone(fixture),c=f.header.competitions[0];c.status={period,displayClock:half?'0:00':'11:34',type:{state:'in',name:half?'STATUS_HALFTIME':'STATUS_IN_PROGRESS',detail:half?'Halftime':'3rd Quarter',shortDetail:half?'Halftime':'11:34 - 3rd'}};
 f.plays=f.plays.filter(p=>p.period.number<=(half?2:period));
 const cutoff=f.plays.at(-1);
 for(const t of c.competitors){t.linescores=t.linescores.slice(0,period);t.score=String(t.homeAway==='home'?cutoff.homeScore:cutoff.awayScore)}
 for(const team of f.boxscore.players){const s=team.statistics[0],eligible=s.athletes.filter(x=>!x.didNotPlay);const pts=new Map(),shots=new Map();for(const p of f.plays){const id=p.participants?.[0]?.athlete?.id;if(!id)continue;const m=shots.get(id)||{fg:[0,0],three:[0,0],ft:[0,0]};if(p.scoringPlay)pts.set(id,(pts.get(id)||0)+Number(p.scoreValue||0));if(/free[\s-]?throw/i.test(p.text+' '+p.type?.text)){m.ft[1]++;m.ft[0]+=p.scoringPlay?1:0}else if(p.shootingPlay===true){m.fg[1]++;m.fg[0]+=p.scoringPlay?1:0;if(Number(p.pointsAttempted)===3||Number(p.scoreValue)===3){m.three[1]++;m.three[0]+=p.scoringPlay?1:0}}shots.set(id,m)}for(const [i,x] of eligible.entries()){
 x.active=i<5; x.stats[s.labels.indexOf('PTS')]=String(pts.get(x.athlete.id)||0);const m=shots.get(x.athlete.id)||{fg:[0,0],three:[0,0],ft:[0,0]};for(const [key,lab] of [['fg','FG'],['three','3PT'],['ft','FT']])x.stats[s.labels.indexOf(lab)]=m[key].join('-');
 // Minute totals are synthetic here to test the halftime consistency gate; this is a QA-only fixture.
 x.stats[s.labels.indexOf('MIN')]=String(i<5?24:0);
 }}
 return f
}
(async()=>{const launch=process.env.SP_CHROMIUM=== '1'?{executablePath:await require('@sparticuz/chromium').executablePath(),args:require('@sparticuz/chromium').args}:{};let current=snap(1);
 const base=process.env.TEST_BASE_URL||'http://127.0.0.1:8899/';
 const errors=[],failed=[];
 for(const [team,side] of [['Boston Celtics','right'],['Miami Heat','left']]){
 if(process.env.ONLY_SIDE&&process.env.ONLY_SIDE!==side)continue;const browser=await chromium.launch({headless:true,...launch});current=snap(1);
 const context=await browser.newContext({viewport:{width:720,height:1280}});const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{const u=route.request().url();if(u.startsWith(base)){const file=path.join(process.cwd(),decodeURIComponent(new URL(u).pathname));if(!fs.existsSync(file))return route.fulfill({status:404});return route.fulfill({path:file,contentType:({'.html':'text/html','.js':'application/javascript','.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.json':'application/json'})[path.extname(file)]||'application/octet-stream'})}if(u.includes('/summary?event='))return route.fulfill({json:current});if(u.includes('/i/headshots/')||u.includes('/i/teamlogos/')){const file='faces/'+new URL(u).pathname.split('/').pop();return fs.existsSync(file)?route.fulfill({path:file,contentType:'image/png'}):route.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWioAAAAASUVORK5CYII=','base64')})}return route.abort()});
 await page.goto(base+'team-board-basketball-fx-v1-test.html?sport=nba&team='+encodeURIComponent(team)+'&eventId='+fixture.header.id+'&side='+side+'&tv=1&wingArt=arena-v1');
 await page.waitForSelector('html.nba-formation-v2.nba-arena-wing .arena-formation .row[data-slot="4"]');
 await page.waitForFunction(()=>document.querySelector('#app').dataset.formationStatus==='verified');
 const geometry=await page.evaluate(()=>[...document.querySelectorAll('.arena-formation .row')].map(r=>{const b=r.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,stats:r.querySelectorAll('.stats b').length,player:r.dataset.arenaPlayer}}));
 assert.equal(geometry.length,5);for(const r of geometry){assert(Math.abs(r.w-geometry[0].w)<1);assert(Math.abs(r.h-geometry[0].h)<1);assert.equal(r.stats,8);assert(r.y+r.h<=1280)}
 assert.equal(geometry[4].x>geometry[0].x,true);assert.equal(geometry[4].x<geometry[1].x,true);
 const mirrored=await page.evaluate(()=>{const s=document.querySelector('.score').getBoundingClientRect(),l=document.querySelector('.logo-group').getBoundingClientRect();return s.x<l.x});assert.equal(mirrored,side==='right');
 await page.evaluate(()=>{window.__portraitRefs=[...document.querySelectorAll('.row .portrait')].map(x=>x.querySelector('img'));});
 current=snap(1);group(current,team).athletes.reverse();await page.waitForTimeout(5300);
 assert(await page.evaluate(()=>[...document.querySelectorAll('.row .portrait')].every((x,i)=>x.querySelector('img')===window.__portraitRefs[i])));
 assert(await page.locator('.logo').evaluate(x=>x.naturalWidth>0&&!x.hidden));
 await page.screenshot({path:'/tmp/nba-live-'+side+'.png'});
 current=snap(1);{const a=group(current,team).athletes.filter(x=>!x.didNotPlay);a[4].active=false;a[5].active=true;}await page.waitForTimeout(5500);assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.row .portrait')].filter((x,i)=>x.querySelector('img')===window.__portraitRefs[i]).length),4);
 current=snap(2,true);
 await page.waitForFunction(()=>document.documentElement.classList.contains('nba-halftime-v2'),{timeout:12000});
 assert.equal(await page.locator('#app').getAttribute('data-formation-status'),'verified');
 await page.waitForFunction(()=>document.querySelector('.arena-lineup-state').textContent.includes('FIRST-HALF STANDOUTS'));
 assert.match(await page.locator('.arena-lineup-state').innerText(),/FIRST-HALF STANDOUTS/);
 await page.waitForFunction(()=>!document.querySelector('#nbaFlash')?.classList.contains('active'));
 await page.screenshot({path:'/tmp/nba-half-'+side+'.png'});
 current=snap(3);await page.waitForFunction(()=>!document.documentElement.classList.contains('nba-halftime-v2'),{timeout:12000});
 current=snap(2,true);await page.waitForTimeout(5300);assert.equal(await page.locator('html').evaluate(x=>x.classList.contains('nba-halftime-v2')),false);
 assert(await page.evaluate(()=>!!window.WingFX?.demo&&!!window.ManCaveNbaFlash)); 
 await browser.close();console.log('PASS',side,'equal dimensions, eight values, score mirror, portrait identity, first-half state, late halftime rejection, FX hooks');
 }
 assert.deepEqual(errors,[]);
})().catch(e=>{console.error(e);process.exit(1)});
