import test from 'node:test';
import assert from 'node:assert/strict';
const base='https://site.web.api.espn.com/apis/common/v3/sports/';
const site='https://site.api.espn.com/apis/site/v2/sports/';
async function get(url){const r=await fetch(url,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
const players=[['NFL','football/nfl','6470','John Elway'],['NBA','basketball/nba','2335','Larry Bird'],['NBA','basketball/nba','4141','Bill Russell'],['NCAAF','football/college-football',null,'Barry Sanders'],['NCAAB','basketball/mens-college-basketball',null,'Lew Alcindor']];
for(const [league,path,provided,name] of players)test(league+' historical ESPN '+name,async()=>{
 const d=await get('https://site.web.api.espn.com/apis/search/v2?query='+encodeURIComponent(name)+'&limit=40');
 const hits=(d.results||[]).filter(g=>g.type==='player').flatMap(g=>g.contents||[]).filter(x=>x.link?.web?.includes('/'+(league==='NCAAF'?'college-football':league==='NCAAB'?'mens-college-basketball':league.toLowerCase())+'/')&&x.displayName===name);
 const id=hits.length===1?hits[0].uid?.match(/~a:(\d+)/)?.[1]:null;
 if(!id){console.log('COVERAGE_GAP',name,'No exact league-specific search identity');return}
 const s=await get(base+path+'/athletes/'+id+'/stats');const cats=(s.categories||[]).map(c=>({name:c.name,labels:c.labels,years:(c.statistics||[]).map(x=>x.season?.year||x.season?.displayName),totals:c.totals}));
 console.log('EARLY_PLAYER',JSON.stringify({name,id,categories:cats}).slice(0,7000));
 if(!cats.some(c=>c.years.some(Boolean)))console.log('COVERAGE_GAP',name,'No season rows');
});
test('Probe historical NBA SportsDataverse season files',async()=>{
 for(const y of [1947,1957,1967,1977,1987,1996]){
 const u='https://github.com/sportsdataverse/sportsdataverse-data/releases/download/nba_stats_player_season_stats/player_season_stats_'+y+'.csv';
 const r=await fetch(u,{method:'HEAD',signal:AbortSignal.timeout(20000)});console.log('NBA_YEAR_ASSET',y,r.status);
 }
});
test('Probe official NBA historical career API',async()=>{
 const url='https://stats.nba.com/stats/playercareerstats?LeagueID=00&PerMode=Totals&PlayerID=78049';
 try{const r=await fetch(url,{signal:AbortSignal.timeout(15000),headers:{'User-Agent':'Mozilla/5.0','Referer':'https://www.nba.com/','Origin':'https://www.nba.com','Accept':'application/json'}});console.log('NBA_OFFICIAL_HTTP',r.status);if(r.ok){const d=await r.json();console.log('NBA_OFFICIAL_SETS',JSON.stringify((d.resultSets||[]).map(s=>({name:s.name,headers:s.headers,first:s.rowSet?.[0],count:s.rowSet?.length}))).slice(0,8000));}}catch(e){console.log('NBA_OFFICIAL_UNAVAILABLE',e.message)}
});
test('Probe NHL historical franchise roster',async()=>{
 for(const season of ['19241925','19691970']){try{const d=await get('https://api-web.nhle.com/v1/roster/BOS/'+season);console.log('NHL_ROSTER',season,Object.values(d).flatMap(x=>Array.isArray(x)?x:[]).length)}catch(e){console.log('NHL_ROSTER_GAP',season,e.message)}}
});
