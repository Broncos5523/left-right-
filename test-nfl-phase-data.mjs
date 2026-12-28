import fs from 'node:fs';import assert from 'node:assert/strict';import {phaseData} from './nfl-phase-data.mjs';
const team=(id,abbr,homeAway)=>({team:{id,abbreviation:abbr,displayName:abbr},homeAway,score:'7',record:[{type:'total',summary:'7-7'}],linescores:[{displayValue:'7'}]});
const data={header:{id:'12345',competitions:[{status:{type:{state:'pre'}},competitors:[team('1','CIN','away'),team('2','IND','home')]}]}};
let p=phaseData(data,'12345');assert.equal(p.phase,'pre');assert.ok(p.teams.every(t=>t.record==='7-7'&&t.score===null&&t.drives===null));assert.throws(()=>phaseData(data,'wrong'));
data.header.competitions[0].status.type={state:'post',name:'STATUS_CANCELED',completed:true};p=phaseData(data,'12345');assert.equal(p.phase,'unknown');assert.ok(p.teams.every(t=>t.score===null));
data.header.competitions[0].status.type={state:'post',name:'STATUS_FINAL',completed:true};p=phaseData(data,'12345');assert.equal(p.phase,'post');assert.ok(p.teams.every(t=>t.score==='7'));
for(const arg of process.argv.slice(2)){const d=JSON.parse(fs.readFileSync(arg)),phase=phaseData(d,d.header.id);console.log('Actual summary',d.header.id,phase.phase,phase.teams.map(t=>[t.abbr,t.record,t.score,t.quarters.length]))}
console.log('NFL phase tests: actual state, singular record, missing/stale data, canceled and wrong ID guards passed');
