import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {legacyVenue,legacyVenues,legacyRevision} from '../stadium-legacy-approved-art-v1.mjs';
assert.match(legacyRevision,/^[a-f0-9]{40}$/);
assert.equal(legacyVenues.length,375);
assert.equal(legacyVenues.filter(x=>x.league==='CFB').length,121);
assert.equal(legacyVenue('CFB','Alumni Stadium','Chestnut Hill, MA','BC')?.file,'BC.webp');
assert.match(legacyVenue('CFB','Alumni Stadium','Chestnut Hill, MA','BC')?.url,/assets\/stadium-approved\/legacy\/CFB\/BC\.webp$/);
assert.equal(legacyVenue('CFB','Alumni Stadium','Wrong City, MA','BC'),null);
assert.equal(legacyVenues.some(x=>x.league==='CFB'&&x.file==='USU.webp'),false);
assert.equal(legacyVenue('CBB','Gill Coliseum','Corvallis, OR','ORST')?.file,'ORST.webp');
assert.equal(legacyVenue('NHL','TD Garden','Boston, MA','BOS')?.file,'BOS.webp');
assert.equal(legacyVenue('NBA','TD Garden','Boston, MA','BOS')?.file,'BOS.webp');
assert.equal(legacyVenue('CBB','Gill Coliseum','Wrong City, OR','ORST'),null);
assert.equal(legacyVenue('CBB','Neutral Tournament Arena','Corvallis, OR','ORST'),null);
assert.equal(legacyVenue('MLB','Fenway Park','Boston, MA','BOS')?.file,'BOS.webp');
assert.equal(legacyVenue('MLB','Minute Maid Park','Houston, TX','HOU')?.file,'HOU.webp');
assert.equal(legacyVenue('MLB','Sutter Health Park','West Sacramento, CA','ATH')?.file,'ATH.webp');
assert.equal(legacyVenue('MLB','Oakland Coliseum','Oakland, CA','ATH')?.archiveHomeArt,true);
assert.equal(legacyVenue('MLB','Neutral Ballpark','Somewhere','ATH'),null);
assert.equal(legacyVenue('MLB','Tropicana Field','St. Petersburg, FL','TB')?.file,'TB.webp');
assert.equal(legacyVenue('MLB','George M. Steinbrenner Field','Tampa, FL','TB')?.archiveHomeArt,true);
assert.equal(legacyVenue('MLB','Tropicana Field','St. Petersburg, FL','BOS'),null);
console.log('PASS recovered approved legacy venue lookup and neutral-site safety');
const browser=await chromium.launch({headless:true});
const base='http://127.0.0.1:8765';
const mockFirebase='export const db={},auth={},ref=(db,path)=>path;export const signInAnonymously=async()=>{};export const onAuthStateChanged=(auth,cb)=>{queueMicrotask(()=>cb({uid:"fixture-only"}));return()=>{}};export function onValue(path,cb){window.__fixtureAssignment=v=>cb({val:()=>v});return()=>{}}';
try{
 for(const [w,h] of [[1920,1080],[2560,1080],[1600,1200],[1080,1920]]){
  const context=await browser.newContext({viewport:{width:1920,height:1080}});
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin===base){if(u.pathname.endsWith('/firebase.js'))return route.fulfill({contentType:'application/javascript',body:mockFirebase});return route.continue()}
   if(u.hostname==='site.api.espn.com'){const id=u.searchParams.get('event');return route.fulfill({json:{header:{id,competitions:[{date:'2026-12-15T21:00:00Z',competitors:[{homeAway:'away',team:{id:'1',displayName:'Arizona State Sun Devils',abbreviation:'ASU'}},{homeAway:'home',team:{id:'2',displayName:'Oregon State Beavers',abbreviation:'ORST'}}],status:{type:{state:'in'}}}]},gameInfo:{venue:{fullName:'Gill Coliseum',address:{city:'Corvallis',state:'OR'}}}},headers:{'access-control-allow-origin':'*'}})}
   if(u.hostname==='commons.wikimedia.org')return route.fulfill({json:{query:{pages:[{imageinfo:[{width:w,height:h,mime:'image/png',url:'https://upload.wikimedia.org/fixture.png',extmetadata:{LicenseShortName:{value:'CC0 1.0'},LicenseUrl:{value:'https://creativecommons.org/publicdomain/zero/1.0/'},Artist:{value:'Fixture'}}}]}]}},headers:{'access-control-allow-origin':'*'}});
   if(u.hostname==='raw.githubusercontent.com'&&u.pathname.endsWith('/assets/venues/CBB/ORST.webp'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="teal"/><rect x="0" y="0" width="15" height="15" fill="red"/></svg>'});
   return route.abort();
  });
  await p.goto(base+'/stadium-seven-league-no-crop-review.html');await p.waitForFunction(()=>typeof window.__fixtureAssignment==='function');
  await p.evaluate(()=>window.__fixtureAssignment({type:'analytics',eventId:'123456',league:'CBB'}));
  if(w>h){
   await p.waitForFunction(()=>document.querySelector('#stadium').dataset.photoDimensions);
   assert.equal(await p.locator('#stadium').evaluate(el=>el.dataset.artworkKind),'legacy-artwork');
   assert.match(await p.locator('#stadium').evaluate(el=>getComputedStyle(el).backgroundImage),/\/CBB\/ORST\.webp/);
   assert.match(await p.locator('.demo').textContent(),/APPROVED LEGACY VENUE ARTWORK/);
   for(const viewport of [{width:1920,height:1080},{width:3840,height:2160},{width:390,height:844}]){
    await p.setViewportSize(viewport);
    // Resize dispatch and layout occur asynchronously; wait for the exact fitted stage.
    await p.waitForFunction(({width,height})=>{const r=document.querySelector('#stadium').getBoundingClientRect(),scale=Math.min(width/1600,height/900);return Math.abs(r.width-1600*scale)<.1&&Math.abs(r.height-900*scale)<.1&&Math.abs(r.left-(width-r.width)/2)<.1&&Math.abs(r.top-(height-r.height)/2)<.1},viewport);
    const v=await p.locator('#stadium').evaluate(el=>{const s=getComputedStyle(el),r=el.getBoundingClientRect();return {size:s.backgroundSize,position:s.backgroundPosition,repeat:s.backgroundRepeat,dim:el.dataset.photoDimensions,ratio:r.width/r.height,w:r.width,h:r.height}});
    assert.equal(v.size,'contain');assert.equal(v.position,'50% 50%');assert.equal(v.repeat,'no-repeat');assert.equal(v.dim,w+'x'+h);assert.ok(Math.abs(v.ratio-16/9)<.001);assert.ok(v.w<=viewport.width+.1&&v.h<=viewport.height+.1,JSON.stringify({v,viewport}));
   }
  }else{await p.locator('.demo').filter({hasText:'VENUE PHOTO UNAVAILABLE'}).waitFor();await p.waitForFunction(()=>document.querySelector('#stadium').dataset.artworkKind==='generic');assert.match(await p.locator('#stadium').evaluate(el=>getComputedStyle(el).backgroundImage),/CBB-generic-venue\.png/);}
  assert.deepEqual(errors,[]);console.log('PASS photo '+w+'x'+h+' full-frame policy');await context.close();
 }
}finally{await browser.close()}
