import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source=fs.readFileSync('nhl-six-panel-live-review-v1.js','utf8')
 .replace(/^const q=new URLSearchParams\(location.search\);[^\n]*$/m,'')
 .replace(/^\$\('refresh'\)\.onclick=update;[^\n]*$/m,'');
const event='401892893',id='2026020498';
const valid={espnId:event,nhlId:id,source:'nhl-official',observedAt:Date.now(),play:{id,plays:[]},box:{id,playerByGameStats:{}},rail:{teamGameStats:[]}};
function harness(query,packet=valid,window=undefined){
 const calls=[];
 const api=vm.runInNewContext(source+'\n;({relayFetch,validBundle,get,edgePreview,presentSnapshot})',{
  location:{search:query}, window, URLSearchParams, AbortController, setTimeout, clearTimeout,
  document:{getElementById:()=>({})},console,
  fetch:async url=>{calls.push(url);return {ok:true,json:async()=>packet}}
 });
 return {api,calls};
}
test('opt-in board uses only the exact coordinated official endpoint',async()=>{
 const h=harness('?event='+event+'&nhlFeed=cloudflare');
 assert.equal(h.api.edgePreview,true);
 assert.equal((await h.api.relayFetch()).nhlId,id);
 assert.deepEqual(h.calls,['https://man-cave-room-feed.broncos5523.workers.dev/nhl-official/'+event]);
});
test('preview refuses wrong IDs, stale packets and unofficial data',async()=>{
 for(const packet of [{...valid,espnId:'401999999'},{...valid,box:{...valid.box,id:'2026029999'}},{...valid,observedAt:0},{...valid,source:'unknown'}]){
  const h=harness('?event='+event+'&nhlFeed=cloudflare',packet);
  assert.equal(h.api.validBundle(packet),false);assert.equal(await h.api.relayFetch(),null);
 }
});
test('opt-in fallback requests ESPN directly without Render or generic proxy',async()=>{
 const h=harness('?event='+event+'&nhlFeed=cloudflare');
 const url='https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event='+event;
 await h.api.get(url,()=>false);assert.deepEqual(h.calls,[url]);
});
test('normal board still uses its existing relay path without opt-in',async()=>{
 const h=harness('?event='+event);
 assert.equal(h.api.edgePreview,false);await h.api.relayFetch();
 assert.deepEqual(h.calls,['https://man-cave-nhl-preview-relay.onrender.com/espn/'+event]);
});

test('managed NHL preview queues official snapshots with clock conversion and shared release lead',()=>{
 const calls=[],observedAt=Date.now()-10000;
 const window={ManCaveSync:{managed:true,submit:(channel,fn,at)=>calls.push({channel,fn,at})},
  parent:{ManCaveSharedSports:{clockRttMs:()=>40,localAt:at=>at-1000}}};
 const h=harness('?event='+event+'&nhlFeed=cloudflare',valid,window);
 h.api.presentSnapshot(()=>{throw Error('must not render before managed release')},observedAt);
 assert.equal(calls.length,1);
 assert.equal(calls[0].channel,'nhl-specialist');
 assert.equal(calls[0].at,observedAt-1000+6500);
 assert.equal(typeof calls[0].fn,'function');
});
test('unmeasured provider timestamp conservatively uses receipt time',()=>{
 const calls=[],window={ManCaveSync:{managed:true,submit:(channel,fn,at)=>calls.push(at)},
 parent:{ManCaveSharedSports:{clockRttMs:()=>null,localAt:()=>0}}};
 const h=harness('?event='+event+'&nhlFeed=cloudflare',valid,window);
 const before=Date.now();h.api.presentSnapshot(()=>{},before-10000);
 assert.ok(calls[0]>=before+6500&&calls[0]<=Date.now()+6500);
});
