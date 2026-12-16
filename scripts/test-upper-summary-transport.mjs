import assert from 'node:assert/strict';
import {test} from 'node:test';
import {upperSummary} from '../upper-summary-feed.mjs';
const id='401921737',summary={header:{id,competitions:[{status:{type:{state:'in'}}}]}};
const packet=(age=1000)=>({ok:true,league:'cbb',event:id,serverNow:100000,snapshotValidatedAt:100000-age,latestSeq:1,snapshots:[{seq:1,releaseAt:2,summary}]});
const unavailable=()=>Response.json({}, {status:503});
const route=url=>url.includes('upper-basketball')?'worker':url.includes('site.api.espn')?'espn':'room';
function mockScript(reply){globalThis.window={};globalThis.document={createElement:()=>({remove(){}}),head:{appendChild(s){queueMicrotask(()=>{const key=new URL(s.src).searchParams.get('callback');if(reply)window[key](reply);else s.onerror();});}}};return()=>{delete globalThis.window;delete globalThis.document;};}
function network(replies,calls){return async url=>{const key=route(url);calls.push(key);return key in replies?Response.json(replies[key]):unavailable()};}
for(const [name,reply,replies,expected] of [
 ['script succeeds',summary,{},[]],
 ['worker JSON recovers',null,{worker:summary},['worker']],
 ['ESPN recovers',null,{espn:summary},['worker','espn']],
 ['room feed recovers',null,{room:packet()},['worker','espn','room']],
 ['wrong script game rejected', {header:{...summary.header,id:'123456'}},{worker:summary},['worker']],
])test(name,async()=>{const cleanup=mockScript(reply),calls=[];try{assert.deepEqual(await upperSummary('CBB',id,{fetcher:network(replies,calls)}),summary);assert.deepEqual(calls,expected);assert.equal(Object.keys(window).length,0)}finally{cleanup()}});
test('stale live snapshot rejected',async()=>{const cleanup=mockScript(null);try{await assert.rejects(upperSummary('CBB',id,{fetcher:network({room:packet(16000)},[])}),/room: Shared feed stale/)}finally{cleanup()}});
test('all transport failures retained',async()=>{const cleanup=mockScript(null);try{await assert.rejects(upperSummary('CBB',id,{fetcher:network({},[])}),/script: Cloud script unreachable \| worker JSON: HTTP 503 \| ESPN: HTTP 503 \| room: HTTP 503/)}finally{cleanup()}});
test('non-basketball path unchanged',async()=>{const calls=[];assert.deepEqual(await upperSummary('NFL',id,{fetcher:network({espn:summary},calls)}),summary);assert.deepEqual(calls,['espn'])});
