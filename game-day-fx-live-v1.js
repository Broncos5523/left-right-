(function(g){
'use strict';
const frame=document.getElementById('board');
if(!frame)return;
const qs=new URLSearchParams(location.search),interval=5000,channel='game-day-fx';
const clamp=n=>Math.max(0,Math.min(120,Number(n)||0));
let game=null,detector=null,generation=0,poll=0,abort=null,stop=null,showing=false,suspended=false,status='waiting',lastEvent='',cursor=0;
const pending=new Map();
let lastPollAt=0,lastSuccessAt=0,lastDetected='',lastFailure='',transport='poll',stream=null,watchdog=0;
function identify(href){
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
  return {league,event,key:league+':'+event};
 }catch{return null}
}
function settings(league){
 const hockey=league==='nhl',config=(hockey?g.ManCaveNHLConfig:g.ManCaveTDConfig)||{};
 const override=qs.get(hockey?'nhlfx':'tdfx');
 const enabled=override==='1'||(override!=='0'&&config.enabled!==false);
 return {enabled,delay:clamp(!hockey&&qs.has('tdDelay')?qs.get('tdDelay'):config.delay)};
}
function renderer(){return game?.league==='nhl'?g.ManCaveNHLGoalFX:g.ManCaveTouchdownFX}
function clearQueue(){
 g.ManCaveSync?.clear(channel);
 for(const record of pending.values())clearTimeout(record.timer);
 pending.clear();
}
function reset(){
 generation++;clearTimeout(poll);clearTimeout(watchdog);stream?.close();stream=null;transport='poll';if(abort)abort.abort();abort=null;
 clearQueue();if(stop)stop();stop=null;showing=false;game=null;detector=null;cursor=0;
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
function show(record){
 if(!pending.has(record.id)||record.generation!==generation||identify()?.key!==game?.key||!settings(game.league).enabled)return;
 const fullDuration=game.league==='nhl'?(record.event.special==='hat'?10000:record.event.special==='pp'?5000:8000):8000;
 const delay=g.ManCaveSync?.managed?g.ManCaveSync.delay:settings(game.league).delay;
 const start=record.at+delay*1000;
 const duration=Math.min(fullDuration,Math.max(0,start+fullDuration-Date.now()));
 if(Date.now()<start){record.timer=setTimeout(()=>show(record),start-Date.now());return}
 if(duration<=0){pending.delete(record.id);lastFailure='Takeover expired before display: '+record.id;status='expired';return}
 // Preserve the pending event if the iframe is between documents. Retry within the
 // original shared window; never restart a full animation or replay a stale event.
 try{
  const doc=frame.contentDocument;
  if(!doc?.body||identify(doc.location.href)?.key!==game.key){status='overlay-unavailable';lastFailure='Assigned iframe not ready';record.timer=setTimeout(()=>show(record),Math.min(200,duration));return;}
  if(stop)stop();
  const kind=location.pathname.endsWith('/analytics-tv.html')?'analytics':'wing';
  const remove=renderer().mount(doc.body,kind,record.event,duration,{fixed:true});
  const overlay=doc.body.lastElementChild;
  if(overlay?.classList.contains(game.league==='nhl'?'nhlgfx':'tdfx'))overlay.style.position='fixed';
  for(const [key,item] of pending)if(item.at<=record.at){clearTimeout(item.timer);pending.delete(key)}
  showing=true;lastEvent=record.id;lastFailure='';status='celebrating';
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
 const turnoverIds=game?.league!=='nhl'&&Array.isArray(summary?.drives?.previous)&&g.ManCaveFootballTurnoverFX?new Set(g.ManCaveFootballTurnoverFX.extract(summary,game.league).map(e=>e.id)):null;
 for(const [key,record] of pending){
  const score=scores.get(record.event.tid);
  if((record.event.turnover&&turnoverIds&&!turnoverIds.has(record.id))||(!record.event.turnover&&Number.isFinite(score)&&Number.isFinite(record.minimum)&&score<record.minimum)){clearTimeout(record.timer);pending.delete(key);changed=true}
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
function processSnapshots(snapshots,selected,key,localAt,shared,wall=false){
 for(const snap of snapshots){
  if(shared&&snap.seq<=cursor)continue;
  const summary=snap.summary;
  if(summary?.header?.id&&String(summary.header.id)!==selected.event)throw Error('Summary belongs to another game');
  if(shared)cursor=snap.seq;
  if(wall&&Date.now()-localAt(snap.seq)>30000){detector.ingest(summary,snap.seq);continue}
  const scores=cancelCorrections(summary);
  for(const event of detector.ingest(summary,shared?snap.seq:Date.now())){
   lastDetected=event.kind+' '+event.id+' '+(event.clock||'');
   const age=wall?wallAge(event,summary,snap.seq):eventAge(event,summary,selected.league);
   if(age!==null&&age>(wall?30000:90)){lastFailure='Stale play: '+age+(wall?' ms':' game seconds');continue;}
   const record={id:event.id,event,minimum:event.confirmedScore??scores.get(event.tid),at:shared?localAt(snap.releaseAt):localAt(),shared:!!shared,generation:key,timer:0};
   if(pending.has(record.id)||lastEvent===record.id)continue;
   pending.set(record.id,record);schedule(record);
  }
 }
 if(!showing&&status!=='overlay-unavailable'&&status!=='expired')status='watching';
}
const pilotBase='https://man-cave-realtime-engine.onrender.com';
function wantsPilot(selected){return selected?.league==='nfl'&&qs.get('realtime')!=='0'&&(qs.get('realtime')==='1'||selected.event==='401873109')&&typeof EventSource==='function'}
async function startPilot(key){
 transport='connecting';const selected={...game};
 const fallback=reason=>{
  if(key!==generation||transport==='fallback')return;
  stream?.close();stream=null;clearTimeout(watchdog);transport='fallback';lastFailure=reason;cursor=0;detector=renderer().detector(game.league);status='feed-retrying';poll=setTimeout(()=>tick(key),0);
 };
 const arm=()=>{clearTimeout(watchdog);watchdog=setTimeout(()=>fallback('Realtime stream unavailable; using polling fallback'),12000)};
 arm();
 try{
  const start=Date.now(),r=await fetch(pilotBase+'/realtime/v1/clock',{cache:'no-store',signal:AbortSignal.timeout(7000)});
  if(!r.ok)throw Error('Realtime clock '+r.status);
  const d=await r.json(),end=Date.now();if(!Number.isFinite(d.serverNow))throw Error('Invalid realtime clock');
  if(key!==generation||transport==='fallback')return;
  const offset=d.serverNow-(start+end)/2;
  const localAt=t=>Number(t)-offset;
  stream=new EventSource(pilotBase+'/realtime/v1/football/'+selected.event);
  stream.addEventListener('football',e=>{
   if(key!==generation||transport==='fallback')return;
   try{
    const p=JSON.parse(e.data);
    if(p.league!==selected.league||String(p.event)!==selected.event||!Array.isArray(p.snapshots))throw Error('Invalid realtime game packet');
    if(p.provider?.mode==='degraded'){fallback('Realtime provider degraded');return}
    transport='push';lastPollAt=Date.now();arm();
    if(p.snapshots.length){lastSuccessAt=Date.now();processSnapshots(p.snapshots,selected,key,localAt,true,true)}
   }catch(error){fallback(String(error.message||error))}
  });
  stream.onerror=()=>{if(key===generation&&transport!=='fallback'){status='feed-retrying';lastFailure='Realtime reconnecting'}};
 }catch(error){fallback(String(error.message||error))}
}

async function tick(key){
 if(key!==generation||!game||suspended)return;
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
  if(key!==generation||game?.key!==selected.key)return;
  lastSuccessAt=Date.now();
  processSnapshots(snapshots,selected,key,shared?t=>shared.localAt(t):()=>at,!!shared,transport==='fallback'&&!!shared);
 }catch(error){if(key===generation){status='feed-retrying';lastFailure=String(error.message||error);console.debug('Game Day FX feed retry',error)}}
 finally{
  clearTimeout(timeout);if(abort===request)abort=null;
  if(key===generation&&!suspended)poll=setTimeout(()=>tick(key),shared?1500:Math.max(200,interval-Date.now()%interval));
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
g.ManCaveGameDayFX={getState:()=>({version:'FX realtime NFL pilot 2026-12-11',transport,game:game?.key||identify()?.key||'',status,queued:pending.size,showing,lastEvent,delay:g.ManCaveSync?.managed?g.ManCaveSync.delay:game?settings(game.league).delay:0,lastPollAt,lastSuccessAt,lastDetected,lastFailure,enabled:identify()?settings(identify().league).enabled:false})};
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
