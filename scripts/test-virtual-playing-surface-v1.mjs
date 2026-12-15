import assert from 'node:assert/strict';
import {leagues,normalizeLeague,assignment,model} from '../virtual-playing-surface-model-v1.mjs';
const fixture=(state='in',situation={})=>({header:{id:'123456',competitions:[{competitors:[{homeAway:'home',team:{id:'2',displayName:'Home',abbreviation:'H'},score:'7'},{homeAway:'away',team:{id:'1',displayName:'Away',abbreviation:'A'},score:'0'}],status:{type:{state,shortDetail:'TEST'}},situation}]},plays:[{text:'Older play'},{text:'Latest play'}]});
assert.equal(normalizeLeague('NCAAF'),'CFB');assert.equal(normalizeLeague('NCAAB'),'CBB');
for(const l of Object.keys(leagues)){const m=model(fixture(),l,'123456');assert.equal(m.teams[0].id,'1');assert.equal(m.teams[1].id,'2');assert.equal(m.latest,'Latest play');assert.equal(m.surface,leagues[l][2]);assert.equal(m.position,null);assert.equal(m.baseState,null);assert.equal(model(fixture('pre'),l,'123456').latest,'Scheduled matchup');assert.throws(()=>model(fixture(),l,'999999'));assert.deepEqual(assignment({type:'analytics',eventId:'123456',league:l}),{id:'123456',league:l})}
assert.equal(assignment({type:'other',eventId:'123456',league:'NFL'}),null);
assert.equal(assignment({type:'analytics',eventId:'123456',league:'NHL'}),null);
assert.equal(assignment({type:'analytics',eventId:'bad',league:'NFL'}),null);
assert.equal(model(fixture('in',{downDistanceText:'3rd & 5',possessionText:'DEN 35'}),'NFL','123456').position,'DEN 35');
assert.deepEqual(model(fixture('in',{onFirst:true,onSecond:false,onThird:true,balls:2,strikes:1,outs:2}),'MLB','123456').baseState,[true,false,true]);
assert.equal(model(fixture('in',{onFirst:true}),'MLB','123456').baseState,null);
assert.deepEqual(model(fixture('in',{balls:9,strikes:null,outs:-1}),'MLB','123456').counts,{balls:null,strikes:null,outs:null});
assert.equal(model(fixture('post',{onFirst:true,onSecond:false,onThird:true}),'MLB','123456').baseState,null);
console.log('PASS: all six leagues, game identity, missing data, assignment and baseball occupancy fixtures');
