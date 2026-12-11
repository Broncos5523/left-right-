/* Explicit operator-only preview commands. No feed mutation or receiver writes. */
(function(g){
'use strict';
const football=[['touchdown','Touchdown'],['pick6','Pick - 6'],['fieldgoal','Field goal'],['safety','Safety'],['int','Interception'],['fum','Fumble recovery'],['downs','Turnover on downs']];
const hoops=[['basket','Made basket'],['three','Three-pointer'],['sub','Substitution'],['foulout','Fouled out']];
const catalog={nfl:football,cfb:football,nba:hoops,cbb:hoops,wnba:hoops,nhl:[['goal','Goal'],['pp','Power-play goal'],['hat','Hat trick']],mlb:[['receipt','Board delivery check']]};
const leagueOf=v=>v?.type==='team'?String(v.game||'').split('-')[0].replace(/^ncaab$/,'cbb').replace(/^ncaaf$/,'cfb'):v?.type==='analytics'?({NFL:'nfl',NCAAF:'cfb',NBA:'nba',NCAAB:'cbb',WNBA:'wnba',NHL:'nhl',MLB:'mlb'}[v.league]||''):'';
const kindOf=v=>v?.type==='analytics'||location.pathname.endsWith('/analytics-tv.html')?'analytics':'wing';
const assignmentKey=v=>JSON.stringify([v?.type||'',v?.game||'',v?.league||'',String(v?.eventId||''),String(v?.updatedAt||'')]);
const canPreview=v=>!!v?.type&&['team','analytics','broncos-legends','broncos-moments','gta-map','gta-gallery','upcoming','live','wrestling','rotation','gta6','gta-neon','gta-street','gta-crew','gta-firefight'].includes(v.type);
const supports=(league,effect,kind)=>!!catalog[league]?.some(([id])=>id===effect)&&(!(league==='nba'||league==='cbb'||league==='wnba')||kind==='wing');
const label=(league,effect)=>catalog[league]?.find(([id])=>id===effect)?.[1]||'Delivery check';
const seen=new Set();let current=null,timer=0,stop=null,clockOffset=0;
const serverNow=()=>Date.now()+clockOffset;
function setClockOffset(v){if(typeof v==='number'&&Number.isFinite(v))clockOffset=v;}
const durationOf=(league,effect)=>league==='nhl'?(effect==='hat'?10000:effect==='pp'?5000:8000):['nfl','cfb'].includes(league)?8000:['nba','wnba','cbb'].includes(league)?(effect==='basket'?6000:effect==='three'?8000:5000):4000;
function alignAnimations(node,elapsed){if(elapsed<=0||!node)return;try{for(const a of node.getAnimations?.({subtree:true})||[])a.currentTime=elapsed}catch{}}
const frame=()=>document.getElementById('board');
function cleanup(){clearTimeout(timer);timer=0;if(stop){stop();stop=null}}
function show(c,v){
 const f=frame();if(!f||f.hidden||f.classList.contains('hidden'))return;
 let doc,w,url;try{doc=f.contentDocument;w=f.contentWindow;if(!doc?.body||!w)return;url=new URL(doc.location.href)}catch{return}
 const eid=url.searchParams.get('eventId')||url.searchParams.get('event');
 const preview=c.preview===true&&c.league==='nhl'&&c.assignmentKey===assignmentKey(v)&&canPreview(v);
 if((!preview&&String(eid)!==String(v.eventId))||url.origin!==location.origin||!supports(c.league,c.effect,kindOf(v)))return;
 if(doc.querySelector('.tdfx,.nhlgfx,#nbaFlash.active,#wingFxTakeover'))return; // never cover a live celebration
 const k=kindOf(v),e=c.effect,league=c.league,full=durationOf(league,e),elapsed=Math.max(0,serverNow()-c.at);let remove=()=>{},duration=full-elapsed,selector='';if(duration<=0)return;
 if(league==='nfl'||league==='cfb'){
  const college=league==='cfb',t={id:'12',abbreviation:'ARIZ',location:'Arizona',name:'Wildcats',displayName:'Arizona Wildcats',color:'CC0033',alternateColor:'0C234B'};
  const identity=college?g.ManCaveTouchdownFX?.collegeIdentity(t):null;
  const logo=college?identity?.logo:'https://a.espncdn.com/i/teamlogos/nfl/500/den.png';
  const event={id:c.id,league,kind:e,turnover:['int','fum','downs'].includes(e),abbr:college?'ARIZ':'DEN',team:college?'Arizona Wildcats':'Denver Broncos',schoolId:'12',identity,logo,face:logo,name:'TEST PLAYER',play:'SAMPLE '+label(league,e).toUpperCase(),period:4,clock:'02:10',away:'LV',home:'DEN',awayScore:10,homeScore:17,points:e==='fieldgoal'?3:e==='safety'?2:6};
  if(!g.ManCaveTouchdownFX)return;remove=g.ManCaveTouchdownFX.mount(doc.body,k,event,duration,{fixed:true,elapsedMs:elapsed});selector='.tdfx';
 }else if(league==='nhl'){
  if(!g.ManCaveNHLGoalFX)return;
  
  remove=g.ManCaveNHLGoalFX.mount(doc.body,k,{id:c.id,abbr:'BOS',team:'Boston Bruins',name:'TEST PLAYER',away:'NYR',home:'BOS',awayScore:1,homeScore:3,period:3,clock:'02:10',shot:'WRIST SHOT',distance:'20 FT',assists:'SAMPLE',special:e==='goal'?'':e},duration,{fixed:true,elapsedMs:elapsed});selector='.nhlgfx';
 }else if(['nba','wnba','cbb'].includes(league)){
  if(e==='sub'||e==='foulout'){if(!w.WingFX?.demo?.(e))return;selector='#wingFxTakeover';}
  else{const api=league==='cbb'?w.ManCaveCbbFlash:w.ManCaveNbaFlash;if(!api?.demo)return;api.demo(e==='basket'?2:3);selector='#nbaFlash.active';}
 }
 if(selector&&!doc.querySelector(selector)){remove();return}
 alignAnimations(selector?doc.querySelector(selector):null,elapsed);
 // Clearly distinguish every synthetic effect from a real sporting event.
 const badge=doc.createElement('div');badge.id='mancaveTakeoverTestBadge';badge.textContent='TEST ONLY · R5 · '+league.toUpperCase()+' · '+label(league,e).toUpperCase()+' · '+Math.round(elapsed)+'ms late';
 badge.style.cssText='position:fixed;z-index:2147483647;top:3px;left:50%;transform:translateX(-50%);padding:6px 12px;background:#ffd54a;color:#111;font:bold 14px Arial,sans-serif;white-space:nowrap;border-radius:3px;pointer-events:none';
 doc.body.appendChild(badge);
 let done=false;stop=()=>{if(done)return;done=true;badge.remove();if(typeof remove==='function')remove()};
 timer=setTimeout(()=>{stop?.();stop=null;timer=0},Math.max(0,c.at+full-serverNow()));
 g.__ManCaveTakeoverTest={id:c.id,league,effect:e,at:serverNow(),localAt:Date.now(),scheduledAt:c.at,lateMs:elapsed,mode:selector?'renderer':'delivery-only'};
}
function receive(v){
 const c=v?.fxTest;
 const assignment=assignmentKey(v);
 if(current&&current.assignment!==assignment){cleanup();current=null}
 const preview=c?.preview===true&&c.league==='nhl'&&canPreview(v)&&c.assignmentKey===assignment;
 if(!c||!catalog[c.league]||(!preview&&(leagueOf(v)!==c.league||String(v.eventId)!==String(c.eventId)))||!supports(c.league,c.effect,kindOf(v)))return;
 if(typeof c.id!=='string'||!/^[a-z0-9-]{8,80}$/i.test(c.id)||!Number.isFinite(c.at)||!Number.isFinite(c.expires)||c.expires-c.at>30000||serverNow()>c.expires||c.at-serverNow()>15000||seen.has(c.id))return;
 try{if(sessionStorage.getItem('mancave-last-fx-test')===c.id)return;sessionStorage.setItem('mancave-last-fx-test',c.id)}catch{}
 seen.add(c.id);if(seen.size>100)seen.delete(seen.values().next().value);
 cleanup();current={assignment,id:c.id};
 const fire=()=>{timer=0;if(current?.id!==c.id||serverNow()>c.expires)return;const wait=c.at-serverNow();if(wait>0){timer=setTimeout(fire,wait);return}show(c,v)};
 timer=setTimeout(fire,Math.max(0,c.at-serverNow()));
}
g.ManCaveTakeoverTest=Object.freeze({catalog,leagueOf,kindOf,supports,label,receive,assignmentKey,canPreview,setClockOffset,serverNow,durationOf,revision:5});
g.addEventListener('pagehide',cleanup);
})(window);
