/* Parent-owned NFL pilot stream: one connection per TV, shared by stats and FX.
   Same server sequence/release time for all consumers. No assignment writes. */
(function(g){
'use strict';
const base='https://man-cave-realtime-engine.onrender.com',qs=new URLSearchParams(location.search);
let current=null;
const eligible=(league,event)=>['nfl','nba','cbb','wnba','cfb','mlb'].includes(league)&&qs.get('realtime')!=='0'&&/^\d{5,15}$/.test(String(event))&&typeof EventSource==='function';
function notify(s,state,reason=''){s.state=state;s.reason=reason;for(const l of s.listeners)try{l.status(state,reason)}catch(e){console.warn(e)}}
function close(s){clearTimeout(s.watch);s.stream?.close();s.closed=true}
function arm(s){clearTimeout(s.watch);s.watch=setTimeout(()=>fail(s,'Realtime stream unavailable'),12000)}
function fail(s,reason){if(s.closed||s.state==='fallback')return;clearTimeout(s.watch);s.stream?.close();notify(s,'fallback',reason)}
async function start(s){
 arm(s);
 try{
  const t=Date.now(),r=await fetch(base+'/realtime/v1/clock',{cache:'no-store'});if(!r.ok)throw Error('Realtime clock '+r.status);
  const d=await r.json(),end=Date.now();if(!Number.isFinite(d.serverNow))throw Error('Invalid clock');
  if(s.closed||s.state==='fallback')return;
  s.offset=d.serverNow-(t+end)/2;
  const channel=['nfl','cfb'].includes(s.league)?'football':s.league==='mlb'?'baseball':'basketball';
  const route=s.league==='cfb'?'college-football':s.league==='cbb'?'college-basketball':s.league==='wnba'?'wnba':channel;
  s.stream=new EventSource(base+'/realtime/v1/'+route+'/'+s.event);
  s.stream.addEventListener(channel,e=>{
   if(s.closed||s.state==='fallback')return;
   try{
    const p=JSON.parse(e.data);
    if(p.league!==s.league||String(p.event)!==s.event||!Array.isArray(p.snapshots))throw Error('Wrong realtime game');
    if(p.provider?.mode==='degraded'){fail(s,'Realtime provider degraded');return}
    arm(s);notify(s,'push');
    for(const raw of p.snapshots){
     if(!Number.isFinite(raw.seq)||!Number.isFinite(raw.releaseAt)||raw.releaseAt<raw.seq||String(raw.summary?.header?.id)!==s.event)throw Error('Invalid snapshot');
     if(raw.seq<=(s.latest?.seq||0))continue;
     const packet={...raw,localReleaseAt:raw.releaseAt-s.offset,localObservedAt:raw.seq-s.offset};
     s.latest=packet;
     for(const l of [...s.listeners])try{l.packet(packet)}catch(error){console.warn('Realtime consumer',error)}
    }
   }catch(error){fail(s,String(error.message||error))}
  });
  s.stream.onerror=()=>{if(!s.closed&&s.state!=='fallback')notify(s,'reconnecting','Realtime reconnecting')};
 }catch(error){fail(s,String(error.message||error))}
}
function subscribe(league,event,packet,status=()=>{}){
 event=String(event);
 if(!eligible(league,event))return null;
 if(current&&(current.event!==event||current.league!==league)){close(current);current=null}
 if(!current){current={league,event,state:'connecting',reason:'',listeners:new Set(),latest:null,closed:false};start(current)}
 const s=current,l={packet,status};s.listeners.add(l);
 status(s.state,s.reason);if(s.latest&&s.state!=='fallback')packet(s.latest);
 return ()=>{s.listeners.delete(l);if(!s.listeners.size){close(s);if(current===s)current=null}};
}
function health(league,event){return current?.league===league&&current.event===String(event)?current.state:'inactive'}
g.ManCaveRealtimeFeed=Object.freeze({eligible,subscribe,health});
g.addEventListener('pagehide',()=>{if(current){close(current);current=null}});
})(window);
