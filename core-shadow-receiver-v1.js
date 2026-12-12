/* Opt-in read-only timing monitor. Does not dispatch any celebration or change board state. */
(function(g){
'use strict';
const base='https://man-cave-room-feed.broncos5523.workers.dev';
const qs=new URLSearchParams(location.search);
const enabled=qs.get('coreShadow')==='1'&&qs.get('feed')!=='render';
let current=null;
const diagnostics=()=>current?{...current.report}: {state:enabled?'inactive':'disabled'};
function stop(){if(!current)return;current.closed=true;clearTimeout(current.timer);current.controller?.abort();current=null;}
function select(league,event){
 event=String(event);
 if(!enabled||!['nba','nfl'].includes(league)||!/^\d{5,15}$/.test(event)){stop();return;}
 if(current?.league===league&&current.event===event)return;
 stop();
 const s={league,event,closed:false,seen:new Set(),report:{state:'connecting',league,event,matched:0,corroborated:0,lastLeadMs:null}};
 current=s;poll(s);
}
async function poll(s){
 if(s.closed||current!==s)return;
 let next=4000;const controller=new AbortController();s.controller=controller;
 const timeout=setTimeout(()=>controller.abort(),12000);
 try{
  const r=await fetch(base+'/core-shadow/'+s.league+'/'+s.event,{cache:'no-store',signal:controller.signal});
  if(!r.ok)throw Error('Core shadow HTTP '+r.status);
  const p=await r.json();if(s.closed||current!==s)return;
  if(!['pre','in','post'].includes(p.state)||p.ok!==true||p.fastEvents!==false||p.league!==s.league||String(p.event)!==s.event||!Number.isFinite(p.observedAt)||!Array.isArray(p.matched)||!Array.isArray(p.scoreboardCorroborated))throw Error('Invalid shadow revision');
  const now=Date.now()+(g.ManCaveSharedSports?.clockOffset?.()||0);
  const live=p.state==='in';
  if(p.observedAt>now+5000||now-p.observedAt>(live?20000:90000))throw Error('Stale shadow observation');
  if(!p.baseline&&s.report.state==='ready'){
   for(const [kind,events] of [['matched',p.matched],['corroborated',p.scoreboardCorroborated]]){
    for(const e of events){
     const key=kind+':'+e.id;
     if(e.verifiedForDisplay!==false||!/^\d+$/.test(String(e.id))||!String(e.id).startsWith(s.event)||s.seen.has(key))continue;
     s.seen.add(key);s.report[kind]++;
     if(kind==='matched'&&Number.isFinite(e.observedLeadMs))s.report.lastLeadMs=e.observedLeadMs;
    }
   }
  }else for(const [kind,events] of [['matched',p.matched],['corroborated',p.scoreboardCorroborated]])for(const e of events)s.seen.add(kind+':'+e.id);
  while(s.seen.size>4096)s.seen.delete(s.seen.values().next().value);
  s.report.state='ready';s.report.observedAt=p.observedAt;s.report.error=null;
  next=live?4000:60000;
 }catch(e){if(s.closed||current!==s)return;s.report.state='unavailable';s.report.error=String(e.message||e);next=60000;}
 finally{clearTimeout(timeout);s.controller=null;if(!s.closed&&current===s)s.timer=setTimeout(()=>poll(s),next);}
}
g.ManCaveCoreShadowReceiver=Object.freeze({enabled,select,stop,diagnostics});
g.addEventListener('pagehide',stop);
})(window);
