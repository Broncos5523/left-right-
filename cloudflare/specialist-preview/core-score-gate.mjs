// Independent endpoint corroboration, shadow-only. Never authorizes a TV event.
import {candidate} from './core-shadow.mjs';
const id=x=>String(x??'');
const int=x=>x===null||x===undefined||x===''?null:Number.isSafeInteger(Number(x))&&Number(x)>=0?Number(x):null;
export function scoreboardState(board,event){
 const games=(board?.events||[]).filter(x=>id(x.id)===id(event));
 if(games.length!==1)return null;
 const g=games[0],c=g.competitions?.[0],status=c?.status||g.status;
 if(id(c?.id)!==id(event)||status?.type?.state!=='in'||c?.competitors?.length!==2)return null;
 const sides={};
 for(const t of c.competitors){
  const side=t.homeAway,tid=id(t.team?.id),score=int(t.score);
  if(!['home','away'].includes(side)||sides[side]||!/^\d+$/.test(tid)||score===null)return null;
  sides[side]={id:tid,score};
 }
 if(!sides.home||!sides.away||sides.home.id===sides.away.id)return null;
 const period=int(status.period);if(!period)return null;
 return {event:id(event),period,...sides};
}
function teamId(play,event){
 const direct=id(play?.team?.id);
 if(/^\d+$/.test(direct))return direct;
 try{
  const u=new URL(String(play?.team?.$ref||'').replace(/^http:/,'https:'));
  if(u.origin!=='https://sports.core.api.espn.com'||u.username||u.password)return '';
  const m=/^\/v2\/sports\/basketball\/leagues\/nba\/(?:seasons\/\d+\/)?teams\/(\d+)$/.exec(u.pathname);
  return m?.[1]||'';
 }catch{return '';}
}
export function corroborateBasket(event,play,before,after){
 const c=candidate('nba',event,play);
 if(c?.kind!=='basket'||!before||!after||before.event!==event||after.event!==event)return null;
 if(before.home.id!==after.home.id||before.away.id!==after.away.id)return null;
 const p=int(play.period?.number),pts=int(play.scoreValue),home=int(play.homeScore),away=int(play.awayScore);
 if(!p||p!==after.period||before.period>p||p-before.period>1||home!==after.home.score||away!==after.away.score)return null;
 const dh=after.home.score-before.home.score,da=after.away.score-before.away.score;
 const side=dh===pts&&da===0?'home':da===pts&&dh===0?'away':'';
 if(!side||teamId(play,event)!==after[side].id)return null;
 if(/no play|overturned|nullified|reversed|goaltending.*overturn/i.test(String(play.text||'')))return null;
 return {id:c.id,event,kind:'basket',team:after[side].id,points:pts,homeScore:home,awayScore:away,period:p,evidence:'core-and-scoreboard-exact-delta',verifiedForDisplay:false};
}

// Keep only the latest unambiguous scoreboard transition, whether Core or
// scoreboard arrived first. Never use a historical play to explain a new delta.
export class BasketShadowLedger{
 constructor({ttl=15000}={}){this.ttl=ttl;this.event='';this.previous=null;this.transition=null;this.pending=new Map();this.seen=new Set();this.ready=false;}
 observe(event,plays,board,now=Date.now(),{coreAt=now,scoreboardAt=now}={}){
  if(!Number.isFinite(coreAt)||!Number.isFinite(scoreboardAt)||coreAt>now||scoreboardAt>now)throw Error('Invalid observation times');
  if(this.event!==event){this.event=event;this.reset();this.seen.clear();}
  const state=scoreboardState(board,event);
  if(!state){this.reset();return [];}
  if(!this.ready){this.previous=state;for(const p of plays)this.seen.add(id(p.id));this.ready=true;return [];}
  for(const p of plays){
   const key=id(p.id);
   if(!this.seen.has(key)&&candidate('nba',event,p)?.kind==='basket')this.pending.set(key,{p,at:coreAt});
   else if(this.pending.has(key))this.pending.get(key).p=p;
   this.seen.add(key);
  }
  if(this.previous.home.id!==state.home.id||this.previous.away.id!==state.away.id){this.reset();return [];}
  if(this.previous.home.score!==state.home.score||this.previous.away.score!==state.away.score){
   this.transition={before:this.previous,after:state,at:scoreboardAt};
  }
  this.previous=state;
  for(const [key,v] of this.pending)if(now-v.at>this.ttl)this.pending.delete(key);
  if(!this.transition||now-this.transition.at>this.ttl){this.transition=null;return [];}
  const t=this.transition,matches=[];
  for(const [key,v] of this.pending){
   const result=corroborateBasket(event,v.p,t.before,t.after);
   if(result)matches.push({...result,coreObservedAt:v.at,scoreboardObservedAt:t.at,corroboratedAt:now});
  }
  if(matches.length!==1){if(matches.length>1)this.transition=null;return [];}
  this.pending.delete(matches[0].id);this.transition=null;
  return matches;
 }
 reset(){this.previous=null;this.transition=null;this.pending.clear();this.ready=false;}
}
