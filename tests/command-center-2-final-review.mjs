import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
const origin='http://127.0.0.1:8765';
const html=fs.readFileSync('command-center-2-review.html','utf8');
assert.ok(html.includes('command-center-2-controls-review.html'));
assert.ok(html.includes('command-center-2-intro-portrait-review.js'));
const originalArt='5f525560a675399782d4996533da004e708eded9faaa378bc17d4b9df42c4047';
const intro=fs.readFileSync('command-center-2-awakening-portrait.html','utf8');
const artPath=intro.match(/(?:src|href)="([^"]+\.png)(?:\?[^"]*)?"/)?.[1];
assert.ok(artPath && fs.existsSync(artPath),'Approved artwork must exist');
assert.equal(crypto.createHash('sha256').update(fs.readFileSync(artPath)).digest('hex'),originalArt);
const team=(id,abbreviation,displayName)=>({id,abbreviation,displayName});
const away=team('2','BOS','Boston Celtics'),home=team('13','LAL','Los Angeles Lakers');
const event='401999001';
const competition=(state,a,h)=>({id:event,status:{type:{state,shortDetail:state==='post'?'Final':'Q3 2:00'}},competitors:[{homeAway:'away',score:String(a),team:away},{homeAway:'home',score:String(h),team:home}]});
const game={id:event,date:new Date().toISOString(),competitions:[competition('in',60,58)]};
const summary={header:{id:event,competitions:[competition('post',101,99)]},boxscore:{teams:[{team:away,statistics:[{name:'points',label:'Points',displayValue:'101'}]},{team:home,statistics:[{name:'points',label:'Points',displayValue:'99'}]}],players:[{team:away,statistics:[{name:'General',labels:['PTS'],athletes:[{athlete:{id:'77',displayName:'Test Player'},stats:['20']}]}]}]},plays:[{id:'1',team:{id:'2'},coordinate:{x:20,y:12},shootingPlay:true,scoringPlay:true,type:{text:'Jump Shot'},text:'Test Player makes jump shot',awayScore:2,homeScore:0,period:{number:1}},{id:'2',awayScore:2,homeScore:3}],winprobability:[{homeWinPercentage:.5},{homeWinPercentage:.45}]};
// Audit every controller script, analytics route and approved board banner.
for(const match of html.matchAll(/<script[^>]+src="([^"]+)"/g)){const local=match[1].split('?')[0];if(local.startsWith('./'))assert.ok(fs.existsSync(local),'Missing controller script '+local)}
const routes=html.match(/const analyticsRoutes=\{([^}]+)\}/)?.[1]||'';
for(const m of routes.matchAll(/:'([^']+\.html)'/g))assert.ok(fs.existsSync(m[1]),'Missing analytics route '+m[1]);
const boardList=html.match(/const boards=\[([^;]+)\];/)?.[1]||'';
for(const m of boardList.matchAll(/'(assets\/[^']+)'/g))assert.ok(fs.existsSync(m[1]),'Missing approved board image '+m[1]);
const verified=JSON.parse(fs.readFileSync('review-data/game-summary-verification.json','utf8'));
assert.equal(Object.values(verified.leagues).filter(x=>!x.error).length,7);
fs.mkdirSync('review-evidence',{recursive:true});
for(const [name,engine] of Object.entries({chromium,webkit})){
 const browser=await engine.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
   const r=route.request(),u=new URL(r.url());
   if(r.method()!=='GET'){writes.push(r.url());return route.abort()}
   if(u.origin===origin){
    if(r.resourceType()==='document'&&/(analytics-32-inch-|nhl-six-panel-live-review)/.test(u.pathname))return route.fulfill({contentType:'text/html',body:'<html><body>Read-only dashboard fixture</body></html>'});
    // The review control page is real, but authenticated network modules are replaced
    // with a read-only mock. No Firebase or cable command can run in this suite.
    if(u.pathname.endsWith('/command-center-2-remote-review.js'))return route.fulfill({contentType:'application/javascript',body:"window.mockPresetReady=false;window.ManCaveBridge={wingStatus:()=>({connected:true}),presetStatus:()=>({connected:true,ready:window.mockPresetReady}),presetSnapshot:()=>window.mockPresetReady?{left:{type:'live'}}:null,openLibraryBoard:()=>false};window.dispatchEvent(new CustomEvent('man-cave-board-update',{detail:{side:'left',label:'Live Lookin'}}));"});
    if(u.pathname.includes('/game-wall-') && r.frame()?.parentFrame())return route.fulfill({contentType:'application/javascript',body:''});
    return route.continue();
   }
   let data={};if(u.pathname.endsWith('/scoreboard'))data={events:u.pathname.includes('/basketball/nba/')?[game]:[]};
   else if(u.pathname.endsWith('/summary'))data=summary;
   else if(u.hostname==='search.d3.nhle.com')data=[{playerId:8445621,name:'Ray Bourque',positionCode:'D'}];
   else if(u.pathname.endsWith('/teams')){const l=u.pathname.includes('/basketball/nba/')?'NBA':u.pathname.includes('/football/nfl/')?'NFL':null;const records=JSON.parse(fs.readFileSync('review-data/team-directory.json','utf8')).leagues[l]?.teams||[];data={sports:[{leagues:[{teams:records.map(team=>({team}))}]}]}}
   else if(u.pathname.endsWith('/teams/2/roster'))data={season:{year:2027},athletes:[{id:'77',displayName:'Test Player',position:{abbreviation:'G'}}]};
   else if(u.pathname.includes('/athletes/77/'))data=u.pathname.endsWith('/overview')?{athlete:{id:'77',displayName:'Test Player'}}:{};
   else if(u.pathname.endsWith('/teams/2'))data={team:away};
   else if(u.pathname.endsWith('/teams/2/schedule'))data={season:{year:2027},events:[]};
   else if(u.pathname.includes('/search/v2'))data={results:[]};
   return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(data)});
 });
 await page.goto(origin+'/command-center-2-review.html');
 await page.locator('#mcsb-awakening-portrait-overlay').waitFor({timeout:15000});
 await page.evaluate(()=>window.MCSBIntro.close());
 await page.locator('#mcsb-awakening-portrait-overlay').waitFor({state:'detached'});
 await page.getByRole('heading',{name:'TV WALL'}).waitFor();
 assert.equal(await page.locator('.wall .screen').count(),8);
 assert.equal(await page.locator('nav [data-go=encyclopedia]').count(),1);
 await page.screenshot({path:'review-evidence/'+name+'-home.png',fullPage:true});
 await page.evaluate(()=>{const g=games.find(g=>g.id==='NBA-401999001');if(g)openDetail(g.id,'analytics')});
 // Wait for scoreboard network fixture if still loading.
 await page.waitForFunction(()=>games.some(g=>g.id==='NBA-401999001'));
 await page.evaluate(()=>openDetail('NBA-401999001','analytics'));
 await page.waitForFunction(()=>detail?.g?.state==='post');
 assert.equal(await page.evaluate(()=>detail.g.away.score),'101');
 assert.equal(await page.evaluate(()=>detail.g.home.score),'99');
 assert.equal(await page.locator('.detail-tabs button').count(),5);
 await page.screenshot({path:'review-evidence/'+name+'-analytics.png',fullPage:true});
 // Exercise each real completed-game sample in every core game-detail view.
 for(const l of ['NFL','NCAAF','NBA','NCAAB','WNBA','NHL','MLB']){
  const sample=JSON.parse(fs.readFileSync('review-data/summary-samples/'+l+'.json','utf8'));
  const result=await page.evaluate(({l,sample})=>{const g=normalize(sample.event,l);const d=sample.summary;detail={g,mode:'analytics'};summaryCache.set(g.id,d);view='detail';const checks={identity:Object.keys(ccSummaryGame(g,d)).length>0};for(const mode of ['box','analytics','deep','plays','odds']){detail.mode=mode;render();checks[mode]=document.querySelector('#page').innerText.length>100}return checks},{l,sample});
  assert.ok(Object.values(result).every(Boolean),l+' real game detail rendering '+JSON.stringify(result));
 }
 await page.evaluate(()=>openDetail('NBA-401999001','analytics'));
 await page.locator('[data-embed-analytics]').first().click();
 await page.locator('#ccAnalyticsReviewOverlay').waitFor({state:'visible'});
 await page.evaluate(()=>render());
 assert.equal(await page.locator('#ccAnalyticsFrameHost iframe').count(),1);
 await page.locator('#ccAnalyticsClose').click();
 await page.locator('#ccAnalyticsReviewOverlay').waitFor({state:'hidden'});

 // Verify the new league → team → player hierarchy using actual directory data.
 await page.locator('nav [data-go=encyclopedia]').click();
 assert.equal(await page.locator('[data-stats-league]').count(),7);
 await page.locator('[data-stats-league="NBA"]').click();
 await page.locator('[data-stats-browse="league-teams"]').click();
 await page.locator('[data-team-profile="2"][data-team-league="NBA"]').waitFor();
 await page.locator('#statsTeamFilter').fill('Boston');
 assert.equal(await page.locator('.stats-team-tile').count(),1);
 await page.locator('[data-team-profile="2"][data-team-league="NBA"]').click();
 await page.waitForFunction(()=>teamSlots[teamActive]&&!teamSlots[teamActive].loading);
 await page.locator('[data-team-hub-tab="seasons"]').click();
 await page.waitForFunction(()=>teamHubArchiveCache.has('NBA:2'));
 await page.locator('[data-team-hub-tab="roster"]').click();
 await page.locator('[data-profile-id="77"]').first().click();
 await page.locator('[data-player-hub-tab="seasons"]').waitFor();
 await page.locator('[data-player-hub-tab="seasons"]').click();
 await page.getByRole('heading',{name:'Season-by-season statistics'}).waitFor();
 await page.locator('[data-player-hub-back]').click();
 await page.locator('[data-team-hub-tab="roster"]').waitFor();
 await page.screenshot({path:'review-evidence/'+name+'-team-hub.png',fullPage:true});
 await page.locator('nav [data-go=encyclopedia]').click();
 await page.locator('[data-stats-league="NCAAB"]').click();
 await page.locator('[data-stats-browse="league-teams"]').click();
 await page.waitForFunction(()=>document.querySelectorAll('[data-stats-conference]').length>10);
 assert.ok(await page.evaluate(()=>conferenceCache.get('NCAAB')?.conferences?.length>=30),'Validated same-origin conference fallback after empty upstream fixture');
 await page.locator('[data-stats-conference]:not([data-stats-conference="all"])').first().click();
 await page.locator('.stats-team-tile').first().waitFor();
 await page.locator('nav [data-go=home]').click();
 await page.locator('#ccUniversalQuery').fill('John Elway');
 await page.locator('[data-global-search] button[type=submit]').click();
 await page.locator('#archiveLeagueFilter').waitFor();
 await page.waitForFunction(()=>document.querySelectorAll('[data-archive-hit]').length>0);
 await page.locator('#archiveLeagueFilter').selectOption('NFL');
 assert.ok((await page.locator('[data-archive-hit]').first().innerText()).includes('John Elway'));
 await page.locator('#archiveLeagueFilter').selectOption('NHL');
 await page.locator('[data-nhl-player="8445621"]').first().waitFor();
 await page.screenshot({path:'review-evidence/'+name+'-search.png',fullPage:true});
 await page.locator('nav [data-go=home]').click();
 await page.locator('.tile[data-go=fx]').click();
 assert.ok((await page.getByRole('link',{name:/Football celebration settings/}).getAttribute('href')).includes('touchdownFXSettings'));
 assert.ok((await page.getByRole('link',{name:/Hockey celebration settings/}).getAttribute('href')).includes('nhlGoalFXSettings'));
 await page.locator('nav [data-go=home]').click();
 await page.locator('.tile[data-go=presets]').click();
 await page.getByRole('link',{name:/Open PRESETS/}).click();
 const frame=page.frameLocator('#ccControlFrame');
 await frame.getByRole('heading',{name:'Saved screen presets'}).waitFor({timeout:20000});
 await frame.getByText('Quick presets',{exact:true}).waitFor();
 const save=frame.locator('#ccPresetForm button[type=submit]');
 assert.equal(await save.isDisabled(),true);
 await frame.locator('#ccPresetName').fill('Test layout');
 await frame.locator('body').evaluate(()=>{window.mockPresetReady=true;window.dispatchEvent(new CustomEvent('mcsb2-preset-status'))});
 assert.equal(await frame.locator('#ccPresetName').inputValue(),'Test layout');
 assert.equal(await save.isEnabled(),true);
 await save.click();
 await frame.getByRole('heading',{name:'Test layout'}).waitFor();
 await page.locator('#ccCloseControl').click();
 await page.locator('nav [data-go=home]').click();
 // Use the real embedded control frame as the message source; no device writes.
 await frame.locator('body').evaluate(()=>{window.parent.postMessage({type:'mcsb2:connection',connected:true},location.origin);window.parent.postMessage({type:'mcsb2:board-state',side:'left',label:'Readback test',at:Date.now()},location.origin)});
 await page.waitForFunction(()=>document.querySelector('#page')?.textContent.includes('Readback test'));
 await frame.locator('body').evaluate(()=>window.parent.postMessage({type:'mcsb2:board-read-error',side:'left'},location.origin));
 await page.waitForFunction(()=>!document.querySelector('#page')?.textContent.includes('Readback test'));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 assert.deepEqual(writes,[]);
 // Browser errors are retained as evidence, but only the review main frame's
 // contract assertions are considered here; blocked external modules may log errors.
 fs.writeFileSync('review-evidence/'+name+'-browser-errors.json',JSON.stringify(errors,null,2));
 console.log('PASS '+name+' review intro, navigation, final score refresh, historical search, FX routes, saved preset readiness and draft preservation, zero writes');
 }finally{await browser.close()}
}
