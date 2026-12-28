// NCAA-only five-screen playback candidate. Reuses existing shared room journal;
// direct ESPN data is for the board fallback, never unsynchronized takeover playback.
import {createCbbTransitionDetector} from './cbb-takeover-model.mjs';
import {renderTakeover} from './cbb-five-board-fx.mjs';
import {competition,phaseOf,orderedPlays} from './cbb-model.mjs';
import {athletes} from './cinematic-model.mjs';
const roles=['top-left','top-right','left-wing','right-wing','analytics','32-inch'];
const kinds={'game-start':'intro',halftime:'half','second-half-start':'start','overtime-start':'start','game-final':'final','game-winner':'gameWinner','buzzer-beater':'buzzerBeater','late-go-ahead':'lateGoAhead','late-tie':'lateTie','unanswered-run':'run','player-milestone':'points'};
const phaseKinds=new Set(['intro','half','start','final']);
export function cbbRenderEvent(event,summary,id){
 const c=competition(summary,id),teams=['away','home'].map(side=>{const t=c.competitors.find(x=>x.homeAway===side);return {...t.team,id:String(t.team.id),side,logo:t.team.logos?.[0]?.href||t.team.logo,score:t.score==null?null:Number(t.score),linescores:(t.linescores||[]).map(x=>x.displayValue==null&&x.value==null?null:Number(x.displayValue??x.value))}});
 const kind=kinds[event.kind];if(!kind)return null;
 const phase=phaseKinds.has(kind),score=event.score||teams.map(t=>t.score),scores={away:score[0],home:score[1]},tie=score[0]===score[1];
 const player=event.playerId?athletes(summary).get(String(event.playerId)):null;
 const team=event.teamId?teams.find(t=>t.id===String(event.teamId)):kind==='final'&&!tie?teams.find(t=>t.score===Math.max(...score)):null;
 const play=event.playId?orderedPlays(summary).find(p=>String(p.id)===String(event.playId)):null;
 return {id:event.key,kind,phase,period:event.period,number:event.level,clockText:play?.clock?.displayValue||c.status?.displayClock,team,teams,scores,tie,actor:player?{name:player.name,face:player.photo}:null,description:play?.text||'',venue:summary.gameInfo?.venue?.fullName||'',scheduled:event.scheduled||Date.parse(c.date),duration:kind==='start'?2000:phase?2600:2800};
}
export function createCbbReceiverFX({eventId,role,mount,clock=Date.now,delaySeconds=()=>0,enabled=()=>true,render=renderTakeover,setTimer=setTimeout,clearTimer=clearTimeout,shared=globalThis.ManCaveSharedSports}={}){
 if(!roles.includes(role)||!/^\d{5,15}$/.test(String(eventId))||!mount)return {ingest:()=>[],startJournal:()=>()=>{},dispose(){}};
 const id=String(eventId),screen=role==='32-inch'?'analytics':role;
 let detector=createCbbTransitionDetector(id),lastSeq=-Infinity,last=null,lastAt=0,active=true,shown=null,queued=null,timer=null,endTimer=null,introTimer=null,pollTimer=null,abort=null,stopJournal=null;
 const consumed=new Set();
 const local=t=>typeof shared?.localAt==='function'?shared.localAt(t):t;
 function clear(){if(timer!==null)clearTimer(timer);timer=null;queued=null}
 function hide(){if(endTimer!==null)clearTimer(endTimer);endTimer=null;shown?.();shown=null}
 function show(e,start,followup=null){if(!active||!enabled())return;const now=clock(),remaining=start+e.duration-now;if(remaining<=0)return;if(now<start){queued={e,start};timer=setTimer(()=>{queued=null;timer=null;show(e,start,followup)},start-now);return}hide();shown=render(mount,e,screen,'cbb',{elapsedMs:now-start});endTimer=setTimer(()=>{hide();if(followup&&active)show(followup,start+e.duration)},remaining)}
 const validPacket=p=>String(p?.summary?.header?.id)===id&&String(p?.summary?.header?.league?.id)==='41'&&Number.isFinite(p.seq)&&Number.isFinite(p.releaseAt)&&p.releaseAt>=p.seq;
 function baseline(packet){detector=createCbbTransitionDetector(id);try{detector.observe(packet.summary,packet.seq)}catch{}clear();hide()}
 function ingest(packet,{recovery=false,intro=false}={}){
  if(!active||!validPacket(packet)||(!intro&&packet.seq<=lastSeq))return [];
  const now=clock(),released=local(packet.releaseAt),seen=local(packet.seq),serverNow=packet.seq+(now-seen),stale=now-released>30000||released-now>150000;
  if(!intro){lastSeq=packet.seq;last=packet;lastAt=now;}
  let out=[];if(recovery||stale||!enabled()){baseline(packet)}else{
   try{out=detector.observe(packet.summary,serverNow)}catch{return []}
   // Exact same packet/event order gives every receiver the same priority.
   let events=out.map(e=>cbbRenderEvent(e,packet.summary,id)).filter(Boolean);
   const priorities={gameWinner:20,final:19,half:18,intro:17,start:16,buzzerBeater:15,lateGoAhead:13,lateTie:12,points:11,run:10};
   events.sort((a,b)=>(priorities[b.kind]||0)-(priorities[a.kind]||0));
   for(const e of events)if(consumed.has(e.id)===false){consumed.add(e.id);const start=e.kind==='intro'?local(e.scheduled):released+Math.max(0,Math.min(120,Number(delaySeconds())||0))*1000;clear();const final=e.kind==='gameWinner'?events.find(x=>x.kind==='final'&&!consumed.has(x.id)):null;if(final)consumed.add(final.id);show(e,start,final);break}
  }
  if(introTimer!==null)clearTimer(introTimer);introTimer=null;
  if(!intro){try{const c=competition(packet.summary,id),scheduled=Date.parse(c.date),target=local(scheduled);if(phaseOf(c)==='pre'&&Number.isFinite(target)&&target>now&&target-now<60000){introTimer=setTimer(()=>{if(active&&last&&clock()-lastAt<=25000)ingest(last,{intro:true})},target-now)}}catch{}}
  return out;
 }
 function startJournal({onSnapshot=()=>{},onError=()=>{},pollMs=3500}={}){
  stopJournal?.();let running=true,needBaseline=true;
  async function tick(){if(!active||!running)return;const controller=new AbortController();abort=controller;
   try{if(typeof shared?.journal!=='function')throw Error('Shared CBB journal unavailable');const packets=await shared.journal('cbb',id,needBaseline?0:lastSeq,controller.signal);if(!active||!running||controller.signal.aborted)return;
    const good=(Array.isArray(packets)?packets:[]).filter(validPacket);for(const packet of needBaseline?good.slice(-1):good){if(!active||!running)break;ingest(packet,{recovery:needBaseline||packet.recoveryBaseline===true});needBaseline=false;onSnapshot(packet.summary,packet)}
   }catch(e){if(active&&running&&!controller.signal.aborted){needBaseline=true;clear();hide();onError(e)}}
   finally{if(abort===controller)abort=null;if(active&&running)pollTimer=setTimer(tick,pollMs)}}
  tick();const stop=()=>{running=false;clearTimer(pollTimer);pollTimer=null;abort?.abort();abort=null;};stopJournal=stop;return stop;
 }
 function dispose(){active=false;stopJournal?.();clear();hide();if(introTimer!==null)clearTimer(introTimer);introTimer=null;}
 return {ingest,startJournal,dispose,getState:()=>({lastSeq,showing:!!shown,pending:queued?.e.kind||null,consumed:consumed.size})};
}
