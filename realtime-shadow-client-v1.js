/* Shadow-only client. No renderer calls, Firebase writes or production assignments.
   EventSource delivers server-issued candidates; a measured round-trip sample
   estimates server clock offset. The game clock is never used for scheduling. */
(function(g){
'use strict';
const leagues=new Set(['nfl','cfb','nba','cbb','wnba','nhl','mlb']);
class RealtimeShadow {
 constructor({base,league,event,onEvent=()=>{},onStatus=()=>{},delay=0}){
  if(!leagues.has(league)||!/^\d{5,15}$/.test(String(event)))throw Error('Invalid game');
  this.base=base.replace(/\/$/,'');this.league=league;this.event=String(event);
  this.onEvent=onEvent;this.onStatus=onStatus;this.delay=Math.max(0,Math.min(120,Number(delay)||0))*1000;
  this.offset=0;this.rtt=Infinity;this.seen=new Set();this.timers=new Map();this.closed=false;this.cursor=null;
  this.health={state:'connecting',clockCalibrated:false};
 }
 async calibrate(){
  const start=Date.now();
  const response=await fetch(this.base+'/realtime/v1/clock',{cache:'no-store'});
  if(!response.ok)throw Error('Clock HTTP '+response.status);
  const packet=await response.json(),end=Date.now();
  if(!Number.isFinite(packet.serverNow))throw Error('Invalid server clock');
  const rtt=end-start;
  if(rtt<this.rtt){this.rtt=rtt;this.offset=packet.serverNow-(start+end)/2}
  this.health={...this.health,clockCalibrated:true,rttMs:this.rtt,offsetMs:this.offset};
  this.onStatus({...this.health});
 }
 async start(){
  await this.calibrate();
  if(this.closed)return;
  const url=this.base+'/realtime/v1/'+this.league+'/'+this.event;
  const stream=new EventSource(url);
  this.stream=stream;
  stream.onopen=()=>{this.health={...this.health,state:'connected'};this.onStatus({...this.health})};
  stream.onerror=()=>{this.health={...this.health,state:'reconnecting'};this.onStatus({...this.health})};
  stream.addEventListener('shadow',e=>{
   try{this.accept(JSON.parse(e.data))}catch(error){this.onStatus({...this.health,error:String(error)})}
  });
  this.calibration=setInterval(()=>{this.rtt=Infinity;this.calibrate().catch(()=>{})},30000);
 }
 accept(packet){
  if(this.closed||packet.league!==this.league||String(packet.event)!==this.event)return;
  if(!Number.isSafeInteger(packet.cursor)||this.cursor!==null&&packet.cursor<this.cursor)return;
  this.cursor=packet.cursor;
  this.health={...this.health,state:'connected',provider:packet.provider,observedAt:packet.observedAt,receivedAt:Date.now()};
  for(const event of packet.events||[]){
   if(event.league!==this.league||String(event.event)!==this.event||event.verification!=='candidate'||this.seen.has(event.id))continue;
   if(!Number.isFinite(event.releaseAt)||!Number.isFinite(event.expiresAt))continue;
   this.seen.add(event.id);if(this.seen.size>512)this.seen.delete(this.seen.values().next().value);
   const start=event.releaseAt-this.offset+this.delay,expiry=event.expiresAt-this.offset+this.delay;
   if(Date.now()>=expiry)continue;
   const received=Date.now();
   const timer=setTimeout(()=>{
    this.timers.delete(event.id);
    if(this.closed||Date.now()>=expiry)return;
    this.onEvent({...event,receivedAt:received,displayAt:Date.now(),plannedAt:start,
     latenessMs:Math.max(0,Date.now()-start),remainingMs:expiry-Date.now(),shadow:true});
   },Math.max(0,start-Date.now()));
   this.timers.set(event.id,timer);
  }
  this.onStatus({...this.health,cursor:this.cursor});
 }
 close(){
  this.closed=true;this.stream?.close();clearInterval(this.calibration);
  for(const timer of this.timers.values())clearTimeout(timer);
  this.timers.clear();
 }
}
g.ManCaveRealtimeShadow=RealtimeShadow;
})(typeof window!=='undefined'?window:globalThis);
