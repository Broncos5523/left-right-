/* Shared read-only event release clock. Same snapshot sequence and releaseAt across TVs. */
(function(g){
'use strict';
const relay='https://man-cave-nhl-preview-relay.onrender.com';
const leagues=new Set(['nhl','nfl','cfb','nba','cbb','wnba','mlb']);
let offset=0,bestRtt=Infinity,lastSample=0;
function localAt(serverAt){return Number(serverAt)-offset}
function sample(serverNow,start,end){const rtt=end-start;if(!Number.isFinite(serverNow)||rtt<0)return;if(rtt<=bestRtt||end-lastSample>60000){offset=serverNow-(start+end)/2;bestRtt=rtt;lastSample=end}}
function valid(league,event){return leagues.has(league)&&/^\d{5,15}$/.test(String(event))}
async function read(kind,league,event,since=0,signal){
 if(!valid(league,event))throw Error('Invalid shared game');
 const start=Date.now(),r=await fetch(relay+'/'+kind+'/'+league+'/'+encodeURIComponent(event)+(kind==='fx'?'?since='+encodeURIComponent(since):''),{cache:'no-store',signal});
 if(!r.ok)throw Error('Shared feed '+r.status);
 const d=await r.json(),end=Date.now();
 if(d.league!==league||String(d.event)!==String(event)||!Number.isFinite(d.serverNow))throw Error('Wrong shared game');
 sample(d.serverNow,start,end);return d;
}
function validate(s,event){if(!Number.isFinite(s?.seq)||!Number.isFinite(s?.releaseAt)||s.releaseAt<s.seq||String(s.summary?.header?.id)!==String(event))throw Error('Invalid shared snapshot');return s;}
async function journal(league,event,since=0,signal){const d=await read('fx',league,event,since,signal);if(!Array.isArray(d.snapshots))throw Error('Missing journal');return d.snapshots.map(s=>validate(s,event)).sort((a,b)=>a.seq-b.seq)}
async function snapshot(league,event,signal){return validate(await read('sync',league,event,0,signal),event)}
function remaining(releaseLocal,delay,duration,now=Date.now()){const start=releaseLocal+delay*1000;return Math.min(duration,Math.max(0,start+duration-now))}
g.ManCaveSharedSports=Object.freeze({journal,snapshot,localAt,remaining,clockOffset:()=>offset});
})(window);
