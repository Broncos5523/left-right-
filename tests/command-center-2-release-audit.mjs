import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../command-center-2-preview.html',import.meta.url),'utf8');
const js=html.split('<script>')[1].split('</script>')[0];
const paths={NFL:'football/nfl',NBA:'basketball/nba',NHL:'hockey/nhl',MLB:'baseball/mlb',WNBA:'basketball/wnba',NCAAF:'football/college-football',NCAAB:'basketball/mens-college-basketball'};
const fixtures={NFL:'401873041',NBA:'401910015',NHL:'401892739',MLB:'401817089',WNBA:'401918022',NCAAF:'401856864',NCAAB:'401909742'};
const site='https://site.api.espn.com/apis/site/v2/sports/';
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(25000),headers:{'User-Agent':'ManCaveSportsBook/2.0 personal integration audit'}});assert.equal(r.status,200,url);return r.json()}
test('controller compiles and permanent artwork exists',()=>{new vm.Script(js);assert.ok(fs.statSync(new URL('../assets/gamecenter/command-center-approved.jpg',import.meta.url)).size>10000);assert.ok(html.includes('ccResearchPage'));assert.ok(html.includes('ccStatLab'));assert.ok(html.includes('ccTracking'));});
for(const [l,path] of Object.entries(paths)){
 test(l+' ESPN directory and historical summary',async()=>{const [directory,d]=await Promise.all([fetchJSON(site+path+'/teams?limit=500'),fetchJSON(site+path+'/summary?event='+fixtures[l])]);const teams=directory.sports?.flatMap(x=>x.leagues||[]).flatMap(x=>x.teams||[])||[];assert.ok(teams.length>1,l+' directory empty');assert.equal(String(d.header?.id),fixtures[l]);assert.equal(d.header?.competitions?.[0]?.competitors?.length,2);console.log('COVERAGE',l,JSON.stringify({teams:teams.length,teamBox:d.boxscore?.teams?.length||0,playerBox:d.boxscore?.players?.length||0,plays:d.plays?.length||0,drives:d.drives?.previous?.length||0}));const team=teams[0].team;const roster=await fetchJSON(site+path+'/teams/'+team.id+'/roster');const athletes=(roster.athletes||[]).flatMap(a=>Array.isArray(a.items)?a.items:[a]);assert.ok(athletes.some(a=>a.id&&a.displayName),l+' roster empty');console.log('ROSTER',l,athletes.length);});
}
test('ESPN athlete endpoints and response shapes',async()=>{for(const [l,id] of [['NFL','14876'],['NBA','1966']]){for(const type of ['overview','stats','gamelog']){const d=await fetchJSON('https://site.web.api.espn.com/apis/common/v3/sports/'+paths[l]+'/athletes/'+id+'/'+type);assert.ok(d&&typeof d==='object');console.log('ATHLETE_SHAPE',l,type,JSON.stringify({keys:Object.keys(d),category:d.categories?.[0]&&Object.keys(d.categories[0]),firstStat:d.categories?.[0]?.statistics?.[0]&&Object.keys(d.categories[0].statistics[0]),statistics:d.statistics&&Object.keys(d.statistics),season:d.seasonTypes?.[0]&&Object.keys(d.seasonTypes[0])}));}}});
test('MLB official draft and leaders',async()=>{const [d,r]=await Promise.all([fetchJSON('https://statsapi.mlb.com/api/v1/draft/2024'),fetchJSON('https://statsapi.mlb.com/api/v1/stats/leaders?leaderCategories=homeRuns&statGroup=hitting&season=2024&sportId=1&leaderGameTypes=R&limit=5')]);assert.ok(d.drafts?.rounds?.some(x=>x.picks?.length));assert.ok(r.leagueLeaders?.some(x=>x.leaders?.length));console.log('MLB_DRAFT_SHAPE',Object.keys(d.drafts.rounds[0].picks[0]));});
test('NHL official draft and season leaders',async()=>{const [d,r]=await Promise.all([fetchJSON('https://api-web.nhle.com/v1/draft/picks/2024/1'),fetchJSON('https://api-web.nhle.com/v1/skater-stats-leaders/20242025/2?categories=points&limit=5')]);assert.ok(d.picks?.length);assert.ok(r.points?.length);console.log('NHL_DRAFT_SHAPE',Object.keys(d.picks[0]));});
test('Wikimedia encyclopedia search',async()=>{const d=await fetchJSON('https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=John%20Elway&srlimit=3&format=json&origin=*');assert.ok(d.query?.search?.some(x=>x.title==='John Elway'));});

test('Universal search resolves named historical athletes and teams',async()=>{
 const parseSource=js.slice(js.indexOf('const ccLeagueAliases='),js.indexOf('async function ccGlobalSearch'));
 const parse=new Function('const arr=v=>Array.isArray(v)?v:[];'+parseSource+';return ccSearchResults')();
 for(const [query,needle,league,kind] of [['John Elway','Elway','NFL','player'],['Denver Broncos','Broncos','NFL','team'],['Larry Bird','Bird','NBA','player'],['Wayne Gretzky','Gretzky','NHL','player'],['David Ortiz','Ortiz','MLB','player']]){
  const d=await fetchJSON('https://site.web.api.espn.com/apis/search/v2?query='+encodeURIComponent(query)+'&limit=40');
  console.log('SEARCH_SHAPE',query,JSON.stringify((d.results||[]).map(g=>({type:g.type,keys:Object.keys(g),sample:(g.contents||g.items||[]).slice(0,1).map(x=>({keys:Object.keys(x),uid:x.uid,displayName:x.displayName,defaultLeague:x.defaultLeague,link:x.link,href:x.href}))}))).slice(0,3500));
  const hits=parse(d);assert.ok(hits.some(x=>x.name.includes(needle)&&x.l===league&&x.kind===kind),query+' did not resolve');
 }
});
test('Historical NFL schedule and roster season identity',async()=>{
 const path=site+'football/nfl/teams/7';
 const [s,r]=await Promise.all([fetchJSON(path+'/schedule?season=1998&seasontype=2'),fetchJSON(path+'/roster?season=1998')]);
 console.log('HISTORICAL_SHAPE',JSON.stringify({scheduleSeason:s.season,events:s.events?.length,firstScore:s.events?.[0]?.competitions?.[0]?.competitors?.[0]?.score,rosterSeason:r.season,rosterCount:(r.athletes||[]).flatMap(a=>Array.isArray(a.items)?a.items:[a]).length}));
 const confirmed=String(s.season?.year)==='1998';if(confirmed)assert.ok(s.events?.length);else {assert.ok(js.includes('String(d.season?.year)!==String(y)'));console.log('HISTORICAL_COVERAGE_LIMIT', 'ESPN returned wrong season; UI explicitly withholds it');}assert.ok(js.includes('Roster season not confirmed by provider'));
});
test('NHL official franchise career leaders',async()=>{
 const f=await fetchJSON('https://records.nhl.com/site/api/franchise?limit=100');
 const list=Array.isArray(f)?f:f.data;const b=list.find(x=>x.teamAbbrev==='BOS'||x.fullName==='Boston Bruins');assert.ok(b?.id);
 const d=await fetchJSON('https://records.nhl.com/site/api/skater-career-scoring-regular-season?cayenneExp='+encodeURIComponent('franchiseId='+b.id)+'&sort='+encodeURIComponent('[{"property":"points","direction":"DESC"}]')+'&limit=10');
 console.log('NHL_RECORD_SHAPE',JSON.stringify({franchise:b,first:d.data?.[0]}).slice(0,3500));assert.ok(d.data?.length);
});

test('Historical NFL nflverse fallback returns real regular season games',async()=>{
 const r=await fetch('https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv',{signal:AbortSignal.timeout(30000)});assert.equal(r.status,200);const text=await r.text();const lines=text.trim().split(/\r?\n/);const header=lines[0].split(',');for(const k of ['season','game_type','away_team','home_team','away_score','home_score'])assert.ok(header.includes(k));const parse=new Function(js.slice(js.indexOf('function ccCSV('),js.indexOf('async function ccNflArchive'))+';return ccCSV')();const rows=lines.slice(1).map(l=>Object.fromEntries(parse(l).map((v,i)=>[header[i],v]))).filter(x=>x.season==='2023'&&x.game_type==='REG'&&(x.away_team==='DEN'||x.home_team==='DEN')&&x.away_score!==''&&x.home_score!=='');assert.equal(rows.length,17);console.log('NFLVERSE_DEN_2023',rows.length);
});
test('NHL franchise seasons source matches team and regular-season identity',async()=>{
 const d=await fetchJSON('https://records.nhl.com/site/api/franchise-season-results?cayenneExp='+encodeURIComponent('franchiseId=6 and gameTypeId=2')+'&limit=200');
 const rows=d.data||[];assert.ok(rows.some(x=>Number(x.franchiseId)===6&&Number(x.gameTypeId)===2&&String(x.seasonId)==='20232024'&&Number(x.gamesPlayed)===82));console.log('NHL_SEASON_ROWS',rows.length);
});

test('Published SABR archive: career totals and franchise history',()=>{
 const read=p=>JSON.parse(fs.readFileSync(new URL('../historical-data/mlb/'+p,import.meta.url),'utf8'));
 const m=read('manifest.json');assert.ok(m.players>=24000);assert.ok(m.franchises>=200);
 const ortiz=read('players/or.json').ortizda01;assert.equal(ortiz.stats.batting.career.HR,541);assert.ok(ortiz.stats.batting.seasons.length>=20);
 const bos=read('franchises/BOS.json');assert.equal(bos.seasons[0].year,1901);assert.equal(bos.seasons.at(-1).year,2025);assert.equal(bos.leaders.HR[0][1],'Ted Williams');assert.equal(bos.leaders.HR[0][2],521);assert.ok(bos.seasons.find(s=>s.year===2004).roster.some(x=>x[0]==='ortizda01'));
});
test('Official NHL historical player search, season and playoff career totals',async()=>{
 const search=await fetchJSON('https://search.d3.nhle.com/api/v1/search/player?culture=en-us&limit=50&q=Wayne%20Gretzky');
 const p=search.find(x=>x.name==='Wayne Gretzky');assert.ok(p?.playerId);
 const d=await fetchJSON('https://api-web.nhle.com/v1/player/'+p.playerId+'/landing');assert.equal(String(d.playerId),String(p.playerId));assert.equal(d.careerTotals?.regularSeason?.points,2857);assert.equal(d.careerTotals?.playoffs?.points,382);assert.ok(d.seasonTotals?.some(x=>x.leagueAbbrev==='NHL'&&x.gameTypeId===2));console.log('NHL_GRETZKY_VERIFIED',d.careerTotals.regularSeason.points);
});
