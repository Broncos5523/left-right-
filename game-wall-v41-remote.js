
import {db,auth,ref,set,update,onValue,signInWithEmailAndPassword,onAuthStateChanged,signOut} from './firebase.js';
import {gameTarget as clockTarget,observation as clockObservation,record as clockRecord,match as clockMatch} from './clock-calibration.mjs';
import {ROLES,clampDelay as syncClamp,clampOffset,offsets as normalizeSyncOffsets,delay as effectiveSync,syncFields,syncPatch,isGame as syncTargets} from './board-sync-settings.mjs';
try{onValue(ref(db,'.info/serverTimeOffset'),s=>window.ManCaveTakeoverTest?.setClockOffset(s.val()),()=>{})}catch(e){console.warn('FX clock unavailable',e)}
const state={user:null,busy:false,message:'Checking Firebase session...',left:null,right:null,third:null,analytics:null,thirdMode:'keep',
 leftMode:'keep',rightMode:'keep',games:[],gameId:'',swap:false,gamesStatus:'Use Refresh to load actual ESPN games.'};

const tdKey='mancave-touchdown-fx-settings-v1';
const tdDelays=[0,5,10,15,20,30,45,60,90,120];
const tdOffsets=[0,100,200,300,400,500,750,1000,1200,1300,1400,1500,1800,2000,2500,3000];
const tdOffset=n=>tdOffsets.includes(n)?n:0;
const tdNorm=v=>({enabled:v?.enabled!==false,delay:tdDelays.includes(Number(v?.delay))?Number(v.delay):0,nflAnalyticsOffsetMs:tdOffset(v?.nflAnalyticsOffsetMs),cfbAnalyticsOffsetMs:tdOffset(v?.cfbAnalyticsOffsetMs)});
let td=tdNorm(null);try{td=tdNorm(JSON.parse(localStorage.getItem(tdKey)||'null'))}catch(e){}
let tdSaved=tdNorm(td),tdMessage='',tdBusy=false;
const nflAssignment=v=>!!v&&((v.type==='team'&&/^(nfl|cfb)-/.test(String(v.game||'')))||(v.type==='analytics'&&['NFL','NCAAF'].includes(v.league)));
function tdRender(){
 const node=document.getElementById('touchdownFXSettings');if(!node)return;
 const blocked=!state.user||state.user.isAnonymous||tdBusy;
 node.innerHTML='<div class="settingsHeading"><strong>Football scoring &amp; turnover FX</strong><span>NFL + College Football · automatic</span></div><label style="display:flex;align-items:center;gap:10px;color:#f2f6fb;font-weight:bold;padding:10px 0"><input type="checkbox" id="tdfxEnable" '+(td.enabled?'checked':'')+'> Enable both wings + 32″ Analytics</label><button class="btn primary" type="button" id="tdfxSave" '+(blocked?'disabled':'')+'>Save celebration settings</button><p style="color:#a7c4d7;font-size:11px;line-height:1.4" role="status">'+safe(tdMessage||(!state.user||state.user.isAnonymous?'Sign in to save settings.':'Touchdown, Pick - 6, Field Goal, Safety, Interception, Fumble Recovery and Turnover on Downs. Both wings show team effects; 32″ Analytics shows player and play details. Eight seconds, then stats resume. Timing follows LIVE SYNC above.'))+'</p>';
 node.querySelector('#tdfxEnable').onchange=e=>{td.enabled=e.target.checked;tdMessage='Unsaved changes';node.querySelector('[role=status]').textContent=tdMessage;};

 const readback=document.createElement('p');readback.style.cssText='font-size:12px;color:#a7c4d7;margin:8px 0';readback.textContent=['left','right','analytics'].map(side=>({left:'Left',right:'Right',analytics:'32″'}[side])+': '+(!nflAssignment(state[side])?'no football game':state[side]?.touchdownFX?.enabled===false?'OFF':'ON')).join(' · ');node.appendChild(readback);
 const diagnostics=document.createElement('div');diagnostics.style.cssText='font-size:12px;margin:8px 0;color:#b4c9dc';diagnostics.textContent='Read-only receiver previews on this phone: ';for(const [label,path] of [['Left','left.html'],['Right','right.html'],['32″','analytics-tv.html']]){const link=document.createElement('a');link.href='./'+path+'?fxdebug=1&v=diagnostics-20261211';link.target='_blank';link.rel='noopener noreferrer';link.textContent=label;link.style.cssText='color:#8dd3ff;margin-right:10px';diagnostics.appendChild(link);}node.appendChild(diagnostics);
 const calibration=document.createElement('div');calibration.style.cssText='display:grid;gap:8px;margin:10px 0';
 calibration.innerHTML=[['NFL','nflAnalyticsOffsetMs'],['NCAA Football','cfbAnalyticsOffsetMs']].map(([name,key])=>'<label>'+name+' live Analytics timing correction<select data-td-offset="'+key+'" '+(blocked?'disabled':'')+'>'+tdOffsets.map(ms=>'<option value="'+ms+'"'+(td[key]===ms?' selected':'')+'>'+(ms===0?'Off — common start':'Delay Analytics '+ms+' ms')+'</option>').join('')+'</select></label>').join('')+'<p style="font-size:11px;color:#a7c4d7">Independent league corrections. Applies only to new automatic football takeovers after saving. Keep off until physically calibrated; master Live Sync and scoreboards are unchanged.</p>';
 node.insertBefore(calibration,node.querySelector('#tdfxSave'));
 calibration.querySelectorAll('[data-td-offset]').forEach(el=>el.onchange=e=>{td[el.dataset.tdOffset]=tdOffset(Number(e.target.value));tdMessage='Unsaved changes';node.querySelector('[role=status]').textContent=tdMessage});
 node.querySelector('#tdfxSave').onclick=tdSave;
}
async function tdSave(){
 if(!state.user||state.user.isAnonymous||tdBusy)return;
 tdBusy=true;tdMessage='Saving…';tdRender();
 const next=tdNorm({...td,delay:0}),patch={};
 // Existing authorized assignment paths only; never replace the current matchup.
 for(const side of ['left','right','analytics'])if(nflAssignment(state[side]))patch[side+'/touchdownFX']=next;
 try{if(Object.keys(patch).length)await update(ref(db,'screens'),patch);
 try{localStorage.setItem(tdKey,JSON.stringify(next))}catch(e){}
 tdSaved=tdNorm(next);td=tdNorm(next);tdMessage=Object.keys(patch).length?'Saved to '+Object.keys(patch).length+' current football receivers. Future football assignments inherit this setting.':'Saved on this controller. Send a football game to apply it to the TVs.';return true;
 }catch(e){tdMessage='Settings not saved: '+(e.code||e.message);return false}finally{tdBusy=false;tdRender()}
}
function tdFor(v,role){return syncFor(nhlFor(nflAssignment(v)?{...v,touchdownFX:tdNorm(tdSaved)}:v),role)}
window.ManCaveTouchdownSettings={render:tdRender};


// Scoped maintenance commands; never replace screen assignments or touch cable boxes.
const receiverNames={left:'Left wing',right:'Right wing',analytics:'32″ Analytics'};
const receiverReports={};const receiverRequests={};let receiverStatusError='',receiverBusy=false,receiverMessage='';

function diagnosticsRender(){
 const node=document.getElementById('liveEventDiagnostics');if(!node)return;const expanded=node.querySelector('details')?.open||false;
 const now=window.ManCaveTakeoverTest?.serverNow?.()??Date.now(),fmt=t=>Number.isFinite(t)?new Date(t).toLocaleTimeString([],{hour:'numeric',minute:'2-digit',second:'2-digit'}):'—',ms=v=>Number.isFinite(v)?Math.round(v)+' ms':'—';
 const stages={detected:'Detected',mounted:'Displayed',expired:'Expired before display',corrected:'Provider corrected',superseded:'Superseded',feed:'Feed transition',personnel:'Lineup effect displayed'};
 const rows=Object.entries(receiverNames).map(([side,name])=>{const r=receiverReports[side],d=r?.diagnostics,f=d?.feed||{},fresh=Number.isFinite(r?.seenAt)&&now-r.seenAt<120000;return '<div style="border-top:1px solid #304459;padding:9px 0"><b>'+safe(name)+'</b><div style="font-size:11px;color:#b4c9dc">'+safe(!d?'No diagnostics report':(fresh?'':'STALE · ')+(f.game||'No assigned feed')+' · '+(f.sourceTransport==='cloudflare-shared-json'?'Cloudflare':f.sourceTransport==='render-sse'?'Render':f.sourceTransport||'Source unreported')+' · '+(f.transport||'inactive')+' · RTT '+ms(f.clockRttMs)+' · feed receipt lag '+ms(f.receiveLagMs)+' · applied sequence '+(Number.isFinite(f.appliedSequence)?f.appliedSequence:'—')+' · render vs target '+ms(f.renderObservationMs))+'</div></div>'}).join('');
 const shadowRows=Object.entries(receiverNames).flatMap(([side,name])=>{
  const report=receiverReports[side],sh=report?.diagnostics?.feed?.coreShadow;
  if(!sh)return [];
  const stale=!Number.isFinite(report.seenAt)||now-report.seenAt>=120000;
  return ['<div style="font-size:11px;color:#b4c9dc;padding:5px 0">'+safe(name+' · '+(stale?'STALE · ':'')+'Core shadow '+sh.state+' · matches '+(sh.matched??'—')+' · corroborated '+(sh.corroborated??'—')+' · last Core lead '+ms(sh.lastLeadMs)+(sh.error?' · '+sh.error:''))+'</div>'];
 }).join('');
 const events=Object.entries(receiverNames).flatMap(([side,name])=>{const e=receiverReports[side]?.diagnostics?.events;return Array.isArray(e)?e.slice(0,40).filter(x=>x&&Number.isFinite(x.at)).map(x=>({...x,side,name})):[]}).sort((a,b)=>b.at-a.at).slice(0,60);
 const history=events.map(e=>'<div style="border-top:1px solid #304459;padding:9px 0;font-size:12px"><b>'+safe((e.league||'').toUpperCase()+' '+(e.kind||'')+' · '+(stages[e.stage]||e.stage)+(e.duplicate?' · POSSIBLE DUPLICATE':''))+'</b><div style="color:#b4c9dc">'+safe(e.name+' · '+fmt(e.at)+(e.team?' · '+e.team:'')+(Number.isFinite(e.lateMs)?' · '+ms(e.lateMs)+' after target':''))+'</div><div style="color:#a7c4d7;font-size:11px">'+safe([e.event?'Play '+e.event:'',Number.isFinite(e.providerAt)?'Provider play '+fmt(e.providerAt):'',Number.isFinite(e.observedAt)?'Feed observed '+fmt(e.observedAt):'',Number.isFinite(e.dueAt)?'Target '+fmt(e.dueAt):'',e.detail].filter(Boolean).join(' · '))+'</div></div>').join('');
 node.innerHTML='<div class="settingsHeading"><strong>LIVE EVENT DIAGNOSTICS</strong><span>R8 · read only</span></div><p style="font-size:12px;color:#b4c9dc">Receiver observations, not broadcast timestamps or physical display measurements. Manual tests excluded. Basketball effects are team-specific. A missing report is not proof of a missed event.</p>'+rows+shadowRows+'<details '+(expanded?'open':'')+'><summary style="cursor:pointer;padding:10px 0;font-weight:bold">Recent events ('+events.length+')</summary>'+ (history||'<p style="font-size:12px;color:#a7c4d7">No live events reported yet.</p>')+'</details><p style="font-size:11px;color:#a7c4d7">Up to 40 observations per receiver, 24-hour rolling local history. Status requires Firebase receiver reporting.</p>';
}

function receiverRender(){
 diagnosticsRender();
 fxTestRender();
 const node=document.getElementById('receiverManagement');if(!node)return;
 const now=window.ManCaveTakeoverTest?.serverNow?.()??Date.now(),signed=!!state.user&&!state.user.isAnonymous;
 const rows=Object.entries(receiverNames).map(([side,name])=>{
  const r=receiverReports[side],fresh=Number.isFinite(r?.seenAt)&&now-r.seenAt<120000&&r.seenAt<=now+15000,request=receiverRequests[side];
  const version=fresh?'Reporting · '+String(r.revision||'unknown'):r?'Last reported '+String(r.revision||'unknown')+' · stale':'Not reported';
  const receipt=request?(fresh&&r.refreshId===request.id?' · Refresh confirmed':now>request.expires?' · No receipt':' · Awaiting TV receipt'):'';
  return '<div style="border-top:1px solid #304459;padding:10px 0;display:flex;align-items:center;justify-content:space-between;gap:8px"><div><b>'+safe(name)+'</b><div style="font-size:11px;color:#b4c9dc;margin-top:4px">'+safe(version+receipt)+'</div></div><button class="btn" type="button" data-receiver-refresh="'+side+'" '+(!signed||receiverBusy||!state[side]?'disabled':'')+'>Refresh</button></div>';
 }).join('');
 node.innerHTML='<div class="settingsHeading"><strong>REMOTE TV MANAGEMENT</strong><span>Receiver R8</span></div><p style="font-size:12px;color:#b4c9dc;line-height:1.5">Refresh your three Game Day FX receivers without changing their assignments or pairing. The TV briefly reloads. First install requires a manual refresh on each TV.</p>'+rows+'<button class="btn primary" id="receiverRefreshAll" type="button" '+(!signed||receiverBusy||!Object.keys(receiverNames).some(side=>state[side])?'disabled':'')+'>REFRESH ALL ASSIGNED TVs</button><p role="status" style="font-size:12px;color:#ffd54a">'+safe(receiverMessage||receiverStatusError||(!signed?'Sign in to send maintenance commands.':'No report is not proof a TV is offline. Status depends on receiver access.'))+'</p>';
 node.querySelectorAll('[data-receiver-refresh]').forEach(b=>b.onclick=()=>receiverSend([b.dataset.receiverRefresh]));
 node.querySelector('#receiverRefreshAll').onclick=()=>receiverSend(Object.keys(receiverNames).filter(side=>state[side]));
}
async function receiverSend(targets){
 if(receiverBusy||!state.user||state.user.isAnonymous||!targets.length)return;
 if(!window.confirm('Refresh '+targets.map(side=>receiverNames[side]).join(', ')+'? Current boards will briefly reload.'))return;
 receiverBusy=true;receiverMessage='Sending refresh…';receiverRender();
 const now=window.ManCaveTakeoverTest?.serverNow?.()??Date.now(),id='refresh-'+now.toString(36)+'-'+Math.random().toString(36).slice(2,10),patch={};
 for(const side of targets)patch[side+'/receiverRefresh']={id,at:now,expires:now+90000};
 try{await update(ref(db,'screens'),patch);for(const side of targets)receiverRequests[side]=patch[side+'/receiverRefresh'];receiverMessage='Firebase accepted refresh. Only a matching receiver report confirms it.';}
 catch(e){receiverMessage='Refresh send failed: '+String(e.code||e.message||e);}
 finally{receiverBusy=false;receiverRender();}
}
window.ManCaveReceiverSettings={render:receiverRender};
setInterval(()=>{if(document.getElementById('receiverManagement'))receiverRender()},15000);

let fxTestLeague='nfl',fxTestEffect='touchdown',fxTestTarget='all',fxTestBusy=false,fxTestMessage='';
let fxTestAnalyticsOffset=0,fxTestRun=null;
function fxTestRender(){
 const node=document.getElementById('takeoverTestSettings'),api=window.ManCaveTakeoverTest;if(!node||!api)return;
 const leagues={nfl:'NFL',cfb:'NCAA Football',nba:'NBA',cbb:'NCAA Basketball',wnba:'WNBA',nhl:'NHL',mlb:'MLB'},names={left:'Left wing',right:'Right wing',analytics:'32″ Analytics'};
 const matches=side=>api.leagueOf(state[side])===fxTestLeague&&/^\d{5,15}$/.test(String(state[side]?.eventId||''));
 const canPreview=side=>api.canPreviewTest?api.canPreviewTest(fxTestLeague,fxTestEffect,state[side]):fxTestLeague==='nhl'&&api.canPreview(state[side]);
 const eligible=['left','right','analytics'].filter(side=>(matches(side)||canPreview(side))&&api.supports(fxTestLeague,fxTestEffect,side==='analytics'?'analytics':'wing'));
 const targets=eligible.filter(side=>fxTestTarget==='all'||side===fxTestTarget);
 const blocked=fxTestBusy||!state.user||state.user.isAnonymous||!targets.length;
 node.innerHTML='<div class="settingsHeading"><strong>TAKEOVER TEST LAB</strong><span>Revision 7 · shared clock</span></div>'+
 '<p style="color:#b4c9dc;font-size:12px;line-height:1.5">NHL and MLB delivery checks can run over supported assigned boards; football and basketball require a matching game (a final works too). Send an approved sample effect without changing the score or assignment. Football uses sample Denver/Arizona branding; hockey uses Boston. Basketball tests run on the wings. MLB checks command delivery only, even in the off-season; this does not test live baseball updates.</p>'+
 '<div style="display:grid;gap:8px"><label>League<select id="fxTestLeague">'+Object.entries(leagues).map(([id,n])=>'<option value="'+id+'"'+(id===fxTestLeague?' selected':'')+'>'+n+'</option>').join('')+'</select></label>'+
 '<label>Effect<select id="fxTestEffect">'+api.catalog[fxTestLeague].map(([id,n])=>'<option value="'+id+'"'+(id===fxTestEffect?' selected':'')+'>'+n+'</option>').join('')+'</select></label>'+
 '<label>Send to<select id="fxTestTarget">'+[['all','All eligible TVs'],...Object.entries(names)].map(([id,n])=>'<option value="'+id+'"'+(id===fxTestTarget?' selected':'')+'>'+n+'</option>').join('')+'</select></label>'+
 '<label>Analytics timing correction (test only)<select id="fxTestAnalyticsOffset">'+tdOffsets.map(ms=>'<option value="'+ms+'"'+(ms===fxTestAnalyticsOffset?' selected':'')+'>'+(ms===0?'Off — common start':'Delay Analytics '+ms+' ms')+'</option>').join('')+'</select></label>'+
 '<button class="btn primary" id="fxTestSend" type="button" '+(blocked?'disabled':'')+'>SEND TEST TAKEOVER</button></div>'+
 '<p style="font-size:12px;color:#a7c4d7">Eligible: '+safe(eligible.map(x=>names[x]).join(' · ')||'No matching assigned boards')+'</p>'+
 '<p role="status" style="font-size:12px;color:#ffd54a">'+safe(fxTestMessage||(!state.user||state.user.isAnonymous?'Sign in to send tests.':'Tests use a calibrated shared clock and a 10-second countdown. Watch the TV receipts below.'))+'</p>';
 const receipts=document.createElement('div');receipts.id='fxTestReceipts';receipts.style.cssText='font-size:12px;color:#b4c9dc;line-height:1.6;margin-top:8px';
 const recent=['left','right','analytics'].map(side=>state[side]?.fxTest).filter(c=>c?.id&&Number.isFinite(c.at)).sort((a,b)=>b.at-a.at)[0];
 const run=fxTestRun||(recent?{id:recent.id,targets:['left','right','analytics'].filter(side=>state[side]?.fxTest?.id===recent.id),league:recent.league,effect:recent.effect}:null);
 if(run){
  const title=document.createElement('p');title.textContent='Latest test: '+(leagues[run.league]||run.league)+' · '+api.label(run.league,run.effect)+' · '+run.id.slice(-8);receipts.appendChild(title);
  for(const [side,name] of Object.entries(receiverNames)){
   const p=document.createElement('p'),t=receiverReports[side]?.diagnostics?.test;
   p.textContent=name+': '+(!run.targets.includes(side)?'Not targeted':t?.id!==run.id?'Awaiting current test receipt':t.stage+' · '+(Number.isFinite(t.lateMs)?Math.round(t.lateMs)+' ms late':'awaiting start')+(t.mode==='delivery-only'?' · delivery only':''));
   receipts.appendChild(p);
  }
  const mounted=run.targets.map(side=>receiverReports[side]?.diagnostics?.test).filter(t=>t?.id===run.id&&t.stage==='mounted'&&Number.isFinite(t.at)&&Number.isFinite(t.lateMs));
  if(mounted.length===run.targets.length&&mounted.length>1){
   const p=document.createElement('p'),starts=mounted.map(t=>t.at),late=mounted.map(t=>t.lateMs);
   p.textContent='Reported mount spread: '+Math.round(Math.max(...starts)-Math.min(...starts))+' ms · lateness spread: '+Math.round(Math.max(...late)-Math.min(...late))+' ms. Software measurements only.';receipts.appendChild(p);
  }
 }else receipts.textContent='No test sent yet.';
 node.appendChild(receipts);
 node.querySelector('#fxTestLeague').onchange=e=>{fxTestLeague=e.target.value;fxTestEffect=api.catalog[fxTestLeague][0][0];fxTestMessage='';fxTestRender()};
 node.querySelector('#fxTestEffect').onchange=e=>{fxTestEffect=e.target.value;fxTestMessage='';fxTestRender()};
 node.querySelector('#fxTestTarget').onchange=e=>{fxTestTarget=e.target.value;fxTestMessage='';fxTestRender()};
 node.querySelector('#fxTestAnalyticsOffset').onchange=e=>{fxTestAnalyticsOffset=Number(e.target.value)||0;fxTestRender()};
 node.querySelector('#fxTestSend').onclick=async()=>{
  if(blocked||fxTestBusy)return;
  fxTestBusy=true;fxTestMessage='Sending test…';fxTestRender();
  try{
  const now=Math.round(await api.calibrate()),id='fx-'+now.toString(36)+'-'+Math.random().toString(36).slice(2,10).padEnd(8,'0'),patch={};
  fxTestRun={id,targets:[...targets],league:fxTestLeague,effect:fxTestEffect};
  for(const side of targets){const v=state[side];patch[side+'/fxTest']={id,league:fxTestLeague,effect:fxTestEffect,eventId:String(v.eventId||''),clock:'room',at:now+10000+(side==='analytics'?fxTestAnalyticsOffset:0),expires:now+25000+(side==='analytics'?fxTestAnalyticsOffset:0),...(!matches(side)&&canPreview(side)?{preview:true,assignmentKey:api.assignmentKey(v)}:{})};}
  await update(ref(db,'screens'),patch);fxTestMessage='Firebase accepted the test for '+targets.map(x=>names[x]).join(', ')+'. Starts in 10 seconds.'+(targets.includes('analytics')&&fxTestAnalyticsOffset?' Analytics test correction: +'+fxTestAnalyticsOffset+' ms.':'')+' Actual TV receipts appear below.';}
  catch(e){fxTestRun=null;fxTestMessage='Test send failed: '+String(e.code||e.message||e)}
  finally{fxTestBusy=false;fxTestRender()}
 };
}
window.ManCaveTakeoverTestSettings={render:fxTestRender};


const nhlKey='mancave-nhl-goal-fx-settings-v1';
let nhlEnabled=true,nhlBusy=false,nhlStatus='';
const nhlOffsetKey='mancave-nhl-analytics-offset-v1',nhlOffsets=[0,1000,1200,1300,1400,1500,1800,2000,2500,3000];
let nhlOffset=0;try{const n=Number(localStorage.getItem(nhlOffsetKey));if(nhlOffsets.includes(n))nhlOffset=n}catch(e){}
try{const stored=localStorage.getItem(nhlKey);if(stored!==null)nhlEnabled=stored!=='0'}catch(e){}
const nhlAssignment=v=>!!v&&((v.type==='team'&&String(v.game||'').startsWith('nhl-'))||(v.type==='analytics'&&v.league==='NHL'));
function nhlRender(){
 const node=document.getElementById('nhlGoalFXSettings');if(!node)return;
 const blocked=!state.user||state.user.isAnonymous||nhlBusy;
 node.innerHTML='<div class="settingsHeading"><strong>NHL goal celebrations</strong><span>Automatic · visual only</span></div><label style="display:flex;align-items:center;gap:10px;color:#f2f6fb;font-weight:bold;padding:10px 0"><input type="checkbox" id="nhlfxEnable" '+(nhlEnabled?'checked':'')+(blocked?' disabled':'')+'> Enable synchronized goals</label><p style="color:#a7c4d7;font-size:11px;line-height:1.4" role="status">'+safe(nhlStatus||'Automatic goals, power-play goals and hat tricks with team logo and event-specific effects. Both wings + 32″ Analytics; regular goals 8s, power-play goals 5s, hat tricks 10s. Shared-clock timing follows LIVE SYNC above. Visual only.')+'</p><a href="./nhl-goal-fx-preview.html" target="_blank" rel="noopener noreferrer" style="color:#8dd3ff;font-size:12px">Open animation preview</a>';
 const calibration=document.createElement('div');calibration.style.cssText='margin-top:12px;display:grid;gap:6px';calibration.innerHTML='<label>Live NHL Analytics timing correction<select id="nhlLiveAnalyticsOffset" '+(blocked?'disabled':'')+'>'+nhlOffsets.map(ms=>'<option value="'+ms+'"'+(ms===nhlOffset?' selected':'')+'>'+(ms===0?'Off — common start':ms===1300?'Delay Analytics 1300 ms (calibrated)':'Delay Analytics '+ms+' ms')+'</option>').join('')+'</select></label><p style="font-size:11px;color:#a7c4d7">NHL automatic takeovers only. Scoreboards and master Live Sync stay unchanged. New events use the saved value.</p>';
 node.appendChild(calibration);
 node.querySelector('#nhlLiveAnalyticsOffset').onchange=e=>nhlSave(nhlEnabled,Number(e.target.value));
 node.querySelector('#nhlfxEnable').onchange=e=>nhlSave(e.target.checked);
}
async function nhlSave(next,offset=nhlOffset){
 if(!state.user||state.user.isAnonymous||nhlBusy)return;
 if(!nhlOffsets.includes(offset))return;
 nhlBusy=true;nhlStatus='Applying…';nhlRender();const patch={};
 for(const side of ['left','right','analytics'])if(nhlAssignment(state[side]))patch[side+'/nhlGoalFX']={enabled:next,analyticsOffsetMs:offset};
 try{if(Object.keys(patch).length)await update(ref(db,'screens'),patch);nhlEnabled=next;nhlOffset=offset;try{localStorage.setItem(nhlKey,next?'1':'0');localStorage.setItem(nhlOffsetKey,String(offset))}catch(e){}nhlStatus=(next?'Enabled':'Disabled')+' for current and future NHL assignments. Analytics correction: +'+offset+' ms.';return true}
 catch(e){nhlStatus='Not saved: '+(e.code||e.message);return false}finally{nhlBusy=false;nhlRender()}
}
function nhlFor(v){return nhlAssignment(v)?{...v,nhlGoalFX:{enabled:nhlEnabled,analyticsOffsetMs:nhlOffset}}:v}
window.ManCaveNHLSettings={render:nhlRender};



const liveSyncKey='mancave-master-live-sync-v1',boardSyncKey='mancave-board-sync-offsets-v1';
let syncSeconds=0,syncSaved=0,syncHas=false,syncBusy=false,syncStatus='',syncOffsets=normalizeSyncOffsets(null),offsetsSaved=normalizeSyncOffsets(null);
try{const raw=localStorage.getItem(liveSyncKey);if(raw!==null){syncSeconds=syncSaved=syncClamp(raw);syncHas=true}const o=localStorage.getItem(boardSyncKey);if(o){syncOffsets=offsetsSaved=normalizeSyncOffsets(JSON.parse(o))}}catch(e){}
const syncNames={left:'Left wing',right:'Right wing','top-left':'Top left','top-right':'Top right',analytics:'32″ Live Game Center'};
function syncReadback(role){
 const a=state.analytics;
 if(role==='top-left'||role==='top-right'){if(!syncTargets(a))return null;const f=role==='top-left'?'topLeftLiveSync':'topRightLiveSync';return syncClamp(Number.isFinite(a[f])?a[f]:a.liveSync)}
 return syncTargets(state[role])?syncClamp(state[role].liveSync):null;
}
function syncHydrate(a){
 if(syncBusy||!syncTargets(a))return;
 if(Number.isFinite(a.masterLiveSync)||!syncHas&&Number.isFinite(a.liveSync)){syncSeconds=syncSaved=syncClamp(a.masterLiveSync??a.liveSync);syncHas=true}
 if(a.boardSyncOffsets&&typeof a.boardSyncOffsets==='object')syncOffsets=offsetsSaved=normalizeSyncOffsets(a.boardSyncOffsets);
}
// Sampling runs only when explicitly opened; a fixed reference avoids typing lag.
// No new database paths, assignment changes or automatic changes to saved sync.
let clockSession=null,clockPanel=null,clockTimer=null;
function clockStop(message=''){
 clearTimeout(clockTimer);clockTimer=null;
 if(clockSession)clockSession.stopped=true;
 clockSession=null;
 if(clockPanel){clockPanel.querySelector('[data-clock-fields]').hidden=true;clockPanel.querySelector('[data-clock-start]').hidden=false;clockPanel.querySelector('[data-clock-status]').textContent=message;}
}
function clockStatus(message){if(clockPanel)clockPanel.querySelector('[data-clock-status]').textContent=message;}
function clockSessionValid(s){return clockSession===s&&!s.stopped&&clockTarget(state)?.key===s.target.key&&!!state.user&&!state.user.isAnonymous&&!document.hidden;}
async function clockPoll(s){
 if(!clockSessionValid(s)||!clockPanel?.getClientRects().length){if(clockSession===s)clockStop('Calibration stopped. Start again for the current game.');return;}
 if(Date.now()-s.started>180000){clockStop('Calibration window ended. Start again for a fresh reference.');return;}
 try{
  const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+s.target.path+'/summary?event='+encodeURIComponent(s.target.id),{cache:'no-store',signal:globalThis.AbortSignal?.timeout?.(6000)});
  if(!r.ok)throw Error('Feed unavailable');
  const j=await r.json();
  if(!clockSessionValid(s))return;
  const o=clockObservation(j,s.target,Date.now());
  s.history=clockRecord(s.history,o);
  const latest=s.history.filter(x=>x.eligible).at(-1);
  s.latest=latest&&Date.now()-latest.at<=120000?latest:null;
  const live=clockPanel.querySelector('[data-clock-live]');
  live.textContent=o?'Data feed: Period '+o.period+' · '+o.label:'Game clock not running or feed unavailable';
  clockPanel.querySelector('[data-clock-reference]').disabled=!s.latest;
  if(!s.captured&&!s.targetSet)clockStatus(s.latest?'Use the feed clock as a reference, or enter a period and clock already observed.':'Waiting for an observed clock change. Stay on this screen.');
 }catch(e){if(clockSession===s){s.history=[];s.latest=null;clockPanel.querySelector('[data-clock-reference]').disabled=true;clockStatus('Feed unavailable. Waiting for fresh observations.');}}
 finally{if(clockSessionValid(s))clockTimer=setTimeout(()=>clockPoll(s),3000);}
}
function clockMount(node,disabled){
 if(!clockPanel){
  clockPanel=document.createElement('section');
  clockPanel.style.cssText='border:1px solid #395b78;background:#07131f;border-radius:10px;padding:12px;margin:12px 0;display:grid;gap:8px';
  clockPanel.innerHTML='<style>#masterLiveSync [hidden]{display:none!important}</style><strong>SYNC TO GAME CLOCK</strong><p style="font-size:12px;color:#b4c9dc;margin:0">Match the main TV clock against observed live data. No guessing during stoppages.</p><button class="btn primary" type="button" data-clock-start>Start clock calibration</button><div data-clock-fields hidden><p data-clock-live style="font-size:12px;color:#b4c9dc">Waiting for game data…</p><button class="btn subtle" type="button" data-clock-reference disabled style="width:100%">Use feed clock as reference</button><div style="display:grid;grid-template-columns:1fr 2fr;gap:8px;margin:9px 0"><label>Period<input data-clock-period type="number" min="1" max="20" inputmode="numeric" style="width:100%;box-sizing:border-box"></label><label>Clock (MM:SS)<input data-clock-value type="text" placeholder="5:22" inputmode="text" style="width:100%;box-sizing:border-box"></label></div><p style="font-size:12px;color:#b4c9dc">Tap exactly when your TV first reaches this clock. Avoid timeouts, replays and stopped clocks.</p><button type="button" class="btn primary" data-clock-capture style="width:100%">Capture broadcast clock now</button><button type="button" class="btn primary" data-clock-apply hidden style="width:100%;margin-top:7px">Apply calculated delay</button><button type="button" class="btn subtle" data-clock-cancel style="width:100%;margin-top:7px">Cancel calibration</button></div><p data-clock-status role="status" style="font-size:12px;color:#b4c9dc;margin:0"></p>';
  const q=k=>clockPanel.querySelector('[data-clock-'+k+']');
  q('start').onclick=()=>{const target=clockTarget(state);if(!target||syncBusy||!state.user||state.user.isAnonymous){clockStatus('Send the same clock-based game to your boards first. Baseball uses manual delay.');return;}clockStop();clockSession={target,history:[],started:Date.now(),latest:null,captured:null,targetSet:false};q('start').hidden=true;q('fields').hidden=false;q('apply').hidden=true;q('reference').disabled=true;q('value').value='';q('period').value='';q('live').textContent='Waiting for game data…';clockStatus('Collecting feed observations…');clockPoll(clockSession);};
  q('reference').onclick=()=>{const s=clockSession;if(!s?.latest||!clockSessionValid(s))return;q('period').value=s.latest.period;q('value').value=s.latest.label;s.targetSet=true;s.captured=null;q('apply').hidden=true;clockStatus('Watch your TV. Tap Capture as soon as it reaches this reference.');};
  for(const k of ['period','value'])q(k).oninput=()=>{if(clockSession){clockSession.captured=null;clockSession.targetSet=true;q('apply').hidden=true;}};
  q('capture').onclick=()=>{const s=clockSession;if(!s||!clockSessionValid(s))return;const m=clockMatch(s.history,{key:s.target.key,period:q('period').value,clock:q('value').value,at:Date.now()});s.captured=m.error?null:m;q('apply').hidden=!!m.error;clockStatus(m.error||'Estimated delay: '+m.delay+'s (feed sampling uncertainty up to '+m.uncertainty+'s). Individual board offsets are preserved.');};
  q('apply').onclick=()=>{const s=clockSession;if(!s?.captured||!clockSessionValid(s)||syncBusy)return;const delay=s.captured.delay;clockStop('Calculated '+delay+'s master delay. Applying…');syncSave(delay,'master');};
  q('cancel').onclick=()=>clockStop('Calibration cancelled. Existing delay unchanged.');
 }
 if(clockSession&&!clockSessionValid(clockSession))clockStop('Game or connection changed. Start a new calibration.');
 clockPanel.querySelector('[data-clock-start]').disabled=!!disabled;
 node.insertBefore(clockPanel,node.querySelector('[data-sync-role="left"]')?.closest('section')?.parentElement||null);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&clockSession)clockStop('Calibration paused when you left the screen. Start again.');});
function syncRender(){
 const node=document.getElementById('masterLiveSync');if(!node)return;
 const disabled=(!state.user||state.user.isAnonymous||syncBusy)?' disabled':'';
 if(clockPanel?.parentNode===node)clockPanel.remove();
 const buttons=(role,reset)=>'<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:5px">'+[-5,-1,1,5].map(n=>'<button type="button" class="btn subtle" data-sync-role="'+role+'" data-sync-step="'+n+'"'+disabled+'>'+ (n>0?'+':'−')+Math.abs(n)+'s</button>').join('')+'</div><button type="button" class="btn subtle" style="width:100%;margin-top:5px" data-sync-role="'+role+'" data-sync-step="reset"'+disabled+'>'+reset+'</button>';
 node.innerHTML='<div class="settingsHeading"><strong>LIVE SYNC</strong><span>All 5 game boards</span></div><div style="text-align:center;font-size:34px;font-weight:900;color:#ff9854;margin:4px 0">'+syncSeconds+'s</div>'+buttons('master','Reset master / Catch up')+'<p style="font-size:11px;color:#b4c9dc;margin:7px 0">Boards ahead? Add seconds. Behind? Subtract. Master moves all boards; individual trims remain independent. Effective delay: 0–120 seconds.</p><div style="display:grid;gap:9px;margin-top:12px">'+ROLES.map(role=>{const trim=syncOffsets[role],effective=effectiveSync(syncSeconds,syncOffsets,role),assigned=syncReadback(role);return '<section style="border:1px solid #32475a;border-radius:9px;padding:9px;background:#07131f"><div style="display:flex;justify-content:space-between;align-items:center"><strong>'+syncNames[role]+'</strong><strong style="font-size:23px;color:#ff9854">'+effective+'s</strong></div><p style="font-size:11px;color:#b4c9dc;margin:3px 0">Offset '+(trim>=0?'+':'')+trim+'s'+(assigned===null?' · No current assignment':' · Assigned '+assigned+'s')+'</p>'+buttons(role,'Follow master')+'</section>'}).join('')+'</div><p style="font-size:11px;color:#b4c9dc;margin:7px 0" role="status">'+safe(syncStatus||(!state.user?'Connect Firebase to adjust timing.':'Receiver updates apply without changing game assignments. A higher delay can hold the last play until the broadcast catches up.'))+'</p>';
 clockMount(node,disabled);
 node.querySelectorAll('[data-sync-step]').forEach(b=>b.onclick=()=>{const role=b.dataset.syncRole,step=b.dataset.syncStep;syncSave(step==='reset'?0:(role==='master'?syncSeconds:effectiveSync(syncSeconds,syncOffsets,role)-syncSeconds)+Number(step),role)});
}
async function syncSave(value,role='master'){
 if(syncBusy||!state.user||state.user.isAnonymous||!['master',...ROLES].includes(role))return;
 const nextMaster=role==='master'?syncClamp(value):syncSaved,nextOffsets=normalizeSyncOffsets(offsetsSaved);if(role!=='master')nextOffsets[role]=Math.max(-nextMaster,Math.min(120-nextMaster,clampOffset(value)));
 const patch=syncPatch(state,nextMaster,nextOffsets,role);
 syncBusy=true;syncSeconds=nextMaster;syncOffsets=nextOffsets;syncStatus='Applying…';syncRender();
 try{if(Object.keys(patch).length)await update(ref(db,'screens'),patch);syncHas=true;syncSaved=nextMaster;offsetsSaved=normalizeSyncOffsets(nextOffsets);try{localStorage.setItem(liveSyncKey,String(nextMaster));localStorage.setItem(boardSyncKey,JSON.stringify(nextOffsets))}catch(e){}syncStatus=Object.keys(patch).length?'Saved · '+(role==='master'?'all active game boards':syncNames[role])+' updated':'Saved · applies when you send a game';}
 catch(e){syncSeconds=syncSaved;syncOffsets=normalizeSyncOffsets(offsetsSaved);syncStatus='Not saved: '+(e.code||e.message)}finally{syncBusy=false;syncRender()}
}
function syncFor(v,role){return syncTargets(v)&&['left','right','analytics'].includes(role)?{...v,...syncFields(role,syncHas?syncSaved:0,offsetsSaved)}:v}

const el=()=>document.getElementById('liveBridge');
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const descriptions={'broncos-legends':'Broncos Legends',upcoming:'Upcoming Games',live:'Live Lookin · Live Games / Results',wrestling:'Inside the Squared Circle',rotation:'League Deep Dive · 28-page rotation',team:'Team player board','gta-gallery':'GTA VI Gallery · 21 pictures',gta6:'GTA VI · Vice City showcase', 'gta-neon':'GTA VI · Neon Crew','gta-street':'GTA VI · Vice Street Crew','gta-crew':'GTA VI · Vice City Crew','gta-firefight':'GTA VI · Firefight'};
const thirdBoards=[["player-central","PLAYER CENTRAL · FOLLOWS LIVE GAME CENTER"],["rotation","LEAGUE DEEP DIVE · ALL 28 AUTO ROTATION"],["wrestling","INSIDE THE SQUARED CIRCLE · WRESTLING"],["upcoming","UPCOMING GAMES"],["live","LIVE LOOKIN · LIVE / RESULTS"],["page1_nfl","Broncos · Page 1"],["page2_nfl","Broncos · Page 2"],["page3_broncos","Broncos · Page 3"],["page4_broncos","Broncos · Page 4"],["page1_nba","Celtics · Page 1"],["page2_nba","Celtics · Page 2"],["page3_celtics","Celtics · Page 3"],["page4_celtics","Celtics · Page 4"],["page1_nhl","Bruins · Page 1"],["page2_nhl","Bruins · Page 2"],["page3_bruins","Bruins · Page 3"],["page4_bruins","Bruins · Page 4"],["page1_mlb","Red Sox · Page 1"],["page2_mlb","Red Sox · Page 2"],["page3_redsox","Red Sox · Page 3"],["page4_redsox","Red Sox · Page 4"],["page1_wnba","Fever · Page 1"],["page2_wnba","Fever · Page 2"],["page3_fever","Fever · Page 3"],["page4_fever","Fever · Page 4"],["page1_cfb","Arizona Football · Page 1"],["page2_cfb","Arizona Football · Page 2"],["page3_arizona_cfb","Arizona Football · Page 3"],["page4_arizona_cfb","Arizona Football · Page 4"],["page1_cbb","Arizona Basketball · Page 1"],["page2_cbb","Arizona Basketball · Page 2"],["page3_arizona_cbb","Arizona Basketball · Page 3"],["page4_arizona_cbb","Arizona Basketball · Page 4"]];
const thirdOptions=(choice)=>[['keep','Keep current display'],...thirdBoards].map(([value,label])=>
 '<option value="'+safe(value)+'"'+(choice===value?' selected':'')+'>'+safe(label)+'</option>').join('');
const thirdLabel=(v)=>{if(!v)return 'No Firebase assignment yet';
 if(v.type==='rotation')return 'League Deep Dive · All 28 Sports Boards';
 if(v.type==='upcoming')return 'Upcoming Games';
 if(v.type==='live')return 'Live Lookin · Live Games / Results';
 if(v.type==='wrestling')return 'Inside the Squared Circle';
 if(v.type==='board')return thirdBoards.find(x=>x[0]===v.board)?.[1]||('Board '+String(v.board||'unknown'));
 return 'Other mode ('+(v.type||'unknown')+')';};
function label(v){if(!v)return 'No Firebase assignment yet';if(v.type==='scene-artwork')return window.ManCaveSceneCatalog?.get(v.scene)?.label||'Scene artwork';return (v.type==='team'?(v.team||'Team')+' · player board':(descriptions[v.type]||'Unsupported mode'));}
function options(mode){return [['keep','Keep current'],['upcoming','Upcoming Games'],['live','Live Lookin · Live Games / Results'],['wrestling','Inside the Squared Circle'],['rotation','League Deep Dive · All 28 Sports Pages'],['gta-gallery','GTA VI Gallery · 21 pictures']].map(x=>
 '<option value="'+x[0]+'"'+(mode===x[0]?' selected':'')+'>'+x[1]+'</option>').join('');}
function render(){
 tdRender();nhlRender();syncRender();fxTestRender();receiverRender();const node=el();if(!node)return;
 const signed=!!state.user,blocked=state.busy||!signed,game=state.games.find(g=>g.key===state.gameId);
 const opts=state.games.map(g=>'<option value="'+safe(g.key)+'"'+(g.key===state.gameId?' selected':'')+'>'+safe(g.status+' · '+g.sport.toUpperCase()+' · '+g.away+' vs '+g.home)+'</option>').join('');
 node.innerHTML='<section class="liveBridge"><div class="liveHead"><div><span class="liveEyebrow">REAL FIREBASE COMMANDS · 4 TARGETS</span><h3>Live TV Link</h3><p>Left and Right wing player TVs, the portrait Onn board and the independent landscape Analytics Center. Cable TVs remain separate.</p></div><span class="liveTag">'+(signed?'SIGNED IN':'CONNECT')+'</span></div>'
 +'<div class="liveStatus" role="status">'+safe(state.message)+'</div>'
 +(signed?'<div class="liveWho"><span>'+safe(state.user.email||'Firebase controller session')+'</span><button type="button" data-live-action="logout">Sign out</button></div>'
 :'<form id="liveAuthForm"><label>Controller email<input id="liveEmail" type="email" autocomplete="username" required placeholder="Firebase email"></label><label>Password<input id="livePassword" type="password" autocomplete="current-password" required></label><button type="submit" class="btn primary"'+(state.busy?' disabled':'')+'>Connect Firebase</button></form>')
 +'<div class="liveReadback"><div><b>LEFT WING</b><span>'+safe(label(state.left))+'</span></div><div><b>RIGHT WING</b><span>'+safe(label(state.right))+'</span></div><div><b>32″ PORTRAIT · ONN</b><span>'+safe(thirdLabel(state.third))+'</span></div></div>'
 +'<h4>Send boards independently</h4><div class="livePair"><label>Left Wing<select data-live-select="leftMode"'+(blocked?' disabled':'')+'>'+options(state.leftMode)+'</select></label><label>Right Wing<select data-live-select="rightMode"'+(blocked?' disabled':'')+'>'+options(state.rightMode)+'</select></label></div>'
 +'<button type="button" class="btn primary liveWide" data-live-action="sendBoards"'+(blocked||(state.leftMode==='keep'&&state.rightMode==='keep')?' disabled':'')+'>Send board assignments</button>'
 +'<button type="button" class="btn subtle liveWide" data-live-action="sendGta6"'+(blocked?' disabled':'')+'>GTA VI · Show on both wings</button>'
 +'<hr><h4>32″ Portrait · Onn board control</h4>'
 +'<p>Cloudflare TV3 receiver: choose any Board Library content or an individual sports page. Left and Right are unaffected.</p>'
 +'<label class="liveGameSelect">32″ board content<select data-live-select="thirdMode"'+(blocked?' disabled':'')+'>'+thirdOptions(state.thirdMode)+'</select></label>'
 +'<button type="button" class="btn primary liveWide" data-live-action="sendThird"'+(blocked||state.thirdMode==='keep'?' disabled':'')+'>Send to 32″ Onn TV</button>'
 +'<div class="liveSmall">Cloudflare TV receiver: <a href="https://man-cave-28-page.broncos5523.workers.dev/staging/tv3.html?rotate=ccw" target="_blank" rel="noopener noreferrer">32″ Onn · CCW portrait receiver</a>. For connection troubleshooting: <a href="https://man-cave-28-page.broncos5523.workers.dev/staging/tv3.html?rotate=ccw&amp;debug=1" target="_blank" rel="noopener noreferrer">read-only receiver status</a>. Commands use the existing Firebase screens/third assignment.</div>'
 +'<hr><h4>32″ Landscape · Analytics Center</h4><p>Use Games → Tune to TV → Analytics Center. Enable Follow selected games to include it in future sends.</p><div class="liveSmall"><a href="./analytics-tv.html" target="_blank" rel="noopener noreferrer">Open Analytics TV receiver</a> · Separate from the portrait board.</div>'
 +'<hr><h4>Send a real game to both wings</h4><p>ESPN schedule (not the sample Games tab). Away → Left Wing, Home → Right Wing by default. Finals stay displayed until you send another assignment.</p>'
 +'<button type="button" class="btn subtle" data-live-action="loadGames"'+(state.busy?' disabled':'')+'>Refresh real games</button>'
 +'<div class="liveSmall">'+safe(state.gamesStatus)+'</div>'
 +(state.games.length?'<label class="liveGameSelect">Choose matchup<select data-live-select="gameId">'+opts+'</select></label>'
 +'<label class="liveSwap"><input type="checkbox" data-live-select="swap"'+(state.swap?' checked':'')+'>Swap teams (home left / away right)</label>'
 +'<div class="liveTarget">'+safe(game?((state.swap?game.home:game.away)+' → Left · '+(state.swap?game.away:game.home)+' → Right'):'Choose a game')+'</div>'
 +'<button type="button" class="btn primary liveWide" data-live-action="sendGame"'+(blocked||!game?' disabled':'')+'>Send matchup to both wings</button>':'')
 +'<p class="liveFoot">A successful write confirms Firebase accepted the command, not that any TV is powered on or has displayed it. No commands send without tapping Send. Sample game cards, presets, and cable controls still remain previews.</p></section>';
}
// V40: Direct game assignment from the Game Finder's Send to TVs popup.
 // Same Firebase shape that left.html/right.html already consume; selected wings only.
async function sendWingGame(game,options={}){
 const leagueCodes={NFL:'nfl',NBA:'nba',NHL:'nhl',MLB:'mlb',WNBA:'wnba',NCAAF:'cfb',NCAAB:'cbb'};
 const sport=leagueCodes[String(game?.league||'')],eventId=String(game?.eventId||'');
 const left=options.left===true,right=options.right===true,swap=options.swap===true;
 const allowedDelays=[0,15,30,45,60,90,120];
 const requestedDelay=Number(options.broadcastDelay??0);
 const broadcastDelay=['nba','cbb','nhl'].includes(sport)&&allowedDelays.includes(requestedDelay)?requestedDelay:0;
 if(!state.user)throw Error('Wing boards are disconnected. Sign in under Settings → Firebase & Board Connections.');
 if(state.busy)throw Error('Another board command is in progress.');
 if(!left&&!right)throw Error('Select Left Wing or Right Wing first.');
 if(!sport||! /^\d{5,15}$/.test(eventId))throw Error('This game does not have a usable ESPN game ID.');
 const away=String(game.away?.fullName||''),home=String(game.home?.fullName||'');
 if(!away||!home||away.length>140||home.length>140)throw Error('The game is missing valid team names.');
 const key=sport+'-'+eventId,now=Date.now(),patch={};
 if(left)patch.left={type:'team',game:key,eventId,team:swap?home:away,broadcastDelay,updatedAt:now};
 if(right)patch.right={type:'team',game:key,eventId,team:swap?away:home,broadcastDelay,updatedAt:now};
 const ok=await send(patch,'Selected wing game boards assigned.');
 if(!ok)throw Error(state.message||'Firebase did not save the wing assignment.');
 return {saved:true,left:left?patch.left.team:null,right:right?patch.right.team:null,
  caveat:'Firebase saved the assignments; the Fire TVs must be running their board receivers.'};
}
async function sendAnalyticsGame(game){
 const league=String(game?.league||''),eventId=String(game?.eventId||'');
 if(!state.user||state.user.isAnonymous)throw Error('Sign in to the controller in Settings first.');
 if(!['NFL','NBA','NHL','MLB','WNBA','NCAAF','NCAAB'].includes(league)||!/^\d{5,15}$/.test(eventId))throw Error('Invalid analytics matchup.');
 const away=String(game.away?.fullName||''),home=String(game.home?.fullName||'');
 if(!away||!home||away.length>140||home.length>140)throw Error('Invalid matchup teams.');
 await set(ref(db,'screens/analytics'),tdFor({type:'analytics',league,eventId,away,home,updatedAt:Date.now()},'analytics'));
 return {saved:true};
}
window.ManCaveBridge={render,renderBoardExtras,openScreenAssignment,openLibraryBoard,sendAnalyticsGame,
 sendWingGame,wingStatus:()=>({connected:!!state.user,busy:!!state.busy}),presetStatus:()=>({ready:!!state.user&&!state.user.isAnonymous&&!state.busy}),async sendPresetAssignments(patch){if(!state.user||state.user.isAnonymous||state.busy)throw Error('Connect the controller before sending a preset');const third=patch?.third;if(!patch||Object.keys(patch).length!==1||!third||typeof third!=='object'||Array.isArray(third))throw Error('Unsupported preset assignment');const keys=Object.keys(third),choice=third.type==='rotation'&&keys.length===1?'rotation':third.type==='board'&&third.board==='player-central'&&keys.length===2?'player-central':null;if(!choice)throw Error('Unsupported preset assignment');if(!await send({third:buildThirdCommand(choice,Date.now())},choice==='player-central'?'Player Central sent.':'Portrait rotation sent.'))throw Error(state.message||'Portrait assignment failed');}};
window.ManCaveSceneFX=Object.freeze({async setEnabled(enabled){if(typeof enabled!=='boolean'||!state.user||state.user.isAnonymous||tdBusy||nhlBusy)throw Error('FX settings are not ready');td={...tdSaved,enabled};if(!await tdSave())throw Error(tdMessage||'Football FX could not be saved');if(!await nhlSave(enabled))throw Error('Football FX saved; NHL FX failed: '+nhlStatus);}});
let renderQueued=false;
function scheduleRender(){
 if(renderQueued)return;
 renderQueued=true;
 requestAnimationFrame(()=>{renderQueued=false;render();});
}
let unsubs=[];
function listen(){
 unsubs.forEach(fn=>fn());unsubs=[];state.left=null;state.right=null;state.third=null;state.analytics=null;
 for(const k of Object.keys(receiverReports))delete receiverReports[k];receiverStatusError='';
 if(!state.user)return;
 try{unsubs.push(onValue(ref(db,'receiverStatus'),snap=>{const v=snap.val()||{};for(const side of Object.keys(receiverNames))receiverReports[side]=v[side]||null;receiverRender()},err=>{receiverStatusError='TV status unavailable: '+String(err.code||err.message||err);receiverRender()}))}catch(e){receiverStatusError='TV status unavailable';}
 [['left','left'],['right','right'],['third','third'],['analytics','analytics']].forEach(([side,path])=>{
  unsubs.push(onValue(ref(db,'screens/'+path),snap=>{
    state[side]=snap.val();if(side==='analytics')syncHydrate(state.analytics);
    window.dispatchEvent(new CustomEvent('man-cave-board-update',{
      detail:{side,label:side==='third'?thirdLabel(state[side]):side==='analytics'?(state.analytics?.type==='scene-artwork'?label(state.analytics):state.analytics?.type==='broncos-moments'?'Broncos Greatest Moments':state.analytics?.type==='gta-map'?'GTA VI · Leonida Map':state.analytics?.type==='analytics'?'Sports analytics · '+String(state.analytics.league||''):'No assignment'):label(state[side]),
     assignment:state[side]}
    }));
    if(!state.busy)state.message='Signed in · Saved Firebase assignments loaded (not TV receipts).';
    scheduleRender();
  },err=>{state.message='Firebase read error: '+(err.code||err.message);render();}));
 });
}
onAuthStateChanged(auth,user=>{
 const changed=(state.user?.uid||null)!==(user?.uid||null);
 state.user=user;
 state.message=user?'Signed in · Loading assignment data...':'Not signed in · Connect to send actual commands.';
 if(changed)listen();
 render();
},err=>{state.message='Auth error: '+(err.code||err.message);render();});
async function send(patch,msg){
 if(!state.user||state.busy||!Object.keys(patch).length)return;
 patch=Object.fromEntries(Object.entries(patch).map(([k,v])=>[k,tdFor(v,k)]));
 state.busy=true;state.message='Saving assignments to Firebase...';render();
 try{
  // Target TV3 directly when sending a single 32-inch board assignment.
  // This is the same authorized screens/third path/protocol as the original
  // working Game Wall TV3 controller. Never touch wing assignments here.
  const targets=Object.keys(patch);
  if(targets.length===1&&['third','analytics'].includes(targets[0]))
   await set(ref(db,'screens/'+targets[0]),patch[targets[0]]);
  else await update(ref(db,'screens'),patch);
  state.message=msg+' Database write succeeded; no TV receipt verified.';
  state.leftMode='keep';state.rightMode='keep';state.thirdMode='keep';return true;
 }catch(err){state.message='Send failed: '+(err.code||err.message);return false;}
 finally{state.busy=false;render();}
}
const leagues=[['nfl','football/nfl'],['nba','basketball/nba'],['nhl','hockey/nhl'],['mlb','baseball/mlb'],
 ['wnba','basketball/wnba'],['cfb','football/college-football'],['cbb','basketball/mens-college-basketball']];
const favorites=new Set(['Denver Broncos','Boston Celtics','Boston Bruins','Boston Red Sox','Indiana Fever','Arizona Wildcats']);
function etDate(date){const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',
 year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(x=>[x.type,x.value]));
 return p.year+p.month+p.day;}
async function loadGames(){
 if(state.busy)return;state.busy=true;state.gamesStatus='Loading ESPN league schedules...';render();
 try{
  const dates=[-1,0,1].map(d=>etDate(new Date(Date.now()+d*86400000)));
  const requests=leagues.flatMap(([sport,path])=>dates.map(async date=>{
   const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+path+'/scoreboard?dates='+date,{cache:'no-store'});
   if(!r.ok)throw new Error('ESPN '+r.status);
   const json=await r.json();
   return (json.events||[]).map(e=>{
    const competitors=e.competitions?.[0]?.competitors||[];
    const away=competitors.find(x=>x.homeAway==='away'),home=competitors.find(x=>x.homeAway==='home');
    if(!away?.team?.displayName||!home?.team?.displayName)return null;
    const st=e.status?.type?.state||'pre';
    if(!['in','pre','post'].includes(st))return null;
    return {key:sport+'-'+e.id,sport,id:String(e.id),status:st==='in'?'LIVE':st==='post'?'FINAL':'UPCOMING',
      away:away.team.displayName,home:home.team.displayName,date:e.date||'',fav:favorites.has(away.team.displayName)||favorites.has(home.team.displayName)};
   }).filter(Boolean);
  }));
  const responses=await Promise.allSettled(requests);
  const matches=responses.flatMap(x=>x.status==='fulfilled'?x.value:[]);
  const unique=[...new Map(matches.map(g=>[g.key,g])).values()].sort((a,b)=>
    ({LIVE:0,UPCOMING:1,FINAL:2}[a.status]-{LIVE:0,UPCOMING:1,FINAL:2}[b.status])||
    Number(b.fav)-Number(a.fav)||new Date(a.date)-new Date(b.date)).slice(0,140);
  state.games=unique;state.gameId=unique.some(x=>x.key===state.gameId)?state.gameId:(unique[0]?.key||'');
  const ok=responses.filter(x=>x.status==='fulfilled').length;
  state.gamesStatus=unique.length?unique.length+' real games · '+ok+'/'+responses.length+' schedule requests succeeded.':
   'No games loaded; check connection and try Refresh. TV assignments remain unchanged.';
 }catch(err){state.gamesStatus='ESPN schedule error: '+(err.message||err);}
 finally{state.busy=false;render();}
}
document.addEventListener('submit',async e=>{
 if(e.target?.id!=='liveAuthForm')return;e.preventDefault();if(state.busy)return;
 const email=document.getElementById('liveEmail')?.value.trim(),password=document.getElementById('livePassword')?.value;
 if(!email||!password)return;
 state.busy=true;state.message='Signing in...';
 // Keep the form mounted while iPhone Safari finishes autofill/authentication.
 // Replacing the form on submit can leave the browser interaction unresponsive.
 const status=el()?.querySelector('.liveStatus');
 if(status)status.textContent=state.message;
 const submitButton=e.target.querySelector('[type="submit"]');
 if(submitButton)submitButton.disabled=true;
 try{
  await Promise.race([
   signInWithEmailAndPassword(auth,email,password),
   new Promise((_,reject)=>setTimeout(()=>reject(new Error('Firebase sign-in timed out. Check your connection and retry.')),18000))
  ]);
  state.message='Signed in to Firebase.';
 }catch(err){state.message='Sign-in failed: '+(err.code||err.message);}
 finally{state.busy=false;render();}
});
document.addEventListener('change',e=>{
 const key=e.target?.dataset?.liveSelect;
 if(!['leftMode','rightMode','thirdMode','gameId','swap'].includes(key))return;
 state[key]=key==='swap'?e.target.checked:e.target.value;render();
});
document.addEventListener('click',async e=>{
 const button=e.target.closest?.('[data-live-action]');if(!button||state.busy)return;
 const action=button.dataset.liveAction;
 if(action==='logout'){state.busy=true;render();try{await signOut(auth);}catch(err){state.message='Sign-out error: '+(err.code||err.message);}finally{state.busy=false;render();}}
 if(action==='loadGames')await loadGames();
 if(action==='sendBoards'){
  const now=Date.now(),patch={};
  if(state.leftMode!=='keep')patch.left={type:state.leftMode,updatedAt:now};
  if(state.rightMode!=='keep')patch.right={type:state.rightMode,updatedAt:now};
  await send(patch,'Board commands sent.');
 }
 if(action==='sendGta6'){
  const now=Date.now();
  await send({left:{type:'gta6',updatedAt:now},right:{type:'gta6',updatedAt:now}},'GTA VI showcase sent to both wings.');
 }
 if(action==='sendThird'){
  const choice=state.thirdMode,now=Date.now();
  if(!thirdBoards.some(x=>x[0]===choice))return;
  const value=choice==='rotation'?{type:'rotation',updatedAt:now}:
   choice==='wrestling'?{type:'wrestling',updatedAt:now}:
   {type:'board',board:choice,updatedAt:now};
  await send({third:value},'32″ Onn board command sent.');
 }
 if(action==='sendGame'){
  const g=state.games.find(x=>x.key===state.gameId);if(!g)return;
  const now=Date.now();
  await send({left:{type:'team',game:g.key,eventId:g.id,team:state.swap?g.home:g.away,updatedAt:now},
     right:{type:'team',game:g.key,eventId:g.id,team:state.swap?g.away:g.home,updatedAt:now}},
     'Matchup commands sent to both wings.');
 }
});
render();

// V8: Connect the approved Screen and Board Library tabs to already-tested Firebase destinations.
// No automatic sends and no cable-TV commands.
const favoritePageLeagues=[
 {id:'nfl',label:'NFL · Broncos',pages:['page1_nfl','page2_nfl','page3_broncos','page4_broncos']},
 {id:'nba',label:'NBA · Celtics',pages:['page1_nba','page2_nba','page3_celtics','page4_celtics']},
 {id:'nhl',label:'NHL · Bruins',pages:['page1_nhl','page2_nhl','page3_bruins','page4_bruins']},
 {id:'mlb',label:'MLB · Red Sox',pages:['page1_mlb','page2_mlb','page3_redsox','page4_redsox']},
 {id:'wnba',label:'WNBA · Fever',pages:['page1_wnba','page2_wnba','page3_fever','page4_fever']},
 {id:'cfb',label:'NCAA FB · Arizona',pages:['page1_cfb','page2_cfb','page3_arizona_cfb','page4_arizona_cfb']},
 {id:'cbb',label:'NCAA BB · Arizona',pages:['page1_cbb','page2_cbb','page3_arizona_cbb','page4_arizona_cbb']}
];
let pageLeague='nfl';
function renderBoardExtras(){
 const holder=document.getElementById('boardExtras');if(!holder)return;
 const group=favoritePageLeagues.find(g=>g.id===pageLeague)||favoritePageLeagues[0];
 holder.innerHTML='<div class="liveLibrary">'
  +'<div class="liveLibraryTop"><div><span class="liveEyebrow">32″ ONN · LIVE BOARD CONTROL</span><h3>28 Sports Team Pages</h3><p>Choose a league, then send any of its four approved pages to the 32″ screen.</p></div></div>'
  +'<div class="liveLibraryFilters">'+favoritePageLeagues.map(g=>'<button type="button" data-board-league="'+safe(g.id)+'" class="'+(g.id===group.id?'active':'')+'">'+safe(g.label)+'</button>').join('')+'</div>'
  +'<div class="liveLibraryPages">'+group.pages.map((id,i)=>'<button type="button" data-board-page="'+safe(id)+'"><small>'+safe(group.label)+'</small><b>Page '+(i+1)+'</b><span>Send to Onn ›</span></button>').join('')+'</div>'
  +'<p class="liveLibraryHint">Each sports page is available on the 32″ Onn. All four named Board Library banners can also be assigned to Left, Right or Onn independently.</p>'
  +'</div>';
 holder.querySelectorAll('[data-board-league]').forEach(btn=>btn.addEventListener('click',()=>{
   pageLeague=btn.dataset.boardLeague;renderBoardExtras();
 }));
 holder.querySelectorAll('[data-board-page]').forEach(btn=>btn.addEventListener('click',()=>{
   openLibraryBoard('team-page',btn.dataset.boardPage);
 }));
}
function liveModalBase(title,desc,inner,buttonText){
 const shade=document.getElementById('modalShade'),body=document.getElementById('modalBody');
 if(!shade||!body)return false;
 document.getElementById('modalTitle').textContent=title;
 body.scrollTop=0;body.innerHTML='<p class="modalDesc">'+safe(desc)+'</p>'+inner
  +(!state.user?'<p class="liveModalWarning">Sign in under Screens → Live TV Link before sending any commands.</p>':'')
  +'<p class="liveModalStatus" id="liveModalStatus" role="status">No command sent yet.</p>'
  +'<div class="modalActions"><button type="button" class="btn subtle" id="liveModalCancel">Cancel</button>'
  +(state.user?'<button type="button" class="btn primary" id="liveModalSend">'+safe(buttonText)+'</button>':
   '<button type="button" class="btn primary" id="liveModalLogin">Go to sign-in</button>')+'</div>';
 shade.classList.add('open');
 document.getElementById('liveModalCancel').onclick=()=>document.getElementById('closeModal').click();
 const goLogin=document.getElementById('liveModalLogin');
 if(goLogin)goLogin.onclick=()=>{
   document.getElementById('closeModal').click();
   document.querySelector('[data-nav="screens"]')?.click();
   document.getElementById('liveBridge')?.scrollIntoView({behavior:'smooth',block:'start'});
 };
 return true;
}
function buildThirdCommand(choice,now){
 if(choice==='rotation')return {type:'rotation',updatedAt:now};
 if(['wrestling','upcoming','live'].includes(choice))return {type:choice,updatedAt:now};
 if(thirdBoards.some(([id])=>id===choice))return {type:'board',board:choice,updatedAt:now};
 return null;
}
function choiceFor(side,choice,now){
 if(side==='third')return buildThirdCommand(choice,now);
 if((side==='left'||side==='right')&&choice==='gta-gallery')return {type:'gta-gallery',view:'random',seconds:7,updatedAt:now};
 if((side==='left'||side==='right')&&['live','upcoming','wrestling','rotation','gta6','gta-neon','gta-street','gta-crew','gta-firefight'].includes(choice))
   return {type:choice,updatedAt:now};
 return null;
}
async function submitBridgeModal(patch){
 const status=document.getElementById('liveModalStatus'),button=document.getElementById('liveModalSend');
 if(!status)return;
 if(!state.user){status.textContent='Sign in first. No command sent.';return;}
 if(!Object.keys(patch).length){status.textContent='Choose a board first. No command sent.';return;}
 if(button)button.disabled=true;
 status.textContent='Sending to Firebase…';
 const success=await send(patch,'Screen/Board Library assignment sent.');
 status.textContent=success?'Saved to Firebase. TV playback has not been independently verified.':(state.message||'Send failed. Check the Live TV Link status.');
 if(button)button.disabled=false;
 if(success && !patch.analytics?.upperLibrary && Object.values(patch).some(v=>v.type==='gta-map')){
  status.textContent='Firebase accepted '+Object.entries(patch).map(([k,v])=>(k==='analytics'?'32″ Analytics':k==='third'?'32″ Portrait':k==='left'?'Left Wing':k==='right'?'Right Wing':k)+': '+(v.type==='gta-map'?'Leonida map':v.type==='gta-gallery'?(v.view==='static'?'GTA still image':'GTA rotation'):'board')).join(' · ')+'. Database write confirmed; TV playback not independently verified.';
  return;
 }
 if(success){
  document.getElementById('closeModal').click();
  if(typeof window.ManCaveClearSelection==='function')window.ManCaveClearSelection();
 }
}
// Accessible, thumb-sized screen tiles matching the approved Game Finder's
// "Send Game to TVs" modal. Explicit checkboxes remain the source of truth;
// selecting a tile never sends a command or changes another display.
function boardDestinationTiles(targets,attribute,selected=[]){
 return '<div class="liveDestinationGrid" role="group" aria-label="Choose board TV destinations">'+
  targets.map(([side,name,hint])=>{
   const checked=selected.includes(side);
   return '<label class="liveDestinationTile">'+
    '<input type="checkbox" '+attribute+'="'+safe(side)+'"'+(checked?' checked':'')+'>'+
    '<span class="liveDestinationTick" aria-hidden="true">✓</span>'+
    '<span class="liveDestinationTitle">'+safe(name)+'</span>'+
    '<span class="liveDestinationHint">◯ '+safe(hint||(side==='third'?'Onn · portrait':side==='analytics'?'32″ landscape':'Fire TV · portrait'))+'</span>'+
    '</label>';
  }).join('')+'</div>';
}
function boardContentTiles(current='live'){
 const boards=[
  ['live','LIVE LOOKIN','Live games / results'],
  ['upcoming','UPCOMING GAMES','Upcoming matchups'],
  ['wrestling','INSIDE THE SQUARED CIRCLE','Wrestling board'],
  ['rotation','28-BOARD ROTATION','All 28 sports pages']
 ];
 return '<div class="liveDestinationGrid liveBoardContentGrid" role="radiogroup" aria-label="Choose board content">'+
  boards.map(([id,name,description])=>'<label class="liveDestinationTile liveContentTile">'+
   '<input type="radio" name="liveBoardContent" value="'+id+'"'+(current===id?' checked':'')+'>'+
   '<span class="liveDestinationTick" aria-hidden="true">✓</span>'+
   '<span class="liveDestinationTitle">'+name+'</span>'+
   '<span class="liveDestinationHint">'+description+'</span></label>').join('')+'</div>';
}
function openScreenAssignment(screenIds){
 if((screenIds||[]).includes('landscape-32'))return window.ManCaveBridge?.openLibraryBoard?.('gta-leonida-map')||false;
 const targetMap={'left-wing':'left','right-wing':'right','portrait-32':'third'};
 const chosen=[...new Set(screenIds||[])].filter(id=>targetMap[id]);
 if(!chosen.length)return false;
 const targets=[['left','Left Wing'],['right','Right Wing'],['third','32″ Portrait']]
    .filter(([side])=>chosen.some(id=>targetMap[id]===side));
 const html='<h4 class="liveDestinationHeading">Choose one or more board TVs</h4>'+
  boardDestinationTiles(targets,'data-bridge-target',targets.map(([side])=>side))+
  '<h4 class="liveDestinationHeading">Choose what they display</h4>'+
  boardContentTiles('live')+
  '<p class="liveDestinationHelp">Only the checked TVs will change. To show different boards on different screens, send each assignment separately.</p>';
 if(!liveModalBase('Send Board to TVs','Select the destination TVs and the board content. Existing game boards and other screens are unchanged unless selected.',html,'Send board to selected TVs'))return false;
 document.getElementById('liveModalSend')?.addEventListener('click',()=>{
   const selected=[...document.querySelectorAll('#modalBody [data-bridge-target]:checked')].map(el=>el.dataset.bridgeTarget);
   const choice=document.querySelector('#modalBody input[name="liveBoardContent"]:checked')?.value;
   if(!selected.length){document.getElementById('liveModalStatus').textContent='Select at least one TV first. No command sent.';return;}
   const patch={},now=Date.now();
   selected.forEach(side=>{
     const command=choiceFor(side,choice,now);
     if(command)patch[side]=command;
   });
   submitBridgeModal(patch);
 });
 return true;
}
const upperTargets=(l='Left artwork',r='Right artwork')=>[['top-left','Top Left',l],['top-right','Top Right',r]];
const upperHint='Upper TVs show their own landscape artwork on HDMI 3. Only selected destinations change.';
function libraryPatch(scene,sides,patch,now){
 const upper=sides.filter(k=>k==='top-left'||k==='top-right');
 const picks={...(state.analytics?.upperLibrary||{})};
 for(const side of upper){
  const value={scene,at:now+1500};
  if(patch.analytics)picks[side]=value;
  else patch['analytics/upperLibrary/'+side]=value;
 }
 if(patch.analytics){
  const {upperLibrary,libraryBase,...previous}=state.analytics||{};
  patch.analytics.upperLibrary=picks;
  patch.analytics.libraryBase=libraryBase|| (previous.type?previous:{type:'wait'});
 }
 return patch;
}
function collection(title,items){
 const body=document.getElementById('modalBody');
 document.getElementById('modalTitle').textContent=title;
 body.innerHTML='<div class="collectionCards">'+items.map(([id,name,detail,path])=>'<button type="button" data-collection="'+id+'"><img alt="" src="'+path+'"><b>'+name+'</b><small>'+detail+'</small></button>').join('')+'</div>';
 body.querySelectorAll('[data-collection]').forEach(b=>b.onclick=()=>window.ManCaveBridge.openLibraryBoard(b.dataset.collection));
 document.getElementById('modalShade').classList.add('open');body.scrollTop=0;
 return true;
}
function artworkPicker(scene,history=false){
 const entry=window.ManCaveSceneCatalog.get(scene);
 const targets=history?upperTargets('Broncos Country','Mile High Magic'):[['left','Left Wing','Portrait'],['right','Right Wing','Portrait'],...upperTargets(),['analytics','32″ Analytics','Landscape']];
 const selected={topl:'top-left',topr:'top-right',left:'left',right:'right',analytics:'analytics'}[window.CCNative?.boardTarget?.()];
 const content='<h4 class="liveDestinationHeading">Send to TVs</h4>'+boardDestinationTiles(targets,'data-board-target',history?[]:[selected])+'<p class="liveDestinationHelp">'+upperHint+'</p>';
 liveModalBase(history?'Broncos History':entry.label,'Artwork only · No device or game launch',content,'Send artwork');
 document.getElementById('modalBody').scrollTop=0;
 document.getElementById('liveModalSend')?.addEventListener('click',()=>{
  const sides=[...document.querySelectorAll('#modalBody [data-board-target]:checked')].map(x=>x.dataset.boardTarget);
  const now=Date.now(),patch={};
  if(!history){
   const all=window.ManCaveSceneCatalog.assignments(scene,{now,transitionAt:now+1500,transitionId:'scene-'+crypto.randomUUID()});
   for(const k of sides)if(all[k])patch[k]=all[k];
  }
  submitBridgeModal(libraryPatch(scene,sides,patch,now));
 });
 return true;
}
function openCollection(id){
 if(id==='broncos-history')return collection('Broncos History',[
 ['broncos-legends','Broncos Legends','Portrait posters','./assets/gamecenter/broncos-legends-banner.png'],
 ['broncos-greatest-moments','Greatest Moments','40 moments · 32″ Analytics','./assets/gamecenter/broncos-greatest-moments-banner.jpg'],
 ['history-left','Broncos Country','Top Left','./assets/scenes/broncos-history/upper-left.png'],
 ['history-right','Mile High Magic','Top Right','./assets/scenes/broncos-history/upper-right.png']]);
 if(id==='history-left'||id==='history-right'){
  artworkPicker('broncos-history',true);
  document.querySelector('[data-board-target="top-'+id.slice(8)+'"]').checked=true;
  return true;
 }
 if(id==='xbox-and-chill')return collection('Xbox & Chill',[
 ['art-xbox-and-chill','Xbox & Chill'],['art-play-madden','Madden 27'],['art-nba-2k27','NBA 2K27']
 ].map(([key,label])=>[key,label,'Wings, Analytics & upper TVs','./'+window.ManCaveSceneCatalog.asset(key.slice(4),'landscape-32').path]));
 if(id==='first-amendment-audits'||id==='art-watch-wwe'||id==='art-xbox-and-chill'||id==='art-play-madden'||id==='art-nba-2k27')return artworkPicker(id.replace(/^art-/,''));
 return false;
}

function openLibraryBoard(boardId,pageId){
 if(openCollection(boardId))return true;
 let title,desc,targets;
 // Board Library cards are real cross-screen assignments. Select one, two
 // or all three displays; any unchecked display retains its current game/board.
 const namedBoards={
  'live-lookin':['Man Cave Sports Book Live Lookin','Live and final game results'],
  upcoming:['Upcoming Games','Your next games'],
  wrestling:['Inside the Squared Circle','The approved wrestling board'],
  'deep-dive':['League Deep Dive','The approved 28-page sports-board rotation'],
  'gta-vi':['GTA VI · Vice City','The original twin-portrait GTA VI showcase'],
   'gta-neon':['GTA VI · Neon Crew','the neon sunset crew artwork'],
   'gta-street':['GTA VI · Vice Street Crew','the custom Vice Street Crew artwork'],
   'gta-crew':['GTA VI · Vice City Crew','the GTA VI crew-and-cars artwork'],
   'gta-firefight':['GTA VI · Firefight','the GTA VI action firefight wallpaper']
 };
 if(namedBoards[boardId]){
  title=namedBoards[boardId][0];desc='Send '+namedBoards[boardId][1]+' to the selected portrait TVs. Other displays are unchanged.';
  targets=boardId.startsWith('gta-')?[['left','Left Wing'],['right','Right Wing']]:[['left','Left Wing'],['right','Right Wing'],['third','32″ Portrait · Onn']];
  if(boardId==='wrestling'){targets.push(...upperTargets('Inside','The Squared Circle'));desc='Wrestling boards and upper TV artwork';}
 }else if(boardId==='player-central'){
  title='Player Central';desc='Follow the shared Live Game Center on your 32″ portrait Onn. All other displays remain unchanged.';
  targets=[['third','32″ Portrait · Onn']];
 }else if(boardId==='team-page'&&thirdBoards.some(([id])=>id===pageId)){
  title=thirdBoards.find(([id])=>id===pageId)[1];
  desc='Send this approved individual sports page to the 32″ Onn display.';
  targets=[['third','32″ Portrait · Onn']];
 }else return false;
 const html='<h4 class="liveDestinationHeading">Choose one or more board TVs</h4>'+
  // Default approved 32-inch Onn for named sports boards. Users can
  // deselect it and choose other TVs; tapping the banner alone still
  // performs NO database write. This matches the existing direct Screens
  // send path and avoids a silent no-destination modal.
  boardDestinationTiles(targets,'data-board-target',
    boardId!=='wrestling'&&targets.some(([side])=>side==='third')?['third']:[])+
  '<p class="liveDestinationHelp">'+(boardId==='wrestling'?upperHint:'Unchecked TVs stay on their current board.')+'</p>';
 if(!liveModalBase(title,desc,html,'Send board to TV'))return false;
 document.getElementById('liveModalSend')?.addEventListener('click',()=>{
   const selected=[...document.querySelectorAll('#modalBody [data-board-target]:checked')].map(el=>el.dataset.boardTarget);
   if(!selected.length){document.getElementById('liveModalStatus').textContent='Select a destination first.';return;}
   const patch={},now=Date.now();
   selected.forEach(side=>{
     const choice=boardId==='player-central'?'player-central':boardId==='live-lookin'?'live':boardId==='upcoming'?'upcoming':boardId==='wrestling'?'wrestling':boardId==='deep-dive'?'rotation':({'gta-vi':'gta6','gta-neon':'gta-neon','gta-street':'gta-street','gta-crew':'gta-crew','gta-firefight':'gta-firefight'}[boardId]||pageId);
     const command=choiceFor(side,choice,now);
     if(command)patch[side]=command;
   });
   submitBridgeModal(boardId==='wrestling'?libraryPatch('watch-wwe',selected,patch,now):patch);
 });
 return true;
}

// GTA VI Gallery: one public board card with either a 21-photo random slideshow
// (all photos once per shuffle, 7 seconds each), or a selected still image.
(function installGtaGalleryPicker(){
  const bridge=window.ManCaveBridge;
  if(!bridge||typeof bridge.openLibraryBoard!=='function')return;
  const openOriginal=bridge.openLibraryBoard;
  const photos=Array.from({length:21},(_,i)=>'./assets/gta-vi-slideshow/'+String(i+1).padStart(2,'0')+(i<19?'.jpg':'.webp'));
  const labels=photos.map((_,i)=>i===17?'Vice City Crew':i===18?'Vice City Firefight':'Photo '+String(i+1).padStart(2,'0'));
  if(!document.getElementById('gtaGalleryPickerStyles')){
    const style=document.createElement('style');style.id='gtaGalleryPickerStyles';
    style.textContent=`
      .gtaModeChoices{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin:12px 0}
      .gtaModeChoices label{display:flex;align-items:flex-start;gap:8px;background:#162b40;border:1px solid #48617b;border-radius:12px;padding:11px 9px;font-size:12px;line-height:1.35;color:#edf6ff;cursor:pointer}
      .gtaModeChoices input{margin:2px 0 0;accent-color:#3cdaeb}
      .gtaModeChoices small{display:block;font-size:11px;color:#9fb7c7;margin-top:3px}
      .gtaPickerTitle{font-size:13px;font-weight:700;margin:12px 0 8px;color:#e7f6ff}
      .gtaPickerGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:10px 0 15px}
      .gtaPickerGrid button{padding:4px;background:#0f1d30;border:2px solid #425c70;border-radius:10px;color:#e7f3ff;cursor:pointer;overflow:hidden;min-width:0}
      .gtaPickerGrid button.selected{border-color:#36dff5;box-shadow:0 0 0 1px #36dff5}
      .gtaPickerGrid button img{display:block;width:100%;aspect-ratio:9/16;object-fit:cover;border-radius:6px}
      .gtaPickerGrid button span{font-size:10px;font-weight:600;display:block;padding:4px 1px 1px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
      .gtaPickerGrid button:focus-visible{outline:2px solid #fff;outline-offset:2px}
      .gtaHidden{display:none!important}
      @media(max-width:360px){.gtaPickerGrid{grid-template-columns:repeat(3,minmax(0,1fr))}}
    `;
    document.head.appendChild(style);
  }
  function openPicker(){
    const tiles=photos.map((path,i)=>
      '<button type="button" data-gallery-photo="'+(i+1)+'" aria-label="Select '+labels[i]+'" aria-pressed="'+(i===0?'true':'false')+'" class="'+(i===0?'selected':'')+'">'+
      '<img src="'+path+'" alt="'+labels[i]+'" loading="lazy" decoding="async"><span>'+labels[i]+'</span></button>'
    ).join('');
    const content='<div class="gtaModeChoices" role="group" aria-label="Gallery playback mode">'+
      '<label><input type="radio" name="gtaGalleryMode" value="random" checked><span><b>Random slideshow</b><small>Every 7 seconds · all 21 before a repeat</small></span></label>'+
      '<label><input type="radio" name="gtaGalleryMode" value="static"><span><b>Static picture</b><small>Choose one image and leave it displayed</small></span></label></div>'+
      '<div id="gtaPhotoChooser" class="gtaHidden"><div class="gtaPickerTitle">Choose one of 21 pictures</div>'+
      '<div class="gtaPickerGrid" role="group" aria-label="Pick a GTA VI wallpaper">'+tiles+'</div></div>'+
      '<h4 class="liveDestinationHeading">Send to TVs</h4>'+
      boardDestinationTiles([['left','Left Wing','Gallery · portrait'],['right','Right Wing','Gallery · portrait'],...upperTargets('Vice City','GTA VI'),['analytics','32″ Analytics','Leonida map · landscape']],'data-gallery-target',[])+
      '<p class="liveDestinationHelp">Both wings plus the map use shuffle. Upper TVs show the split artwork on HDMI 3. The 32″ shows the Leonida map.</p>';
    if(!liveModalBase('GTA VI · Gallery','21 original pictures · 7-second shuffled slideshow or a fixed picture',content,'Send gallery to TV'))return false;
    let selectedPhoto=1;
    const chooser=document.getElementById('gtaPhotoChooser');
    const modes=Array.from(document.querySelectorAll('#modalBody input[name="gtaGalleryMode"]'));
    modes.forEach(mode=>mode.addEventListener('change',()=>{
      chooser.classList.toggle('gtaHidden',document.querySelector('#modalBody input[name="gtaGalleryMode"]:checked')?.value!=='static');
    }));
    document.querySelectorAll('#modalBody [data-gallery-photo]').forEach(button=>button.addEventListener('click',()=>{
      selectedPhoto=Number(button.dataset.galleryPhoto);
      document.querySelectorAll('#modalBody [data-gallery-photo]').forEach(el=>{
        const active=Number(el.dataset.galleryPhoto)===selectedPhoto;
        el.classList.toggle('selected',active);el.setAttribute('aria-pressed',active?'true':'false');
      });
    }));
    document.getElementById('liveModalSend')?.addEventListener('click',()=>{
      const sides=Array.from(document.querySelectorAll('#modalBody [data-gallery-target]:checked')).map(el=>el.dataset.galleryTarget);
      if(!sides.length){document.getElementById('liveModalStatus').textContent='Select at least one TV first.';return;}
      const staticMode=!['left','right','analytics'].every(k=>sides.includes(k))&&document.querySelector('#modalBody input[name="gtaGalleryMode"]:checked')?.value==='static';
      const now=Date.now(),patch={};
      for(const side of sides){
        if(side.startsWith('top-'))continue;
        patch[side]=side==='analytics'?{type:'gta-map',map:'leonida',updatedAt:now}:{type:'gta-gallery',view:staticMode?'static':'random',photo:staticMode?selectedPhoto:0,seconds:7,updatedAt:now};
      }
      submitBridgeModal(libraryPatch('gta6',sides,patch,now));
    });
    return true;
  }
  function openGlance(){
    const targets=[['left-19','Left 19″','Roku · GLANCE'],['right-19','Right 19″','Roku · GLANCE'],['apple-tv','Corner 32″','Apple TV · GLANCE']];
    let localIP='192.168.4.27';
    try{const saved=localStorage.getItem('mancave.hardware.bridge.address.v1');if(saved&&/^192\.168\.\d{1,3}\.\d{1,3}$/.test(saved))localIP=saved}catch{}
    const content='<h4 class="liveDestinationHeading">Send GLANCE Zone to TVs</h4>'+boardDestinationTiles(targets,'data-glance-target',[])+'<p class="liveDestinationHelp">Only selected devices receive launch commands. The corner Apple TV must have GLANCE in its configured Home position.</p><p class="liveDestinationHelp" id="glanceLocalFallback" hidden>The cloud hardware companion is unavailable. On the man cave Wi-Fi, use the existing authenticated <a href="http://'+localIP+':8787/" target="_blank" rel="noopener noreferrer" style="color:#63d8ff">local hardware remote</a> to launch Left GLANCE, Right GLANCE or Corner TV GLANCE manually. No automatic retry is performed.</p>';
    if(!liveModalBase('GLANCE Zone','Launch the installed GLANCE app on selected TVs.',content,'Send GLANCE Zone'))return false;
    const button=document.getElementById('liveModalSend');
    button?.addEventListener('click',async()=>{
      const selected=[...document.querySelectorAll('#modalBody [data-glance-target]:checked')].map(el=>el.dataset.glanceTarget);
      const status=document.getElementById('liveModalStatus');
      if(!selected.length){status.textContent='Select at least one TV first.';return}
      button.disabled=true;const results=[];
      try{
        const client=await import('./hardware-device-client.mjs?v=20261215-chill');
        for(const id of selected){
          const label=targets.find(t=>t[0]===id)[1];
          status.textContent=[...results,'Sending to '+label+'…'].join(' · ');
          try{
            let key='Glance';
            if(id!=='apple-tv'){
              const apps=await client.waitForReceipt(await client.request(id,'Apps'));
              if(apps.status!=='accepted'||!Array.isArray(apps.apps))throw Error(apps.message||'App discovery failed');
              const app=apps.apps.find(a=>/\bglance\b/i.test(a.name||''));
              if(!app)throw Error('GLANCE is not installed');
              key='Launch:'+app.id;
            }
            const receipt=await client.waitForReceipt(await client.request(id,key),id==='apple-tv'?115000:18000);
            if(receipt.status!=='accepted')throw Error(receipt.message||'Launch rejected');
            window.dispatchEvent(new CustomEvent('mancave-native-app-accepted',{detail:{device:id,name:'GLANCE'}}));
            results.push(label+': accepted');
          }catch(e){results.push(label+': '+e.message);if(/hardware bridge offline|authenticated hardware connection required|hardware account session changed/i.test(e.message)){const fallback=document.getElementById('glanceLocalFallback');if(fallback)fallback.hidden=false;}}
        }
        status.textContent=results.join(' · ')+' — playback not independently verified.';
      }catch(e){status.textContent=e.message}finally{button.disabled=false}
    });
    return true;
  }
  bridge.openLibraryBoard=function(boardId,pageId){
    if(boardId==='gta-gallery')return openPicker();
    if(boardId==='glance-zone')return openGlance();
    return openOriginal(boardId,pageId);
  };
})();

// Broncos Legends uses only the selected wing assignment paths.
(function installBroncosLegends(){
 const bridge=window.ManCaveBridge;
 if(!bridge||typeof bridge.openLibraryBoard!=='function')return;
 const previous=bridge.openLibraryBoard;
 async function open(){
  if(!liveModalBase('Broncos Legends','45 players · 5 coaches','<p id="legendsLoading" role="status">Loading your legends…</p>','Send to selected TVs'))return;
  const loading=document.getElementById('legendsLoading');
  const sendButton=document.getElementById('liveModalSend');
  if(sendButton)sendButton.disabled=true;
  let available;
  try{
   const response=await fetch('./broncos-legends-manifest.json',{cache:'no-store'});
   if(!response.ok)throw Error('Catalog unavailable');
   const roster=await response.json();
   if(!Array.isArray(roster)||roster.length!==50||new Set(roster.map(x=>x.id)).size!==50)throw Error('Invalid catalog');
   available=roster.filter(x=>x.published===true&&/^assets\/broncos-legends\/[a-z0-9-]+\.(?:jpe?g|png|webp)$/.test(x.path));
  }catch(e){if(loading.isConnected)loading.textContent='Poster catalog temporarily unavailable. Close and reopen to retry.';return;}
  if(!loading.isConnected)return;
  if(available.length!==50){loading.textContent='Your 50 legends are awaiting artwork publication. Existing TV assignments are unchanged.';return;}
  loading.outerHTML='<div class="legendsModes" role="radiogroup" aria-label="Legends playback mode">'+
   [['random','Random Rotation','All 50 legends · shuffled without repeats'],['static','Individual Legend','Keep one poster displayed'],['custom','Custom Rotation','Choose two or more legends for your own shuffle']].map(([id,name,hint])=>'<label><input type="radio" name="legendsMode" value="'+id+'"'+(id==='random'?' checked':'')+'><span><b>'+name+'</b><small>'+hint+'</small></span></label>').join('')+'</div>'+
   '<label class="legendsControls" id="legendsTiming">Seconds per poster<input id="legendsSeconds" type="number" inputmode="numeric" min="10" max="300" step="5" value="30"></label>'+
   '<div class="legendsChooser" id="legendsChooser" hidden><input class="legendsSearch" id="legendsSearch" type="search" placeholder="Find a player or coach" aria-label="Find a legend"><p class="legendsCount" id="legendsCount" role="status"></p><div class="legendsGrid">'+
   available.map(x=>'<button type="button" data-legend="'+safe(x.id)+'" aria-label="Select '+safe(x.name)+'" aria-pressed="false"><img src="./'+safe(x.path)+'" alt="'+safe(x.name)+' poster" loading="lazy" decoding="async"><span>'+safe(x.name)+'</span></button>').join('')+'</div></div>'+
   '<h4 class="liveDestinationHeading">Portrait TV destinations</h4>'+boardDestinationTiles([['left','Left Wing'],['right','Right Wing'],['third','32″ Portrait Onn']],'data-legends-target',[])+
   '<p class="liveDestinationHelp">Choose any portrait TV or combine them. Each TV shuffles independently. Only the checked TVs change.</p>';
  let single=available[0].id;
  const selected=new Set();
  const body=document.getElementById('modalBody');
  const getMode=()=>body.querySelector('input[name="legendsMode"]:checked').value;
  const refresh=()=>{
   const mode=getMode();
   document.getElementById('legendsChooser').hidden=mode==='random';
   document.getElementById('legendsTiming').hidden=mode==='static';
   body.querySelectorAll('[data-legend]').forEach(button=>button.setAttribute('aria-pressed',String(mode==='static'?button.dataset.legend===single:mode==='custom'&&selected.has(button.dataset.legend))));
   document.getElementById('legendsCount').textContent=mode==='custom'?selected.size+' selected · choose at least 2':'Choose one of 50 legends';
  };
  body.querySelectorAll('input[name="legendsMode"]').forEach(input=>input.addEventListener('change',refresh));
  body.querySelectorAll('[data-legend]').forEach(button=>button.addEventListener('click',()=>{
   const id=button.dataset.legend;
   if(getMode()==='custom'){if(selected.has(id))selected.delete(id);else selected.add(id);}else single=id;
   refresh();
  }));
  document.getElementById('legendsSearch').addEventListener('input',event=>{
   const term=event.target.value.trim().toLocaleLowerCase();
   body.querySelectorAll('[data-legend]').forEach(button=>button.hidden=!button.textContent.toLocaleLowerCase().includes(term));
  });
  refresh();
  if(!sendButton)return;
  sendButton.disabled=false;
  sendButton.addEventListener('click',()=>{
   const sides=[...body.querySelectorAll('[data-legends-target]:checked')].map(input=>input.dataset.legendsTarget);
   const status=document.getElementById('liveModalStatus'),mode=getMode();
   if(!sides.length){status.textContent='Choose at least one portrait TV.';return;}
   if(mode==='custom'&&selected.size<2){status.textContent='Choose at least two legends for your custom rotation.';return;}
   const seconds=Number(document.getElementById('legendsSeconds').value);
   if(mode!=='static'&&(!Number.isFinite(seconds)||seconds<10||seconds>300)){status.textContent='Choose a poster duration from 10 to 300 seconds.';return;}
   const command={type:'broncos-legends',view:mode,seconds:mode==='static'?30:seconds,updatedAt:Date.now()};
   if(mode==='static')command.legend=single;
   if(mode==='custom')command.legends=[...selected];
   const patch={};
   for(const side of sides)patch[side]={...command};
   submitBridgeModal(patch);
  });
 }
 bridge.openLibraryBoard=function(id,page){if(id==='broncos-legends'){open();return true;}return previous(id,page);};
})();

// Approved Leonida art: select either/both 32-inch receivers without disturbing
// current sports, wrestling, or the 19-image portrait GTA slideshow.
(function installLeonidaMapBoard(){
  const bridge=window.ManCaveBridge;
  if(!bridge || typeof bridge.openLibraryBoard!=='function')return;
  const previous=bridge.openLibraryBoard;
  function openMap(){
    const content=
      '<img src="./assets/gta-vi/leonida-map-approved.png" alt="Approved Leonida map and point-of-interest legend" style="display:block;width:100%;height:auto;max-height:34vh;object-fit:contain;border-radius:9px;border:1px solid #425c70;background:#050713;margin:8px 0 14px">'+
      '<h4 class="liveDestinationHeading">Send Leonida Map to 32-inch TVs</h4>'+
      '<div class="liveDestinationGrid" role="group" aria-label="Choose 32-inch screens">'+
        '<label class="liveDestinationTile"><input type="checkbox" data-leonida-target="analytics" checked>'+
          '<span class="liveDestinationTick" aria-hidden="true">✓</span>'+
          '<span class="liveDestinationTitle">32″ Landscape</span>'+
          '<span class="liveDestinationHint">Analytics Center · full 16:9</span></label>'+
        '<label class="liveDestinationTile"><input type="checkbox" data-leonida-target="third">'+
          '<span class="liveDestinationTick" aria-hidden="true">✓</span>'+
          '<span class="liveDestinationTitle">32″ Portrait</span>'+
          '<span class="liveDestinationHint">Onn TV · full image fitted</span></label>'+
      '</div>'+
      '<p class="liveDestinationHelp">The landscape Analytics Center uses its existing receiver. The original Cloudflare Onn receiver was updated in source, but its live rollout is not yet verified. If the portrait TV does not switch, use <a href="./tv32-portrait-map.html?rotate=ccw" target="_blank" rel="noopener noreferrer">the temporary map-ready Onn receiver</a>. Only checked destinations receive commands; sports boards and the 28-page rotation remain available.</p>';
    if(!liveModalBase('GTA VI · Leonida Map','The exact approved map image, stationary with labels and side legend. Select either or both 32-inch screens.',content,'Send Leonida Map'))return false;
    document.getElementById('liveModalSend')?.addEventListener('click',()=>{
      const selected=[...document.querySelectorAll('#modalBody [data-leonida-target]:checked')].map(n=>n.dataset.leonidaTarget);
      if(!selected.length){document.getElementById('liveModalStatus').textContent='Choose at least one 32-inch TV. No command sent.';return;}
      const patch={},now=Date.now();
      for(const id of selected)patch[id]={type:'gta-map',map:'leonida',updatedAt:now};
      submitBridgeModal(patch);
    });
    return true;
  }
  bridge.openLibraryBoard=function(boardId,pageId){
    if(boardId==='gta-leonida-map')return openMap();
    return previous(boardId,pageId);
  };
})();


// Broncos Greatest Moments: only the existing 32-inch landscape receiver.
(function installBroncosMomentsBoard(){
 const bridge=window.ManCaveBridge;if(!bridge||typeof bridge.openLibraryBoard!=='function')return;
 const previous=bridge.openLibraryBoard;
 const momentTitles=["The 11-Second Miracle","The Drive","The Fumble","Von Miller — Super Bowl MVP","Atwater vs. Okoye","The Giants Comeback","The Helicopter","Back-to-Back Champions","Elway's Last Ride","Champ's 100-Yard Return","Peyton Manning Signs","Seven Touchdowns","55 Touchdowns","Touchdown No. 509","C.J. Anderson's Walk-Off","Manning vs. Brady — The Final Showdown","Von Miller's Strip Sacks","This One's for Pat","Peyton’s Farewell","Surtain’s 100-Yard Pick-Six","Talib’s 103-Yard Pick-Six","Terrell Davis — 2,000 Yards","Terrell Davis — Super Bowl MVP","The Original AFC Champions","The Monday Night Blizzard","Jason Elam — The 63-Yard Bomb","Matt Prater — The 64-Yard Record","The Block in the Bayou","The Kansas City Stunner","The Birth of Tebowmania","Tebow Time","Rod Smith — The First Catch","Peyton Manning — The Passing King","The Mile High Miracle Worker","The Drive II","The Mile High Salute","The California Comeback","The Revenge Tour","Revenge Against Jacksonville","Conquering Arrowhead"];
 bridge.openLibraryBoard=function(boardId,pageId){
  if(boardId!=='broncos-greatest-moments')return previous(boardId,pageId);
  const content='<img src="./assets/gamecenter/broncos-greatest-moments-banner.jpg" alt="Broncos Greatest Moments — 40 historic moments" style="display:block;width:100%;height:auto;max-height:34vh;object-fit:contain;border-radius:9px;border:1px solid #425c70;background:#050713;margin:8px 0 14px">'+
  
  '<h4 class="liveDestinationHeading">Playback mode</h4><div class="liveDestinationGrid liveBoardContentGrid" role="radiogroup" aria-label="Playback mode">'+
  [['shuffle','Shuffle rotation','All 40 moments, random order; no repeat until a full cycle'],['sequential','Sequential rotation','Moments 1–40 in the approved order'],['single','Select a moment','Loop one historic moment and its photographs']].map(([id,name,hint])=>'<label class="liveDestinationTile liveContentTile"><input type="radio" name="broncosPlayback" value="'+id+'"'+(id==='shuffle'?' checked':'')+'><span class="liveDestinationTick" aria-hidden="true">✓</span><span class="liveDestinationTitle">'+name+'</span><span class="liveDestinationHint">'+hint+'</span></label>').join('')+'</div>'+
  '<div id="broncosMomentPicker" hidden style="margin:12px 0"><label for="broncosMomentSelect" style="display:block;margin-bottom:6px;font-weight:700">Choose one of 40 moments</label><select id="broncosMomentSelect" style="width:100%;padding:12px;border-radius:10px;background:#14243b;color:white;border:1px solid #48617b;font:inherit">'+momentTitles.map((t,i)=>'<option value="'+i+'">'+(i+1)+' · '+safe(t)+'</option>').join('')+'</select></div>'+
  '<h4 class="liveDestinationHeading">Destination</h4><div class="liveDestinationGrid"><label class="liveDestinationTile"><input type="checkbox" data-broncos-moments-target="analytics" checked><span class="liveDestinationTick" aria-hidden="true">✓</span><span class="liveDestinationTitle">32″ Landscape</span><span class="liveDestinationHint">Advanced Analytics Center · full 16:9</span></label></div>'+
  '<p class="liveDestinationHelp">Eight seconds per photograph. Other TVs stay unchanged. Send a live game to Analytics Center to restore sports analytics.</p>';
  if(!liveModalBase('Broncos Greatest Moments','40 approved historic moments · choose your playback mode',content,'Send Greatest Moments to TV'))return false;
  document.querySelectorAll('#modalBody input[name="broncosPlayback"]').forEach(n=>n.addEventListener('change',()=>{document.getElementById('broncosMomentPicker').hidden=document.querySelector('#modalBody input[name="broncosPlayback"]:checked')?.value!=='single'}));
  document.getElementById('liveModalSend')?.addEventListener('click',()=>{
   if(!document.querySelector('#modalBody [data-broncos-moments-target]:checked')){document.getElementById('liveModalStatus').textContent='Select the 32-inch landscape TV first.';return;}
   const mode=document.querySelector('#modalBody input[name="broncosPlayback"]:checked')?.value||'shuffle';
   const moment=Number(document.getElementById('broncosMomentSelect').value);
   submitBridgeModal(libraryPatch('',[],{analytics:{type:'broncos-moments',mode,moment:mode==='single'?moment:0,updatedAt:Date.now()}},Date.now()));
  });return true;
 };
})();



