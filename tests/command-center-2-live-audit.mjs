import fs from 'node:fs';
import assert from 'node:assert/strict';
const paths={NFL:'football/nfl',NBA:'basketball/nba',NHL:'hockey/nhl',MLB:'baseball/mlb',WNBA:'basketball/wnba',NCAAF:'football/college-football',NCAAB:'basketball/mens-college-basketball'};
const events={NFL:'401873041',NBA:'401910015',NHL:'401892739',MLB:'401817089',WNBA:'401918022',NCAAF:'401856864',NCAAB:'401909742'};
const rows=[],fixtures={};fs.mkdirSync('review-evidence',{recursive:true});
async function get(url){const start=performance.now();try{const r=await fetch(url,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('HTTP '+r.status);return {ok:true,ms:Math.round(performance.now()-start),url,data:await r.json()}}catch(e){return {ok:false,ms:Math.round(performance.now()-start),url,error:e.message}}}
await Promise.all(Object.entries(paths).map(async([league,path])=>{
 const [scores,summary,news,standings,leaders]=await Promise.all([
  get('https://site.api.espn.com/apis/site/v2/sports/'+path+'/scoreboard?limit=1000'),get('https://site.api.espn.com/apis/site/v2/sports/'+path+'/summary?event='+events[league]),get('https://site.api.espn.com/apis/site/v2/sports/'+path+'/news?limit=25'),get('https://site.api.espn.com/apis/v2/sports/'+path+'/standings'),get('https://site.api.espn.com/apis/site/v3/sports/'+path+'/leaders')]);
 const d=summary.data||{};assert.ok(summary.ok&&String(d.header?.id)===events[league],league+' source identity failed');fixtures[league]=d;
 rows.push({league,eventId:events[league],eventDate:d.header?.competitions?.[0]?.date,sourceChecks:[scores,summary,news,standings,leaders].map(({data,...x})=>x),currentScoreboardEvents:scores.data?.events?.length||0,fields:{teamBox:d.boxscore?.teams?.length||0,playerBox:d.boxscore?.players?.length||0,teamStatFields:d.boxscore?.teams?.map(x=>({teamId:x.team?.id,fields:x.statistics?.map(s=>s.name)||[]})),plays:d.plays?.length||0,drives:d.drives?.previous?.length||0,leaders:d.leaders?.length||0,winProbability:d.winprobability?.length||0,injuryTeams:d.injuries?.length||0,odds:d.pickcenter?.length||0,articles:news.data?.articles?.length||0}});
}));
const services=await Promise.all([get('https://man-cave-xfinity-bridge.broncos5523.workers.dev/health'),get('https://man-cave-nhl-preview-relay.onrender.com/espn/'+events.NHL)]);
fs.writeFileSync('review-evidence/real-feed-fixtures.json',JSON.stringify(fixtures));
fs.writeFileSync('review-evidence/live-source-audit.json',JSON.stringify({retrievedAt:new Date().toISOString(),note:'Actual public provider responses. Retrieval time is not the upstream update time. Missing fields remain unavailable. No authenticated commands or TV playback were tested here.',leagues:rows.sort((a,b)=>a.league.localeCompare(b.league)),services:services.map(({data,...x})=>({...x,keys:data?Object.keys(data):[],gameId:data?.play?.id,espnId:data?.espnId}))},null,2));
console.log('LIVE SOURCE AUDIT',rows.map(x=>x.league+': '+x.fields.plays+' plays, '+x.fields.playerBox+' player boxes').join('; '));
