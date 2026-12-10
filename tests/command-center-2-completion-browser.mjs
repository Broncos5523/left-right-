import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const base=process.env.REVIEW_BASE||'http://127.0.0.1:8765';
fs.mkdirSync('review-evidence',{recursive:true});
const engine=process.env.REVIEW_ENGINE==='webkit'?'webkit':'chromium';
const browser=await (engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'?{args:['--no-sandbox']}:{} )});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const errors=[],unexpectedWrites=[],evidence=[];
const realFeeds=JSON.parse(fs.readFileSync('review-evidence/real-feed-fixtures.json','utf8'));let failSummary=false,testIntro=false;
page.on('pageerror',e=>errors.push(e.message));
const game={id:'401999001',date:new Date().toISOString(),name:'Boston Celtics at Los Angeles Lakers',competitions:[{id:'401999001',date:new Date().toISOString(),status:{type:{state:'in',name:'STATUS_IN_PROGRESS',shortDetail:'Q3 2:00'}},competitors:[{homeAway:'away',score:'60',team:{id:'2',abbreviation:'BOS',displayName:'Boston Celtics',shortDisplayName:'Celtics'}},{homeAway:'home',score:'58',team:{id:'13',abbreviation:'LAL',displayName:'Los Angeles Lakers',shortDisplayName:'Lakers'}}],broadcasts:[{names:['ESPN']}]}]};
const shooting=(team,id)=>({team:{id,displayName:team},statistics:[['fieldGoalsMade-fieldGoalsAttempted','FG','20-40'],['threePointFieldGoalsMade-threePointFieldGoalsAttempted','3PT','5-15'],['freeThrowsMade-freeThrowsAttempted','FT','15-20'],['offensiveRebounds','OREB','5'],['defensiveRebounds','DREB','15'],['turnovers','TO','6']].map(([name,label,displayValue])=>({name,label,displayValue}))});
const summary={header:{id:game.id},boxscore:{teams:[shooting('Boston Celtics','2'),shooting('Los Angeles Lakers','13')],players:[]},plays:[{id:'1',team:{id:'2'},coordinate:{x:20,y:12},shootingPlay:true,scoringPlay:true,type:{text:'Jump Shot'},text:'Shot made',awayScore:2,homeScore:0,period:{number:1}}],winprobability:[{homeWinPercentage:.5},{homeWinPercentage:.45}]};
const firebaseMock=`export const db={},auth={};const user={uid:'test-only',email:'fixture@example.test',isAnonymous:false,getIdToken:async()=>'fixture'};window.__transportWrites=[];
export const ref=(db,path)=>({path});const callbacks=new Map();const values={left:{type:'team',game:'nba-401999001',eventId:'401999001',team:'Boston Celtics'},right:{type:'team',game:'nba-401999001',eventId:'401999001',team:'Los Angeles Lakers'},third:{type:'rotation'},analytics:{type:'analytics',league:'NBA',eventId:'401999001'}};
export function onValue(r,fn){callbacks.set(r.path,fn);queueMicrotask(()=>fn({val:()=>values[r.path.split('/').at(-1)]||null}));return()=>callbacks.delete(r.path)}
export async function set(r,value){window.__transportWrites.push({path:r.path,value});values[r.path.split('/').at(-1)]=value;callbacks.get(r.path)?.({val:()=>value})}
export async function update(r,patch){window.__transportWrites.push({path:r.path,patch});for(const [side,v]of Object.entries(patch)){values[side]=v;callbacks.get(r.path+'/'+side)?.({val:()=>v})}}
export const onAuthStateChanged=(a,fn)=>{queueMicrotask(()=>fn(user));return()=>{}};export const signInWithEmailAndPassword=async()=>({user});export const signOut=async()=>{};`;
await page.route('**/*',async route=>{
 const r=route.request(),u=new URL(r.url());
 if(u.origin===base){if(testIntro&&u.pathname==='/assets/gamecenter/awakening.json')return route.fulfill({contentType:'application/json',body:JSON.stringify({status:'verified',video:'/test-intro.mp4'})});if(testIntro&&u.pathname==='/test-intro.mp4')return route.fulfill({contentType:'video/mp4',path:'/tmp/mcsb-intro-test.mp4'});if(u.pathname==='/firebase.js')return route.fulfill({contentType:'application/javascript',body:firebaseMock});return route.continue()}
 if(r.method()!=='GET')unexpectedWrites.push(r.url());
 let d={};if(u.pathname.endsWith('/scoreboard'))d={events:u.pathname.includes('/basketball/nba/')?[game]:[]};
 else if(u.pathname.endsWith('/summary')){if(failSummary)return route.fulfill({status:503,body:'Test outage'});d=Object.values(realFeeds).find(x=>String(x.header.id)===u.searchParams.get('event'))||summary;}
 else if(u.pathname==='/api/boxes')d={boxes:[]};
 else if(u.pathname.endsWith('/teams/2'))d={team:{id:'2',displayName:'Boston Celtics',franchise:{venue:{fullName:'TD Garden',address:{city:'Boston',state:'MA'},indoor:true}},nextEvent:[{competitions:[{venue:{fullName:'Opponent arena'}}]}]}};
 else if(u.pathname.endsWith('/teams'))d={sports:[{leagues:[{teams:[{team:{id:'2',displayName:'Boston Celtics'}}]}]}]};
 else if(u.pathname.includes('/search/v2'))d={results:[]};
 return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(d)});
});
try{
 await page.goto(base+'/command-center-2-review.html');
 await page.getByRole('heading',{name:'TV WALL',exact:true}).waitFor();
 if(await page.locator('#intro').isVisible())await page.locator('#skip').click();
 assert.equal(await page.locator('.wall .screen').count(),8);
 assert.equal(await page.locator('nav [data-go=automation]').count(),0);
 assert.equal(await page.locator('[data-go=automation]').count(),0);
 assert.ok(await page.locator('#brandImg').getAttribute('src').then(x=>x.endsWith('command-center-approved.jpg')));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=390));
 await page.screenshot({path:'review-evidence/'+engine+'-iphone-home.png',fullPage:true});evidence.push('390px home, approved logo, eight destinations, no overflow');
 await page.locator('[data-global-search] input').fill('David Ortiz');await page.locator('[data-global-search] button').click();
 await page.locator('[data-archive-hit]').filter({hasText:'David Ortiz'}).first().click();
 await page.getByRole('heading',{name:'David Ortiz',exact:true}).waitFor();
 assert.ok((await page.locator('#page').innerText()).includes('541'));await page.locator('th[data-sort-column]').first().click();assert.equal(await page.locator('th[aria-sort=ascending]').count(),1);evidence.push('Universal historical search → David Ortiz → 541 career HR');
 await page.locator('nav [data-go=home]').click();await page.locator('[data-global-search] input').fill('Denver Broncos');await page.locator('[data-global-search] button').click();
 await page.locator('[data-archive-hit]').filter({hasText:'Denver Broncos'}).first().waitFor();evidence.push('NFL team name search, not only source abbreviation');
 await page.locator('nav [data-go=home]').click();await page.locator('.screen[data-screen=left-wing]').click();
 const controls=page.frameLocator('#ccControlFrame');await controls.locator('[data-live-action=logout]').waitFor();
 await page.locator('#ccCloseControl').click();assert.ok((await page.locator('.wall').innerText()).includes('Boston Celtics'));evidence.push('Existing onValue screen readback reaches the parent TV wall');
 await page.locator('nav [data-go=games]').click();await page.locator('.games [data-assign]').first().click();
 await page.getByRole('link',{name:'Choose TVs and send this game ›'}).click();
 await controls.locator('#realWingBoth').click();await controls.locator('#realAnalyticsChoice').click();await controls.locator('#realGameTune').click();
 await controls.locator('#realGameReceipt').filter({hasText:'Firebase assignments saved'}).waitFor();
 const child=page.frames().find(f=>f.url().includes('command-center-2-controls-review.html'));
 const writes=await child.evaluate(()=>window.__transportWrites);
 const wing=writes.find(x=>x.path==='screens'&&x.patch?.left&&x.patch?.right);
 assert.ok(wing);assert.equal(wing.patch.left.team,'Boston Celtics');assert.equal(wing.patch.right.team,'Los Angeles Lakers');assert.ok(writes.some(x=>x.path==='screens/analytics'));
 evidence.push('Actual controller handlers → mocked Firebase transport: away left, home right, independent analytics path');
 await controls.locator('#closeModal').click();await controls.locator('[data-nav=presets]').first().click();await controls.locator('#ccPresetName').fill('Test room');
 const beforePreset=await child.evaluate(()=>window.__transportWrites.length);
 await controls.locator('#ccPresetForm button').click();
 assert.equal(await child.evaluate(()=>window.__transportWrites.length),beforePreset);
 await controls.locator('[data-cc-preset]').click();
 await controls.locator('#ccPresetStatus').filter({hasText:'Firebase accepted 4 board assignments'}).waitFor();
 assert.ok(await child.evaluate(()=>window.__transportWrites.length)>beforePreset);
 evidence.push('Manual presets capture without sending, then restore all four saved assignments through existing transport');
 await page.locator('#ccCloseControl').click();await page.locator('[data-close]').click();
 await page.locator('.games [data-detail=analytics]').first().click();await page.locator('[data-detail=deep]').click();
 await page.getByRole('heading',{name:'Four factors & efficiency',exact:true}).waitFor();
 assert.ok((await page.locator('#page').innerText()).includes('56.3%'));
 evidence.push('Basketball four factors, explicit estimates, interactive table sorting');
 await page.locator('[data-detail=deep]').click();await page.screenshot({path:'review-evidence/'+engine+'-iphone-analytics.png',fullPage:true});
 await page.locator('nav [data-go=home]').click();await page.locator('[data-research-tool=aba]').click();
 await page.getByText('Champion: New York Nets',{exact:true}).waitFor();await page.locator('#abaYear').selectOption('1968');
 await page.getByText('Champion: Pittsburgh Pipers',{exact:true}).waitFor();await page.locator('[data-close]').click();
 await page.locator('[data-research-tool=stadiums]').click();await page.locator('#venueLeague').selectOption('NBA');await page.locator('[data-venue-team="2"]').click();
 await page.getByRole('heading',{name:'TD Garden',exact:true}).waitFor();assert.ok(!(await page.locator('#modal').innerText()).includes('Opponent arena'));await page.locator('[data-close]').click();
 await page.locator('[data-go=records]').first().click();await page.locator('#recordsLeague').selectOption('WNBA');await page.locator('#recordScope').selectOption('career');await page.locator('#recordsForm button').click();
 await page.getByText('Diana Taurasi',{exact:true}).waitFor();assert.ok((await page.locator('#page').innerText()).includes('10646'));
 evidence.push('ABA first/final championship seasons; verified team home venue; WNBA bounded career record leaders');
 await page.locator('nav [data-go=home]').click();await page.locator('[data-research-tool=nfl-rosters]').click();await page.locator('[data-nfl-roster-player]').filter({hasText:'John Elway'}).waitFor();
 await page.locator('#nflRosterYear').fill('1920');await page.locator('#nflRosterForm button').click();await page.locator('#nflRosterTeam').selectOption('CAN');await page.locator('[data-nfl-roster-player]').filter({hasText:'Jim Thorpe'}).click();await page.getByRole('heading',{name:'Jim Thorpe',exact:true}).waitFor();await page.locator('[data-close]').click();
 evidence.push('1920 Canton roster → Jim Thorpe source identity; 1998 Broncos roster');
 for(const [league,payload]of Object.entries(realFeeds)){
  await page.evaluate(async({league,payload})=>{const g=normalize(payload.header,league);if(!g)throw Error('Game normalization failed: '+league);games.push(g);await openDetail(g.id,'deep')},{league,payload});
  await page.getByRole('heading',{name:'Complete reported team statistics',exact:true}).waitFor();await page.getByRole('heading',{name:'Reported lineups & active players',exact:true}).waitFor();
  await page.locator('[data-detail=analytics]').click();await page.getByRole('heading',{name:'Game leaders',exact:true}).waitFor();await page.locator('[data-detail=plays]').click();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=390),league+' horizontal overflow');
 }
 evidence.push('Actual provider game summaries render deep statistics, analytics and plays for all seven leagues');
 failSummary=true;await page.evaluate(()=>ccRefreshSummary(detail.g,true));assert.ok((await page.locator('#page').innerText()).includes('refresh failed; retained data may be stale'));
 evidence.push('Provider outage keeps prior data and explicitly marks it stale');
 failSummary=false;testIntro=true;await page.goto(base+'/command-center-2-review.html');await page.evaluate(()=>MCSBIntro.play());
 await page.locator('#intro video').waitFor();assert.ok(await page.locator('#intro video').evaluate(v=>v.muted&&v.playsInline&&v.readyState>=2));await page.locator('#skip').click();assert.ok(!(await page.locator('#intro').isVisible()));assert.equal(await page.locator('.cc-intro-audio').count(),0);
 evidence.push('Muted inline video playback and skip cleanup using a synthetic codec test clip; requested cinematic footage remains unavailable');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=390));
 assert.deepEqual(errors,[]);assert.deepEqual(unexpectedWrites,[]);
 fs.writeFileSync('review-evidence/'+engine+'-results.json',JSON.stringify({status:'passed',engine,viewport:'390×844',evidence,errors,productionWrites:unexpectedWrites,transport:'mock Firebase; real existing command handlers'},null,2));
 console.log('PASS',evidence.join('; '));
}catch(e){fs.writeFileSync('review-evidence/'+engine+'-failure.html',await page.content());await page.screenshot({path:'review-evidence/'+engine+'-failure.png',fullPage:true}).catch(()=>{});fs.writeFileSync('review-evidence/'+engine+'-results.json',JSON.stringify({status:'failed',evidence,errors,error:e.message},null,2));throw e}
finally{await browser.close()}
