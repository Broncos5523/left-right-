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


/* Permanent regression reference: MIN/NE game reported by the TV operator.
   Read ESPN and the real shared relay; never send an assignment or replay a past event. */
const reportedEvent='401873109';
for(const [source,url] of [
 ['ESPN','https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+reportedEvent],
 ['shared relay','https://man-cave-nhl-preview-relay.onrender.com/sync/nfl/'+reportedEvent]
]){
 try{
  const packet=await json(url),summary=source==='ESPN'?packet:packet.summary;
  assert.equal(String(summary?.header?.id),reportedEvent);
  const actual=context.ManCaveFootballTurnoverFX.extract(summary,'nfl');
  const drives=[...(summary.drives?.previous||[]),...(summary.drives?.current?[summary.drives.current]:[])];
  const candidates=drives.flatMap(d=>(d.plays||[]).filter(p=>/intercept/i.test(String(p.type?.text||'')+' '+String(p.text||''))).map(p=>({drive:d.id,result:d.result,offense:d.team?.id,id:p.id,type:p.type?.text,text:p.text,period:p.period?.number,clock:p.clock?.displayValue})));
  console.log('PATRIOTS LIVE DIAGNOSTIC',source,JSON.stringify({event:reportedEvent,interceptions:candidates.slice(-8),detected:actual.map(e=>({id:e.id,kind:e.kind,team:e.abbr,name:e.name,clock:e.clock}))}));
  const confirmed=drives.filter(d=>/\binterception\b|\bINT\b/i.test([d.result?.text,d.result?.displayName,d.result?.abbreviation,d.result].filter(x=>typeof x==='string').join(' '))).flatMap(d=>(d.plays||[]).filter(p=>p.id&&/intercept/i.test(String(p.type?.text||'')+' '+String(p.text||''))&&!/no play|overturned|nullified|reversed|touchdown|penalty accepted/i.test(String(p.text||''))));
  for(const play of confirmed)assert.ok(actual.some(e=>e.id===String(play.id)),'Reported game confirmed interception missing: '+play.id);
 }catch(error){
  if(error.code==='ERR_ASSERTION')throw error;
  console.log('PATRIOTS LIVE DIAGNOSTIC',source,'feed unavailable:',String(error.message||error));
 }
}

try{
 const scoreboard=await json('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=20261210');
 const event=scoreboard.events?.find(e=>String(e.id)===reportedEvent),comp=event?.competitions?.[0];
 const summary=await json('https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+reportedEvent);
 console.log('PATRIOTS SITUATION DIAGNOSTIC',JSON.stringify({status:comp?.status,situation:comp?.situation,summarySituation:summary.situation,lastScoring:summary.scoringPlays?.slice(-3).map(p=>({id:p.id,type:p.type,text:p.text,start:p.start,end:p.end,clock:p.clock,period:p.period}))}));
}catch(e){console.log('PATRIOTS SITUATION DIAGNOSTIC unavailable',String(e.message||e))}

try{
 const s=await json('https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+reportedEvent);
 const drives=[...(s.drives?.previous||[]),...(s.drives?.current?[s.drives.current]:[])];
 const detected=context.ManCaveFootballTurnoverFX.extract(s,'nfl');
 const plays=drives.flatMap((d,i)=>(d.plays||[]).filter(p=>/fumble/i.test([p.type?.text,p.text,p.shortText].join(' '))).map(p=>({id:p.id,drive:d.id,result:d.result,offense:d.team?.id,nextTeam:drives[i+1]?.team?.id,type:p.type,text:p.text,clock:p.clock,period:p.period,start:p.start,end:p.end,wallclock:p.wallclock||p.wallClock||p.timeActual,detected:detected.find(e=>e.id===String(p.id))?.kind||null})));
 console.log('PATRIOTS FUMBLE AUDIT',JSON.stringify({status:s.header?.competitions?.[0]?.status,plays,detected:detected.filter(e=>e.kind==='fum').map(e=>({id:e.id,team:e.abbr,name:e.name,clock:e.clock,period:e.period}))}));
}catch(e){console.log('PATRIOTS FUMBLE AUDIT unavailable',String(e.message||e))}

try{
 const summary=await json('https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+reportedEvent);
 const comp=summary.header.competitions[0];
 const drives=[...(summary.drives?.previous||[]),...(summary.drives?.current?[summary.drives.current]:[])];
 const rows=(summary.scoringPlays||[]).map(p=>{const full=drives.flatMap(d=>d.plays||[]).find(x=>x.id===p.id);return {id:p.id,type:p.type,text:p.text,team:p.team,scoreValue:p.scoreValue,homeScore:p.homeScore,awayScore:p.awayScore,scoringPlay:p.scoringPlay,period:p.period,clock:p.clock,wallclock:full?.wallclock,fullHome:full?.homeScore,fullAway:full?.awayScore}});
 console.log('PATRIOTS SCORING AUDIT',JSON.stringify({scores:comp.competitors.map(c=>({id:c.team.id,homeAway:c.homeAway,score:c.score})),rows,detected:context.ManCaveTouchdownFX.extract(summary).map(x=>({id:x.id,kind:x.kind,tid:x.tid,points:x.points}))}));
}catch(e){console.log('PATRIOTS SCORING AUDIT unavailable',String(e.message||e))}
