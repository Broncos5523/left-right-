import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const read=(l,p)=>JSON.parse(fs.readFileSync(path.join('historical-data',l,p),'utf8'));
const norms=s=>String(s).toLowerCase();
const pick=(l,name)=>{const list=read(l,'players-index.json');const x=list.find(r=>norms(r[1])===norms(name));assert.ok(x,l+' missing '+name);const id=x[0];return read(l,'players/'+(l==='mlb'?id.slice(0,2):id.slice(-2).padStart(2,'0'))+'.json')[id];};
test('MLB native archive',()=>{const m=read('mlb','manifest.json');assert.ok(m.players>24000);const d=pick('mlb','David Ortiz');assert.equal(d.stats.batting.career.HR,541);const t=read('mlb','franchises/BOS.json');assert.equal(t.leaders.HR[0][2],521);assert.ok(t.seasons.find(s=>s.year===2004).roster.some(r=>r[0]==='ortizda01'));});
test('NFL native archive',()=>{const m=read('nfl','manifest.json');assert.ok(m.players>10000);const d=pick('nfl','Tom Brady');assert.equal(d.sections.REG.totals.passing_tds,649);assert.ok([89214,89216].includes(d.sections.REG.totals.passing_yards));if(d.sections.REG.totals.passing_yards===89216)assert.ok(d.sourceDiscrepancies?.some(r=>r.referenceValue===89214));const t=read('nfl','teams/DEN.json');const s=t.seasons.find(r=>r.year===1998);assert.deepEqual([s.W,s.L,s.postW],[14,2,3]);});
for(const [l,name,teamName] of [['nba','LeBron James','Celtics'],['wnba','Diana Taurasi','Mercury'],['ncaab','Deandre Ayton','Arizona'],['ncaaf','Caleb Williams','Arizona']]){
 test(l+' native archive player and team integrity',()=>{
  const m=read(l,'manifest.json');assert.equal(m.league,l.toUpperCase());assert.ok(m.players>=100);assert.ok(m.playerSeasons.length>=2);assert.ok(m.teamSeasons.length>=2);
  const p=pick(l,name);assert.equal(p.name.toLowerCase(),name.toLowerCase());assert.ok(p.seasons.length>=2,name+' season records');assert.ok(p.seasons.some(r=>Object.values(r.stats).some(v=>v!==null&&v!=='')));
  const rows=read(l,'teams-index.json'),matches=rows.filter(r=>[r[1],...(r[2]||[])].some(v=>String(v).toLowerCase().includes(teamName.toLowerCase())));
  assert.ok(matches.length,teamName);const t=read(l,'teams/'+matches[0][0]+'.json');assert.equal(t.id,matches[0][0]);assert.ok(t.seasons.length>1);assert.ok(Object.keys(t.rosters).length>1);
  console.log('VERIFIED_NATIVE',l,JSON.stringify({players:m.players,teams:m.teams,firstYear:m.playerSeasons[0][0],lastYear:m.playerSeasons.at(-1)[0],player:p.name,playerSeasons:p.seasons.length,team:t.name,teamSeasons:t.seasons.length,leaderCategories:Object.keys(t.leaders),careerKeys:Object.keys(p.totals||{}),reportedCountingTotals:p.reportedCountingTotals||{}}));
  if(l==='nba')assert.ok(p.totals.regularseason.pts>35000);
  if(l==='ncaaf')assert.ok(p.totals.regularseason);
 });
}
test('NHL official historical data',async()=>{const r=await fetch('https://api-web.nhle.com/v1/player/8447400/landing',{signal:AbortSignal.timeout(25000)});assert.equal(r.status,200);const d=await r.json();assert.equal(d.lastName?.default,'Gretzky');assert.equal(d.careerTotals.regularSeason.points,2857);assert.equal(d.careerTotals.playoffs.points,382);});
