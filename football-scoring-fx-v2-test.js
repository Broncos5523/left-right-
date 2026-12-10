(function(global){
'use strict';
const TEAMS={
BUF:['BILLS MAFIA','00338D','C60C30'],MIA:['FINS UP','008E97','FC4C02'],NE:['DO YOUR JOB','002244','C60C30'],NYJ:['J-E-T-S! JETS! JETS! JETS!','125740','FFFFFF'],BAL:['RAVENS FLOCK','241773','9E7C0C'],CIN:['WHO DEY','FB4F14','000000'],CLE:['DAWG POUND','FF3C00','311D00'],PIT:['HERE WE GO','FFB612','101820'],HOU:['SWARM','03202F','A71930'],IND:['FOR THE SHOE','002C5F','A2AAAD'],JAX:['DUUUVAL','006778','D7A22A'],TEN:['TITAN UP','0C2340','4B92DB'],DEN:['BRONCOS COUNTRY','FB4F14','002244'],KC:['CHIEFS KINGDOM','E31837','FFB81C'],LV:['RAIDER NATION','A5ACAF','101010'],LAC:['BOLT UP','0080C6','FFC20E'],DAL:["HOW 'BOUT THEM COWBOYS",'003594','869397'],NYG:['BIG BLUE','0B2265','A71930'],PHI:['FLY EAGLES FLY','004C54','A5ACAF'],WSH:['RAISE HAIL','5A1414','FFB612'],CHI:['BEAR DOWN','C83803','0B162A'],DET:['ONE PRIDE','0076B6','B0B7BC'],GB:['GO PACK GO','203731','FFB612'],MIN:['SKOL VIKINGS','4F2683','FFC62F'],ATL:['RISE UP','A71930','000000'],CAR:['KEEP POUNDING','0085CA','101820'],NO:['WHO DAT','D3BC8D','101820'],TB:['FIRE THE CANNONS','D50A0A','FF7900'],ARI:['BIRD GANG','97233F','101010'],LAR:['RAMS HOUSE','003594','FFD100'],SF:['FAITHFUL TO THE BAY','AA0000','B3995D'],SEA:['GO HAWKS','002244','69BE28']};
const arr=x=>Array.isArray(x)?x:[], id=x=>String(x??''), abbrev=x=>({JAC:'JAX',WAS:'WSH',OAK:'LV',SD:'LAC',STL:'LAR'}[String(x||'').toUpperCase()]||String(x||'').toUpperCase());
const safe=u=>typeof u==='string'&&/^https:\/\/a\.espncdn\.com\/i\/[a-zA-Z0-9/_.-]+(?:\?[^\s]*)?$/.test(u)?u:'';
const logoFor=(a)=>'https://a.espncdn.com/i/teamlogos/nfl/500/'+a.toLowerCase()+'.png';
const esc=x=>String(x??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));

// Key school chants by canonical school name instead of ambiguous abbreviations or mascot names.
const schoolChants=Object.freeze({'arizona':'BEAR DOWN','arizona state':'FORKS UP','alabama':'ROLL TIDE','auburn':'WAR EAGLE','georgia':'GO DAWGS','florida':'GO GATORS','lsu':'GEAUX TIGERS','tennessee':'GO VOLS','ohio state':'GO BUCKS','michigan':'GO BLUE','michigan state':'GO GREEN','penn state':'WE ARE PENN STATE','nebraska':'GO BIG RED','wisconsin':'ON WISCONSIN','purdue':'BOILER UP','texas':"HOOK 'EM HORNS",'oklahoma':'BOOMER SOONER','texas tech':"WRECK 'EM",'oklahoma state':'GO POKES','kansas':'ROCK CHALK','kansas state':'EMAW','kentucky':'GO BIG BLUE','texas a&m':"GIG 'EM",'north carolina':'GO HEELS','florida state':'GO NOLES','clemson':'GO TIGERS','usc':'FIGHT ON','oregon':'SCO DUCKS','washington':'GO DAWGS','washington state':'GO COUGS','colorado':'GO BUFFS','utah':'GO UTES','byu':'GO COUGS','boise state':'GO BRONCOS','nc state':'GO PACK','virginia tech':"LET'S GO HOKIES",'west virginia':"LET'S GO MOUNTAINEERS",'louisville':'GO CARDS','minnesota':'SKI-U-MAH','indiana':'GO HOOSIERS','south carolina':'GO GAMECOCKS','ole miss':'HOTTY TODDY','mississippi state':'HAIL STATE','missouri':'M-I-Z','vanderbilt':'ANCHOR DOWN','arkansas':'WOO PIG SOOIE','pittsburgh':'HAIL TO PITT','notre dame':'GO IRISH','miami':'GO CANES','iowa':'GO HAWKS','iowa state':'GO CYCLONES','baylor':'SIC EM BEARS','tcu':'GO FROGS','houston':'GO COOGS','smu':'PONY UP','ucf':'CHARGE ON','cincinnati':'GO BEARCATS','ucla':'GO BRUINS','oregon state':'GO BEAVS','army':'GO ARMY','navy':'GO NAVY','air force':'GO FALCONS','fresno state':'GO DOGS','san diego state':'GO AZTECS','app state':'GO APPS','james madison':'GO DUKES','marshall':'GO HERD','tulane':'ROLL WAVE','memphis':'GO TIGERS','ut san antonio':'BIRDS UP','utsa':'BIRDS UP','north dakota state':'GO BISON','montana':'GO GRIZ','montana state':'GO CATS','south dakota state':'GO JACKS'});
const hex=(v,f)=>/^[0-9a-f]{6}$/i.test(String(v||'').replace(/^#/,''))?String(v).replace(/^#/,'').toUpperCase():f;
function collegeIdentity(t){
 const school=String(t?.location||t?.shortDisplayName||'').trim().toLowerCase();
 const name=String(t?.displayName||t?.location||t?.name||'COLLEGE FOOTBALL');
 const mascot=String(t?.name||t?.shortDisplayName||t?.location||name);
 return {slogan:schoolChants[school]||'GO '+mascot.toUpperCase(),primary:hex(t?.color,'AAB5C8'),secondary:hex(t?.alternateColor,'141E30'),name,logo:safe(t?.logo)||safe(t?.logos?.[0]?.href)||(/^\d+$/.test(id(t?.id))?'https://a.espncdn.com/i/teamlogos/ncaa/500/'+t.id+'.png':'')};
}

function touchdown(p){
 const t=String(p?.type?.text||p?.scoringType?.displayName||'');
 return p?.scoringPlay!==false && (Number(p?.scoreValue)===6 || /touchdown/i.test(t)) && !/no play|no touchdown|overturned|nullified|two.point|extra point/i.test(String(p?.text||'')+' '+t);
}
function extract(d,league='nfl'){
 const college=league==='cfb';
 const competitors=arr(d?.header?.competitions?.[0]?.competitors), teams=new Map(competitors.map(c=>[id(c.team?.id),college?{...arr(d?.boxscore?.teams).find(x=>id(x.team?.id)===id(c.team?.id))?.team,...c.team}:c.team]));
 const all=[...new Map(arr(d?.boxscore?.players).flatMap(x=>arr(x.statistics).flatMap(y=>arr(y.athletes).map(z=>z.athlete).filter(Boolean))).filter(x=>x.id).map(x=>[id(x.id),x])).values()];
 const plays=[...arr(d?.drives?.previous).flatMap(x=>arr(x.plays)),...arr(d?.drives?.current?.plays),...arr(d?.plays)];
 const byId=new Map(plays.filter(p=>p.id).map(p=>[id(p.id),p]));
 const scores=arr(d?.scoringPlays);const source=college?[...plays.filter(p=>p.scoringPlay===true&&(!scores.length||scores.some(q=>id(q.id)===id(p.id)))),...scores]:scores;
 return [...new Map(source.filter(p=>p.id).map(p=>[id(p.id),p])).values()].filter(p=>college?(touchdown(p)||((Number(p.scoreValue)===6||p.scoringType?.name==='touchdown'||p.scoringType?.abbreviation==='TD')&&!/no play|no touchdown|overturned|nullified/i.test(String(p.text||'')))):touchdown(p)).flatMap(p=>{
  const full=byId.get(id(p.id))||p, t=teams.get(id(p.team?.id||full.team?.id))||p.team||full.team, a=college?String(t?.abbreviation||'').toUpperCase():abbrev(t?.abbreviation);
  if((college?!t?.id:!TEAMS[a])||!p.id)return [];
  const text=String(p.text||full.text||p.shortText||'Touchdown');
  const pass=/pass|receiv/i.test(String(p.type?.text||'')+' '+text)&&!/interception|fumble recovery/i.test(String(p.type?.text||'')+' '+text);
  const parts=arr(full.participants).concat(arr(p.participants));
  const role=q=>String(q.type?.text||q.type?.name||q.type||q.role||'').toLowerCase();
  const preferred=parts.find(q=>pass?/receiver|receiving|pass catcher/.test(role(q)):/scorer|rusher|returner|recover|intercept|runner/.test(role(q)));
  // Never use the passer as the receiving scorer. Prefer a name from the scoring description if roles are missing.
  const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const first=text.split(/\b(?:pass from|pass to|run|rush|rushing|return|yard|yd|fumble recovery|interception)\b/i)[0];
  const receiver=college&&pass?text.match(/\bpass\s+(?:(?:complete|completed)\s+)?to\s+(.+?)(?=\s+(?:for|at|\d+\s*(?:yd|yard)|touchdown)|[,(]|$)/i)?.[1]:null;
  const firstName=(receiver||first).replace(/\d+\s*[-–]?\s*$/,'').trim();
  const teamAthletes=college?[...new Map(arr(d?.boxscore?.players).filter(x=>id(x.team?.id)===id(t?.id)).flatMap(x=>arr(x.statistics).flatMap(y=>arr(y.athletes).map(z=>z.athlete).filter(Boolean))).filter(x=>x.id).map(x=>[id(x.id),x])).values()]:[];
  const candidates=teamAthletes.length?teamAthletes:all;
  const matches=candidates.filter(x=>{const f=norm(firstName),n=norm(x.displayName||x.fullName),short=norm(x.shortName);const words=String(x.displayName||x.fullName||'').split(/\s+/);const initial=norm((words[0]||'').charAt(0)+words.slice(1).join(' '));return f&&(f===n||f===short||(college&&f===initial))});
  const athlete=preferred?.athlete|| (matches.length===1?matches[0]:null);
  const known=athlete?all.find(x=>id(x.id)===id(athlete.id))||athlete:null;
  const face=safe(known?.headshot?.href)||(/^\d+$/.test(id(known?.id))?'https://a.espncdn.com/i/headshots/'+(college?'college-football':'nfl')+'/players/full/'+known.id+'.png':'');
  const ci=college?collegeIdentity(t):null;
  return [{id:id(p.id),tid:id(t.id),abbr:a,team:ci?.name||t?.displayName||t?.name||a,logo:ci?ci.logo:safe(t?.logo)||logoFor(a),name:known?.displayName||known?.fullName||(college&&firstName&&!/\d|touchdown/i.test(firstName)?firstName:'TOUCHDOWN SCORER'),jersey:known?.jersey||'',face,play:text,...(college?{league:'cfb',schoolId:id(t.id),identity:ci}:{})}];
 });
}
function additionalScoring(d,league='nfl'){
 const college=league==='cfb',comp=arr(d?.header?.competitions?.[0]?.competitors),teams=new Map(comp.map(x=>[id(x.team?.id),{...arr(d?.boxscore?.teams).find(y=>id(y.team?.id)===id(x.team?.id))?.team,...x.team}]));
 const roster=tid=>[...new Map(arr(d?.boxscore?.players).filter(x=>id(x.team?.id)===tid).flatMap(x=>arr(x.statistics).flatMap(y=>arr(y.athletes).map(z=>z.athlete).filter(Boolean))).filter(x=>x.id).map(x=>[id(x.id),x])).values()];
 const plays=[...arr(d?.drives?.previous).flatMap(x=>arr(x.plays)),...arr(d?.drives?.current?.plays),...arr(d?.plays)];
 const byId=new Map(plays.filter(p=>p.id).map(p=>[id(p.id),p])),scores=arr(d?.scoringPlays),summaryIds=new Set(scores.map(p=>id(p.id)));
 const source=[...(college?plays.filter(p=>p.scoringPlay===true&&(!scores.length||summaryIds.has(id(p.id)))):[]),...scores];
 const result=[];
 for(const p of new Map(source.filter(p=>p.id).map(p=>[id(p.id),p])).values()){
  const full=byId.get(id(p.id))||p,text=String(p.text||full.text||p.shortText||''),type=[p.type?.text,p.scoringType?.displayName,p.scoringType?.name,p.scoringType?.abbreviation].filter(Boolean).join(' '),desc=type+' '+text;
  if(p.scoringPlay===false||/no play|overturned|nullified|miss(?:ed|es)|no good|blocked|failed|unsuccessful|extra point|two.point|conversion|touchdown/i.test(desc))continue;
  const val=p.scoreValue===null||p.scoreValue===undefined||p.scoreValue===''?null:Number(p.scoreValue);
  const fg=/field[\s-]?goal|\bFG\b/i.test(type)&&(val===null||val===3),safety=/\bsafety\b|\bSF\b/i.test(type)&&(val===null||val===2);
  if(!fg&&!safety)continue;
  if(val===null&&p.scoringPlay!==true&&!summaryIds.has(id(p.id)))continue;
  // A safety's play team can be the offense. Only accept the scoring-summary team's identity,
  // or an explicit scoring-team ID when the college feed has no scoring summary.
  let tid=id(p.scoringTeam?.id||p.scoringTeamId||(fg||summaryIds.has(id(p.id))?p.team?.id||full.team?.id:''));
  const t=teams.get(tid),a=college?String(t?.abbreviation||'').toUpperCase():abbrev(t?.abbreviation);
  if(!t||(college?!t.id:!TEAMS[a]))continue;
  const candidates=roster(tid),parts=arr(full.participants).concat(arr(p.participants));
  const role=q=>String(q.type?.text||q.type?.name||q.type||q.role||'').toLowerCase();
  const preferred=parts.find(q=>fg?/kicker|placekick/.test(role(q)):/tackler|defender|sacker|credited defender/.test(role(q)));
  const norm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const first=fg?text.split(/\b(?:\d+\s*[- ]?(?:yd|yard)|field goal|makes|kicks)\b/i)[0].trim():'';
  const matches=fg&&first?candidates.filter(x=>[x.displayName,x.fullName,x.shortName].some(n=>norm(n)===norm(first))):[];
  const athlete=preferred?.athlete,known=athlete?candidates.find(x=>id(x.id)===id(athlete.id))||(fg?athlete:null):matches.length===1?matches[0]:null;
  const face=safe(known?.headshot?.href)||(/^\d+$/.test(id(known?.id))?'https://a.espncdn.com/i/headshots/'+(college?'college-football':'nfl')+'/players/full/'+known.id+'.png':'');
  const yards=text.match(/(\d+)\s*[- ]?(?:yd|yard)(?:s)?\b/i)?.[1];
  const ci=college?collegeIdentity(t):null;
  result.push({id:id(p.id),tid,abbr:a,team:ci?.name||t.displayName||t.name||a,logo:ci?ci.logo:safe(t.logo)||logoFor(a),name:known?.displayName||known?.fullName||(fg?'FIELD GOAL KICKER':'TEAM DEFENSE'),jersey:known?.jersey||'',face,play:fg?(yards?yards+'-YARD FIELD GOAL':text||'FIELD GOAL GOOD'):(text||'SAFETY · 2 POINTS'),kind:fg?'fieldgoal':'safety',points:fg?3:2,...(college?{league:'cfb',schoolId:tid,identity:ci}:{})});
 }
 return result;
}
function extractScoring(d,league='nfl'){
 const plays=[...arr(d?.drives?.previous).flatMap(x=>arr(x.plays)),...arr(d?.drives?.current?.plays),...arr(d?.plays),...arr(d?.scoringPlays)];
 const pickSix=e=>{const p=plays.filter(p=>id(p.id)===e.id);return p.some(p=>/interception(?:\s+return)?\s*(?:for\s+(?:a\s+)?)?(?:touchdown|TD)|interception return|pick[\s-]*six|pick[\s-]*6|intercepted.*(?:return|touchdown)/i.test([p.type?.text,p.scoringType?.displayName,p.text,p.shortText].filter(Boolean).join(' ')))||/interception return|pick[\s-]*6|pick[\s-]*six/i.test(e.play)};
 const td=extract(d,league).map(e=>({...e,kind:pickSix(e)?'pick6':'touchdown',points:6}));
 const extras=additionalScoring(d,league);
 return [...new Map([...td,...extras].map(e=>[e.id,e])).values()];
}

function detector(league='nfl'){
 let last=null,seen=new Set(),pending=new Map(),credits=new Map();
 return {ingest(d,now=Date.now()){
  const c=d?.header?.competitions?.[0],state=c?.status?.type?.state||'';
  const valid=Array.isArray(d?.scoringPlays)||(league==='cfb'&&(Array.isArray(d?.drives?.previous)||Array.isArray(d?.plays)||state==='pre'));
  const scores=new Map(arr(c?.competitors).map(x=>[id(x.team?.id),x.score==null||x.score===''?NaN:Number(x.score?.value??x.score)]));
  if(!valid||!state||scores.size!==2||[...scores].some(([tid,n])=>!tid||!Number.isFinite(n)))return [];
  const events=extractScoring(d,league),snapshot={state,scores};
  if(!last||state==='pre'){last=snapshot;pending.clear();credits.clear();events.forEach(e=>seen.add(e.id));return []}
  if(last.state==='post'){last=snapshot;events.forEach(e=>seen.add(e.id));return []}
  for(const [tid,n] of scores){
   const old=last.scores.get(tid);if(!Number.isFinite(old))continue;
   let credit=credits.get(tid)||{points:0,at:now};
   if(now-credit.at>45000)credit={points:0,at:now};
   if(n>old)credit={points:credit.points+n-old,at:now};
   if(n<old)credit={points:0,at:now};
   credits.set(tid,credit);
  }
  const current=new Set(events.map(e=>e.id));
  for(const [key,item] of pending)if(!current.has(key)||now-item.at>45000)pending.delete(key);
  for(const e of events){
   if(!seen.has(e.id)){seen.add(e.id);pending.set(e.id,{e,at:now})}
   else if(pending.has(e.id))pending.get(e.id).e=e;
  }
  const out=[];
  for(const [key,item] of pending){
   const credit=credits.get(item.e.tid);
   const required=item.e.points||6;
   if(credit?.points>=required){credit.points-=required;pending.delete(key);out.push({...item.e,confirmedScore:scores.get(item.e.tid)})}
  }
  last=snapshot;
  return out.slice(-1);
 }};
}
const css=String.raw`
.tdfx{position:absolute;inset:0;overflow:hidden;background:#000;color:white;font-family:Arial,Helvetica,sans-serif;isolation:isolate;z-index:99999;pointer-events:none;container-type:inline-size}
.tdfx canvas{position:absolute;inset:0;width:100%;height:100%}.tdfx-wing-logo{position:absolute;left:7%;top:32%;width:86%;aspect-ratio:1;display:grid;place-items:center;filter:drop-shadow(0 0 12px var(--primary));animation:tdfx-pop .8s ease-out both}.tdfx-wing-logo img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:radial-gradient(ellipse,#08090d 15%,transparent 68%)}.tdfx-wing-logo b{font-size:30cqw;font-style:italic}
.tdfx-wing-title{position:absolute;left:3%;right:3%;top:19%;text-align:center;white-space:nowrap;font-family:Impact,'Arial Black',Arial,sans-serif;font-weight:900;font-style:italic;line-height:1.08;letter-spacing:-.025em;font-size:13cqw;color:#fff;text-shadow:0 2px 2px #000,0 0 8px var(--primary),0 0 20px var(--primary);-webkit-text-stroke:1px var(--accent);animation:tdfx-pop .8s ease-out both}.tdfx-wing-title[data-score="fieldgoal"]{font-size:12.4cqw}.tdfx-wing-title[data-score="pick6"],.tdfx-wing-title[data-score="safety"]{font-size:17cqw}
.tdfx-analytics{background:radial-gradient(ellipse at 23% 45%,var(--primary),#38201b 28%,var(--secondary) 54%,#03050b 90%)}
.tdfx-rays{position:absolute;inset:-70%;background:repeating-conic-gradient(from 0deg at 40% 50%,transparent 0deg 15deg,#ffffff12 17deg 18deg,transparent 20deg 33deg);animation:tdfx-spin 35s linear infinite}
.tdfx-ring{position:absolute;left:6%;top:10%;width:41%;aspect-ratio:1;border:2px solid var(--accent);border-radius:50%;box-shadow:0 0 14px var(--primary);animation:tdfx-spin 6s linear infinite}.tdfx-r2{left:4%;top:6%;width:45%;border:2px dashed var(--accent);opacity:.65;animation-direction:reverse}.tdfx-r3{left:9%;top:16%;width:35%;border:1px dashed white;opacity:.5}
.tdfx-number{position:absolute;left:7%;top:8%;font-size:31cqw;font-weight:900;letter-spacing:-2cqw;color:#ffffff15;font-style:italic;line-height:1}
.tdfx-player{position:absolute;left:0;bottom:0;width:54%;height:90%;object-fit:contain;object-position:center bottom;filter:drop-shadow(0 0 11px var(--primary));animation:tdfx-enter .65s ease-out both}
.tdfx-copy{position:absolute;left:48%;right:3%;top:9%;animation:tdfx-enter .8s ease-out both}.tdfx-team{font-size:2.3cqw;font-weight:800;letter-spacing:.3cqw;display:flex;align-items:center;gap:1cqw}.tdfx-team img{width:8cqw;height:7cqw;object-fit:contain}.tdfx-title{font-size:7.6cqw;font-weight:900;letter-spacing:-.45cqw;font-style:italic;color:var(--accent);white-space:nowrap;transform:scaleX(.87);transform-origin:left;line-height:1.2}.tdfx-name{font-size:8.2cqw;line-height:.95;font-weight:900;letter-spacing:-.3cqw;margin:1.9cqw 0;overflow-wrap:anywhere}.tdfx-play{font-weight:800;font-size:2.8cqw;border-top:1px solid var(--accent);padding-top:1.7cqw;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}.tdfx-slogan{color:var(--accent);font-size:2.2cqw;font-weight:800;letter-spacing:.35cqw;margin-top:2cqw}.tdfx-line{position:absolute;bottom:0;left:0;right:0;height:1.2%;background:linear-gradient(90deg,var(--primary),white,var(--primary),var(--secondary))}
@keyframes tdfx-spin{to{transform:rotate(360deg)}}@keyframes tdfx-pop{from{transform:scale(.65);opacity:0}to{transform:scale(1);opacity:1}}@keyframes tdfx-enter{from{transform:translateX(-9%);opacity:0}to{transform:translateX(0);opacity:1}}
`;
const installed=new WeakSet();
function mount(host,kind,event,duration=8000){
 if(!installed.has(host.ownerDocument)){const s=host.ownerDocument.createElement('style');s.textContent=css;host.ownerDocument.head.appendChild(s);installed.add(host.ownerDocument)}
 const college=event.league==='cfb',a=college?String(event.abbr||''):abbrev(event.abbr),t=college&&event.identity?[event.identity.slogan,hex(event.identity.primary,'AAB5C8'),hex(event.identity.secondary,'141E30')]:TEAMS[a];if(!t)return ()=>{};
 const el=host.ownerDocument.createElement('div');el.className='tdfx '+(kind==='analytics'?'tdfx-analytics':'');el.style.setProperty('--primary','#'+t[1]);el.style.setProperty('--secondary','#'+t[2]);
 const bright=t[1].match(/../g).map(v=>Math.round(parseInt(v,16)*.7+255*.3).toString(16).padStart(2,'0')).join('');el.style.setProperty('--accent','#'+bright);
 const logo=safe(event.logo)||(college?(/^\d+$/.test(id(event.schoolId))?'https://a.espncdn.com/i/teamlogos/ncaa/500/'+event.schoolId+'.png':''):logoFor(a));
 if(kind==='analytics'){
  const headline=event.kind==='fieldgoal'?'FIELD GOAL':event.kind==='safety'?'SAFETY':event.kind==='pick6'?'PICK - 6':'TOUCHDOWN';
  const names=String(event.name||'TOUCHDOWN SCORER').trim().split(/\s+/);const last=names.pop(),name=names.length?esc(names.join(' '))+'<br>'+esc(last):esc(last);
  el.innerHTML='<div class="tdfx-rays"></div><div class="tdfx-ring"></div><div class="tdfx-ring tdfx-r2"></div><div class="tdfx-ring tdfx-r3"></div><div class="tdfx-number">'+esc(event.jersey||'')+'</div><img class="tdfx-player" alt="" src="'+esc(safe(event.face)||logo)+'"><div class="tdfx-copy"><div class="tdfx-team"><img alt="" src="'+esc(logo)+'"> '+esc(event.team.toUpperCase())+'</div><div class="tdfx-title">'+esc(headline)+'</div><div class="tdfx-name">'+name+'</div><div class="tdfx-play">'+esc(event.play.toUpperCase())+'</div><div class="tdfx-slogan">'+esc(t[0])+'</div></div><div class="tdfx-line"></div>';
  const img=el.querySelector('.tdfx-player');img.onerror=()=>{img.onerror=null;img.src=logo};
 }else {const score=['fieldgoal','safety','pick6'].includes(event.kind)?event.kind:'touchdown',label={touchdown:'TOUCHDOWN',pick6:'PICK - 6',fieldgoal:'FIELD GOAL',safety:'SAFETY'}[score];el.innerHTML='<canvas></canvas><div class="tdfx-wing-logo"><b>'+esc(a)+'</b><img alt="" src="'+esc(logo)+'"></div><div class="tdfx-wing-title" data-score="'+score+'">'+label+'</div>';}
 host.appendChild(el);
 // Older Fire TV browsers may not support container query units. Scale to the actual overlay width instead.
 if(!global.CSS?.supports?.('font-size','1cqw')){const px=el.clientWidth/100;for(const rule of css.matchAll(/([^{}]+)\{([^{}]+)\}/g)){const selector=rule[1].trim();if(!selector.startsWith('.tdfx'))continue;for(const node of el.querySelectorAll(selector.replace(/^\.tdfx-analytics\s+/,''))){for(const decl of rule[2].split(';')){const idx=decl.indexOf(':');if(idx<0||!decl.includes('cqw'))continue;node.style.setProperty(decl.slice(0,idx),decl.slice(idx+1).replace(/(-?[\d.]+)cqw/g,(_,n)=>(Number(n)*px)+'px'));}}}}
 let raf=0,timer=0,ended=false;
 const remove=()=>{if(ended)return;ended=true;clearTimeout(timer);cancelAnimationFrame(raf);el.remove()};
 if(kind!=='analytics'){
 const c=el.querySelector('canvas'),g=c.getContext('2d'),colors=['#'+t[1],'#'+t[2],'#ffffff','#'+bright,'#ffe2c1'],begin=performance.now();
 const rand=n=>{let v=Math.sin(n*127.1+37.7)*43758.5453;return v-Math.floor(v)};
 function frame(now){if(ended)return;const w=c.clientWidth,h=c.clientHeight,d=Math.min(global.devicePixelRatio||1,1.5);if(w&&h&&g){if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);g.globalCompositeOperation='lighter';for(let i=0;i<68;i++){let p=((now-begin)/1000*.74+rand(i+12))%1,x0=w*(.12+.76*rand(i+5)),dx=(rand(i+31)-.5)*w*1.2,x=x0+dx*p,y=h*(1.15-p*1.37),len=h*(.14+.4*rand(i+17)),co=colors[Math.floor(rand(i+8)*colors.length)];let grad=g.createLinearGradient(x,y,x-dx*.27,y+len);grad.addColorStop(0,co);grad.addColorStop(.24,co+'aa');grad.addColorStop(1,co+'00');g.globalAlpha=Math.sin(Math.PI*p)*(.2+.7*rand(i+11));g.strokeStyle=grad;g.lineWidth=.4+rand(i+23)*1.45;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x-dx*.11,y+len*.42,x-dx*.27,y+len);g.stroke()}g.globalAlpha=1}raf=requestAnimationFrame(frame)}raf=requestAnimationFrame(frame)
 }
 timer=setTimeout(remove,duration);return remove;
}
global.ManCaveTouchdownFX={teams:TEAMS,collegeIdentity,schoolChants,extract:extractScoring,detector,mount};
})(typeof window==='undefined'?globalThis:window);

