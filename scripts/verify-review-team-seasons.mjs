import fs from 'node:fs';
const leagues={NFL:['football/nfl','7',2026],NBA:['basketball/nba','2',2027],NHL:['hockey/nhl','1',2027],MLB:['baseball/mlb','2',2026],NCAAF:['football/college-football','12',2026],NCAAB:['basketball/mens-college-basketball','12',2027],WNBA:['basketball/wnba','5',2026]};
const out={generatedAt:new Date().toISOString(),source:'ESPN',teams:{}};
async function get(url){const r=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function arr(x){return Array.isArray(x)?x:[]}
function compactEvent(e){const c=e.competitions?.[0];return {id:e.id,date:e.date,season:e.season,status:e.status,competitions:c?[{status:c.status,competitors:arr(c.competitors).map(x=>({homeAway:x.homeAway,team:x.team,score:x.score})),broadcasts:c.broadcasts}]:[]}}
await Promise.all(Object.entries(leagues).map(async ([l,[p,id,year]])=>{
const base='https://site.api.espn.com/apis/site/v2/sports/'+p+'/teams/'+id;
const req={info:base,regular:base+'/schedule?season='+year+'&seasontype=2',post:base+'/schedule?season='+year+'&seasontype=3',standings:'https://site.api.espn.com/apis/v2/sports/'+p+'/standings?season='+year,roster:base+'/roster?season='+year,statistics:base+'/statistics?season='+year+'&seasontype=2'};
const checks={},payload={id,year,checks};
await Promise.all(Object.entries(req).map(async ([k,url])=>{try{
const d=await get(url);const season=d.season?.year??d.season?.id??null;checks[k]={ok:true,season,keys:Object.keys(d)};
if(k==='info'&&String(d.team?.id)===id)payload.team=d.team;
if(['regular','post'].includes(k)&&String(season)===String(year))payload[k]={season:{year},events:arr(d.events).filter(e=>arr(e.competitions?.[0]?.competitors).some(x=>String(x.team?.id)===id)).map(compactEvent)};
if(k==='standings'){let entry;function walk(n,y){const sy=n?.season?.year??y;const hit=arr(n?.standings?.entries).find(x=>String(x.team?.id)===id&&String(x.season?.year??sy)===String(year));if(hit&&!entry)entry=hit;arr(n?.children).forEach(c=>walk(c,sy))}walk(d,season);if(entry)payload.entry=entry;}
if(k==='roster'){checks[k].players=arr(d.athletes).flatMap(x=>arr(x.items).length?x.items:[x]).filter(x=>x.id&&x.displayName).length}
}catch(e){checks[k]={ok:false,error:e.message}}}));
out.teams[l]=payload;console.log(l,JSON.stringify({year,regular:payload.regular?.events.length,post:payload.post?.events.length,standings:!!payload.entry,checks}));
}));
fs.mkdirSync('review-data',{recursive:true});fs.writeFileSync('review-data/favorite-team-seasons.json',JSON.stringify(out));
