// Shared read-only phase transitions for parent receivers. No nested iframe at live entrypoint.
// Existing assignments/scene routes remain authoritative; phase only chooses the inner direct URL.
const valid=id=>/^\d{5,15}$/.test(String(id||''));
const scope=l=>l==='NFL'?'football/nfl':l==='NBA'?'basketball/nba':null;
const norm=s=>String(s||'').trim().toLowerCase().replace(/\s+/g,' ');
const aliases={NFL:{was:'wsh',jac:'jax',lvr:'lv',la:'lar',sf:'sf'},NBA:{gsw:'gs',nop:'no',nyk:'ny',sas:'sa',uta:'utah',was:'wsh',pho:'phx',brk:'bkn'}};
function teamCode(l,c){c=norm(c);return aliases[l]?.[c]||c}
export function assignedTeam(l,c,team){
 const key=norm(team);if(!key)return null;
 const hits=(c?.competitors||[]).filter(x=>[x?.team?.id,x?.team?.abbreviation,x?.team?.displayName,x?.team?.shortDisplayName,x?.team?.name,x?.team?.location].some(v=>norm(v)===key||v===x?.team?.abbreviation&&teamCode(l,v)===teamCode(l,key)));
 return hits.length===1?hits[0]:null;
}
export function reportedPhase(data,id){
 if(String(data?.header?.id)!==String(id)||!Array.isArray(data.header.competitions)||data.header.competitions.length!==1)return null;
 const c=data.header.competitions[0],s=c?.status?.type||{},n=String(s.name||'').toUpperCase();
 if(s.state==='pre'&&!/CANCEL|POSTPON|SUSPEND/.test(n))return {phase:'pre',competition:c};
 if(s.state==='in')return {phase:/HALFTIME/i.test([n,s.description,s.detail].join(' '))?'half':'live',competition:c};
 if(s.state==='post'&&s.completed===true&&/FINAL|COMPLETE/.test(n)&&!/CANCEL|POSTPON|SUSPEND|FORFEIT/.test(n))return {phase:'post',competition:c};
 return null;
}
function append(path,params){return './'+path+'?'+new URLSearchParams(params).toString()}
export function phaseTarget({league,event,screen,team,baseUrl},reported){
 if(!scope(league)||!valid(event))return baseUrl;
 const p=reported?.phase,competition=reported?.competition;
 const current=p==='pre'||p==='post',q={event:String(event),tv:'1',phase:p||'auto'};
 const upper=screen==='top-left'||screen==='top-right';
 if(screen==='top-left')return append('stadium-nfl-nba-phase-review.html',{league,eventId:String(event)});
 if(screen==='top-right'){
  if(league==='NFL')return current?append('nfl-phase-review.html',{...q,eventId:String(event),view:'top-right'}):p?append('nfl-field-art-review.html',{league,eventId:String(event),screen:'tv'}):baseUrl;
  return current?append('nba-review/basketball-phase-preview.html',q):p?append('nba-review/court-preview.html',{event:String(event),tv:'1'}):baseUrl;
 }
 if(screen==='analytics'||screen==='32-inch'){
  if(!current)return baseUrl; // keep DIRECT existing live V5 filename, preserving Game Day FX
  return league==='NFL'?append('nfl-phase-review.html',{...q,eventId:String(event),view:'32-inch'}):append('nba-review/analytics-phase-six-tile-preview.html',q);
 }
 if(screen==='left-wing'||screen==='right-wing'){
  const side=screen==='left-wing'?'left':'right';
  if(!current)return baseUrl;
  const t=assignedTeam(league,competition,team);
  if(!t)return baseUrl; // ambiguous/nonmatching assignment must never silently switch team
  const homeAway=t.homeAway,teamId=String(t.team.id);
  return league==='NFL'?append('nfl-phase-review.html',{...q,eventId:String(event),view:screen,side,teamId,teamSide:homeAway,privateCoach:'1'}):append('nba-review/wing-phases-preview.html',{...q,side,teamId,teamSide:homeAway,privateCoach:'1'});
 }
 return baseUrl;
}
// Parent-owned polling: a cold-start or failed fetch retains direct existing renderer.
// On a new assignment cancel the old request, don't let stale results cross games.
// No requests for scenes/other sports. Cache final phase just once; no continuous polling on final.
export function makePhaseFollower({fetcher=fetch,apply,interval=20000,setTimer=setTimeout,clearTimer=clearTimeout,delaySeconds=()=>0,now=()=>Date.now()}={}){
 let generation=0,abort=null,timer=null,identity='',last='',current=null,externalAt=0,knownRank=-1,pendingFinal=null,finalTimer=null;
 const cancel=()=>{if(finalTimer!==null)clearTimer(finalTimer);finalTimer=null;pendingFinal=null;generation++;abort?.abort();abort=null;if(timer!=null)clearTimer(timer);timer=null;identity='';last='';current=null;externalAt=0;knownRank=-1};
 const phaseRank=p=>p==='pre'?0:p==='post'?2:p==='live'||p==='half'?1:-1;
 function pumpFinal(){if(finalTimer!==null){clearTimer(finalTimer);finalTimer=null}const p=pendingFinal;if(!p||p.g!==generation)return;const remaining=p.at+Math.max(0,Math.min(120,Number(delaySeconds())||0))*1000-now();if(remaining>0){finalTimer=setTimer(pumpFinal,Math.max(1,Math.min(1000,remaining)));return}pendingFinal=null;p.commit(p.target)}
 function accept(spec,data,commit,external=false,releaseLocal=null){
   const reported=reportedPhase(data,spec.event);if(!reported)return false;
   const rank=phaseRank(reported.phase);if(rank<knownRank)return false;
   const previous=knownRank;knownRank=rank;if(external)externalAt=now();
   const target=phaseTarget(spec,reported);
   if(rank===2&&(previous===1||pendingFinal)){
     if(!pendingFinal)pendingFinal={g:generation,at:Number.isFinite(releaseLocal)?releaseLocal:now(),external:Number.isFinite(releaseLocal),target,commit};
     else if(!pendingFinal.external&&Number.isFinite(releaseLocal)){pendingFinal.at=releaseLocal;pendingFinal.external=true}
     pumpFinal();return true;
   }
   commit(target);return rank===2;
 }
 function report(data,releaseLocal=null){
   const active=current;if(!active||active.generation!==generation)return false;
   return accept(active.spec,data,active.commit,true,releaseLocal);
 }
 function load(spec){
   const k=[spec?.league,spec?.event,spec?.screen,spec?.team,spec?.baseUrl].join('|');
   if(k===identity)return;cancel();identity=k;
   if(!spec||!scope(spec.league)||!valid(spec.event)){return}
   const g=generation;let timeout=null;
   const commit=url=>{if(g!==generation||!url||url===last)return;last=url;apply(url,spec)}
   current={spec,commit,generation:g};commit(phaseTarget(spec,null));
   if(spec.screen==='top-left')return; // direct page already handles phases
   async function poll(){
    if(g!==generation)return;if(externalAt&&now()-externalAt<45000){if(knownRank<2)timer=setTimer(poll,interval);return;}abort=new AbortController();const ctl=abort;
    timeout=setTimeout(()=>ctl.abort(),12000);
    let done=false;
    try{const r=await fetcher('https://site.api.espn.com/apis/site/v2/sports/'+scope(spec.league)+'/summary?event='+encodeURIComponent(spec.event),{cache:'no-store',signal:ctl.signal});if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();if(g!==generation||ctl.signal.aborted)return;done=accept(spec,d,commit);}
    catch{}finally{clearTimeout(timeout);if(g===generation&&!done)timer=setTimer(poll,interval)}
   }
   void poll();
 }
 return {load,cancel,report}
}
