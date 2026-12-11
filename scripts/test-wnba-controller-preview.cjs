// Local-only browser smoke test. No external historical records are published.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || 'wnba-controller-staging');
const out = path.resolve('wnba-browser-test');
const read = p => JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const manifest=read('manifest.json');
const server=http.createServer((req,res)=>{
  try {
    const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\//,'')||'index.html';
    const file=path.resolve(root,rel);
    if(!file.startsWith(root+path.sep)) {res.writeHead(403);return res.end();}
    if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
    res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':'application/json; charset=utf-8');
    fs.createReadStream(file).pipe(res);
  }catch(e){res.writeHead(500);res.end('test server error');}
});
async function main(){
  fs.mkdirSync(out,{recursive:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  const checks=[];const errors=[];const requests=[];const external=[];
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{requests.push(r.url());if(!r.url().startsWith(base+'/'))external.push(r.url())});
  const heading=async text=>page.getByRole('heading',{name:text,exact:true}).waitFor({state:'visible'});
  const step=async(name,fn)=>{await fn();checks.push(name);console.log('WNBA_BROWSER_CHECK',name)};
  try{
    await step('mobile initial directory and manifest',async()=>{
      await page.goto(base+'/');await heading('Find a player');
      assert.equal(manifest.playerProfiles,read('players.json').length);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
    });
    await step('canonical player search and regular-season career',async()=>{
      await page.getByRole('textbox',{name:'Player name'}).fill('Diana Taurasi');
      await page.getByRole('button',{name:/Diana Taurasi/}).click();
      await heading('Diana Taurasi');
      await page.getByRole('cell',{name:'10,646',exact:true}).waitFor();
      await heading('Season breakdown');await heading('Game log');
      const select=page.locator('#content select').first();
      if(await select.locator('option[value="POST"]').count()){
        await select.selectOption('POST');
        await page.getByRole('heading',{name:/wnba_stats:.* · POST/}).waitFor();
        await select.selectOption('REG');
      }
      await page.screenshot({path:path.join(out,'player-mobile.png')});
    });
    await step('player game log opens individual box score',async()=>{
      await page.locator('section').filter({has:page.getByRole('heading',{name:'Game log',exact:true})}).getByRole('button',{name:/PTS/}).first().click();
      await page.getByText('Box score: selected',{exact:true}).waitFor();
      await page.getByRole('cell',{name:'Diana Taurasi',exact:true}).waitFor();
    });
    await step('provider-only player is explicitly distinguished',async()=>{
      await page.getByRole('navigation').getByRole('button',{name:'Players',exact:true}).click();await heading('Find a player');
      await page.getByRole('textbox',{name:'Player name'}).fill('Mai Yamamoto');
      await page.getByRole('button',{name:/Mai Yamamoto/}).click();
      await page.getByText('ESPN-only identity · excluded from canonical leaders',{exact:true}).waitFor();
    });
    await step('franchise relocation history and season records',async()=>{
      await page.getByRole('navigation').getByRole('button',{name:'Teams',exact:true}).click();await heading('Franchise history');
      await page.getByRole('button',{name:/Las Vegas Aces/}).click();await heading('Las Vegas Aces');
      await page.getByText(/Utah Starzz · 1997/).waitFor();await heading('Season records');
      await heading('Observed franchise player records');
      await page.screenshot({path:path.join(out,'franchise-mobile.png')});
    });
    await step('1997 season and withheld score remain visible',async()=>{
      await page.getByRole('navigation').getByRole('button',{name:'Seasons & games',exact:true}).click();await heading('Historical seasons');
      await page.getByRole('button',{name:/^1997 /}).click();await heading('1997');
      const data=read('seasons/1997.json');
      const target=data.games.find(g=>g.boxScoreStatus==='withheld');assert.ok(target);
      const gameButton=page.getByRole('button',{name:new RegExp(target.date+' .*withheld')});
      for(let i=0;i<10&&!(await gameButton.count());i++)await page.getByRole('button',{name:'Show more',exact:true}).click();
      await gameButton.first().click();
      await page.getByText('Box score: withheld',{exact:true}).waitFor();
      await page.getByText('No selected player box score. Missing values have not been invented.',{exact:true}).waitFor();
    });
    await step('synthetic missing-file failure is visible and recoverable',async()=>{
      await page.route('**/players.json',r=>r.fulfill({status:503,body:'synthetic unavailable'}));
      await page.getByRole('navigation').getByRole('button',{name:'Players',exact:true}).click();
      await page.getByRole('status').getByText(/Archive file unavailable/).waitFor();
      await page.unroute('**/players.json');
      await page.getByRole('navigation').getByRole('button',{name:'Players',exact:true}).click();await heading('Find a player');
    });
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    const report={status:'pass',checks,viewport:{width:390,height:844},pageErrors:errors,externalRequests:external,requestedFiles:[...new Set(requests.map(u=>new URL(u).pathname))],productionPromotionAllowed:false};
    fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
    console.log('WNBA_BROWSER_TEST',JSON.stringify(report));
  }finally{await browser.close();server.close();}
}
main().catch(e=>{console.error(e);server.close();process.exitCode=1;});
