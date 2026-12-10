import fs from 'node:fs';
const paths={NFL:'football/nfl',NBA:'basketball/nba',NHL:'hockey/nhl',MLB:'baseball/mlb',NCAAF:'football/college-football',NCAAB:'basketball/mens-college-basketball',WNBA:'basketball/wnba'};
const snapshot=JSON.parse(fs.readFileSync('review-data/scoreboards.json','utf8'));
const seasons=JSON.parse(fs.readFileSync('review-data/favorite-team-seasons.json','utf8'));
const report={generatedAt:new Date().toISOString(),leagues:{}};
const arr=x=>Array.isArray(x)?x:[];
async function get(u){const r=await fetch(u,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function completed(e){return (e.competitions?.[0]?.status?.type?.state||e.status?.type?.state)==='post'}
await Promise.all(Object.entries(paths).map(async ([l,path])=>{
 const candidates=[...arr(snapshot.leagues[l]?.events),...arr(seasons.teams[l]?.regular?.events),...arr(seasons.teams[l]?.post?.events)].filter(completed).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 const e=candidates[0];if(!e){report.leagues[l]={error:'No completed sample'};return}
 const c=e.competitions[0],expected=Object.fromEntries(c.competitors.map(x=>[x.homeAway,String(x.team?.id)]));
 try{
 const d=await get('https://site.api.espn.com/apis/site/v2/sports/'+path+'/summary?event='+e.id);
 const h=arr(d.header?.competitions).find(x=>String(x.id)===String(e.id));
 const actual=Object.fromEntries(arr(h?.competitors).map(x=>[x.homeAway,String(x.team?.id??x.id)]));
 if(String(d.header?.id)!==String(e.id)||actual.home!==expected.home||actual.away!==expected.away)throw Error('Event/team identity mismatch');
 const plays=arr(d.plays).length?arr(d.plays):arr(d.drives?.previous).flatMap(x=>arr(x.plays));
 const r={event:String(e.id),date:e.date,away:c.competitors.find(x=>x.homeAway==='away')?.team?.displayName,home:c.competitors.find(x=>x.homeAway==='home')?.team?.displayName,teamStats:arr(d.boxscore?.teams).map(x=>arr(x.statistics).length),playerGroups:arr(d.boxscore?.players).reduce((n,x)=>n+arr(x.statistics).length,0),plays:plays.length,coordinates:plays.filter(x=>Number.isFinite(x.coordinate?.x)&&Number.isFinite(x.coordinate?.y)).length,winProbability:arr(d.winprobability).length,scoringPlays:arr(d.scoringPlays).length,odds:arr(d.pickcenter).length};
 if(l==='NHL'){try{const relay=await get('https://man-cave-nhl-preview-relay.onrender.com/espn/'+e.id);r.tracking={ok:String(relay.espnId)===String(e.id)&&Array.isArray(relay.play?.plays),events:arr(relay.play?.plays).length}}catch(err){r.tracking={ok:false,error:err.message}}}
 if(l==='MLB'){try{const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(e.date));const s=await get('https://statsapi.mlb.com/api/v1/schedule?sportId=1&date='+day+'&hydrate=team');const code=x=>({CHW:'CWS',WSH:'WSH',WSN:'WSH',KC:'KC',SD:'SD',SDP:'SD',SF:'SF',SFG:'SF',TB:'TB',TBR:'TB',AZ:'ARI',ATH:'ATH',OAK:'ATH'}[x]||x);const away=code(c.competitors.find(x=>x.homeAway==='away')?.team?.abbreviation),home=code(c.competitors.find(x=>x.homeAway==='home')?.team?.abbreviation);const matches=arr(s.dates).flatMap(x=>arr(x.games)).filter(x=>code(x.teams?.away?.team?.abbreviation)===away&&code(x.teams?.home?.team?.abbreviation)===home&&Math.abs(Date.parse(x.gameDate)-Date.parse(e.date))<=90*60000);if(matches.length!==1)throw Error('No unique MLB match');const m=matches[0],feed=await get('https://statsapi.mlb.com/api/v1.1/game/'+m.gamePk+'/feed/live');r.tracking={ok:String(feed.gamePk)===String(m.gamePk),pitches:arr(feed.liveData?.plays?.allPlays).flatMap(x=>arr(x.playEvents)).filter(x=>x.isPitch).length}}catch(err){r.tracking={ok:false,error:err.message}}}
 report.leagues[l]=r;
 // Keep a compact real-response sample for browser regression tests.
 fs.mkdirSync('review-data/summary-samples',{recursive:true});
 fs.writeFileSync('review-data/summary-samples/'+l+'.json',JSON.stringify({event:e,summary:{header:d.header,boxscore:d.boxscore,plays:d.plays,drives:d.drives,scoringPlays:d.scoringPlays,winprobability:d.winprobability,pickcenter:d.pickcenter}}));
 console.log(l,JSON.stringify(r));
 }catch(err){report.leagues[l]={event:String(e.id),error:err.message};console.warn(l,err.message)}
}));
fs.writeFileSync('review-data/game-summary-verification.json',JSON.stringify(report));
if(!Object.values(report.leagues).some(x=>!x.error))throw Error('No summaries verified');
