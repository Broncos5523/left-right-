/* Shared read-only event release clock. Same snapshot sequence and releaseAt across TVs. */
(function(g){
'use strict';
const relay='https://man-cave-nhl-preview-relay.onrender.com';
const edgeEnabled=typeof location!=='undefined'&&new URLSearchParams(location.search).get('feed')!=='render';
const edgeRelay='https://man-cave-room-feed.broncos5523.workers.dev',edgeCache=new Map();
const leagues=new Set(['nhl','nfl','cfb','nba','cbb','wnba','mlb']);
let offset=0,bestRtt=Infinity,lastSample=0;
let clockPromise=null;
function localAt(serverAt){return Number(serverAt)-offset}
function sample(serverNow,start,end){const rtt=end-start;if(!Number.isFinite(serverNow)||rtt<0)return;if(rtt<=bestRtt||end-lastSample>60000){offset=serverNow-(start+end)/2;bestRtt=rtt;lastSample=end}}
function valid(league,event){return leagues.has(league)&&/^\d{5,15}$/.test(String(event))}
function checkSignal(signal){if(signal?.aborted)throw new DOMException('Aborted','AbortError')}
async function edgeClock(){
 if(lastSample&&Date.now()-lastSample<60000)return;
 if(!clockPromise){
  clockPromise=(async()=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
   try{const start=Date.now(),r=await fetch(edgeRelay+'/clock',{cache:'no-store',signal:controller.signal});
    if(!r.ok)throw Error('Shared clock '+r.status);const d=await r.json(),end=Date.now();
    if(!Number.isFinite(d.serverNow))throw Error('Invalid shared clock');sample(d.serverNow,start,end);
   }finally{clearTimeout(timer)}
  })();
  clockPromise.finally(()=>{clockPromise=null}).catch(()=>{});
 }
 await clockPromise;
}
async function edgeRead(league,event,signal){
 if(!valid(league,event))throw Error('Invalid shared game');checkSignal(signal);
 const key=league+':'+event;
 let entry=edgeCache.get(key);
 if(!entry){entry={history:[],until:0,inflight:null,error:null};edgeCache.set(key,entry);if(edgeCache.size>8)edgeCache.delete(edgeCache.keys().next().value)}
 if(!entry.inflight&&Date.now()>=entry.until){
  entry.inflight=(async()=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
   try{
    await edgeClock();
    const r=await fetch(edgeRelay+'/feed/'+league+'/'+encodeURIComponent(event)+'?since='+(entry.history.at(-1)?.seq||0),{cache:'no-store',signal:controller.signal});
    if(!r.ok)throw Error('Shared feed '+r.status);
    const d=await r.json(),end=Date.now();
    if(d.ok!==true||d.league!==league||String(d.event)!==String(event)||!Number.isFinite(d.serverNow)||!Number.isFinite(d.snapshotValidatedAt)||!Array.isArray(d.snapshots))throw Error('Wrong shared game');
    const records=d.snapshots.map(s=>validate(s,event));
    const history=d.reset?records:[...entry.history,...records];
    const unique=[...new Map(history.map(s=>[s.seq,s])).values()].sort((a,b)=>a.seq-b.seq).slice(-6);
    if(!unique.length||d.latestSeq!==unique.at(-1).seq)throw Error('Missing current snapshot');
    const live=unique.at(-1).summary?.header?.competitions?.[0]?.status?.type?.state==='in';
    if(d.snapshotValidatedAt>d.serverNow+5000||d.serverNow-d.snapshotValidatedAt>(live?15000:90000))throw Error('Shared source stale');
    entry.history=unique;entry.data=d;entry.error=null;
    entry.until=end+Math.max(4000,Math.min(60000,Number(d.pollAfterMs)||4000));
   }catch(error){entry.error=error;entry.until=Date.now()+4000;throw error}
   finally{clearTimeout(timer)}
  })();
  entry.inflight.finally(()=>{entry.inflight=null}).catch(()=>{});
 }
 if(entry.inflight)await entry.inflight;checkSignal(signal);
 if(entry.error)throw entry.error;
 return entry;
}
async function packet(league,event,since=0,signal){
 if(!edgeEnabled)throw Error('Cloudflare feed is not selected');
 const entry=await edgeRead(league,event,signal),latest=entry.history.at(-1);
 const reset=entry.data.reset||!!since&&(since<entry.history[0].seq||since>latest.seq);
 return {...entry.data,baseline:!since||reset,reset,
  snapshots:since&&!reset?entry.history.filter(s=>s.seq>since):[latest]};
}
async function read(kind,league,event,since=0,signal){
 if(!valid(league,event))throw Error('Invalid shared game');
 const start=Date.now(),r=await fetch(relay+'/'+kind+'/'+league+'/'+encodeURIComponent(event)+(kind==='fx'?'?since='+encodeURIComponent(since):''),{cache:'no-store',signal});
 if(!r.ok)throw Error('Shared feed '+r.status);
 const d=await r.json(),end=Date.now();
 if(d.league!==league||String(d.event)!==String(event)||!Number.isFinite(d.serverNow))throw Error('Wrong shared game');
 sample(d.serverNow,start,end);return d;
}
function validate(s,event){if(!Number.isFinite(s?.seq)||!Number.isFinite(s?.releaseAt)||s.releaseAt<s.seq||String(s.summary?.header?.id)!==String(event))throw Error('Invalid shared snapshot');return s;}
async function journal(league,event,since=0,signal){const d=edgeEnabled?await packet(league,event,since,signal):await read('fx',league,event,since,signal);if(!Array.isArray(d.snapshots))throw Error('Missing journal');return d.snapshots.map(s=>d.reset?{...validate(s,event),recoveryBaseline:true}:validate(s,event)).sort((a,b)=>a.seq-b.seq)}
async function snapshot(league,event,signal){if(edgeEnabled){const d=await packet(league,event,0,signal);return {...d,...d.snapshots.at(-1)}}return validate(await read('sync',league,event,0,signal),event)}
function remaining(releaseLocal,delay,duration,now=Date.now()){const start=releaseLocal+delay*1000;return Math.min(duration,Math.max(0,start+duration-now))}
g.ManCaveSharedSports=Object.freeze({journal,snapshot,packet,edgeEnabled,localAt,remaining,clockOffset:()=>offset,clockRttMs:()=>Number.isFinite(bestRtt)?bestRtt:null});
})(window);
