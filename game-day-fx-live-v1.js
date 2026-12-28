(function(g){
'use strict';
const frame=document.getElementById('board');
if(!frame)return;
const qs=new URLSearchParams(location.search),interval=5000,channel='game-day-fx';
const clamp=n=>Math.max(0,Math.min(120,Number(n)||0));
let game=null,detector=null,generation=0,poll=0,abort=null,stop=null,showing=false,suspended=false,status='waiting',lastEvent='',cursor=0;
const pending=new Map(),accepted=new Set();
let coreBaselined=false;
let lastPollAt=0,lastSuccessAt=0,lastDetected='',lastFailure='',transport='poll',stream=null,watchdog=0,pilotUnsubscribe=null;
function identify(href){
 if(g.ManCaveStaticScene)return null;
 try{
  const url=new URL(href||frame.getAttribute('src')||'',location.href);
  if(url.origin!==location.origin)return null;
  let league='',event='';
  if(url.pathname.endsWith('/team-board.html')){league=url.searchParams.get('sport');event=url.searchParams.get('eventId')}
  else{
   const routes={'/analytics-32-inch-nfl-v2.html':'nfl','/analytics-32-inch-ncaaf-v1.html':'cfb','/analytics-32-inch-nhl-v1.html':'nhl','/nhl-six-panel-live-review-v1.html':'nhl'};
   league=url.pathname.endsWith('/analytics-32-inch-football-v5-live.html')?(url.searchParams.get('league')==='cfb'?'cfb':'nfl'):routes[Object.keys(routes).find(path=>url.pathname.endsWith(path))];event=url.searchParams.get('event');
  }
  if(!['nfl','cfb','nhl'].includes(league)||!/^\d{5,15}$/.test(event||''))return null;
  if(league==='nfl'&&g.ManCaveFiveBoardFXActive?.league==='nfl'&&g.ManCaveFiveBoardFXActive?.event===String(event))return null;
  return {league,event,key:league+':'+event};
 }catch{return null}
}
function settings(league){
 const hockey=league==='nhl',config=(hockey?g.ManCaveNHLConfig:g.ManCaveTDConfig)||{};
 const override=qs.get(hockey?'nhlfx':'tdfx');
 const enabled=override==='1'||(override!=='0'&&config.enabled!==false);
 return {enabled,delay:clamp(!hockey&&qs.has('tdDelay')?qs.get('tdDelay'):config.delay)};
}
// Independent physical display calibration, applied only to the Analytics
// takeover release, never to game snapshots or the master broadcast delay.
function displayOffset(league){
 if(!location.pathname.endsWith('/analytics-tv.html'))return 0;
 const raw=league==='nhl'?g.ManCaveNHLConfig?.analyticsOffsetMs:league==='nfl'?g.ManCaveTDConfig?.nflAnalyticsOffsetMs:league==='cfb'?g.ManCaveTDConfig?.cfbAnalyticsOffsetMs:0;
 return Number.isFinite(raw)?Math.max(0,Math.min(3000,Math.round(raw))):0;
}
function renderer(){return game?.league==='nhl'?g.ManCaveNHLGoalFX:g.ManCaveTouchdownFX}
function clearQueue(){
 g.ManCaveSync?.clear(channel);
 for(const record of pending.values())clearTimeout(record.timer);
 pending.clear();
}
function reset(){
 generation++;pilotUnsubscribe?.();pilotUnsubscribe=null;clearTimeout(poll);clearTimeout(watchdog);stream?.close();stream=null;transport='poll';if(abort)abort.abort();abort=null;
 clearQueue();accepted.clear();coreBaselined=false;if(stop)stop();stop=null;showing=false;game=null;detector=null;cursor=0;
}
// Do not celebrate a play that first arrives far behind the current game clock.
// This uses GAME time, before the user's deliberate broadcast synchronization delay.
function eventAge(event,summary,league){
 const status=summary?.header?.competitions?.[0]?.status||{};
 const p=Number(event.period),nowP=Number(status.period);
 const seconds=v=>{const m=String(v??'').match(/^(\d+):(\d{2})(?:\.\d+)?$/);return m?+m[1]*60+ +m[2]:null};
 const c=seconds(event.clock),nowC=seconds(status.displayClock);
 if(!Number.isInteger(p)||p<1||!Number.isInteger(nowP)||nowP<p||c===null||nowC===null)return null;
 // Do not estimate variable overtime lengths; only compare within an OT period.
 const reg=league==='nhl'?3:4,len=league==='nhl'?1200:900;
 if(nowP===p)return c-nowC;
 if(nowP>reg||p>reg)return null;
 return c+(nowP-p-1)*len+len-nowC;
}
function diag(stage,r,extra={}){try{const e=r.event||{};g.ManCaveEventDiagnostics?.record({stage,league:game?.league,game:game?.event,event:r.id,kind:e.kind||e.special||'goal',team:e.abbr,source:e.source||transport,providerAt:r.providerAt,observedAt:r.observedAt,sequence:r.sequence,...extra})}catch{}}
function show(record){
 if(!pending.has(record.id)||record.generation!==generation||identify()?.key!==game?.key||!settings(game.league).enabled)return;
 const fullDuration=game.league==='nhl'?(record.event.special==='hat'?10000:record.event.special==='pp'?5000:8000):8000;
 const delay=g.ManCaveSync?.managed?g.ManCaveSync.delay:settings(game.league).delay;
 const start=record.at+delay*1000;
 const duration=Math.min(fullDuration,Math.max(0,start+fullDuration-Date.now()));
 if(Date.now()<start){record.timer=setTimeout(()=>show(record),start-Date.now());return}
 if(duration<=0){pending.delete(record.id);lastFailure='Takeover expired before display: '+record.id;status='expired';diag('expired',record,{detail:lastFailure});return}
 // Preserve the pending event if the iframe is between documents. Retry within the
 // original shared window; never restart a full animation or replay a stale event.
 try{
  const doc=frame.contentDocument;
  if(!doc?.body||identify(doc.location.href)?.key!==game.key){status='overlay-unavailable';lastFailure='Assigned iframe not ready';record.timer=setTimeout(()=>show(record),Math.min(200,duration));return;}
  if(stop)stop();
  const kind=location.pathname.endsWith('/analytics-tv.html')?'analytics':'wing';
  const remove=renderer().mount(doc.body,kind,record.event,duration,{fixed:true,elapsedMs:Math.max(0,Date.now()-start)});
  const overlay=doc.body.lastElementChild;
  if(overlay?.classList.contains(game.league==='nhl'?'nhlgfx':'tdfx')){overlay.style.position='fixed';const late=Math.max(0,Date.now()-start);if(late>0)try{for(const a of overlay.getAnimations?.({subtree:true})||[])a.currentTime=late}catch{}}
  for(const [key,item] of pending)if(item.at<=record.at){if(key!==record.id)diag('superseded',item,{detail:'Newer effect took precedence'});clearTimeout(item.timer);pending.delete(key)}
  showing=true;lastEvent=record.id;lastFailure='';status='celebrating';
  if(overlay?.classList.contains(game.league==='nhl'?'nhlgfx':'tdfx')){const delta=Math.max(0,Date.now()-start);diag('mounted',record,{dueAt:(g.ManCaveTakeoverTest?.serverNow?.()??Date.now())-delta,lateMs:delta});}
  let ended=false;
  const timer=setTimeout(()=>{if(!ended){ended=true;remove();showing=false;status='watching'}},duration);
  stop=()=>{if(ended)return;ended=true;clearTimeout(timer);remove();showing=false};
 }catch(error){status='overlay-unavailable';lastFailure=String(error.message||error);console.debug('Game Day FX overlay',error);record.timer=setTimeout(()=>show(record),Math.min(200,duration))}
}
function schedule(record){
 clearTimeout(record.timer);
 if(g.ManCaveSync?.managed)g.ManCaveSync.submit(channel,()=>show(record),record.at);
 else record.timer=setTimeout(()=>show(record),Math.max(0,record.at+settings(game.league).delay*1000-Date.now()));
}
function cancelCorrections(summary){
 const scores=new Map((summary?.header?.competitions?.[0]?.competitors||[]).map(x=>[String(x.team?.id||''),x.score==null||x.score===''?NaN:Number(x.score?.value??x.score)]));
 let changed=false;
 const turnoverIds=game?.league!=='nhl'&&Array.isArray(summary?.drives?.previous)&&g.ManCaveFootballTurnoverFX?new Set([...g.ManCaveFootballTurnoverFX.extract(summary,game.league).map(e=>e.id),...(summary.coreConfirmedEvents||[]).filter(e=>e.kind==='turnover').map(e=>String(e.play?.id||''))]):null;
 for(const [key,record] of pending){
  const summaryScore=scores.get(record.event.tid),boardScore=Number(summary.scoreboardScores?.[record.event.tid]);
  const score=record.event.source==='espn-core'&&Number.isFinite(boardScore)?Math.max(summaryScore,boardScore):summaryScore;
  if((record.event.turnover&&turnoverIds&&!turnoverIds.has(record.id))||(!record.event.turnover&&Number.isFinite(score)&&Number.isFinite(record.minimum)&&score<record.minimum)){diag('corrected',record,{detail:'Provider correction before display'});clearTimeout(record.timer);pending.delete(key);changed=true}
 }
 if(changed){g.ManCaveSync?.clear(channel);for(const record of [...pending.values()].sort((a,b)=>a.at-b.at))schedule(record)}
 return scores;
}
function wallAge(event,summary,observed){
 const plays=[...(summary.scoringPlays||[]),...(summary.plays||[]),...(summary.drives?.previous||[]).flatMap(d=>d.plays||[]),...(summary.drives?.current?.plays||[])];
 for(const p of plays)if(String(p.id)===String(event.id))for(const k of ['wallclock','wallClock','wallClockTime','timeActual']){
  if(typeof p[k]!=='string'||!p[k].includes('T')||!/(Z|[+-]\d{2}:\d{2})$/i.test(p[k]))continue;
  const stamp=Date.parse(p[k]);if(Number.isFinite(stamp)&&stamp<=observed+5000)return observed-stamp;
 }
 return null;
}

function coreEvents(summary,selected){
 if(selected.league!=='nfl'||!Array.isArray(summary.coreConfirmedEvents))return [];
 const entries=summary.coreConfirmedEvents,wasReady=coreBaselined;coreBaselined=true;
 if(!wasReady){for(const e of entries)if(e.play?.id)accepted.add(String(e.play.id));return []}
 const teams=new Map((summary.header?.competitions?.[0]?.competitors||[]).map(x=>[String(x.team?.id),x]));
 const events=[];
 for(const entry of entries){
  const p=entry.play,id=String(p?.id||'');
  if(!id.startsWith(selected.event)||accepted.has(id))continue;
  if(entry.kind==='score'&&teams.has(String(entry.team))){
   const tid=String(entry.team),side=teams.get(tid).homeAway,target=Number(p[side+'Score']),board=Number(summary.scoreboardScores?.[tid]);
   if(!['home','away'].includes(side)||!Number.isFinite(target)||target<=0||target!==board)continue;
   const synthetic={...summary,scoringPlays:[{...p,team:{id:tid},scoringPlay:true}],drives:{previous:[],current:{plays:[]}},plays:[]};
   const e=g.ManCaveTouchdownFX.extract(synthetic,'nfl').find(e=>e.id===id&&e.tid===tid);
   if(e)events.push({...e,confirmedScore:target,source:'espn-core'});
  }else if(entry.kind==='turnover'&&teams.has(String(entry.offense))&&teams.has(String(entry.defense))&&entry.offense!==entry.defense){
   const off=String(entry.offense),def=String(entry.defense),play={...p,start:{...p.start,team:{id:off}},end:{...p.end,team:{id:def}}};
   const synthetic={...summary,scoringPlays:[],drives:{previous:[{id:'core-'+id,team:{id:off},result:/fumble/i.test(p.type?.text||'')?'FUMBLE':'INT',plays:[play]}],current:{id:'next-'+id,team:{id:def},plays:[]}}};
   const e=g.ManCaveFootballTurnoverFX.extract(synthetic,'nfl').find(e=>e.id===id&&e.tid===def);
   if(e)events.push({...e,source:'espn-core'});
  }
 }
 return events;
}

function processSnapshots(snapshots,selected,key,localAt,shared,wall=false){
 for(const snap of snapshots){
  if(shared&&snap.seq<=cursor)continue;
  const summary=snap.summary;
  if(summary?.header?.id&&String(summary.header.id)!==selected.event)throw Error('Summary belongs to another game');
  if(shared)cursor=snap.seq;
  if(snap.recoveryBaseline){
   cancelCorrections(summary);
   for(const event of detector.ingest(summary,snap.seq))accepted.add(event.id);
   coreBaselined=false;coreEvents(summary,selected);continue;
  }
  if(wall&&Date.now()-localAt(snap.seq)>30000){detector.ingest(summary,snap.seq);continue}
  const scores=cancelCorrections(summary);
  const normal=detector.ingest(summary,shared?snap.seq:Date.now());
  const early=wall?coreEvents(summary,selected):[];
  for(const event of [...normal,...early]){
   lastDetected=event.kind+' '+event.id+' '+(event.clock||'');
   const age=wall?wallAge(event,summary,snap.seq):eventAge(event,summary,selected.league);
   // The provider's play timestamp measures feed delay, not when the confirmed event arrived.
   // The fresh shared snapshot and detector baseline prevent historic replay. Do not drop a
   // newly confirmed NFL turnover just because ESPN took more than 30 seconds to verify it.
   if(!wall&&age!==null&&age>90){lastFailure='Stale play: '+age+' game seconds';continue;}
   if(wall&&age!==null&&age>30000)console.info('Late confirmed realtime play',event.id,age+' ms');
   const record={id:event.id,event,minimum:event.confirmedScore??scores.get(event.tid),at:(shared?localAt(snap.releaseAt):localAt())+displayOffset(selected.league),shared:!!shared,generation:key,timer:0};
   if(pending.has(record.id)||lastEvent===record.id||accepted.has(record.id))continue;
   record.sequence=shared?snap.seq:null;record.observedAt=shared?snap.seq:(g.ManCaveTakeoverTest?.serverNow?.()??Date.now());record.providerAt=wall&&age!==null?snap.seq-age:null;
   accepted.add(record.id);pending.set(record.id,record);diag('detected',record);schedule(record);
  }
 }
 if(!showing&&status!=='overlay-unavailable'&&status!=='expired')status='watching';
}
const pilotBase='https://man-cave-realtime-engine.onrender.com';
function wantsPilot(selected){return !!g.ManCaveRealtimeFeed?.eligible(selected?.league,selected?.event)}
function startPilot(key){
 transport='connecting';const selected={...game};
 const fallback=reason=>{
  if(key!==generation||transport==='fallback')return;
  transport='fallback';lastFailure=reason;cursor=0;status='feed-retrying';poll=setTimeout(()=>tick(key),0);
 };
 const feed=g.ManCaveRealtimeFeed;
 if(!feed){fallback('Shared realtime feed unavailable');return}
 pilotUnsubscribe=feed.subscribe(selected.league,selected.event,packet=>{
  if(key!==generation)return;
  clearTimeout(poll);if(abort)abort.abort();
  lastPollAt=lastSuccessAt=Date.now();transport='push';
  try{if(packet.recoveryBaseline){cursor=packet.seq;cancelCorrections(packet.summary);for(const e of detector.ingest(packet.summary,packet.seq))accepted.add(e.id);coreBaselined=false;coreEvents(packet.summary,selected);if(!showing)status='watching';return}processSnapshots([packet],selected,key,t=>packet.localReleaseAt+t-packet.releaseAt,true,true)}
  catch(error){fallback(String(error.message||error))}
 },(state,reason)=>{
  if(key!==generation)return;
  if(state==='fallback'){fallback(reason);return}
  if(state==='push'){clearTimeout(poll);if(abort)abort.abort()}
  transport=state;lastPollAt=Date.now();
  if(state==='reconnecting'){status='feed-retrying';lastFailure=reason}
 });
 if(!pilotUnsubscribe)fallback('Realtime pilot not available');
}
async function tick(key){
 if(key!==generation||!game||suspended||transport==='push'||transport==='reconnecting')return;
 lastPollAt=Date.now();const selected={...game},at=Math.floor(Date.now()/interval)*interval+interval;
 const request=new AbortController();abort=request;
 const shared=g.ManCaveSharedSports;
 const timeout=setTimeout(()=>request.abort(),shared?14000:4000);
 try{
  let snapshots;
  if(shared)snapshots=await shared.journal(selected.league,selected.event,cursor,request.signal);
  else{
   const sport=selected.league==='nhl'?'hockey/nhl':'football/'+(selected.league==='cfb'?'college-football':'nfl');
   const response=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+sport+'/summary?event='+encodeURIComponent(selected.event),{cache:'no-store',signal:request.signal});
   if(!response.ok)throw Error('ESPN '+response.status);
   snapshots=[{summary:await response.json()}];
  }
  if(key!==generation||game?.key!==selected.key||request.signal.aborted||transport==='push'||transport==='reconnecting')return;
  lastSuccessAt=Date.now();
  processSnapshots(snapshots,selected,key,shared?t=>shared.localAt(t):()=>at,!!shared,transport==='fallback'&&!!shared);
 }catch(error){if(key===generation&&!request.signal.aborted&&transport!=='push'){status='feed-retrying';lastFailure=String(error.message||error);console.debug('Game Day FX feed retry',error)}}
 finally{
  clearTimeout(timeout);if(abort===request)abort=null;
  if(key===generation&&!suspended&&transport!=='push'&&transport!=='reconnecting')poll=setTimeout(()=>tick(key),shared?1500:Math.max(200,interval-Date.now()%interval));
 }
}
function refresh(){
 if(suspended)return;
 const selected=identify(),enabled=selected&&settings(selected.league).enabled;
 if(selected?.key===game?.key&&enabled){
  // Legacy delay changes reschedule queued events without resetting the score baseline.
  if(!g.ManCaveSync?.managed)for(const record of pending.values())schedule(record);
  return;
 }
 reset();
 if(!selected){status='waiting';return}
 if(!enabled){status='disabled';return}
 game=selected;
 const fx=renderer();
 if(!fx){game=null;status='renderer-unavailable';return}
 detector=game.league==='nhl'?fx.detector():fx.detector(game.league);
 status='baselining';lastEvent='';
 const key=generation;
 if(wantsPilot(selected))startPilot(key);else poll=setTimeout(()=>tick(key),(interval-Date.now()%interval)%interval);
}
g.ManCaveGameDayFX={getState:()=>({version:'FX realtime NFL pilot 2026-12-11',transport,game:game?.key||identify()?.key||'',status,queued:pending.size,showing,lastEvent,delay:g.ManCaveSync?.managed?g.ManCaveSync.delay:game?settings(game.league).delay:0,displayOffsetMs:displayOffset(game?.league),lastPollAt,lastSuccessAt,lastDetected,lastFailure,enabled:identify()?settings(identify().league).enabled:false})};
if(qs.get('fxdebug')==='1'){
 const panel=document.createElement('div');panel.style.cssText='position:fixed;top:8px;left:8px;right:8px;z-index:100001;background:#000e;color:#fff;padding:10px;border:1px solid #888;font:15px monospace;white-space:pre-wrap;pointer-events:none';document.body.appendChild(panel);
 const draw=()=>{const s=g.ManCaveGameDayFX.getState(),ago=t=>t?Math.max(0,Math.round((Date.now()-t)/1000))+'s ago':'never';panel.textContent=[s.version,s.game||'No game',s.status+' · '+s.transport+' · '+(s.enabled?'enabled':'disabled')+' · delay '+s.delay+'s','Poll: '+ago(s.lastPollAt)+' · OK: '+ago(s.lastSuccessAt),'Detected: '+(s.lastDetected||'none'),'Last event: '+(s.lastEvent||'none'),s.lastFailure].filter(Boolean).join('\n')};draw();setInterval(draw,1000);
}
new MutationObserver(refresh).observe(frame,{attributes:true,attributeFilter:['src']});
frame.addEventListener('load',()=>{if(stop)stop();stop=null;showing=false;refresh();for(const record of pending.values())if(record.at+(g.ManCaveSync?.managed?g.ManCaveSync.delay:settings(game.league).delay)*1000<=Date.now())show(record)});
for(const event of ['mancave-td-config','mancave-nhl-fx-config','mancave-live-sync'])g.addEventListener(event,refresh);
g.addEventListener('pagehide',()=>{suspended=true;reset();status='paused'});
g.addEventListener('pageshow',event=>{if(event.persisted){suspended=false;refresh()}});
refresh();
})(window);
