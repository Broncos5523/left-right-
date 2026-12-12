/* One parent-owned stream per assigned game. Poll fallback stays active during bounded recovery. */
(function(g){
'use strict';
const base='https://man-cave-realtime-engine.onrender.com',qs=new URLSearchParams(location.search);
const edge=qs.get('feed')!=='render';
let current=null;
const eligible=(league,event)=>(edge?['nfl','nba','cbb','wnba','cfb','mlb','nhl']:['nfl','nba','cbb','wnba','cfb','mlb']).includes(league)&&qs.get('realtime')!=='0'&&/^\d{5,15}$/.test(String(event))&&(edge||typeof EventSource==='function');
function notify(s,state,reason=''){if(s.state===state&&s.reason===reason)return;s.state=state;s.reason=reason;for(const l of s.listeners)try{l.status(state,reason)}catch(e){console.warn(e)}}
function stopAttempt(s){s.generation++;clearTimeout(s.watch);clearTimeout(s.edgeTimer);s.stream?.close();s.stream=null;s.request?.abort();s.request=null}
function close(s){s.closed=true;clearTimeout(s.retry);stopAttempt(s);if(current===s)g.ManCaveCoreShadowReceiver?.stop()}
function arm(s,gen){clearTimeout(s.watch);s.watch=setTimeout(()=>{if(s.generation===gen)fail(s,'Realtime stream unavailable')},20000)}
function fail(s,reason){
 if(s.closed)return;
 stopAttempt(s);notify(s,'fallback',reason);s.recovering=true;
 clearTimeout(s.retry);const delay=Math.min(60000,5000*Math.pow(2,Math.min(s.failures++,4)));
 s.retry=setTimeout(()=>start(s),delay);
}
async function start(s){
 if(s.closed)return;
 const gen=++s.generation,valid=()=>!s.closed&&s.generation===gen;
 if(edge){await edgePoll(s,gen);return}
 const controller=new AbortController();s.request=controller;arm(s,gen);
 try{
  const t=Date.now(),r=await fetch(base+'/realtime/v1/clock',{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('Realtime clock '+r.status);
  const d=await r.json(),end=Date.now();if(!Number.isFinite(d.serverNow))throw Error('Invalid clock');
  if(!valid())return;s.request=null;s.offset=d.serverNow-(t+end)/2;s.clockRttMs=end-t;
  const channel=['nfl','cfb'].includes(s.league)?'football':s.league==='mlb'?'baseball':'basketball';
  const route=s.league==='cfb'?'college-football':s.league==='cbb'?'college-basketball':s.league==='wnba'?'wnba':channel;
  // No old cursor on manual recovery: first usable packet is a baseline.
  const es=new EventSource(base+'/realtime/v1/'+route+'/'+s.event);s.stream=es;
  es.addEventListener(channel,e=>{
   if(!valid())return;
   try{
    const p=JSON.parse(e.data);
    if(p.league!==s.league||String(p.event)!==s.event||!Array.isArray(p.snapshots))throw Error('Wrong realtime game');
    if(p.provider?.mode==='degraded'){fail(s,'Realtime provider degraded');return}
    const records=p.snapshots;
    for(const raw of records)if(!Number.isFinite(raw.seq)||!Number.isFinite(raw.releaseAt)||raw.releaseAt<raw.seq||String(raw.summary?.header?.id)!==s.event)throw Error('Invalid snapshot');
    const fresh=records.filter(raw=>raw.seq>(s.latest?.seq||0));
    if(s.recovering||s.state==='reconnecting'){
     // A fresh upstream revalidation restores unchanged data as a baseline.
     const checked=p.snapshotValidatedAt,now=Date.now()+s.offset;
     const revalidated=p.baseline===true&&Number.isFinite(checked)&&checked<=now+5000&&now-checked<=15000;
     const raw=revalidated?records.at(-1):fresh.at(-1);
     if(!raw||raw.seq<(s.latest?.seq||0)||raw.seq>now+5000||
        (revalidated?checked+1000<raw.seq:now-raw.seq>15000))return;
     s.recovering=false;s.failures=0;arm(s,gen);notify(s,'push');
     const packet={...raw,localReleaseAt:raw.releaseAt-s.offset,localObservedAt:raw.seq-s.offset,recoveryBaseline:true};
     remember(s,packet);for(const l of [...s.listeners])try{l.packet(packet)}catch(error){console.warn('Realtime consumer',error)}
     return;
    }
    const canEarly=s.state==='push'&&!!s.latest;
    arm(s,gen);s.failures=0;notify(s,'push');
    for(const raw of fresh){
     if(raw.seq<=(s.latest?.seq||0))continue;
     const packet={...raw,localReleaseAt:raw.releaseAt-s.offset,localObservedAt:raw.seq-s.offset};
     remember(s,packet);for(const l of [...s.listeners])try{l.packet(packet)}catch(error){console.warn('Realtime consumer',error)}
    }
    // Activate only if the server actually advertises the new channel. Older
    // servers fall through unchanged; nbaFast=0 is a local kill switch.
    if(canEarly&&s.league==='nba'&&qs.get('nbaFast')!=='0'&&
       (Array.isArray(p.provider?.nbaCoreShadow?.earlyBasketEvents)||Array.isArray(p.provider?.nbaCoreShadow?.earlySubstitutionEvents))){
     const now=Date.now()+s.offset;
     const shadow=p.provider?.nbaCoreShadow;
     const early=[...(Array.isArray(shadow?.earlyBasketEvents)?shadow.earlyBasketEvents.slice(-12):[]),...(Array.isArray(shadow?.earlySubstitutionEvents)?shadow.earlySubstitutionEvents.slice(-12):[])];
     for(const r of early){
      if(r?.source!=='espn-core'||!String(r.id||'').startsWith(s.event)||String(r.play?.id)!==String(r.id)||!Number.isFinite(r.observedAt)||!Number.isFinite(r.releaseAt)||!Number.isFinite(r.expiresAt)||r.releaseAt<r.observedAt||r.expiresAt<=now||r.observedAt>now+5000)continue;
      try{g.dispatchEvent(new CustomEvent(r.kind==='substitution'?'mancave-nba-early-substitution':'mancave-nba-early-basket',{detail:{...r,event:s.event,localReleaseAt:r.releaseAt-s.offset,localExpiresAt:r.expiresAt-s.offset}}))}catch{}
     }
    }
   }catch(error){fail(s,String(error.message||error))}
  });
  es.onerror=()=>{if(valid()&&s.state!=='fallback')notify(s,'reconnecting','Realtime reconnecting')};
 }catch(error){if(valid())fail(s,String(error.message||error))}
}
async function edgePoll(s,gen){
 const valid=()=>!s.closed&&s.generation===gen;
 if(!valid())return;
 const controller=new AbortController();s.request=controller;arm(s,gen);
 try{
  const shared=g.ManCaveSharedSports;
  if(!shared?.edgeEnabled)throw Error('Shared Cloudflare receiver unavailable');
  const p=await shared.packet(s.league,s.event,s.recovering?0:s.latest?.seq||0,controller.signal);
  if(!valid())return;
  if(p.league!==s.league||String(p.event)!==s.event||!Array.isArray(p.snapshots)||p.provider?.mode==='degraded')throw Error('Invalid shared feed');
  s.offset=shared.clockOffset();s.clockRttMs=shared.clockRttMs?.()??null;s.sourceTransport='cloudflare-shared-json';
  const baseline=s.recovering||!s.latest||p.baseline||p.reset;
  for(const raw of p.snapshots){
   if(!Number.isFinite(raw.seq)||!Number.isFinite(raw.releaseAt)||raw.releaseAt<raw.seq||String(raw.summary?.header?.id)!==s.event)throw Error('Invalid snapshot');
  }
  const records=baseline?p.snapshots.slice(-1):p.snapshots.filter(raw=>raw.seq>(s.latest?.seq||0));
  if(baseline&&(!records.length||records[0].seq<(s.latest?.seq||0)))throw Error('Invalid recovery baseline');
  s.recovering=false;s.failures=0;notify(s,'push');
  if(qs.get('coreShadow')==='1'&&shared.clockRttMs?.()!=null)g.ManCaveCoreShadowReceiver?.select(s.league,s.event);
  for(const raw of records){
   const packet={...raw,localReleaseAt:raw.releaseAt-s.offset,localObservedAt:raw.seq-s.offset,...(baseline?{recoveryBaseline:true}:{})};
   remember(s,packet);for(const l of [...s.listeners])try{l.packet(packet)}catch(error){console.warn('Realtime consumer',error)}
  }
  s.request=null;clearTimeout(s.watch);
  s.edgeTimer=setTimeout(()=>edgePoll(s,gen),Math.max(4000,Math.min(60000,Number(p.pollAfterMs)||4000)));
 }catch(error){if(valid())fail(s,String(error.message||error))}
}
function remember(s,packet){
 s.latest=packet;s.lastReceivedAt=Date.now();
 s.timings.set(packet.seq,{seq:packet.seq,receivedAt:s.lastReceivedAt,localReleaseAt:packet.localReleaseAt,localObservedAt:packet.localObservedAt});
 while(s.timings.size>180)s.timings.delete(s.timings.keys().next().value);
}
function subscribe(league,event,packet,status=()=>{}){
 event=String(event);
 if(!eligible(league,event))return null;
 if(current&&(current.event!==event||current.league!==league)){close(current);current=null}
 if(!current){current={league,event,state:'connecting',reason:'',listeners:new Set(),latest:null,closed:false,generation:0,failures:0,recovering:false,timings:new Map()};start(current)}
 const s=current,l={packet,status};s.listeners.add(l);
 status(s.state,s.reason);if(s.latest&&s.state==='push')packet(s.latest);
 return ()=>{s.listeners.delete(l);if(!s.listeners.size){close(s);if(current===s)current=null}};
}
function health(league,event){return current?.league===league&&current.event===String(event)?current.state:'inactive'}
function diagnostics(){
 const s=current;if(!s)return {transport:'inactive'};
 let board=null,frame=null;
 try{
  frame=document.getElementById('board')?.contentWindow;
  const marker=frame?.__ManCaveMLBSync||frame?.__ManCaveNBASync||frame?.__ManCaveAnalyticsSync||frame?.__LR_NFL_SYNC__||frame?.__LR_FOOTBALL_SYNC__;
  const seq=marker?.snapshotSeq,record=s.timings.get(seq);
  if(record&&marker.transport==='push'){
   const delay=Number(frame?.ManCaveSync?.delay??g.ManCaveSync?.delay??0);
   if(!s.applied||s.applied.seq!==seq){
    const observedAt=Date.now(),due=record.localReleaseAt+delay*1000;
    s.applied={seq,observedAt,due,renderObservationMs:observedAt-due,serverEquivalentAt:Math.round(observedAt+s.offset)};
   }
   board={...s.applied,delaySeconds:delay};
  }
 }catch{} // A different-origin or unassigned board exposes no timing.
 const latest=s.latest;
 return {league:s.league,event:s.event,transport:s.state,sourceTransport:s.sourceTransport||'render-sse',reason:s.reason,clockRttMs:s.clockRttMs??null,
  clockOffsetMs:Number.isFinite(s.offset)?Math.round(s.offset):null,latestSeq:latest?.seq??null,
  receivedAt:s.lastReceivedAt??null,receiveAfterObservationMs:latest?Math.round(s.lastReceivedAt-latest.localObservedAt):null,
  board,...(qs.get('coreShadow')==='1'?{coreShadow:g.ManCaveCoreShadowReceiver?.diagnostics()??{state:'not-loaded'}}:{})};
}
g.ManCaveRealtimeFeed=Object.freeze({eligible,subscribe,health,diagnostics});
if(qs.get('syncdebug')==='1'){
 const panel=document.createElement('div');panel.id='manCaveRealtimeDiagnostics';
 panel.style.cssText='position:fixed;z-index:100002;left:8px;top:8px;max-width:94vw;padding:10px;background:#111e;color:#fff;border:1px solid #999;font:15px monospace;white-space:pre-wrap;pointer-events:none';
 document.body.append(panel);
 const draw=()=>{const d=diagnostics(),b=d.board,fmt=v=>v==null?'—':v+' ms';
 panel.textContent=['REALTIME 2.0 · LOCAL TIMING',d.league?d.league.toUpperCase()+' '+d.event:'No migrated game',d.transport+(d.reason?' · '+d.reason:''),'Clock RTT: '+fmt(d.clockRttMs),'Received seq: '+(d.latestSeq??'—'),'Server observation → receipt: '+fmt(d.receiveAfterObservationMs),'Applied seq: '+(b?.seq??'—'),'Intentional delay: '+(b?.delaySeconds??'—')+' s','Render observed vs target: '+fmt(b?.renderObservationMs),'Server-equivalent observation: '+(b?.serverEquivalentAt??'—'),'100ms observation sampling · not broadcast or physical panel latency'].join('\n')};
 draw();const timer=setInterval(draw,100);g.addEventListener('pagehide',()=>clearInterval(timer),{once:true});
}
g.addEventListener('pagehide',()=>{if(current){close(current);current=null}});
})(window);
