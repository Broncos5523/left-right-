import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {route,approvedAsset,scenes,sides} from '../upper-board-route-review.mjs';
const require=createRequire(import.meta.url);
const {createServer,normalizeAssignment}=require('../upper-tv-gateway-six-sport-preview.cjs');
const catalog=JSON.parse(await readFile(new URL('../review-data/upper-scene-artwork-v1.json',import.meta.url),'utf8'));
const id='401921737',sports=['NFL','CFB','NBA','CBB','WNBA','NHL','MLB'];
for(const league of sports)for(const side of sides)test('route '+league+' '+side,()=>{const r=route({type:'analytics',league,eventId:id},null,null,side);assert.equal(r.mode,'sports');assert.equal(r.event,id);assert.equal(r.league,league)});
for(const scene of scenes)for(const side of sides)test('approved artwork bytes '+scene+' '+side,async()=>{const a=approvedAsset(catalog,scene,side);assert.ok(a);const bytes=await readFile(new URL('../'+a.path,import.meta.url));assert.equal(createHash('sha256').update(bytes).digest('hex'),a.sha256);if(a.bytes)assert.equal(bytes.length,a.bytes)});
test('local six-sport routing is opt-in and exact-game validated',async()=>{
 let selected={type:'analytics',league:'NFL',eventId:id},upstream=[];
 const request=async(url)=>{upstream.push(url);return {body:Buffer.from(JSON.stringify({header:{id}})),type:'application/json'}};
 for(const enabled of [false,true]){
 const server=createServer({readAssignment:async()=>normalizeAssignment(selected),request,allowIntegrated:true,allowFootballPreview:enabled,accept:()=>true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const base='http://127.0.0.1:'+server.address().port;
 for(const league of sports){selected={type:'analytics',league,eventId:id};const a=await (await fetch(base+'/assignment')).json();const local=['NBA','CBB','WNBA'].includes(league)||enabled&&['NFL','CFB','MLB'].includes(league);assert.equal(a.mode,local?'sports':'integrated');const res=await fetch(base+'/summary?league='+league+'&event='+id);assert.equal(res.status,local?200:400);if(local)assert.equal((await res.json()).header.id,id);}
 assert.equal((await fetch(base+'/summary?league=NBA&event=99999999')).status,502);
 assert.equal((await fetch(base+'/assignment',{method:'POST'})).status,403);
 }finally{await new Promise(r=>server.close(r))}
 }
});
