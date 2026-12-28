import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {periodStats,periodBreak,offensiveKind,currentDriveStats,teamStory,reportedPlayActor} from '../nfl-cinematic-data.mjs';
import {currentCoach,currentCoachCount} from '../nfl-cinematic-coaches.mjs';
import {phaseData} from '../nfl-phase-data.mjs';
import {model} from '../nfl-field-model-r3.mjs';
const teams=['1','2'].map((id,i)=>({team:{id,abbreviation:i?'DEN':'BUF',displayName:i?'Broncos':'Bills',logos:[],color:'123456'},homeAway:i?'home':'away',score:i?'3':'7',linescores:[{value:i?3:7}],record:[{type:'total',summary:'1-0'}]}));
const p=(id,type,tid,yd,down=1,end=2,txt='')=>({id,type:{text:type},text:txt||type,statYardage:yd,start:{team:{id:tid},down,distance:10,possessionText:'BUF 25'},end:{team:{id:tid},down:end,distance:5,possessionText:'BUF 30'},period:{number:1},clock:{displayValue:'6:00'},scoringPlay:type==='Passing Touchdown'});
const p1=p('1','Rush','1',5),p2=p('2','Pass Incompletion','1',0,2,3),p3=p('3','Passing Touchdown','1',20,3,-1),np=p('4','Sack','1',-8,3,3,'Penalty - No Play'),p4=p('5','Rush','2',4),end=p('6','End Period','2',0);end.clock.displayValue='0:00';
const drive=(team,a,b,plays)=>({id:'d'+team,team:{id:team},start:{period:{number:1},clock:{displayValue:a}},end:{period:{number:1},clock:{displayValue:b}},timeElapsed:{displayValue:team==='1'?'9:00':'6:00'},plays});
const d={header:{id:'12345',season:{year:2026},competitions:[{date:'2026-12-25T18:00:00Z',status:{period:1,displayClock:'0:00',type:{state:'in',name:'STATUS_END_PERIOD'}},competitors:teams}]},drives:{previous:[drive('1','15:00','6:00',[p1,p2,p3,np]),drive('2','6:00','0:00',[p4,end])]}};
assert.equal(offensiveKind(np),null);
assert.deepEqual(currentDriveStats({plays:[p1,p2,np,end],yards:25,timeElapsed:{displayValue:'1:00'}}),{plays:2,yards:25,time:'1:00'});
assert.equal(currentDriveStats({offensivePlays:3,plays:[p1,p2]}).plays,3);
assert.deepEqual(periodBreak(d),{label:'END OF Q1',periods:[1]});
const recap=periodStats(d,[1]);
assert.equal(recap.teams[0].plays,3);assert.equal(recap.teams[0].totalYards,25);assert.equal(recap.teams[0].third,'1/1');
assert.equal(recap.teams[0].top,'9:00');assert.equal(recap.teams[1].top,'6:00');assert.equal(recap.teams[0].points,7);
assert.equal(periodStats(d,[3]),null);
assert.equal(periodStats({...d,drives:{}},[1]),null);
const late=structuredClone(d);late.header.competitions[0].status={period:2,displayClock:'14:59',type:{state:'in',name:'STATUS_IN_PROGRESS'}};assert.equal(periodBreak(late),null);
const half=structuredClone(d);half.header.competitions[0].status.type.name='STATUS_HALFTIME';assert.deepEqual(periodBreak(half).periods,[1,2]);
assert.equal(currentCoachCount,32);assert.equal(currentCoach('WAS',2026,'2026-12-28').name,'Dan Quinn');assert.equal(currentCoach('DEN',2025,'2025-12-28'),null);
assert.equal(model(d,'NFL','12345').periodRecap.label,'END OF Q1');
const final=structuredClone(d);final.header.competitions[0].status.type={state:'post',completed:false,name:'STATUS_CANCELED'};assert.equal(phaseData(final,'12345').phase,'unknown');
const fumbles=p('7','Fumble Recovery (Opponent)','1',0,1,1,'J.Allen pass short left to K.Shakir for 8 yards. FUMBLES, RECOVERED by DEN.');
assert.equal(offensiveKind(fumbles),'pass');
console.log('NFL cinematic synthetic: 20 assertions passed');
if(process.argv[2]){
 const x=JSON.parse(readFileSync(process.argv[2],'utf8')),m=periodStats(x,[1,2,3,4]),id=x.header.id;
 for(const t of m.teams){const a=x.boxscore.teams.find(team=>String(team.team.id)===t.id);const v=Object.fromEntries(a.statistics.map(s=>[s.name,s.displayValue]));assert.equal(String(t.plays),v.totalOffensivePlays);assert.equal(t.third.replace('/','-'),v.thirdDownEff);assert.equal(t.top,v.possessionTime);assert.equal(String(t.giveaways),v.turnovers);if(t.totalYards!=null)assert.equal(String(t.totalYards),v.totalYards);if(t.netPass!=null)assert.equal(String(t.netPass),v.netPassingYards);if(t.rushYards!=null)assert.equal(String(t.rushYards),v.rushingYards);console.log(t.id,'reconciled',t.plays,t.top,t.third,t.giveaways,'yardage',t.totalYards??'withheld conflicting reported yardage')}
 const phase=phaseData(x,id);assert.equal(phase.phase,'post');assert.equal(phase.teams.length,2);console.log('Verified final',phase.teams.map(t=>t.abbr+' '+t.score).join(' / '));
}