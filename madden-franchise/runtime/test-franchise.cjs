'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const {parseCsv,validateRoster,buildModel,readPackets}=require('./franchise-model.cjs');
const {baseFromLink,validateSet,mergeVerifiedPackets}=require('./madden-gm.cjs');
const {render,shell,roles}=require('./franchise-view.cjs');
const {createService}=require('./franchise-server.cjs');
function actual(){
 const dir=process.env.MADDEN_PRIVATE_FIXTURE;
 if(!dir)return null;
 const packets=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir,'week2-export.json.gz')))).packets;
 const roster=validateRoster(fs.readFileSync(path.join(dir,'man-cave-madden-franchise-rosters-2026-12-31.csv'),'utf8'));
 return {packets,roster};
}
test('quoted CSV and line endings',()=>assert.deepEqual(parseCsv('A,B\r\nx,"y,z"\r\n"more ""quote""",c\n'),[{A:'x',B:'y,z'},{A:'more "quote"',B:'c'}]));
test('reject non-Madden origins, query and unintended path',()=>{for(const x of ['http://maddengm.com/wp-json/maddenscout/v1/league/a/export/rosters.csv','https://maddengm.com.evil.test/wp-json/maddenscout/v1/league/a/export/rosters.csv','https://maddengm.com/wp-json/maddenscout/v1/league/a/export/rosters.csv?key=bad','https://maddengm.com/other'])assert.throws(()=>baseFromLink(x));assert.equal(baseFromLink('https://maddengm.com/wp-json/maddenscout/v1/league/a/export/rosters.csv'),'https://maddengm.com/wp-json/maddenscout/v1/league/a/export/')});
test('reject incomplete roster',()=>assert.throws(()=>validateRoster('Team,Abbr,OVR\nDenver,DEN,99')));
test('reject incomplete data',()=>assert.throws(()=>buildModel([])));
test('private real export reconciles both played game status values & 18 interception co-leaders',{skip:!process.env.MADDEN_PRIVATE_FIXTURE},()=>{
 const {packets,roster}=actual(),m=buildModel(packets,roster);
 assert.equal(m.week,2);assert.equal(m.away.abbr,'JAX');assert.equal(m.home.abbr,'DEN');assert.equal(m.own.rosterCount,74);assert.equal(m.away.rosterCount,76);assert.equal(m.rosterAvailable,true);
 assert.equal(m.last.teamScore,20);assert.equal(m.verifiedWeek,1);assert.equal(m.own.stats.defTotalYds,187);assert.equal(m.away.stats.offTotalYds,450);
 assert.equal(m.leaders[0].leaders[0].name,'Joe Burrow');assert.equal(m.leaders[0].leaders[0].stats.passYds,386);assert.equal(m.leaders[3].leaders.length,2);assert.equal(m.leaders[6].leaders.length,18);assert.equal(m.playoff[0].teams.length,7);assert.equal(m.playoff[1].teams.length,7);
 const v=render('top-right',m,{},1);assert.match(v,/INTERCEPTIONS/);assert.match(v,/18 PLAYERS TIED/);assert.match(v,/NFL-generic-venue/);assert.match(v,/AFC PLAYOFF PICTURE/);
 for(const role of roles){const svg=render(role,m,{},0);assert.match(svg,/^<svg /);assert.ok(svg.endsWith('</svg>'));assert.ok(!svg.includes('NaN'));assert.match(shell(role),/rotate\(/)}
});
test('GM schedule is validated against standings and provider weekly stats not consumed',{skip:!process.env.MADDEN_GM_FIXTURE},()=>{
 const {packets}=actual(),p=process.env.MADDEN_GM_FIXTURE;
 const csv={rosters:fs.readFileSync(path.join(p,'madden-roster-refresh.csv'),'utf8'),schedule:fs.readFileSync(path.join(p,'madden-schedule.csv'),'utf8'),standings:fs.readFileSync(path.join(p,'madden-standings.csv'),'utf8')};
 const gm=validateSet(csv),m=buildModel(mergeVerifiedPackets(packets,gm),gm.roster);assert.equal(gm.schedule.length,272);assert.equal(m.leaders[0].leaders[0].stats.passYds,386);assert.equal(m.leaders[6].leaders.length,18);
 assert.throws(()=>validateSet({...csv,standings:csv.standings.replace('Jets,NYJ,1,0','Jets,NYJ,2,0')}));
});
test('local HTTP role isolation; no raw exports, URL or league link exposed',async()=>{
 let root=fs.mkdtempSync(path.join(os.tmpdir(),'madden-test-'));try{
 const a=actual();if(a){const d=path.join(root,'incoming');fs.mkdirSync(d);let idx={};for(const p of [...a.packets,{route:'manual/roster',receivedAt:new Date().toISOString(),data:{format:'maddengm-roster-csv-v1',csv:fs.readFileSync(path.join(process.env.MADDEN_PRIVATE_FIXTURE,'man-cave-madden-franchise-rosters-2026-12-31.csv'),'utf8')}}]){const key=crypto.createHash('sha256').update(p.route).digest('hex')+'.json';fs.writeFileSync(path.join(d,key),JSON.stringify(p.data));idx[p.route]={file:key,route:p.route,receivedAt:p.receivedAt}}fs.writeFileSync(path.join(d,'index.json'),JSON.stringify(idx));assert.ok(readPackets(root).length>0);}
 const service=createService({root,port:0});const {port}=await service.listen();const base='http://127.0.0.1:'+port;
 try{for(const role of roles){const r=await fetch(base+'/board?role='+role);assert.equal(r.status,a?200:503);if(a)assert.match(await r.text(),/Madden Franchise/);}
 assert.equal((await fetch(base+'/board?role=other')).status,400);assert.equal((await fetch(base+'/render?role=other')).status,400);assert.equal((await fetch(base+'/incoming/index.json')).status,404);assert.equal((await fetch(base+'/board',{method:'POST'})).status,405);const health=await fetch(base+'/health');const x=await health.json();assert.ok(Array.isArray(x.roles));
 if(a){for(const role of roles){const r=await fetch(base+'/render?role='+role);assert.equal(r.status,200);assert.match(await r.text(),/^<svg /)}}}
 finally{await service.close()}
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('team-only or unmatched future packets do not advance player leaderboard coverage',{skip:!process.env.MADDEN_PRIVATE_FIXTURE},()=>{
 const {packets,roster}=actual();
 const copy=JSON.parse(JSON.stringify(packets));
 const game=copy.find(p=>p.route.endsWith('/week/reg/2/schedules')).data.gameScheduleInfoList.find(g=>g.awayTeamId===777781268&&g.homeTeamId===777781252);
 game.status=2;game.awayScore=24;game.homeScore=27;
 const partial=copy.find(p=>p.route.endsWith('/week/reg/2/team'));
 partial.data.teamStatInfoList=[{teamId:game.awayTeamId,scheduleId:game.scheduleId,seasonIndex:0,weekIndex:1,offTotalYds:300},{teamId:game.homeTeamId,scheduleId:game.scheduleId,seasonIndex:0,weekIndex:1,offTotalYds:320}];
 copy.push({route:'test/week/reg/4/team',data:{teamStatInfoList:[{teamId:game.homeTeamId,scheduleId:98765,seasonIndex:0,weekIndex:3,offTotalYds:9999}]}});
 const m=buildModel(copy,roster);
 assert.equal(m.verifiedWeek,1);
 assert.equal(m.matchupVerifiedWeek,2);
 assert.equal(m.leaders[0].leaders[0].stats.passYds,386);
 assert.equal(m.own.stats.offTotalYds,572);
 assert.match(render('top-right',m,{},0),/PLAYER STATS VERIFIED THROUGH WEEK 1/);
 assert.match(render('bottom',m,{},0),/TEAM STATS VERIFIED THROUGH WEEK 2/);
});
