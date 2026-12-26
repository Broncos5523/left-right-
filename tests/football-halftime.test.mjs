import {test} from 'node:test';
import assert from 'node:assert/strict';
import {model,footballHalftime} from '../virtual-playing-surface-model-v2.mjs';

// Synthetic game-shaped fixtures test extraction, never enter the board feed.
function fixture(){
 const team=(id,abbreviation)=>({id,abbreviation,location:abbreviation,displayName:abbreviation,name:abbreviation,logo:'https://a.espncdn.com/i/teamlogos/nfl/500/'+abbreviation.toLowerCase()+'.png'});
 const teams=[team('4','CIN'),team('11','IND')];
 const group=(name,key,id,yards)=>({name,keys:[key],athletes:[{athlete:{id,displayName:'Player '+id,headshot:{href:'https://a.espncdn.com/i/headshots/nfl/players/full/'+id+'.png'}},stats:[String(yards)]}]});
 return {header:{id:'123456789',competitions:[{status:{period:2,displayClock:'0:00',type:{state:'in',name:'STATUS_HALFTIME',shortDetail:'Halftime'}},competitors:teams.map((t,i)=>({homeAway:i?'home':'away',team:t,score:i?'16':'20'}))}]},boxscore:{teams:teams.map(t=>({team:t,statistics:[{name:'totalYards',displayValue:'192'},{name:'netPassingYards',displayValue:'101'},{name:'rushingYards',displayValue:'91'},{name:'thirdDownEff',displayValue:'2-3'},{name:'turnovers',displayValue:'0'}]})),players:teams.map((t,i)=>({team:t,statistics:[group('passing','passingYards',String(10+i),106),group('rushing','rushingYards',String(20+i),38),group('receiving','receivingYards',String(30+i),35)]}))}};
}
const get=d=>footballHalftime(d,'NFL','123456789');
test('halftime uses same-game boxscore values and real athlete URLs',()=>{const h=get(fixture());assert.deepEqual(h.rows.map(r=>r.values[0]),['192','101','91','2 OF 3','0']);assert.deepEqual(h.leaders[1].map(p=>p.value),['106','38','35']);assert.ok(h.leaders[1].every(p=>p.headshot.startsWith('https://a.espncdn.com/')));});
test('halftime removes live down, spot, play cards and scoring trigger',()=>{const m=model(fixture(),'NFL','123456789');assert.ok(m.halftime);assert.equal(m.detail,'');assert.equal(m.position,null);assert.equal(m.ballSpot,null);assert.equal(m.drive,undefined);assert.equal(m.scoring,null);assert.deepEqual(m.featured,[]);});
test('third quarter resumes live mode and end-of-period is not guessed as halftime',()=>{for(const name of ['STATUS_IN_PROGRESS','STATUS_END_PERIOD']){const d=fixture();d.header.competitions[0].status.type={state:'in',name,shortDetail:'0:00 - 2nd'};assert.equal(get(d),null);}});
test('final games and other leagues never activate halftime',()=>{const d=fixture();d.header.competitions[0].status.type.completed=true;assert.equal(get(d),null);assert.equal(footballHalftime(fixture(),'NBA','123456789'),null);assert.equal(footballHalftime(fixture(),'NFL','other-game'),null);assert.ok(footballHalftime(fixture(),'CFB','123456789'));});
test('missing stats stay unknown while reported zeros remain zero',()=>{const d=fixture();d.boxscore={};const h=get(d);assert.ok(h.rows.every(r=>r.values.every(v=>v==='—')));assert.ok(h.leaders.flat().every(p=>p.value==='—'&&p.id===null));assert.equal(get(fixture()).rows[4].values[0],'0');});
test('boxscore order cannot swap away and home teams',()=>{const d=fixture();d.boxscore.teams.reverse();d.boxscore.players.reverse();assert.deepEqual(get(d),get(fixture()));});
test('category leader uses highest game yards, excludes DNP, and never season averages',()=>{const d=fixture(),g=d.boxscore.players[0].statistics[1];g.athletes.push({athlete:{id:'99',displayName:'Higher yards'},stats:['39']},{athlete:{id:'88',displayName:'Did not play'},didNotPlay:true,stats:['200']});assert.equal(get(d).leaders[0][1].id,'99');g.keys=['seasonRushingYards'];g.labels=['SEASON'];assert.equal(get(d).leaders[0][1].value,'—');});
