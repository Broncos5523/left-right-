import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import fs from 'node:fs';

for (const [name, engine] of [['Chromium',chromium],['WebKit',webkit]]) test(name+' mobile combined historical controller',async()=>{
  const browser=await engine.launch({headless:true});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    await page.addInitScript(()=>sessionStorage.setItem('mcsb2-intro','1'));
    await page.goto('http://127.0.0.1:8765/command-center-2-review.html',{waitUntil:'domcontentloaded'});
    const manifestLink=await page.locator('link[rel="manifest"]').getAttribute('href');
    assert.equal(manifestLink,'./command-center-2-review.webmanifest');
    const manifest=JSON.parse(fs.readFileSync(manifestLink,'utf8'));
    assert.equal(manifest.start_url,'./command-center-2-review.html');
    assert.equal(manifest.id,'./command-center-2-review.html');
    assert.equal(JSON.parse(fs.readFileSync('command-center-2.webmanifest','utf8')).start_url,'./command-center-2-preview.html');
    const modal=page.locator('#modal');
    async function open(selector,heading,expected){
      await page.locator(selector).first().click();
      try{await modal.getByRole('heading',{name:heading,exact:true}).waitFor({timeout:10000})}catch(e){console.log('Modal diagnostics',selector,await modal.innerText(),errors);throw e}
      if(expected)await modal.getByText(expected,{exact:false}).first().waitFor({timeout:15000});
      assert.equal(await modal.locator('[data-close]').count(),1);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
      assert.equal(overflow,false,'page must not horizontally overflow on mobile');
      await modal.locator('[data-close]').click();
      await modal.waitFor({state:'hidden'});
    }
    await open('[data-championship-open]','Championship history','88 matching seasons');
    await open('[data-pro-champ-open]','Professional championship history','60 matching titles');
    await open('[data-cfb-champ-open]','College football championship history','390 matching selections');
    const careers=JSON.parse(fs.readFileSync('historical-data/selected-careers/archive.json','utf8'));
    const careerCoverage=careers.profiles.length+' of '+careers.requested+' source articles imported';
    await open('[data-selected-career-open]','Historical career tables',careerCoverage);
    await page.locator('[data-selected-career-open]').first().click();
    await modal.getByText(careerCoverage,{exact:false}).waitFor();
    await modal.locator('#selectedCareerQuery').fill('John Elway');
    await modal.locator('#selectedCareerForm button[type=submit]').click();
    await modal.locator('[data-selected-career="John_Elway"]').click();
    await modal.getByRole('heading',{name:'John Elway',exact:true}).waitFor();
    assert.ok(await modal.locator('table').count()>0);
    await modal.locator('[data-close]').click();
    await open('[data-annual-leaders]','Historical football league leaders','95 matching leader records');
    await open('[data-mvp-open]','Historical award winners','71 matching awards');
    await open('[data-mlb-awards-open]','MLB historical awards','212 matching award records');
    if(fs.existsSync('historical-data/awards/extended.json'))await open('[data-extended-awards-open]','Extended award history','matching awards');
    if(fs.existsSync('historical-data/honors/expanded-halls.json'))await open('[data-expanded-hall-open]','Expanded Hall of Fame','matching induction records');
    if(fs.existsSync('historical-data/honors/retired-numbers.json'))await open('[data-retired-numbers-open]','Retired jersey numbers','164 matching honors');
    if(fs.existsSync('historical-data/coaches/mlb-managers.json'))await open('[data-manager-history-open]','Baseball managerial careers','931 matching managers');
    const coaches=fs.existsSync('historical-data/coaches/selected-coaches.json')?JSON.parse(fs.readFileSync('historical-data/coaches/selected-coaches.json','utf8')):null;
    const coachCoverage=coaches?coaches.profiles.length+' of '+coaches.requested+' source articles imported':'';
    if(coaches)await open('[data-selected-coach-open]','Historical coaching careers',coachCoverage);
    if(fs.existsSync('historical-data/coaches/selected-coaches.json')){
      await page.locator('[data-selected-coach-open]').first().click();
      await modal.getByText(coachCoverage,{exact:false}).waitFor();
      await modal.locator('#selectedCoachQuery').fill('Mike Shanahan');
      await modal.locator('#selectedCoachForm button[type=submit]').click();
      await modal.locator('[data-selected-coach="Mike_Shanahan"]').click();
      await modal.getByRole('heading',{name:'Mike Shanahan',exact:true}).waitFor();
      assert.ok(await modal.locator('table').count()>0);
      await modal.locator('[data-close]').click();
    }
    assert.deepEqual(errors,[],'unexpected uncaught browser errors');
  }finally{await browser.close()}
});
