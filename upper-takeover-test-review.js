/* Upper-only adapter for the existing expiring controller fxTest command. Read-only. */
(function(g){
'use strict';
let active=null,timer=0,remove=null,report=null;
const seen=new Set(),api=()=>g.ManCaveTakeoverTest;
const allowed=new Set(['nfl','cfb','nhl']);
const key=v=>api().assignmentKey(v);
const now=c=>c.clock==='room'?Date.now()+active.roomOffset:api().serverNow();
function receipt(c,stage,extra={}){report={id:c.id,league:c.league,effect:c.effect,stage,...extra};}
function cancel(){clearTimeout(timer);timer=0;remove?.();remove=null;active=null;}
function eligible(v,c){
 const game=g.ManCaveUpperGame;
 if(g.ManCaveStaticScene||!game||!allowed.has(c?.league)||game.league!==c.league||!api()?.supports(c.league,c.effect,'analytics'))return false;
 if(c.preview===true)return c.assignmentKey===key(v)&&api().canPreviewTest(c.league,c.effect,v);
 return String(v?.eventId)===String(c.eventId)&&String(game.event)===String(c.eventId);
}
function event(c){
 const college=c.league==='cfb',hockey=c.league==='nhl',abbr=hockey?'BOS':college?'ARIZ':'DEN';
 const identity=college?g.ManCaveTouchdownFX?.collegeIdentity({id:'12',abbreviation:'ARIZ',location:'Arizona',name:'Wildcats',displayName:'Arizona Wildcats',color:'CC0033',alternateColor:'0C234B'}):null;
 const logo=college?identity?.logo:'https://a.espncdn.com/i/teamlogos/'+(hockey?'nhl/500/bos.png':'nfl/500/den.png');
 return {id:c.id,league:c.league,kind:c.effect,special:hockey&&c.effect!=='goal'?c.effect:'',abbr,schoolId:college?'12':undefined,identity,logo,team:hockey?'Boston Bruins':college?'Arizona Wildcats':'Denver Broncos'};
}
async function receive(v){
 const c=v?.fxTest;
 if(active&&(!api()||active.assignment!==key(v)||active.id!==c?.id||!eligible(v,c)))cancel();
 if(!api()||!eligible(v,c)||seen.has(c.id)||typeof c.id!=='string'||!/^[a-z0-9-]{8,80}$/i.test(c.id)||!Number.isFinite(c.at)||!Number.isFinite(c.expires)||c.expires<c.at||c.expires-c.at>30000||!['room',undefined].includes(c.clock))return;
 seen.add(c.id);if(seen.size>100)seen.delete(seen.values().next().value);
 cancel();const record={id:c.id,assignment:key(v),roomOffset:0};active=record;
 if(c.clock==='room'){receipt(c,'calibrating');try{const stamp=await api().calibrate();record.roomOffset=stamp-Date.now()}catch{if(active===record){receipt(c,'clock-unavailable');cancel()}return}}
 if(active!==record)return;
 const received=now(c);if(received>c.expires||c.at-received>20000){receipt(c,'expired');cancel();return}
 receipt(c,'scheduled');
 const fire=()=>{
  if(active!==record)return;
  const elapsed=Math.max(0,now(c)-c.at),wait=c.at-now(c);
  if(wait>0){timer=setTimeout(fire,wait);return}
  const duration=Math.min(8000-elapsed,c.expires-now(c));
  if(duration<=0||(c.clock==='room'&&elapsed>1000)||!eligible(v,c)){receipt(c,'missed');cancel();return}
  if(g.ManCaveGameDayFX?.getState()?.showing){receipt(c,'live-busy');cancel();return}
  const frame=document.getElementById('board');if(!frame||frame.hidden){receipt(c,'not-mounted');cancel();return}
  const stop=g.ManCaveUpperFX?.mount(document.body,'wing',event(c),duration,{fixed:true,elapsedMs:elapsed});
  if(typeof stop!=='function'){receipt(c,'branding-unavailable');cancel();return}
  const badge=document.createElement('div');badge.textContent='TEST ONLY · '+c.league.toUpperCase()+' · '+api().label(c.league,c.effect).toUpperCase();badge.style.cssText='position:fixed;z-index:2147483647;top:3px;left:50%;transform:translateX(-50%);padding:6px 12px;background:#ffd54a;color:#111;font:bold 14px Arial,sans-serif;pointer-events:none';document.body.append(badge);
  remove=()=>{stop();badge.remove()};receipt(c,'mounted',{lateMs:elapsed});timer=setTimeout(cancel,duration);
 };
 timer=setTimeout(fire,Math.max(0,c.at-now(c)));
}
g.ManCaveUpperManualFX={receive,cancel,testReceipt:()=>report?{...report}:null};
g.addEventListener('pagehide',cancel);
})(window);
