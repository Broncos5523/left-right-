import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {loadCbbCoach,validateCbbCoachPack} from './cbb-private-coaches.mjs';
const registry=JSON.parse(fs.readFileSync(new URL('./coach-headshots.json',import.meta.url)));
test('public page never fetches private coach art',async()=>{assert.equal(await loadCbbCoach('12','Tommy Lloyd',{locationRef:{hostname:'broncos5523.github.io',search:''},fetcher:()=>{throw Error('unexpected fetch')},fromStore:()=>{throw Error('unexpected store lookup')}}),null);assert.equal(await loadCbbCoach('12','Tommy Lloyd',{locationRef:{hostname:'broncos5523.github.io',search:'?privateCoachPreview=1'},fromStore:()=>{throw Error('unexpected store lookup')}}),null)});
test('review uses numeric team ID, never abbreviation',async()=>{assert.equal(await loadCbbCoach('12','Tommy Lloyd',{locationRef:{hostname:'127.0.0.1',search:'?privateCoachPreview=1'}}),'../assets/private-cbb-coaches/12.webp');assert.equal(await loadCbbCoach('ARIZ','Tommy Lloyd',{locationRef:{hostname:'127.0.0.1',search:'?privateCoachPreview=1'}}),null)});
test('rejects false roster name and partial pack',async()=>{await assert.rejects(validateCbbCoachPack({schema:1,league:'CBB',privateUseOnly:true,entries:[]},registry))});
const file=process.env.CBB_PRIVATE_PACK;
if(file){
 const pack=JSON.parse(fs.readFileSync(file));
 test('all 96 unique private portrait hashes and identities validate',async()=>{const rows=await validateCbbCoachPack(pack,registry);assert.equal(rows.length,96);assert.equal(new Set(rows.map(e=>e.key)).size,96);assert.ok(rows.every(r=>r.blob.type==='image/webp'))});
 test('changed coach name, duplicate and hash corruption rejected before storage',async()=>{const a=structuredClone(pack);a.entries[0].name='Other person';await assert.rejects(validateCbbCoachPack(a,registry));const b=structuredClone(pack);b.entries[1]=b.entries[0];await assert.rejects(validateCbbCoachPack(b,registry));const c=structuredClone(pack);c.entries[0].sha256='0'.repeat(64);await assert.rejects(validateCbbCoachPack(c,registry))});
}
