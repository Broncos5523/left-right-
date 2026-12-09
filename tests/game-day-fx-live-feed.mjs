// Read-only schema check against recent official ESPN summaries. No TV commands.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const context=vm.createContext({console});
for(const file of ['touchdown-fx-v1.js','nhl-goal-fx-v1.js'])vm.runInContext(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'),context);
async function json(url){const response=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('ESPN HTTP '+response.status);return response.json();}
for(const sport of ['football/nfl','hockey/nhl']){
 let verified=false;
 for(let offset=0;offset<9&&!verified;offset++){
  const date=new Date(Date.now()-offset*86400000).toISOString().slice(0,10).replaceAll('-','');
  const board=await json('https://site.api.espn.com/apis/site/v2/sports/'+sport+'/scoreboard?dates='+date);
  const finals=(board.events||[]).filter(x=>x.status?.type?.state==='post').slice(0,4);
  for(const event of finals){
   const summary=await json('https://site.api.espn.com/apis/site/v2/sports/'+sport+'/summary?event='+encodeURIComponent(event.id));
   assert.equal(String(summary.header?.id),String(event.id));
   const fx=sport==='football/nfl'?context.ManCaveTouchdownFX:context.ManCaveNHLGoalFX;
   const plays=sport==='football/nfl'?fx.extract(summary):fx.read(summary)?.events||[];
   if(!plays.length)continue;
   assert.ok(plays.every(x=>x.id&&x.tid&&x.abbr&&x.logo));
   assert.equal(fx.detector().ingest(summary).length,0,'Opening a completed game must not celebrate historical scores');
   console.log('PASS official ESPN summary',sport,'event='+event.id,'scoringPlays='+plays.length,'historicalReplay=none');verified=true;break;
  }
 }
 assert.ok(verified,'No recent '+sport+' scoring summary could be verified');
}
