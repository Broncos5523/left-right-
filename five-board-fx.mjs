
import {createDetector,ROLES,LABELS,confirmedCandidate} from './five-board-fx-model.mjs';
const NFL={BUF:'BILLS MAFIA',MIA:'FINS UP',NE:'DO YOUR JOB',NYJ:'J-E-T-S! JETS! JETS! JETS!',BAL:'RAVENS FLOCK',CIN:'WHO DEY',CLE:'DAWG POUND',PIT:'HERE WE GO',HOU:'SWARM',IND:'FOR THE SHOE',JAX:'DUUUVAL',TEN:'TITAN UP',DEN:'BRONCOS COUNTRY',KC:'CHIEFS KINGDOM',LV:'RAIDER NATION',LAC:'BOLT UP',DAL:"HOW 'BOUT THEM COWBOYS",NYG:'BIG BLUE',PHI:'FLY EAGLES FLY',WSH:'RAISE HAIL',CHI:'BEAR DOWN',DET:'ONE PRIDE',GB:'GO PACK GO',MIN:'SKOL VIKINGS',ATL:'RISE UP',CAR:'KEEP POUNDING',NO:'WHO DAT',TB:'FIRE THE CANNONS',ARI:'BIRD GANG',LAR:'RAMS HOUSE',SF:'FAITHFUL TO THE BAY',SEA:'GO HAWKS'};
const NBA={ATL:'TRUE TO ATLANTA',BOS:'CELTIC PRIDE',BKN:'BROOKLYN! BROOKLYN!',CHA:'BUZZ CITY',CHI:'SEE RED',CLE:'DEFEND THE LAND',DAL:'MFFL',DEN:'MILE HIGH BASKETBALL',DET:'DEEE-TROIT BASKETBALL!',GSW:'DUB NATION',HOU:'CLUTCH CITY',IND:'BOOM BABY',LAC:'CLIPPER NATION',LAL:'LAKE SHOW',MEM:'GRIT & GRIND',MIA:'HEAT CULTURE',MIL:'FEAR THE DEER',MIN:'RAISED BY WOLVES',NOP:'PELS 12',NYK:'BING BONG',OKC:'THUNDER UP',ORL:"LET'S GO MAGIC",PHI:'TRUST THE PROCESS',PHX:'VALLEY BOYZ',POR:'RIP CITY',SAC:'LIGHT THE BEAM',SAS:'GO SPURS GO',TOR:'WE THE NORTH',UTA:'TAKE NOTE',WSH:'DC FAMILY'};
const alias=(league,abbr)=>({nfl:{JAC:'JAX',WAS:'WSH',OAK:'LV',LVR:'LV',SD:'LAC',STL:'LAR',LA:'LAR'},nba:{GS:'GSW',NY:'NYK',NO:'NOP',SA:'SAS',WAS:'WSH',UTAH:'UTA',BRK:'BKN'}}[league]?.[abbr]||abbr);
const validColor=(x,fallback)=>/^#?[0-9a-f]{6}$/i.test(x||'')?'#'+x.replace('#',''):fallback;
const safeImage=x=>typeof x==='string'&&(/^(https:\/\/|\.?\.?\/|assets\/)/.test(x))&&!/[\s<>"']/.test(x)?x:'';
export function brand(league,t,teamBranding){
 const ab=alias(league,String(t?.abbreviation||'').toUpperCase());
 const override=typeof teamBranding==='function'?teamBranding(league,ab,t):teamBranding?.[league]?.[ab]||teamBranding?.[ab];
 const primary=safeImage(override?.primaryLogo)||safeImage(t?.logo)||safeImage(t?.logos?.find(x=>x.rel?.includes('default'))?.href)||(/^[A-Z]{2,4}$/.test(ab)?'https://a.espncdn.com/i/teamlogos/'+league+'/500/'+ab.toLowerCase()+'.png':'');
 // Only explicit approved asset overrides qualify as secondary artwork. Never silently infer
 // official alternates from recolored ESPN marks or review-only research references.
 const secondary=override?.approved===true?safeImage(override.secondaryLogo)||primary:primary;
 return {abbr:ab,name:t?.displayName||t?.name||ab||'TEAM',primary,secondary,cry:override?.cry||({nfl:NFL,nba:NBA}[league]?.[ab])||String(t?.displayName||t?.name||ab||'TEAM').toUpperCase(),color:validColor(override?.color??t?.color,'#8aa0b5'),accent:validColor(override?.accent??t?.alternateColor,'#1c334e')};
}
function split(t){
 const words=String(t||'').trim().split(/\s+/);if(words.length<2)return [words[0]||'',words[0]||''];
 const cut=Math.ceil(words.length/2);return [words.slice(0,cut).join(' '),words.slice(cut).join(' ')];
}
function score(e,t){
 const n=e.scores?.[t?.side];return n===null||n===undefined?(e.phase?t?.score:null):n;
}
function scoreLines(e,league){
 const ts=e.teams||[],a=ts.find(t=>t.side==='away'),h=ts.find(t=>t.side==='home');
 if(!a||!h)return '';
 const av=score(e,a),hv=score(e,h);
 return av!==null&&av!==undefined&&hv!==null&&hv!==undefined?alias(league,a.abbreviation)+' '+av+'  |  '+alias(league,h.abbreviation)+' '+hv:'';
}
function add(parent,tag,cls,text){
 const e=parent.ownerDocument.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);parent.appendChild(e);return e;
}
function imageUrl(url,doc){
 const loc=doc?.location;
 if(loc?.hostname==='192.168.4.27'&&String(loc.port)==='8794'&&/^https:\/\/a\.espncdn\.com\/i\/(?:teamlogos|headshots)\//.test(url||''))return '/espn-image'+url.slice('https://a.espncdn.com'.length);
 return url;
}
function img(parent,url,alt,fallback){
 url=imageUrl(url,parent.ownerDocument);fallback=imageUrl(fallback,parent.ownerDocument);
 const e=add(parent,'img','fbfx-img');e.alt=alt||'';e.decoding='async';
 if(url)e.src=url;else e.hidden=true;
 e.onerror=()=>{if(fallback&&e.getAttribute('src')!==fallback){e.onerror=()=>{e.hidden=true};e.src=fallback}else e.hidden=true};
 return e;
}
function heading(e){
 if(e.kind==='points')return [String(e.number),'POINTS'];
 if(e.kind==='record')return [String(e.number),'NBA RECORD'];
 if(e.kind==='run')return [String(e.number)+'–0','UNANSWERED'];
 return [LABELS[e.kind]?.[0]||'GAME MOMENT',''];
}
function eventWings(e){
 if(e.kind==='points')return [String(e.number),'POINTS'];
 if(e.kind==='record')return ['NBA','RECORD'];
 if(e.kind==='run')return [String(e.number)+'–0','RUN'];
 return LABELS[e.kind]?.slice(1)||['GAME','MOMENT'];
}
function smallTime(e){
 if(e.period===null||e.period===undefined)return '';
 return (e.period>4?'OT'+(e.period-4):'Q'+e.period)+(e.clockText?'  •  '+e.clockText:'');
}
function fitText(el){
 if(!el)return;
 if(el.textContent.length>35)el.classList.add('fbfx-xxlong');
 else if(el.textContent.length>22)el.classList.add('fbfx-xlong');
 else if(el.textContent.length>14)el.classList.add('fbfx-long');
}
function label(p,cls,t){const el=add(p,'div',cls,t);fitText(el);return el;}
function applyColors(el,b,e){const color=b?.color||'#26334d';const rgb=color.slice(1).match(/../g)?.map(x=>parseInt(x,16))||[38,51,77];const bright='#'+rgb.map(x=>Math.round(x*.65+255*.35).toString(16).padStart(2,'0')).join('');el.style.setProperty('--fb-primary',color);el.style.setProperty('--fb-secondary',b?.accent||'#182033');el.style.setProperty('--fb-highlight',e.kind==='record'?'#f7be40':bright);}
function wordsForPeriod(p){return p===1?'1ST QUARTER':p===2?'2ND QUARTER':p===3?'3RD QUARTER':'4TH QUARTER'}

/* Phase graphics deliberately separate from major-event FX. They reproduce the approved
 * five-screen transition gallery, while the underlying live and postgame boards stay mounted. */
function phaseTitle(e){
 return e.kind==='intro'?['GAME','TIME']:e.kind==='half'?['HALF','TIME']:e.kind==='break'?['END OF',wordsForPeriod(e.period)]:e.kind==='ot'?['OVER','TIME']:['FINAL',e.tie?'TIE GAME':(e.team?.name||e.team?.displayName||'WINNER')+' WIN'];
}
function periodTotal(t,e){
 const vals=e.kind==='half'?t?.linescores?.slice(0,2):t?.linescores?.slice(e.period-1,e.period);
 return vals?.length===(e.kind==='half'?2:1)&&vals.every(x=>x!==null&&Number.isFinite(x))?vals.reduce((a,b)=>a+b,0):null;
}
const phaseReferencePalette={nfl:{JAX:['#003034','#54d8c7'],DAL:['#101d39','#b8caff']},nba:{MIA:['#4b0b20','#f58f7d'],BOS:['#00381e','#79e3a1']}};
function phasePalette(league,b){
 const locked=phaseReferencePalette[league]?.[b.abbr];if(locked)return locked;
 const rgb=b.color.slice(1).match(/../g)?.map(x=>parseInt(x,16))||[38,51,77];
 const make=channels=>'#'+channels.map(x=>Math.round(Math.max(0,Math.min(255,x))).toString(16).padStart(2,'0')).join('');
 return [make(rgb.map(x=>x*.45+5)),make(rgb.map(x=>x*.58+255*.42))];
}
function phaseColor(el,league,b){
 const [dark,highlight]=phasePalette(league,b);
 el.style.setProperty('--phase-dark',dark);el.style.setProperty('--phase-highlight',highlight);return {dark,highlight};
}
function phaseLogo(parent,league,b,where='upper'){
 const box=add(parent,'div','fbfx-phase-logo fbfx-phase-logo-'+where);
 const im=img(box,b.primary,b.name,b.primary);
 // ESPN transparent edges vary. The locked gallery uses the same visible size for
 // the approved four example logos rather than a uniform padded 500px square.
 const scale=({nfl:{JAX:where==='wing'?1.42:where==='upper'?1.48:1.43,DAL:where==='wing'?1.24:where==='upper'?1.16:1.12},nba:{MIA:where==='wing'?1.15:where==='upper'?1.13:1.10,BOS:where==='upper'?1.13:1.10}}[league]?.[b.abbr])||1.10;
 if(/\/i\/teamlogos\//.test(b.primary||''))im.style.setProperty('--phase-logo-scale',scale);
 return box;
}
function phaseDecor(el){
 add(el,'div','fbfx-phase-rule fbfx-phase-rule-top');add(el,'div','fbfx-phase-rule fbfx-phase-rule-bottom');
 add(el,'div','fbfx-phase-shape fbfx-phase-shape-left');add(el,'div','fbfx-phase-shape fbfx-phase-shape-right');
}
function phaseStart(el,e,role,league,branding,a,h,current){
 el.classList.add('fbfx-banner');
 const ab=brand(league,a,branding),hb=brand(league,h,branding),time=league==='nba'?'12:00':'15:00';
 const text=e.period===3?'SECOND HALF':wordsForPeriod(e.period);
 if(role.endsWith('wing')){
  const b=brand(league,current,branding);phaseColor(el,league,b);
  label(el,'fbfx-phase-start-wing',text);return;
 }
 const ar=phasePalette(league,ab),hr=phasePalette(league,hb);
 el.style.setProperty('--phase-away-dark',ar[0]);el.style.setProperty('--phase-away-highlight',ar[1]);el.style.setProperty('--phase-home-dark',hr[0]);el.style.setProperty('--phase-home-highlight',hr[1]);
 const bar=add(el,'div','fbfx-phase-start-bar');
 for(const [team,b,side,color] of [[a,ab,'away',ar[1]],[h,hb,'home',hr[1]]]){
  const cell=add(bar,'div','fbfx-phase-start-team fbfx-phase-start-'+side);cell.style.setProperty('--phase-start-score-color',color);
  img(cell,b.primary,b.name,b.primary);
  const n=score(e,team);label(cell,'fbfx-phase-start-score',Number.isFinite(n)?n:'—');
 }
 const middle=add(bar,'div','fbfx-phase-start-center');label(middle,'fbfx-phase-start-label',text);label(middle,'fbfx-phase-start-clock',time);
}
function introTime(e){
 if(!Number.isFinite(e.scheduled))return '';
 const when=new Date(e.scheduled);
 // The approved gallery labels Eastern time, independent of the TV's locale.
 try{return when.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/New_York'})+' ET'}
 catch{return ''}
}
function renderPhase(el,e,role,league,branding){
 const ts=e.teams||[],a=ts.find(t=>t.side==='away'),h=ts.find(t=>t.side==='home'),left=['top-left','left-wing'].includes(role),wing=role.endsWith('wing'),current=left?a:h;
 if(!a||!h)return;
 if(e.kind==='start'){phaseStart(el,e,role,league,branding,a,h,current);return;}
 el.classList.add('fbfx-phase');
 const t=e.kind==='final'&&!wing&&e.team?e.team:current,b=brand(league,t,branding);
 phaseColor(el,league,b);phaseDecor(el);
 if(role==='analytics'){
  const ab=brand(league,a,branding),hb=brand(league,h,branding),ar=phasePalette(league,ab),hr=phasePalette(league,hb);
  el.style.setProperty('--phase-highlight','#b4c3d6');
  el.style.setProperty('--phase-away-dark',ar[0]);el.style.setProperty('--phase-away-highlight',ar[1]);
  el.style.setProperty('--phase-home-dark',hr[0]);el.style.setProperty('--phase-home-highlight',hr[1]);
  const isPeriod=e.kind==='break'||e.kind==='half',showScore=isPeriod||e.kind==='final';
  const av=isPeriod?periodTotal(a,e):score(e,a),hv=isPeriod?periodTotal(h,e):score(e,h);
  const both=add(el,'div','fbfx-phase-pair');
  for(const [team,bb,side,color,val] of [[a,ab,'away',ar[1],av],[h,hb,'home',hr[1],hv]]){
   const x=add(both,'div','fbfx-phase-team fbfx-phase-team-'+side);x.style.setProperty('--phase-team-highlight',color);
   phaseLogo(x,league,bb,'analytics');
   if(showScore)label(x,'fbfx-phase-score',Number.isFinite(val)?val:'—');
  }
  if(e.kind==='intro'){
   label(el,'fbfx-phase-title','MAN CAVE SPORTS BOOK');label(el,'fbfx-phase-center','GAME TIME');
   label(el,'fbfx-phase-scope',league==='nba'?'TIP-OFF APPROACHING':'KICKOFF APPROACHING');
   label(el,'fbfx-phase-detail',[introTime(e),e.venue].filter(Boolean).join('  /  '));
  }else if(e.kind==='ot'){
   label(el,'fbfx-phase-title','OVERTIME');label(el,'fbfx-phase-center','TIED GAME');label(el,'fbfx-phase-detail','EXTRA PERIOD COMING UP');
  }else{
   const headline=e.kind==='final'?'FINAL SCORE':e.kind==='half'?'FIRST HALF SCORING':wordsForPeriod(e.period)+' SCORING';
   const scope=e.kind==='final'?'GAME TOTAL':e.kind==='half'?'FIRST HALF ONLY':'Q'+e.period+' ONLY';
   let margin='SCORING UNAVAILABLE';
   if(Number.isFinite(av)&&Number.isFinite(hv))margin=av===hv?'TIED GAME':(av>hv?ab.abbr:hb.abbr)+' +'+Math.abs(av-hv);
   label(el,'fbfx-phase-title',headline);label(el,'fbfx-phase-center',margin);label(el,'fbfx-phase-scope',scope);
   label(el,'fbfx-phase-detail',e.kind==='final'?'POSTGAME REPORT':e.kind==='half'?'SECOND HALF COMING UP':wordsForPeriod(e.period+1)+' COMING UP');
  }
  return;
 }
 if(wing){
  phaseLogo(el,league,b,'wing');
  if(e.kind==='intro'){
   const cry=b.cry.trim(),words=cry.split(/\s+/),pair=words.length>1?split(cry):[cry];
   const rally=add(el,'div','fbfx-phase-wing-rally');
   for(const [i,line] of pair.entries()){const l=label(rally,'fbfx-phase-rally-line',line.toUpperCase());l.style.setProperty('--phase-rally-size',(line.length<=7?23.6:line.length<=10?21:170/line.length)+'cqw');if(i===1)l.classList.add('fbfx-phase-rally-accent');}
   label(el,'fbfx-phase-wing-foot','GAME TIME');return;
  }
  if(e.kind==='ot'){
   const rally=add(el,'div','fbfx-phase-wing-rally');label(rally,'fbfx-phase-rally-line','TIE');label(rally,'fbfx-phase-rally-line fbfx-phase-rally-accent','GAME');
   label(el,'fbfx-phase-wing-foot','OVERTIME');return;
  }
  const city=current?.location||b.name;
  label(el,'fbfx-phase-wing-name',String(city).toUpperCase());
  const n=score(e,current);label(el,'fbfx-phase-wing-score',Number.isFinite(n)?n:'—');
  label(el,'fbfx-phase-wing-foot',e.kind==='final'?(e.tie?'TIE GAME':e.team?.id===current?.id?'WINNER':'FINAL'):e.kind==='half'?'HALFTIME':'AFTER '+wordsForPeriod(e.period));
  return;
 }
 const [first,second]=phaseTitle(e);
 phaseLogo(el,league,b);
 label(el,'fbfx-phase-upper-title',left?first:second);
 label(el,'fbfx-phase-upper-foot',e.kind==='ot'?'REGULATION TIED':e.kind==='final'&&left?'GAME COMPLETE':b.name.toUpperCase());
}
function ensureStyle(doc){if(!doc.querySelector('link[data-five-board-fx-css]')){const link=doc.createElement('link');link.rel='stylesheet';link.href=new URL('./five-board-fx.css',import.meta.url).href;link.dataset.fiveBoardFxCss='1';doc.head.appendChild(link);}}
export function renderTakeover(host,event,role,league,options={}){
 if(!ROLES.includes(role)||!host?.ownerDocument||!event)return ()=>{};
 const doc=host.ownerDocument;ensureStyle(doc);
 const el=doc.createElement('div');el.className='fbfx fbfx-'+role;el.dataset.kind=event.kind;el.dataset.event=event.id;el.setAttribute('aria-hidden','true');
 if(event.phase)renderPhase(el,event,role,league,options.teamBranding);
 else{
  const t=event.team,b=brand(league,t,options.teamBranding);applyColors(el,b,event);
  const header=b.name.toUpperCase()+'  /  '+(league==='nfl'?'GAME DAY':'NBA MOMENT');
  if(role==='analytics'){
   label(el,'fbfx-kicker','MAN CAVE  /  LIVE GAME CENTER');
   const art=add(el,'div','fbfx-analytics-art');
   const face=event.kind!=='run'?safeImage(event.actor?.face):'';
   const im=img(art,face||b.primary,event.actor?.name||b.name,b.primary);if(face)im.classList.add('fbfx-face');
   const copy=add(el,'div','fbfx-analytics-copy'),[one,two]=heading(event);
   label(copy,'fbfx-analytics-title',one);
   if(two)label(copy,'fbfx-analytics-subtitle',two==='UNANSWERED'?'UNANSWERED RUN':two);
   if(event.actor?.name&&event.kind!=='run')label(copy,'fbfx-analytics-name',event.actor.name.toUpperCase());
   else if(event.kind==='run')label(copy,'fbfx-analytics-name',b.name.toUpperCase());
   if(!['points','record','run'].includes(event.kind))label(copy,'fbfx-analytics-detail',event.description||'');
   if(event.combinedConversion)label(copy,'fbfx-analytics-note','2-PT CONVERSION INCLUDED');
   for(const combined of event.combined||[]){
    if(combined.phase||combined.kind==='twoPoint')continue;
    const labelText=combined.number!==undefined?combined.number+(combined.kind==='run'?'–0 RUN':' POINTS'):LABELS[combined.kind]?.[0];
    if(labelText)label(copy,'fbfx-analytics-note',labelText);
   }
   const score=scoreLines(event,league);if(score)label(copy,'fbfx-analytics-score',score);
   if(event.drive)label(copy,'fbfx-analytics-note',event.drive.toUpperCase());
   label(el,'fbfx-footer',smallTime(event));
  }else if(role.endsWith('wing')){
   const side=role==='left-wing'?0:1;if(side)el.classList.add('fbfx-mirror');
   label(el,'fbfx-wing-cry',split(b.cry)[side]);img(add(el,'div','fbfx-wing-art'),side?b.secondary:b.primary,b.name,b.primary);
   label(el,'fbfx-wing-event',eventWings(event)[side]);
   label(el,'fbfx-footer',b.name.toUpperCase());
  }else{
   label(el,'fbfx-kicker',header);
   const right=role==='top-right',[one,two]=heading(event);
   if(two&&!right){
    el.classList.add('fbfx-number');
    img(add(el,'div','fbfx-upper-art'),b.primary,b.name);
    label(el,'fbfx-upper-num',one);label(el,'fbfx-upper-title',two);
   }else{
    img(add(el,'div','fbfx-upper-art'),right?b.secondary:b.primary,b.name,b.primary);
    label(el,'fbfx-upper-title',right?b.cry:one);
    if(event.combinedConversion&&!right)label(el,'fbfx-footer','2-PT CONVERSION INCLUDED');
   }
  }
 }
 host.appendChild(el);
 // Negative delay aligns animation phase with shared release time; no extra full animation
 // when a device receives the same event a little late.
 el.style.setProperty('--fb-elapsed',String(-(Math.max(0,options.elapsedMs||0)))+'ms');
 return ()=>el.remove();
}
export function createFiveBoardFX({mount,role,league,eventId,config={},clock=()=>Date.now(),delaySeconds=()=>globalThis.ManCaveSync?.delay||0,teamBranding,verifiedLeagueRecord=null,setTimer=(f,n)=>setTimeout(f,n),clearTimer=t=>clearTimeout(t)}={}){
 if(!ROLES.includes(role)||!['nba','nfl'].includes(league)||!eventId||!mount)return {ingest:()=>[],dispose(){},getState:()=>({enabled:false}),startJournal:()=>()=>{}};
 ensureStyle(mount.ownerDocument);
 const detector=createDetector({league,eventId,verifiedLeagueRecord});
 const releaseLocal=s=>Number.isFinite(s.localReleaseAt)?s.localReleaseAt:globalThis.ManCaveSharedSports?.localAt?.(s.releaseAt)??s.releaseAt;
 const observedLocal=s=>Number.isFinite(s.localObservedAt)?s.localObservedAt:Number.isFinite(s.localReleaseAt)&&Number.isFinite(s.releaseAt)?s.localReleaseAt-(s.releaseAt-s.seq):globalThis.ManCaveSharedSports?.localAt?.(s.seq)??s.seq;
 const serverLocal=(t,s)=>observedLocal(s)+(t-s.seq);
 let cleanupJournal=null,transport='inactive';
 let alive=true,lastSeq=-Infinity,lastPacket=null,lastSeenAt=0,queue=null,timer=null,introTimer=null,endTimer=null,remove=null,pollTimer=null,abort=null;
 const consumed=new Set();
 const enabled=()=>typeof config.enabled==='function'?config.enabled():config.enabled!==false;
 const clear=()=>{if(timer!==null)clearTimer(timer);timer=null;queue=null;};
 function stop(){if(endTimer!==null)clearTimer(endTimer);endTimer=null;if(remove)remove();remove=null;}
 function emit(e,start){
  if(!alive||!enabled())return;
  const duration=e.duration||2400,now=clock(),remaining=start+duration-now;
  if(remaining<=0)return;
  if(now<start){queue={e,start};timer=setTimer(()=>{queue=null;timer=null;emit(e,start)},start-now);return;}
  stop();remove=renderTakeover(mount,e,role,league,{teamBranding,elapsedMs:now-start});
  endTimer=setTimer(stop,remaining);
 }
 function schedule(e,start){
  if(consumed.has(e.id)||!Number.isFinite(start)||!enabled())return;
  consumed.add(e.id);
  // Latest shared snapshot supersedes an older pending animation; never build a backlog.
  clear();emit(e,start);
 }
 function handle(s,intro=false){
  if(!alive||!s?.summary||idString(s.summary?.header?.id)!==idString(eventId)||!Number.isFinite(s.seq)||(!intro&&!s.recoveryBaseline&&s.seq<=lastSeq))return [];
  if(!intro){lastSeq=s.seq;lastPacket=s;lastSeenAt=clock();
   if(queue&&!queue.e.phase){const updated=confirmedCandidate(queue.e,s.summary,league,verifiedLeagueRecord);if(!updated)clear();else if(updated.combinedConversion)Object.assign(queue.e,updated);}
  }
  const now=clock();
  const localRelease=releaseLocal(s);
  const serverNow=s.seq+(now-observedLocal(s));
  const stale=!intro&&Number.isFinite(localRelease)&&now-localRelease>30000;
  const result=detector.ingest(s.summary,{seq:s.seq,now:serverNow,recoveryBaseline:!!s.recoveryBaseline||stale});
  if(s.recoveryBaseline||stale)clear();
  if(!enabled()){clear();stop();}
  else for(const e of result){
   if(stale||s.recoveryBaseline)continue;
   const start=e.kind==='intro'?serverLocal(e.startAt,s):localRelease+Math.max(0,Math.min(120,Number(delaySeconds())||0))*1000;
   schedule(e,start);
  }
  if(introTimer!==null)clearTimer(introTimer);introTimer=null;
  const target=detector.nextIntroAt(),localTarget=Number.isFinite(target)?serverLocal(target,s):null;
  if(!intro&&Number.isFinite(localTarget)&&localTarget>clock()&&localTarget-clock()<60000){
   introTimer=setTimer(()=>{
    // The latest sample must still be recent and pregame at the scheduled intro time.
    if(alive&&lastPacket&&clock()-lastSeenAt<=25000)handle(lastPacket,true);
   },Math.max(0,localTarget-clock()));
  }
  return result;
 }
 function startJournal({pollMs=4000,shared=globalThis.ManCaveSharedSports,realtime=globalThis.ManCaveRealtimeFeed,onError=()=>{},onSnapshot=()=>{},fallbackRead}={}){
  // Reuse the receiver's existing parent-owned realtime subscription, not a new SSE stream.
  // This retains the faster NFL confirmed/core event path and its server-local release clock.
  cleanupJournal?.();
  let active=true,polling=false,pollGeneration=0,needsBaseline=false,misses=0,unsubscribe=null,source='none';
  const direct=typeof fallbackRead==='function'?fallbackRead:async signal=>{
   const sport=league==='nba'?'basketball/nba':'football/nfl';
   const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+sport+'/summary?event='+encodeURIComponent(eventId),{cache:'no-store',signal});
   if(!r.ok)throw Error('ESPN fallback '+r.status);
   return r.json();
  };
  function validPacket(s){return idString(s?.summary?.header?.id)===idString(eventId)&&Number.isFinite(s?.seq)&&Number.isFinite(s?.releaseAt)&&s.releaseAt>=s.seq;}
  function accept(s,baseline=false){
   if(!active||!alive||!validPacket(s))return;
   const packet=baseline?{...s,recoveryBaseline:true}:s;
   if(!packet.recoveryBaseline&&packet.seq<=lastSeq)return;
   handle(packet);onSnapshot(packet.summary,packet);
  }
  function stopPoll(){
   polling=false;pollGeneration++;
   if(pollTimer!==null)clearTimer(pollTimer);pollTimer=null;abort?.abort();abort=null;
  }
  const tick=async(gen)=>{
   if(!alive||!active||!polling||gen!==pollGeneration)return;
   const request=new AbortController();abort=request;
   const current=()=>alive&&active&&polling&&gen===pollGeneration&&!request.signal.aborted;
   try{
    if(!shared?.journal)throw Error('Shared clock unavailable');
    const snapshots=await shared.journal(league,eventId,needsBaseline||lastSeq===-Infinity?0:lastSeq,request.signal);
    if(!current())return;
    misses=0;
    const records=(Array.isArray(snapshots)?snapshots:[]).filter(validPacket);
    // A transport handoff always establishes the latest baseline, never backfills an
    // accumulated sequence of old scoring events. Existing consumed IDs survive both sources.
    for(const s of needsBaseline?records.slice(-1):records){
     if(!current())return;
     accept(s,needsBaseline);needsBaseline=false;
    }
   }catch(e){
    if(current()){
     onError(e);misses++;
     if(misses>=2||!shared?.journal){
      needsBaseline=true;clear();stop();
      try{
       const summary=await direct(request.signal);
       if(current()&&idString(summary?.header?.id)===idString(eventId))onSnapshot(summary,{summary,seq:clock(),fallback:true,recoveryBaseline:true});
      }catch(error){if(current())onError(error);}
     }
    }
   }
   finally{
    if(abort===request)abort=null;
    if(current())pollTimer=setTimer(()=>tick(gen),pollMs);
   }
  };
  function beginJournal(){
   if(!active||!alive||polling)return;
   // A fallback to the journal must never replay what the realtime feed already delivered.
   if(source==='push'||source==='waiting-push')needsBaseline=true;
   clear();source='journal';transport='journal';polling=true;const gen=++pollGeneration;tick(gen);
  }
  function pushed(packet){
   if(!active||!alive||!validPacket(packet)||!Number.isFinite(packet.localReleaseAt))return;
   const resumed=source==='journal'||source==='waiting-push'&&lastSeq!==-Infinity;
   if(polling)stopPoll();
   source='push';transport='push';
   accept(packet,resumed||needsBaseline||packet.recoveryBaseline===true);needsBaseline=false;
  }
  function pushStatus(state,reason){
   if(!active||!alive)return;
   if(state==='fallback'){if(reason)onError(Error(reason));beginJournal();return;}
   if(state==='connecting'||state==='reconnecting'||state==='push'){
    // No duplicate requests while a healthy existing realtime transport is delivering.
    // The subscription's own watchdog will explicitly request journal fallback if needed.
    if(source==='journal'){needsBaseline=true;stopPoll();source='waiting-push';}
    if(state!=='push'&&source==='push'){needsBaseline=true;source='waiting-push';}
    transport=state;
   }
  }
  if(league==='nfl'&&realtime?.eligible?.(league,eventId)&&typeof realtime.subscribe==='function'){
   source='waiting-push';transport='connecting';
   try{unsubscribe=realtime.subscribe(league,eventId,pushed,pushStatus);}catch(error){onError(error);}
   if(typeof unsubscribe!=='function')beginJournal();
  }else beginJournal();
  const cleanup=()=>{
   if(!active)return;active=false;stopPoll();
   try{unsubscribe?.()}finally{unsubscribe=null;transport='inactive';}
   if(cleanupJournal===cleanup)cleanupJournal=null;
  };
  cleanupJournal=cleanup;return cleanup;
 }
 return {ingest:s=>handle(s),startJournal,dispose(){alive=false;cleanupJournal?.();clear();stop();if(introTimer!==null)clearTimer(introTimer);if(pollTimer!==null)clearTimer(pollTimer);abort?.abort();},getState:()=>({enabled:enabled(),role,league,eventId,lastSeq,transport,showing:!!remove,pending:queue?.e.id||null,consumed:consumed.size})};
}
const idString=x=>String(x??'');
