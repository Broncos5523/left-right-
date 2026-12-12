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
