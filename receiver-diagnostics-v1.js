/* Bounded receiver-side diagnostic observations only. Never controls playback. */
(function(g){
'use strict';
const limit=40,key='mancave-live-diagnostics-v1',now=()=>g.ManCaveTakeoverTest?.serverNow?.()??Date.now();
let rows=[],feed={},signature='';
try{const saved=JSON.parse(sessionStorage.getItem(key)||'[]');if(Array.isArray(saved))rows=saved.slice(0,limit).filter(x=>x&&typeof x==='object'&&Number.isFinite(x.at)&&now()-x.at<86400000)}catch{}
const str=x=>String(x??'').slice(0,150),num=x=>typeof x==='number'&&Number.isFinite(x)?Math.round(x):null;
function record(raw){
 try{
  if(!raw||!['detected','mounted','expired','corrected','superseded','feed','personnel'].includes(raw.stage))return;
  const row={at:now(),stage:raw.stage,league:str(raw.league),game:str(raw.game),event:str(raw.event),kind:str(raw.kind),team:str(raw.team),source:str(raw.source),detail:str(raw.detail)};
  for(const k of ['providerAt','observedAt','dueAt','lateMs','sequence']){const v=num(raw[k]);if(v!==null)row[k]=v}
  if(raw.stage==='mounted'&&row.event&&rows.some(x=>x.stage==='mounted'&&x.event===row.event&&x.game===row.game&&x.league===row.league))row.duplicate=true;
  rows.unshift(row);rows=rows.filter(x=>now()-x.at<86400000).slice(0,limit);
  try{sessionStorage.setItem(key,JSON.stringify(rows))}catch{}
  g.dispatchEvent(new Event('mancave-diagnostics-changed'));
 }catch{}
}
function sample(){
 try{
  const r=g.ManCaveRealtimeFeed?.diagnostics?.()||{},fx=g.ManCaveGameDayFX?.getState?.()||{};
  const game=r.event?str(r.league)+':'+str(r.event):str(fx.game),transport=r.transport&&r.transport!=='inactive'?str(r.transport):game?str(fx.transport):'inactive';
  feed={game,transport,sourceTransport:transport==='inactive'?'':str(r.sourceTransport||''),status:str(fx.game===game?fx.status:''),reason:str(r.reason||(fx.game===game?fx.lastFailure:'')),clockRttMs:num(r.clockRttMs),clockOffsetMs:num(r.clockOffsetMs),receiveLagMs:num(r.receiveAfterObservationMs),sequence:num(r.latestSeq),appliedSequence:num(r.board?.seq),renderObservationMs:num(r.board?.renderObservationMs),delaySeconds:num(r.board?.delaySeconds),lastSuccessAt:num(fx.lastSuccessAt)};
  const shadow=r.coreShadow;
  if(shadow&&['inactive','disabled','not-loaded','connecting','ready','unavailable'].includes(shadow.state)){
   feed.coreShadow={state:str(shadow.state),league:str(shadow.league),event:str(shadow.event),matched:num(shadow.matched),corroborated:num(shadow.corroborated),lastLeadMs:num(shadow.lastLeadMs),observedAt:num(shadow.observedAt),error:str(shadow.error)};
  }
  const sig=game+'|'+transport+'|'+feed.sourceTransport;if(sig!==signature){const prev=signature;signature=sig;if(game||prev)record({stage:'feed',game,league:game.split(':')[0],kind:transport,detail:feed.reason})}
 }catch{}
}
function snapshot(){try{sample();return {schema:1,feed:{...feed},events:rows.filter(x=>now()-x.at<86400000).slice(0,limit),test:g.ManCaveTakeoverTest?.testReceipt?.()||null}}catch{return {schema:1,feed:{},events:[]}}}
g.ManCaveEventDiagnostics=Object.freeze({record,snapshot});
setInterval(sample,5000);
})(window);
