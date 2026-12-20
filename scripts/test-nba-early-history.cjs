// Local-only browser smoke test of the staged schedule package.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve('nba-early-schedule-staging'),out=path.resolve('nba-early-browser-test');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const server=http.createServer((req,res)=>{
  try{
    const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\//,'')||'index.html';
    const f=path.resolve(root,rel);
    if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end()}
    res.setHeader('Content-Type',f.endsWith('.html')?'text/html; charset=utf-8':'application/json; charset=utf-8');
    fs.createReadStream(f).pipe(res);
  }catch(e){res.writeHead(500);res.end()}
});
async function main(){
  fs.mkdirSync(out,{recursive:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const errors=[],external=[],requests=[],checks=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{requests.push(r.url());if(!r.url().startsWith(base+'/'))external.push(r.url())});
  const heading=n=>page.getByRole('heading',{name:n,exact:true}).waitFor();
  const btn=n=>page.getByRole('button',{name:n,exact:true});
  const step=async(n,fn)=>{await fn();checks.push(n);console.log('NBA_EARLY_BROWSER_CHECK',n)};
  const manifest=read('manifest.json'),season=read('seasons/1947.json'),franchises=read('franchise-history-index.json');
  const sample=season.games.find(g=>g.phase==='REG');
  const yr='1946–47';
  try{
    await step('mobile season directory and archive count',async()=>{
      await page.goto(base+'/');await heading('Choose a season');
      assert.equal(manifest.totals.scheduleGames,2994);
      assert.equal(await page.locator('#content .item').count(),8);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
      await page.screenshot({path:path.join(out,'seasons-mobile.png')});
    });
    await step('season games and exact source score',async()=>{
      await page.getByRole('button',{name:/^1946–47 /}).click();await heading(yr);
      await page.locator('#content .item').nth(2).waitFor();
      const title=sample.teams.map(t=>t.teamCode+' '+t.points).join(' – ');
      await page.getByRole('button',{name:new RegExp('^'+title+' ')}).first().click();
      await heading(sample.date+' · Regular season');
      await page.getByText('Player box score: not acquired in this schedule catalog.',{exact:true}).waitFor();
      assert.equal(await page.locator('.score').textContent(),title);
      await btn('‹ Back to games').click();await heading(yr);
    });
    await step('playoff filter and standings',async()=>{
      await page.getByRole('combobox',{name:'Competition phase'}).selectOption('POST');
      const n=season.games.filter(g=>g.phase==='POST').length;
      await page.getByText(n+' games',{exact:true}).waitFor();
      await btn('Season standings').click();await heading(yr+' · Playoffs');
      const d=read('standings/1947-POST.json');
      assert.equal(await page.locator('table tbody tr').count(),d.teams.length);
      assert.equal(d.teams.reduce((s,t)=>s+t.wins,0),n);
      await page.screenshot({path:path.join(out,'standings-mobile.png')});
    });
    await step('team history and game navigation',async()=>{
      const r=read('standings/1947-POST.json').teams[0];
      await page.locator('#content .panel .item').first().click();
      await heading(r.sourceTeamCode+' · '+yr+' · Playoffs');await heading('Game history');
      await page.locator('#content section').filter({has:page.getByRole('heading',{name:'Game history',exact:true})}).locator('.item').first().click();
      await page.getByText('Player box score: not acquired in this schedule catalog.',{exact:true}).waitFor();
      await btn('‹ Back to games').click();await heading('Game history');
    });
    await step('franchise search and phase records',async()=>{
      await btn('Franchise history').click();await heading('Historical franchise labels');
      const f=franchises[0];await page.getByRole('textbox',{name:'Franchise name'}).fill(f.sourceFranchiseLabel);
      await page.locator('#content .item').first().click();await heading(f.sourceFranchiseLabel);await heading('Team-season history');
      await page.getByText('Source-native franchise label · not a canonical modern franchise ID.',{exact:true}).waitFor();
      await page.screenshot({path:path.join(out,'franchise-mobile.png')});
    });
    await step('missing file error and navigation recovery',async()=>{
      await page.route('**/franchise-history-index.json',r=>r.fulfill({status:503,body:'synthetic unavailable'}));
      await btn('Franchise history').click();await page.getByRole('status').getByText(/Archive file unavailable/).waitFor();
      await page.unroute('**/franchise-history-index.json');
      await btn('Franchise history').click();await heading('Historical franchise labels');
    });
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    const report={status:'pass',checks,viewport:{width:390,height:844},pageErrors:errors,externalRequests:external,requestedFiles:[...new Set(requests.map(u=>new URL(u).pathname))],productionPromotionAllowed:false};
    fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
    console.log('NBA_EARLY_BROWSER_TEST',JSON.stringify(report));
  }finally{await browser.close();server.close()}
}
main().catch(e=>{console.error(e);server.close();process.exitCode=1});
