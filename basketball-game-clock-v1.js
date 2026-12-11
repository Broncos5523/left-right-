(function(g){
'use strict';
const array=x=>Array.isArray(x)?x:[];
function fields(st,league){
 const k=st?.type||{},desc=[k.name,k.description,k.detail,k.shortDetail].join(' '),raw=st?.displayClock??st?.clock,m=String(raw??'').match(/^(\d+):(\d+(?:\.\d+)?)$/),remaining=m?+m[1]*60+ +m[2]:raw==null?NaN:Number(raw),period=Number(st?.period),reg=league==='NCAAB'?2:4,len=league==='NBA'?720:league==='WNBA'?600:1200,dur=period<=reg?len:300;
 const running=[st?.clockRunning,st?.isClockRunning,k.clockRunning].find(v=>typeof v==='boolean');
 const elapsed=Number.isInteger(period)&&period>0&&Number.isFinite(remaining)&&remaining>=0&&remaining<=dur?Math.min(period-1,reg)*len+Math.max(0,period-1-reg)*300+dur-remaining:null;
 const stopped=k.state!=='in'||k.completed===true||elapsed===null||remaining<=0||/halftime|timeout|end of|end period|delayed|suspended|intermission/i.test(desc);
 return {remaining,period,elapsed,running,stopped,raw};
}
function scoreKey(c){const a=array(c?.competitors).find(x=>x.homeAway==='away'),h=array(c?.competitors).find(x=>x.homeAway==='home');return a?.score!=null&&h?.score!=null?String(a.score)+':'+String(h.score):null}
function create({league='NCAAB',now=()=>Date.now(),maxEstimate=24}={}){
 let anchor=null;
 function ingest({id,competition,plays,clockOnly=false}){
  const f=fields(competition?.status,league),key=scoreKey(competition),wall=now();if(!id||f.elapsed===null)return false;
  const same=anchor?.id===id,prior=same?anchor:null;
  if(clockOnly&&(!prior||prior.scoreKey!==key||prior.period!==f.period)){if(prior&&f.elapsed>=prior.elapsed){anchor={...prior,canTick:false,blocked:true,wall};}return false}
  if(prior&&prior.period===f.period&&prior.scoreKey===key&&f.elapsed<prior.elapsed&&!f.stopped)return false;
  const changed=!prior||prior.period!==f.period||prior.scoreKey!==key;
  const advanced=!!prior&&f.elapsed>prior.elapsed;
  const latest=array(plays).at(-1),desc=String(latest?.type?.text||'')+' '+String(latest?.text||'');
  const deadBall=f.running!==true&&String(latest?.clock?.displayValue??'')===String(f.raw)&&Number(latest?.period?.number)===f.period&&/timeout|foul|free throw|substitution|subbing|end of/i.test(desc);
  const stopped=f.stopped||deadBall||f.running===false||(clockOnly&&!advanced&&prior?.stopped&&f.running!==true);
  const canTick=!stopped&&(f.running===true||advanced||(!changed&&prior?.canTick&&!prior.blocked));
  const keep=prior&&!changed&&!advanced&&prior.canTick&&canTick;
  anchor={...f,id,scoreKey:key,canTick,blocked:false,stopped,wall:keep?prior.wall:wall};
  return true;
 }
 function read(){if(!anchor)return null;const age=Math.max(0,Math.floor((now()-anchor.wall)/1000)),extra=anchor.canTick?Math.min(age,maxEstimate,Math.floor(anchor.remaining)):0;return {...anchor,remaining:Math.max(0,anchor.remaining-extra),elapsed:anchor.elapsed+extra,confirmedElapsed:anchor.elapsed,estimated:extra>0,stale:anchor.canTick&&age>=maxEstimate}}
 return {ingest,read,reset(){anchor=null}};
}
g.ManCaveBasketballClock={create,fields,scoreKey};
})(typeof window==='undefined'?globalThis:window);