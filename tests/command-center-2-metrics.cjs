const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../command-center-2-metrics.js');
test('missing values and empty strings stay unknown',()=>{
 for(const x of [null,undefined,'','  ',false,true,'—','not recorded'])assert.equal(M.number(x),null);
 assert.equal(M.number('0'),0);assert.equal(M.ratio(2,0),null);
 const [a]=M.basketball({fgm:4,fga:10,pts:10},{});assert.equal(a.efg,null);assert.equal(a.ts,null);assert.equal(a.offensiveRating,null);
 const [z]=M.basketball({fgm:0,fga:0,threeMade:0,fta:0,tov:0,orb:0,pts:0},{fga:0,fta:0,tov:0,orb:0,pts:0});assert.equal(z.offensiveRating,null);
});
test('four factors and TS use counting totals and correct denominators',()=>{
 const a={fgm:40,fga:90,threeMade:10,threeAtt:30,ftm:20,fta:25,pts:110,tov:12,orb:10,drb:30};
 const b={...a,pts:105,drb:35};const [v]=M.basketball(a,b);
 assert.equal(v.efg,.5);assert.equal(v.ts,110/(2*(90+.44*25)));assert.equal(v.possessions,103);assert.equal(v.turnoverRate,12/113);assert.equal(v.offensiveReboundRate,10/45);
 assert.equal(v.offensiveRating,11000/103);
});
test('situational success uses down and distance; missing plays excluded',()=>{
 const v=M.football([{y:4,down:1,dist:10,kind:'pass'},{y:5,down:2,dist:10,kind:'run'},{y:1,down:3,dist:1,kind:'run'},{y:null,down:1,dist:10}]);
 assert.equal(v.observed,3);assert.equal(v.successRate,2/3);assert.equal(v.distance[2].passRate,.5);assert.equal(M.football([]).successRate,null);
});
test('NHL blocked shots belong to shooter; duplicate events and shootouts excluded',()=>{
 const play={awayTeam:{id:1},homeTeam:{id:2},rosterSpots:[{playerId:11,teamId:1}],plays:[
  {eventId:1,typeDescKey:'blocked-shot',homeTeamDefendingSide:'left',details:{eventOwnerTeamId:2,shootingPlayerId:11,xCoord:-70,yCoord:10},situationCode:'1551'},
  {eventId:2,typeDescKey:'goal',homeTeamDefendingSide:'right',details:{eventOwnerTeamId:2,xCoord:-80,yCoord:0},situationCode:'1551'},
  {eventId:2,typeDescKey:'goal',details:{eventOwnerTeamId:2}},
  {eventId:3,typeDescKey:'goal',periodDescriptor:{periodType:'SO'},details:{eventOwnerTeamId:2}}
 ]};const v=M.hockey({play});assert.deepEqual(v.attempts,[1,1]);assert.deepEqual(v.unblocked,[0,1]);assert.equal(v.duplicates,1);assert.deepEqual(v.zoneShare,[.5,0,.5]);assert.deepEqual(v.battle,[null,null]);
});
test('same-name players and different leagues retain independent source identities',()=>{
 const base={name:'John Williams',kind:'player',provider:'ESPN',league:'NBA',id:'1'};
 const rows=M.dedupeHits([base,base,{...base,id:'2'},{...base,league:'NFL'},{...base,provider:'NBA Stats'}]);assert.equal(rows.length,4);
});
test('published season counting fields produce consistent browser career totals',()=>{
 const fs=require('node:fs'),path=require('node:path');
 for(const [league,id,points,threes]of [['wnba','585',10646,1447],['ncaab','32284',2635,414]]){
  const p=JSON.parse(fs.readFileSync(path.join(__dirname,'..','historical-data',league,'players',id.slice(-2)+'.json'),'utf8'))[id];const d=M.countingTotals(p.seasons);assert.equal(d.totalpoints,points);assert.equal(d.fg3m,threes);assert.ok(!('avgPoints' in d));
 }
 assert.equal(M.countingTotals([{stats:{'totals:points':'12'}},{stats:{'totals:points':null}}]).totalpoints,null);
});
