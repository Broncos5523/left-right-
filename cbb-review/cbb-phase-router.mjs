// Isolated direct receiver-routing candidate; no production assignment writes.
import {competition,phaseOf} from './cbb-model.mjs';
export const isCbb=l=>['CBB','NCAAB','NCAAM'].includes(String(l||'').toUpperCase());
const valid=id=>/^\d{5,15}$/.test(String(id||''));
const norm=s=>String(s||'').trim().toLowerCase().replace(/\s+/g,' ');
function url(path,q){return './'+path+'?'+new URLSearchParams(q).toString()}
export function selectCbbTeam(comp,team){
 const wanted=norm(team);if(!wanted)return null;
 const hits=comp.competitors.filter(x=>[x.team?.id,x.team?.displayName,x.team?.shortDisplayName,x.team?.abbreviation,x.team?.location,x.team?.name].some(v=>norm(v)===wanted));
 return hits.length===1?hits[0]:null
}
export function cbbPhaseTarget(spec,summary){
 const {league,event,screen,team,baseUrl}=spec||{};
 if(!isCbb(league)||!valid(event))return baseUrl;
 let c;try{c=competition(summary,event)}catch{return baseUrl}
 const p=phaseOf(c);if(p==='unknown')return baseUrl;
 const phase=p==='pre'||p==='post',q={event:String(event),tv:1,phase:p};
 if(screen==='top-left')return url('stadium-cbb-phase-review.html',{league:'CBB',eventId:event});
 if(screen==='top-right')return phase?url('cbb-review/basketball-phase-preview.html',q):url('cbb-review/court-preview.html',{event,tv:1});
 if(['32-inch','analytics'].includes(screen))return phase?url('cbb-review/analytics-phase-six-tile-preview.html',q):url('cbb-live-analytics-review.html',{event,tv:1});
 if(['left-wing','right-wing'].includes(screen)){
  const t=selectCbbTeam(c,team);if(!t)return baseUrl;const side=screen==='left-wing'?'left':'right',teamId=String(t.team.id);
  return phase?url('cbb-review/wing-phases-preview.html',{...q,side,teamId,teamSide:t.homeAway,privateCoach:1}):url('cbb-live-wing-review.html',{sport:'cbb',team:t.team.displayName,eventId:event,side,tv:1,teamId,wingArt:'cbb-arena-v1'});
 }
 return baseUrl;
}
export function makeCbbPhaseFollower({apply,fetcher=fetch,interval=12000,setTimer=setTimeout,clearTimer=clearTimeout,delaySeconds=()=>Number(globalThis.ManCaveSyncSeconds||0),now=()=>Date.now()}={}){
 let generation=0,identity='',timer=null,abort=null,current=null,last='',rank=-1,pendingFinal=null,finalTimer=null;
 const stop=()=>{if(finalTimer!==null)clearTimer(finalTimer);finalTimer=null;pendingFinal=null;generation++;abort?.abort();abort=null;if(timer!==null)clearTimer(timer);timer=null;identity='';current=null;last='';rank=-1};
 const commit=(s,target)=>{if(!target||last===target)return;last=target;apply(target,s)};
 function pumpFinal(){if(finalTimer!==null){clearTimer(finalTimer);finalTimer=null}const p=pendingFinal;if(!p||p.g!==generation)return;const left=p.at+Math.max(0,Math.min(120,Number(delaySeconds())||0))*1000-now();if(left>0){finalTimer=setTimer(pumpFinal,Math.max(1,Math.min(1000,left)));return}pendingFinal=null;commit(p.spec,p.target)}
 function accept(summary){const s=current;if(!s)return false;let c;try{c=competition(summary,s.event)}catch{return false};const p=phaseOf(c),r=p==='pre'?0:p==='live'||p==='half'?1:p==='post'?2:-1;if(r<0||r<rank)return false;const previous=rank;rank=r;const target=cbbPhaseTarget(s,summary);if(r===2&&(previous===1||pendingFinal)){if(!pendingFinal)pendingFinal={g:generation,at:now(),spec:s,target};pumpFinal();return true}commit(s,target);return p==='post'}
 function load(spec){const k=[spec?.league,spec?.event,spec?.screen,spec?.team,spec?.baseUrl].join('|');if(k===identity)return;stop();if(!spec||!isCbb(spec.league)||!valid(spec.event))return;identity=k;current=spec;commit(spec,spec.baseUrl);const g=generation;
  async function poll(){if(g!==generation||!current)return;const controller=new AbortController();abort=controller;let final=false;try{const r=await fetcher('https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event='+encodeURIComponent(spec.event),{signal:controller.signal,cache:'no-store'});if(!r.ok)throw Error('ESPN summary unavailable');const j=await r.json();if(g===generation&&!controller.signal.aborted)final=accept(j)}catch{/* keep latest verified board */}finally{if(abort===controller)abort=null;if(g===generation&&!final)timer=setTimer(poll,interval)}}
  poll();
 }
 return {load,report:accept,cancel:stop}
}
