import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root='https://broncos5523.github.io/left-right-';
const files=['nba-cup-final-banner-20261211.css','receiver-diagnostics-v1.js','core-shadow-receiver-v1.js','shared-sports-sync-v1.js','receiver-maintenance-v1.js','command-center-2-controls.html','takeover-test-v1.js','game-wall-v47-home-screen.html','game-wall-v41-remote.js','left.html','right.html','analytics-tv.html','touchdown-fx-v1.js','game-day-fx-live-v1.js','team-board.html','football-personnel-nfl-engine.js','team-board-basketball-fx-v1-test.html','analytics-32-inch-nba-v3-locked.html','analytics-32-inch-ncaab-v4-full-lineup-preview.html','nhl-wing-enhancements-v1.js','basketball-game-clock-v1.js','mlb-board.js','football-board.js','football-six-panel-live-v1.js','analytics-32-inch-football-v5-live.html','analytics-32-inch-wnba-v1.html','realtime-nfl-feed-v1.js','analytics-32-inch-mlb-v1.html'];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
let ready=false;
for(let attempt=0;attempt<36;attempt++){
 try{
  await Promise.all(files.map(async path=>{
   const response=await fetch(root+'/'+path+'?fx-release='+process.env.GITHUB_SHA+'&verify='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(15000)});
   assert.equal(response.status,200,path);assert.equal(hash(Buffer.from(await response.arrayBuffer())),hash(fs.readFileSync(path)),path+' deployed release');
  }));
  ready=true;break;
 }catch(error){console.log('Waiting for the existing Pages deployment',attempt+1,String(error).slice(0,400));}
 await new Promise(resolve=>setTimeout(resolve,10000));
}
assert.ok(ready,'Current Game Day FX source has not published at the existing addresses');
console.log('PASS published Game Day FX source: controller, both wings, Analytics, touchdown detector, shared runtime and NFL wing banner engine match this release');
