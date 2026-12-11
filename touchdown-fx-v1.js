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
 let last=null,baselineScores=null,seen=new Set(),pending=new Map(),credits=new Map();
 return {ingest(d,now=Date.now()){
  const c=d?.header?.competitions?.[0],state=c?.status?.type?.state||'';
  const valid=Array.isArray(d?.scoringPlays)||(league==='cfb'&&(Array.isArray(d?.drives?.previous)||Array.isArray(d?.plays)||state==='pre'));
  const scores=new Map(arr(c?.competitors).map(x=>[id(x.team?.id),x.score==null||x.score===''?NaN:Number(x.score?.value??x.score)]));
  if(!valid||!state||scores.size!==2||[...scores].some(([tid,n])=>!tid||!Number.isFinite(n)))return [];
  const events=extractScoring(d,league),snapshot={state,scores};
  if(!last||state==='pre'){last=snapshot;baselineScores=new Map(scores);pending.clear();credits.clear();events.forEach(e=>seen.add(e.id));return []}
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
  for(const [key,item] of pending)if(!current.has(key)||now-item.at>(league==='nfl'&&item.e.kind==='fieldgoal'?180000:45000))pending.delete(key);
  for(const e of events){
   if(!seen.has(e.id)){seen.add(e.id);pending.set(e.id,{e,at:now})}
   else if(pending.has(e.id))pending.get(e.id).e=e;
  }
  const out=[];
  for(const [key,item] of pending){
   const credit=credits.get(item.e.tid);
   const required=item.e.points||6;
   // A confirmed NFL field goal can arrive long after the team total changed.
   // Verify the official cumulative scoring row's exact three-point increment,
   // never a historical goal already included in our opening baseline.
   let officialTarget=null;
   if(league==='nfl'&&item.e.kind==='fieldgoal'){
    const side=arr(c.competitors).find(x=>id(x.team?.id)===item.e.tid)?.homeAway;
    const field=side==='home'?'homeScore':side==='away'?'awayScore':null;
    const rows=arr(d.scoringPlays),index=rows.findIndex(x=>id(x.id)===key);
    const row=rows[index],raw=field&&row?row[field]:null,prior=index>0&&field?rows[index-1][field]:0;
    const target=raw==null||raw===''?NaN:Number(raw),previous=prior==null||prior===''?NaN:Number(prior);
    if(field&&index>=0&&Number.isFinite(target)&&Number.isFinite(previous)&&target-previous===3&&target>baselineScores.get(item.e.tid)&&scores.get(item.e.tid)>=target)officialTarget=target;
   }
   if(credit?.points>=required||officialTarget!==null){if(credit)credit.points=Math.max(0,credit.points-required);pending.delete(key);out.push({...item.e,confirmedScore:officialTarget??scores.get(item.e.tid)})}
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
function mount(host,kind,event,duration=8000,options={}){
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
 const c=el.querySelector('canvas'),g=c.getContext('2d'),colors=['#'+t[1],'#'+t[2],'#ffffff','#'+bright,'#ffe2c1'],begin=performance.now()-Math.max(0,Number(options.elapsedMs)||0);
 const rand=n=>{let v=Math.sin(n*127.1+37.7)*43758.5453;return v-Math.floor(v)};
 function frame(now){if(ended)return;const w=c.clientWidth,h=c.clientHeight,d=Math.min(global.devicePixelRatio||1,1.5);if(w&&h&&g){if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);g.globalCompositeOperation='lighter';for(let i=0;i<68;i++){let p=((now-begin)/1000*.74+rand(i+12))%1,x0=w*(.12+.76*rand(i+5)),dx=(rand(i+31)-.5)*w*1.2,x=x0+dx*p,y=h*(1.15-p*1.37),len=h*(.14+.4*rand(i+17)),co=colors[Math.floor(rand(i+8)*colors.length)];let grad=g.createLinearGradient(x,y,x-dx*.27,y+len);grad.addColorStop(0,co);grad.addColorStop(.24,co+'aa');grad.addColorStop(1,co+'00');g.globalAlpha=Math.sin(Math.PI*p)*(.2+.7*rand(i+11));g.strokeStyle=grad;g.lineWidth=.4+rand(i+23)*1.45;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x-dx*.11,y+len*.42,x-dx*.27,y+len);g.stroke()}g.globalAlpha=1}raf=requestAnimationFrame(frame)}raf=requestAnimationFrame(frame)
 }
 timer=setTimeout(remove,duration);return remove;
}
global.ManCaveTouchdownFX={teams:TEAMS,collegeIdentity,schoolChants,extract:extractScoring,detector,mount};
})(typeof window==='undefined'?globalThis:window);


(function(g){
'use strict';
const arr=x=>Array.isArray(x)?x:[],id=x=>String(x??''),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const alias=x=>({JAC:'JAX',WAS:'WSH',OAK:'LV',SD:'LAC',STL:'LAR'}[String(x||'').toUpperCase()]||String(x||'').toUpperCase());
const labels={int:'INTERCEPTION',fum:'FUMBLE RECOVERY',downs:'TURNOVER ON DOWNS'};
function extract(d,league='nfl'){
 const comp=d?.header?.competitions?.[0],teams=new Map(arr(comp?.competitors).map(t=>[id(t.team?.id),{...arr(d?.boxscore?.teams).find(y=>id(y.team?.id)===id(t.team?.id))?.team,...t.team}]));
 if(teams.size!==2||!Array.isArray(d?.drives?.previous))return [];
 const current=d.drives.current,prior=[...d.drives.previous];
 // ESPN may append the official interception play before updating the drive result.
 // A typed interception at the end of the drive is sufficient; exclude reviews/no plays,
 // scoring plays and ambiguous fumbles in the shared extraction below.
 const currentLast=arr(current?.plays).filter(p=>p.id&&!/end of|timeout|two.minute warning/i.test(String(p.type?.text||''))).at(-1);
 const currentResult=[current?.result?.text,current?.result?.displayName,current?.result?.abbreviation,current?.result].filter(x=>typeof x==='string').join(' ');
 const currentType=String(currentLast?.type?.text||currentLast?.type?.abbreviation||'');
 const currentOff=id(current?.team?.id),currentEnd=id(currentLast?.end?.team?.id||currentLast?.end?.possessionTeam?.id||currentLast?.possessionTeam?.id);
 const currentFumble=/fumble recovery\s*\(opponent\)/i.test(currentType)&&teams.has(currentOff)&&teams.has(currentEnd)&&currentEnd!==currentOff;
 if(current?.id&&!prior.some(x=>x.id===current.id)&&(/\binterception\b|\bINT\b/i.test(currentResult)||/^(?:pass )?(?:interception|intercepted pass)(?: return)?$/i.test(currentType)||currentFumble))prior.push(current);
 const drives=[...prior,...(current&&!prior.some(x=>x.id===current.id)?[current]:[])],out=[];
 const scoring=new Set(arr(d.scoringPlays).map(p=>id(p.id)));
 for(let i=0;i<prior.length;i++){
  const drive=prior[i],next=drives.slice(i+1).find(x=>x?.id!==drive.id),off=id(drive.team?.id);
  if(!teams.has(off)||!drive.id)continue;
  const opponent=[...teams.keys()].find(x=>x!==off),nextTeam=id(next?.team?.id);
  const result=[drive.result?.text,drive.result?.displayName,drive.result?.shortDisplayName,drive.result?.abbreviation,drive.result,drive.description].filter(x=>typeof x==='string').join(' ');
  if(/touchdown|missed field goal|punt/i.test(result))continue;
  const plays=arr(drive.plays).filter(p=>p.id&&!/end of (?:quarter|half|game)|timeout|two.minute warning|end period/i.test(String(p.type?.text||'')));
  const p=plays[plays.length-1];if(!p||scoring.has(id(p.id))||p.scoringPlay===true)continue;
  const desc=[p.type?.text,p.text,p.shortText].filter(Boolean).join(' ');
  if(/no play|overturned|nullified|reversed|touchdown|penalty accepted|interception overturned|incomplete.*intercept/i.test(desc))continue;
  const type=String(p.type?.text||p.type?.abbreviation||'');
  const intResult=/\binterception\b|\bINT\b/i.test(result);
  const explicitInt=/interception|intercepted/i.test(type)||/\bintercepted by\b|\bpass intercepted\b/i.test(desc);
  const fumResult=/\bfumble\b/i.test(result)||(/fumble recovery\s*\(opponent\)/i.test(type)&&id(p.end?.team?.id||p.end?.possessionTeam?.id||p.possessionTeam?.id)===opponent),downsResult=/turnover on downs|\bdowns\b/i.test(result);
  const explicitDowns=/turnover on downs/i.test(desc);
  const kind=(intResult&&/intercept/i.test(desc))||explicitInt?'int':fumResult&&/fumble/i.test(desc)?'fum':(downsResult||explicitDowns)&&(Number(p.start?.down??p.down)===4||explicitDowns)?'downs':'';
  if(!kind)continue;
  const end=id(p.end?.team?.id||p.end?.possessionTeam?.id||p.possessionTeam?.id);
  const confirmedNext=teams.has(nextTeam)&&nextTeam!==off;
  // The official interception result plus the play itself establishes the defense even
  // before ESPN creates the following drive. Fumbles still require possession evidence.
  const def=confirmedNext?nextTeam:end===opponent?end:kind==='int'&&(intResult||explicitInt)?opponent:kind==='downs'&&downsResult?opponent:'';
  if(!teams.has(def)||def===off)continue;
  if(kind==='int'&&/fumble/i.test(desc)&&!confirmedNext&&end!==opponent)continue;
  const t=teams.get(def),college=league==='cfb',a=college?String(t.abbreviation||'').toUpperCase():alias(t.abbreviation),ci=college?g.ManCaveTouchdownFX?.collegeIdentity(t):null;
  if(college?!ci:!g.ManCaveTouchdownFX?.teams[a])continue;
  const roster=arr(d.boxscore?.players).filter(x=>id(x.team?.id)===def).flatMap(x=>arr(x.statistics).flatMap(y=>arr(y.athletes).map(z=>z.athlete).filter(Boolean)));
  const parts=arr(p.participants),role=x=>String(x.type?.text||x.type?.name||x.type||x.role||'');
  const member=parts.find(x=>(kind==='int'?/intercept/i:kind==='fum'?/recover/i:/tackl|defend/i).test(role(x))&&roster.some(y=>id(y.id)===id(x.athlete?.id)));
  const norm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const named=kind==='int'?desc.match(/intercepted\s+by\s+(?:#\d+\s+)?([A-Z][A-Za-z.'’-]+(?:\s+[A-Z][a-z.'’-]+){0,2})/i):kind==='fum'?desc.match(/recovered\s+by\s+(?:[A-Z]{2,4}[-\s]+)?(?:#\d+\s+)?([A-Z][A-Za-z.'’-]+(?:\s+[A-Z][a-z.'’-]+){0,2})/i):null;
  const wanted=norm(named?.[1]?.split(/\s+(?:at|to|for|in|return|qb|end|on)\b/i)[0]);
  const matches=wanted?roster.filter(x=>{const words=String(x.displayName||x.fullName||'').split(/\s+/);return [x.displayName,x.fullName,x.shortName,(words[0]||'').charAt(0)+words.slice(1).join(' ')].some(n=>norm(n)===wanted)}):[];
  const unique=[...new Map(matches.map(x=>[id(x.id),x])).values()];
  const athlete=(member&&roster.find(x=>id(x.id)===id(member.athlete?.id)))||(unique.length===1?unique[0]:null);
  const logo=ci?.logo||'https://a.espncdn.com/i/teamlogos/nfl/500/'+a.toLowerCase()+'.png',face=athlete?.id?'https://a.espncdn.com/i/headshots/'+(college?'college-football':'nfl')+'/players/full/'+id(athlete.id)+'.png':'';
  out.push({id:id(p.id),tid:def,abbr:a,team:ci?.name||t.displayName||a,logo,name:athlete?.displayName||athlete?.fullName||'TEAM DEFENSE',jersey:athlete?.jersey||'',face,kind,turnover:true,play:String(p.text||p.shortText||labels[kind]),period:p.period?.number,clock:p.clock?.displayValue,position:p.end?.yardLine??null,...(college?{league:'cfb',schoolId:def,identity:ci}:{})});
 }
 return out;
}
function detector(league='nfl'){
 let seen=null,lastState='';
 return {ingest(d){const state=d?.header?.competitions?.[0]?.status?.type?.state;if(!state||!Array.isArray(d?.drives?.previous))return [];const events=extract(d,league);if(!seen||state==='pre'||lastState==='post'){seen=new Set(events.map(e=>e.id));lastState=state;return []}const fresh=events.filter(e=>!seen.has(e.id));events.forEach(e=>seen.add(e.id));lastState=state;return fresh.slice(-1)}};
}
const nfl={ari:['97233f','ffffff'],atl:['a71930','a5acaf'],bal:['7049b8','d0b240'],buf:['2872cf','c60c30'],car:['0085ca','bfc0bf'],chi:['e64100','ffffff'],cin:['fb4f14','ffffff'],cle:['ff3c00','ffffff'],dal:['869397','2874c6'],den:['fb4f14','4287ff'],det:['0076b6','b0b7bc'],gb:['ffb612','54a77b'],hou:['a71930','77a5c5'],ind:['2874c6','ffffff'],jax:['00a5b5','d7a22a'],kc:['e31837','ffb81c'],lv:['a5acaf','ffffff'],lac:['0080c6','ffc20e'],lar:['0074ff','ffd100'],mia:['008e97','fc4c02'],min:['9564df','ffc62f'],ne:['c60c30','a5acaf'],no:['d3bc8d','ffffff'],nyg:['2874c6','e31837'],nyj:['35a877','ffffff'],phi:['169c9a','a5acaf'],pit:['ffb612','ffffff'],sea:['69be28','86a6c7'],sf:['aa0000','b3995d'],tb:['d50a0a','ff7900'],ten:['4b92db','c8102e'],wsh:['ffb612','b7324b']};

const headlines={"int":"<div class=\"downs-hype\"><svg viewBox=\"0 0 400 100\" role=\"img\" aria-label=\"PICKED OFF!\"><defs><linearGradient id=\"intHypeMetal\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#ffffff\"/><stop offset=\".48\" stop-color=\"#f8f8f8\"/><stop offset=\".52\" stop-color=\"#c6cbd2\"/><stop offset=\"1\" stop-color=\"#ffffff\"/></linearGradient></defs><text x=\"200\" y=\"71\" text-anchor=\"middle\" textLength=\"360\" lengthAdjust=\"spacingAndGlyphs\" font-family=\"Impact, Arial Black, Arial, sans-serif\" font-weight=\"900\" font-size=\"69\" fill=\"none\" stroke=\"#130804\" stroke-width=\"8\" stroke-linejoin=\"round\">PICKED OFF!</text><text x=\"200\" y=\"71\" text-anchor=\"middle\" textLength=\"360\" lengthAdjust=\"spacingAndGlyphs\" font-family=\"Impact, Arial Black, Arial, sans-serif\" font-weight=\"900\" font-size=\"69\" fill=\"url(#intHypeMetal)\" stroke=\"#fb4f14\" stroke-width=\"1.2\" paint-order=\"stroke fill\">PICKED OFF!</text></svg></div>","fum":"<div class=\"downs-hype\"><svg viewBox=\"0 0 400 100\" role=\"img\" aria-label=\"BALL OUT!\"><defs><linearGradient id=\"fumHypeMetal\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#ffffff\"/><stop offset=\".48\" stop-color=\"#f8f8f8\"/><stop offset=\".52\" stop-color=\"#c6cbd2\"/><stop offset=\"1\" stop-color=\"#ffffff\"/></linearGradient></defs><text x=\"200\" y=\"71\" text-anchor=\"middle\" textLength=\"360\" lengthAdjust=\"spacingAndGlyphs\" font-family=\"Impact, Arial Black, Arial, sans-serif\" font-weight=\"900\" font-size=\"69\" fill=\"none\" stroke=\"#130804\" stroke-width=\"8\" stroke-linejoin=\"round\">BALL OUT!</text><text x=\"200\" y=\"71\" text-anchor=\"middle\" textLength=\"360\" lengthAdjust=\"spacingAndGlyphs\" font-family=\"Impact, Arial Black, Arial, sans-serif\" font-weight=\"900\" font-size=\"69\" fill=\"url(#fumHypeMetal)\" stroke=\"#fb4f14\" stroke-width=\"1.2\" paint-order=\"stroke fill\">BALL OUT!</text></svg></div>","downs":"<div class=\"downs-hype\"><svg viewBox=\"0 0 400 100\" role=\"img\" aria-label=\"SHUT DOWN\"><defs><linearGradient id=\"hypeMetal\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#ffffff\"/><stop offset=\".48\" stop-color=\"#f8f8f8\"/><stop offset=\".52\" stop-color=\"#c6cbd2\"/><stop offset=\"1\" stop-color=\"#ffffff\"/></linearGradient></defs><text x=\"200\" y=\"71\" text-anchor=\"middle\" textLength=\"360\" lengthAdjust=\"spacingAndGlyphs\" font-family=\"Impact, Arial Black, Arial, sans-serif\" font-weight=\"900\" font-size=\"69\" fill=\"none\" stroke=\"#130804\" stroke-width=\"8\" stroke-linejoin=\"round\">SHUT DOWN</text><text x=\"200\" y=\"71\" text-anchor=\"middle\" textLength=\"360\" lengthAdjust=\"spacingAndGlyphs\" font-family=\"Impact, Arial Black, Arial, sans-serif\" font-weight=\"900\" font-size=\"69\" fill=\"url(#hypeMetal)\" stroke=\"#fb4f14\" stroke-width=\"1.2\" paint-order=\"stroke fill\">SHUT DOWN</text></svg></div>"};
function mount(host,kind,event,duration=8000,options={}){
 const doc=host.ownerDocument,team=event.abbr.toLowerCase(),preset=nfl[team],ci=event.identity,orange='#'+(ci?.primary||preset?.[0]||'B0B7BC'),blue='#'+(ci?.secondary||preset?.[1]||'FFFFFF'),defaultDenver=team==='den'&&event.league!=='cfb';
 const rgb=x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)),rgba=(x,a)=>'rgba('+rgb(x).join(',')+','+a+')',mix=(x,y,a)=>'#'+rgb(x).map((v,i)=>Math.round(v*(1-a)+rgb(y)[i]*a).toString(16).padStart(2,'0')).join('');
 const tint=(fallback,a)=>defaultDenver?fallback:rgba(orange,a),cool=(fallback,a)=>defaultDenver?fallback:rgba(blue,a),light=(fallback,a)=>defaultDenver?fallback:mix(orange,'#ffffff',a);
 if(!labels[event.kind])return ()=>{};
 const root=doc.createElement('div');root.className='tdfx tdfx-turnover tdfx-turnover-'+event.kind;root.style.cssText='position:fixed;inset:0;z-index:99999;overflow:hidden;background:#020305;isolation:isolate;pointer-events:none;color:white;font-family:Arial,sans-serif;--team-accent:'+orange;
 const style=doc.createElement('style');style.textContent='.tdfx-turnover canvas{position:absolute;inset:0;width:100%;height:100%}.tdfx-turnover .tdfx-defense-emblem{position:absolute;left:50%;top:50%;width:62%;height:36%;transform:translate(-50%,-50%);z-index:1;display:block;filter:drop-shadow(0 5px 9px #000) drop-shadow(0 0 16px var(--team-accent));pointer-events:none}.tdfx-turnover .tdfx-defense-emblem img{display:block;position:absolute;inset:0;width:100%;height:100%;max-width:none;max-height:none;object-fit:contain;transform:none;background:none}.tdfx-turnover-int .tdfx-defense-emblem{top:calc(32% + 43vw);width:54%;height:32%}.tdfx-turnover-fum .tdfx-defense-emblem{top:84%;width:44%;height:20%}.tdfx-turnover .tdfx-defense-footer{position:absolute;bottom:3%;left:3%;right:3%;text-align:center;font-size:4.4vw;font-weight:900;letter-spacing:.12em;color:#fff;text-shadow:0 2px 8px #000,0 0 9px var(--team-accent);z-index:2}.tdfx-turnover .downs-hype{position:absolute;top:12%;left:3%;width:94%;z-index:2;filter:drop-shadow(0 0 5px var(--team-accent)) drop-shadow(0 3px 5px #000)}.tdfx-turnover .downs-hype svg{display:block;width:100%;height:auto}.tdfx-turnover .detail{position:absolute;left:47%;right:4%;top:12%;bottom:10%;display:flex;flex-direction:column;justify-content:center;gap:2vh;font-weight:900;text-shadow:0 2px 6px black}.tdfx-turnover .detail img{width:8vw;height:7vh;object-fit:contain;vertical-align:middle}.tdfx-turnover .detail h2{margin:0;color:var(--team-accent);font-size:5.5vw;line-height:1.05}.tdfx-turnover .detail h3{margin:0;font-size:5vw;line-height:1.05}.tdfx-turnover .detail p{font-size:2.7vw;line-height:1.2;margin:0}.tdfx-turnover .detail small{font-size:1.7vw;color:#ccc}.tdfx-turnover .portrait{position:absolute;left:1%;bottom:0;width:45%;height:90%;object-fit:contain;object-position:center bottom;filter:drop-shadow(0 0 18px var(--team-accent))}';
 root.appendChild(style);const body=doc.createElement('div');body.style.cssText='position:absolute;inset:0';
 body.innerHTML=kind==='analytics'?'<canvas></canvas><img class="portrait" src="'+esc(event.face||event.logo)+'" alt=""><div class="detail"><p><img src="'+esc(event.logo)+'" alt=""> '+esc(event.team.toUpperCase())+'</p><h2>'+labels[event.kind]+'</h2><h3>'+esc(event.name.toUpperCase())+'</h3><p>'+esc(event.play)+'</p><small>'+esc([event.period?'Q'+event.period:'',event.clock,'POSSESSION CHANGED'].filter(Boolean).join(' · '))+'</small></div>':'<canvas></canvas>'+headlines[event.kind].replaceAll('stroke="#fb4f14"','stroke="'+orange+'"')+'<div class="tdfx-defense-emblem"><img src="'+esc(event.logo)+'" alt=""></div>'+(event.kind==='int'?'':'<div class="tdfx-defense-footer">'+(event.kind==='fum'?'FUMBLE RECOVERY':'TURNOVER ON DOWNS')+'</div>');
 root.appendChild(body);host.appendChild(root);for(const im of root.querySelectorAll('img'))im.onerror=()=>{im.onerror=null;im.src=event.logo};
 const rand=n=>{const a=Math.sin(n*127.1+311.7)*43758.5453;return a-Math.floor(a)};
function line(g,points,color,width,glow){g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.strokeStyle=color;g.lineWidth=width;g.shadowBlur=glow;g.shadowColor=color;g.stroke();g.shadowBlur=0}
function background(g,w,h,c){g.fillStyle='#030508';g.fillRect(0,0,w,h);let d=g.createRadialGradient(w*.5,h*.5,0,w*.5,h*.5,h*.64);d.addColorStop(0,c);d.addColorStop(1,'#020305');g.fillStyle=d;g.fillRect(0,0,w,h)}
function electric(g,w,h,t){background(g,w,h,'#111e38');g.globalCompositeOperation='lighter';
for(let i=0;i<12;i++){let phase=t*.8+i*.32,seed=i*73+Math.floor(phase)*997,a=i/12*Math.PI*2;let cx=w*.5,cy=h*.5;let r0=w*.30,r1=h*.56;let pts=[];for(let j=0;j<12;j++){let p=j/11,r=r0+(r1-r0)*p,angle=a+Math.sin(j*2.4+seed)*.13;pts.push([cx+Math.cos(angle)*r,cy+Math.sin(angle)*r])}g.globalAlpha=.25+.6*Math.pow(Math.sin(phase*Math.PI),2);let c=i%3?orange:blue;line(g,pts,c,Math.max(1,w*.009),w*.045);line(g,pts,'#fff5dd',Math.max(.5,w*.0025),0);for(let j=3;j<9;j+=3){let [x,y]=pts[j],b=a+(rand(seed+j)-.5)*2.1,branch=[[x,y]];for(let k=1;k<=4;k++){let d=w*.045*k;branch.push([x+Math.cos(b+k*.12)*d,y+Math.sin(b+k*.12)*d])}line(g,branch,c,w*.003,w*.014)}}g.globalAlpha=1;g.globalCompositeOperation='source-over'}
function dirt(g,w,h,t){background(g,w,h,'#302011');for(let i=0;i<18;i++){let p=(t*.16+rand(i+400))%1,x=w*(.5+(rand(i+13)-.5)*p*2),y=h*(.78-p*.57),r=w*(.07+p*.28),grad=g.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,'rgba(137,88,48,'+(.16*Math.sin(Math.PI*p))+')');grad.addColorStop(1,'rgba(80,48,20,0)');g.fillStyle=grad;g.fillRect(x-r,y-r,r*2,r*2)}
for(let i=0;i<150;i++){let p=(t*.46+rand(i+21))%1,dx=(rand(i+501)-.5)*w*2.2,x=w*.5+dx*p,y=h*(.66-(.65+rand(i+7)*.48)*p+.72*p*p),s=w*(.003+rand(i+8)*.018)*(1-p*.65);g.globalAlpha=Math.sin(Math.PI*p)*.9;g.save();g.translate(x,y);g.rotate(i+t*(rand(i)-.5)*3);g.fillStyle=['#946139','#d3a46d','#485a2b','#8ba34d',orange,'#4d3524'][i%6];g.fillRect(-s,-s*.6,s*2,s*1.1);g.restore()}g.globalAlpha=1}
function concrete(g,w,h,t){g.fillStyle='#171313';g.fillRect(0,0,w,h);
const bw=w*.255,bh=w*.116,m=Math.max(1,w*.012);
for(let row=-1;row<Math.ceil(h/bh)+1;row++){for(let col=-1;col<6;col++){const i=(row+2)*19+col+2,x=col*bw-(row%2?bw*.5:0)+m*.5,y=row*bh+m*.5,b=rand(i*11+91),r=Math.round(69+b*51),gr=Math.round(27+b*26),bl=Math.round(19+b*19);
const grad=g.createLinearGradient(x,y,x,y+bh-m);grad.addColorStop(0,'rgb('+(r+15)+','+(gr+12)+','+(bl+8)+')');grad.addColorStop(.18,'rgb('+r+','+gr+','+bl+')');grad.addColorStop(1,'rgb('+Math.round(r*.59)+','+Math.round(gr*.56)+','+Math.round(bl*.56)+')');g.fillStyle=grad;g.fillRect(x,y,bw-m,bh-m);
g.fillStyle='rgba(235,178,142,.12)';g.fillRect(x,y,bw-m,Math.max(1,w*.003));g.fillStyle='rgba(0,0,0,.48)';g.fillRect(x,y+bh-m-w*.004,bw-m,w*.004);g.fillRect(x+bw-m-w*.004,y,w*.004,bh-m);
for(let j=0;j<16;j++){const n=i*173+j;g.fillStyle=j%2?'rgba(0,0,0,.18)':'rgba(235,180,128,.10)';g.fillRect(x+rand(n+21)*(bw-m-w*.014),y+rand(n+42)*(bh-m-w*.008),w*(.003+rand(n+13)*.011),w*.0025)}
}}
const shade=g.createRadialGradient(w*.5,h*.49,w*.16,w*.5,h*.5,h*.63);shade.addColorStop(0,tint('rgba(255,77,14,.05)',.05));shade.addColorStop(.5,'rgba(0,0,0,.16)');shade.addColorStop(1,'rgba(0,0,0,.66)');g.fillStyle=shade;g.fillRect(0,0,w,h);
for(let i=0;i<11;i++){let a=i/11*Math.PI*2,pts=[[w*.5,h*.5]];for(let j=1;j<=8;j++){let r=j*h*.075,b=a+(rand(i*90+j)-.5)*.19;pts.push([w*.5+Math.cos(b)*r,h*.5+Math.sin(b)*r])}line(g,pts,'#000000',w*.017,0);g.globalAlpha=.4+.18*Math.sin(t*1.5+i);line(g,pts,orange,w*.004,w*.023);g.globalAlpha=1}
for(let i=0;i<12;i++){let p=(t*.10+rand(i+600))%1,x=w*(rand(i+80)+(p-.5)*.3),y=h*(1.05-p*.9),r=w*(.1+p*.34),d=g.createRadialGradient(x,y,0,x,y,r);d.addColorStop(0,'rgba(150,155,165,'+(.15*Math.sin(Math.PI*p))+')');d.addColorStop(1,'rgba(100,100,100,0)');g.fillStyle=d;g.fillRect(x-r,y-r,2*r,2*r)}
for(let i=0;i<55;i++){let p=(t*.32+rand(i+7))%1,x=w*(rand(i+80)+(rand(i+9)-.5)*p*.45),y=h*(.95-p*.97);g.globalAlpha=Math.sin(Math.PI*p)*.8;line(g,[[x,y],[x-w*.012,y+h*.028]],i%3?orange:light('#ffddaa',.75),w*.004,w*.015)}g.globalAlpha=1}
function targetLock(g,w,h,t){
 background(g,w,h,(defaultDenver?'#142330':mix('#030508',blue,.18)));const cx=w*.5,cy=h*.32+w*.43,R=w*.46,period=t%8,acquire=Math.min(1,period/1.2),ease=1-Math.pow(1-acquire,3),accent=orange;
 g.save();g.strokeStyle=cool('rgba(90,133,161,.14)',.14);g.lineWidth=1;const grid=w*.085;for(let x=cx%grid;x<w;x+=grid){g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke()}for(let y=cy%grid;y<h;y+=grid){g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke()}
 const beam=(t*.2)%1;const sweep=g.createLinearGradient(0,beam*h-h*.19,0,beam*h+h*.05);sweep.addColorStop(0,'transparent');sweep.addColorStop(.8,tint('rgba(251,79,20,.08)',.08));sweep.addColorStop(1,'transparent');g.fillStyle=sweep;g.fillRect(0,beam*h-h*.19,w,h*.24);
 function arc(r,a,b,c,l,glow=0){g.beginPath();g.arc(cx,cy,r,a,b);g.strokeStyle=c;g.lineWidth=l;g.shadowColor=c;g.shadowBlur=glow;g.stroke();g.shadowBlur=0}
 const pulse=.65+.35*Math.sin(t*3.2);arc(R*.98,0,Math.PI*2,tint('rgba(255,115,50,.42)',.42),w*.005,w*.014);arc(R*.73,0,Math.PI*2,tint('rgba(255,115,50,.38)',.38),w*.003);arc(R*1.06,0,Math.PI*2,cool('rgba(170,196,218,.22)',.22),w*.002);
 for(let i=0;i<72;i++){let a=i*Math.PI/36+t*.15,r1=R*(i%6===0?.89:.94),r2=R*1.015;line(g,[[cx+Math.cos(a)*r1,cy+Math.sin(a)*r1],[cx+Math.cos(a)*r2,cy+Math.sin(a)*r2]],i%6===0?light('#ffe6d4',.8):tint('rgba(251,110,50,.56)',.56),w*(i%6===0?.006:.0025),i%6===0?w*.009:0)}
 for(let i=0;i<4;i++){let a=t*.43+i*Math.PI/2;arc(R*.91,a,a+.42,accent,w*.012,w*.025);arc(R*.80,-t*.28+i*Math.PI/2,-t*.28+i*Math.PI/2+.32,(defaultDenver?'#8daec6':mix(blue,'#ffffff',.35)),w*.004)}
 g.globalAlpha=.75;let a=-t*.55;const fan=g.createRadialGradient(cx,cy,0,cx,cy,R);fan.addColorStop(0,tint('rgba(251,79,20,0)',0));fan.addColorStop(1,tint('rgba(251,79,20,.2)',.2));g.beginPath();g.moveTo(cx,cy);g.arc(cx,cy,R,a-.42,a);g.closePath();g.fillStyle=fan;g.fill();g.globalAlpha=1;
 let k=w*(.44+.18*(1-ease)),len=w*.10;for(let sx of [-1,1])for(let sy of [-1,1]){let x=cx+sx*k,y=cy+sy*k;line(g,[[x-sx*len,y],[x,y],[x,y-sy*len]],accent,w*.012,w*.028);line(g,[[x-sx*len,y],[x,y],[x,y-sy*len]],light('#fff0e3',.85),w*.003,0)}
 for(let i=0;i<4;i++){let a=i*Math.PI/2;line(g,[[cx+Math.cos(a)*R*1.07,cy+Math.sin(a)*R*1.07],[cx+Math.cos(a)*R*1.42,cy+Math.sin(a)*R*1.42]],tint('rgba(251,110,50,.65)',.65),w*.004,w*.008)}
 g.globalAlpha=.78+.22*pulse;g.textAlign='center';g.fillStyle=light('#ff9a66',.4);g.font='800 '+Math.round(w*.052)+'px Arial';g.textBaseline='alphabetic';g.fillText(acquire<1?'ACQUIRING TARGET':'TARGET INTERCEPTED',cx,h*.975,w*.92);g.globalAlpha=1;
 g.restore();
}
function hammerStrike(g,w,h,t){
 const p=t%8,impact=1.15,age=p-impact,cx=w*.5,ground=h*.68,shake=age>=0?Math.sin(age*55)*Math.exp(-age*9)*w*.012:0;
 background(g,w,h,mix('#10100f',orange,.12));
 g.save();g.translate(shake,shake*.4);
 // Impact: bright but localized expanding pressure rings, no full screen flash.
 if(age>=0){for(let i=0;i<3;i++){const a=age-i*.12;if(a<0||a>1.7)continue;const rr=w*(.05+a*.72);g.globalAlpha=.76*Math.pow(1-a/1.7,2);g.strokeStyle=orange;g.shadowColor=orange;g.shadowBlur=w*.035;g.lineWidth=w*.008;g.beginPath();g.ellipse(cx,ground,rr,rr*.29,0,0,Math.PI*2);g.stroke();g.shadowBlur=0}g.globalAlpha=1;
 for(let i=0;i<180;i++){const dur=2.0+rand(i+11)*4.6;let a=age/dur;if(a<0||a>1)continue;const vx=(rand(i+199)-.5)*w*2.4,vy=h*(.22+rand(i+802)*.48),x=cx+vx*a,y=ground-vy*Math.sin(Math.PI*a)+h*.08*a;g.globalAlpha=Math.pow(1-a,.6);g.save();g.translate(x,y);g.rotate(i+age*4*(rand(i+17)-.5));const size=w*(.004+rand(i+7)*.022);g.fillStyle=['#616b72','#b5b7b9','#e9d9bf','#343b40',orange][i%5];g.fillRect(-size,-size*.6,size*2,size*1.2);g.restore()}g.globalAlpha=1;
 for(let i=0;i<24;i++){const a=age/6.85;if(a>1)break;const x=cx+(rand(i+81)-.5)*w*a*2,y=ground-a*h*.26,r=w*(.04+a*.22),d=g.createRadialGradient(x,y,0,x,y,r);d.addColorStop(0,'rgba(152,125,93,'+(.16*(1-a))+')');d.addColorStop(1,'transparent');g.fillStyle=d;g.fillRect(x-r,y-r,2*r,2*r)}
 }
 // Brushed steel sledge head and textured handle, shaded as solid beveled surfaces.
 if(p<8){const a=Math.min(1,p/impact),ease=a*a*a,ret=age>0?Math.min(1,age/.7):0,hy=ground-w*.085-(1-ease)*h*.37-ret*h*.045,hx=cx+w*.04+(1-ease)*w*.14+ret*w*.08,ang=-.78*(1-ease)-ret*.52;g.globalAlpha=1;g.save();g.translate(hx,hy);g.rotate(ang);
 const hw=w*.30,hh=w*.20,handleW=w*.064,handleL=h*.32;
 const handle=g.createLinearGradient(-handleW,0,handleW,0);handle.addColorStop(0,'#090b0e');handle.addColorStop(.23,'#252b30');handle.addColorStop(.48,'#51595d');handle.addColorStop(.65,'#252b30');handle.addColorStop(1,'#090b0e');g.fillStyle=handle;g.fillRect(-handleW/2,-handleL,handleW,handleL);
 for(let j=0;j<24;j++){g.fillStyle='rgba(0,0,0,.30)';g.fillRect(-handleW/2,-handleL+j*handleL/36,handleW,handleL*.009)}
 const steel=g.createLinearGradient(0,-hh/2,0,hh/2);steel.addColorStop(0,'#89959a');steel.addColorStop(.12,'#c6cdd0');steel.addColorStop(.32,'#59646b');steel.addColorStop(.67,'#20282d');steel.addColorStop(.86,'#6d7980');steel.addColorStop(1,'#141a1e');g.fillStyle=steel;g.shadowColor='#000';g.shadowBlur=w*.025;g.beginPath();g.moveTo(-hw,-hh*.30);g.lineTo(-hw+w*.025,-hh*.5);g.lineTo(hw-w*.025,-hh*.5);g.lineTo(hw,-hh*.30);g.lineTo(hw,hh*.30);g.lineTo(hw-w*.025,hh*.5);g.lineTo(-hw+w*.025,hh*.5);g.lineTo(-hw,hh*.30);g.closePath();g.fill();g.shadowBlur=0;g.strokeStyle='#8d989b';g.lineWidth=w*.002;g.stroke();
 g.save();g.clip();for(let j=0;j<70;j++){const x=(rand(j+900)-.5)*hw*2,y=(rand(j+1200)-.5)*hh;g.strokeStyle=j%2?'rgba(255,255,255,.13)':'rgba(0,0,0,.22)';g.lineWidth=Math.max(.5,w*.0015);g.beginPath();g.moveTo(x,y);g.lineTo(x+w*(.006+rand(j+1300)*.032),y+w*.002);g.stroke()}g.restore();
 for(let j=0;j<24;j++){g.strokeStyle='rgba(225,235,240,.12)';g.lineWidth=.6;g.beginPath();g.moveTo(-hw+w*.03,-hh*.36+j*hh*.027);g.lineTo(hw-w*.03,-hh*.36+j*hh*.027);g.stroke()}
 g.restore();g.globalAlpha=1}
 if(age>=0){const a=Math.max(0,age),r=w*(.40+.17*Math.min(a,1)),flame=g.createRadialGradient(cx,ground,0,cx,ground,r);flame.addColorStop(0,rgba(orange,.30*Math.exp(-a*.24)));flame.addColorStop(.35,rgba(orange,.18*Math.exp(-a*.17)));flame.addColorStop(1,'transparent');g.globalCompositeOperation='lighter';g.fillStyle=flame;g.fillRect(cx-r,ground-r,2*r,2*r);g.globalCompositeOperation='source-over'}
 // Subtle team-colored embers sustain the celebration after the strike.
 if(age>=0)for(let i=0;i<65;i++){const a=(age*.32+rand(i+72))%1,x=cx+(rand(i+76)-.5)*w*1.9*a,y=ground-h*.75*a;g.globalAlpha=.75*Math.sin(Math.PI*a);line(g,[[x,y],[x-w*.008,y+h*.015]],i%4?orange:mix(orange,'#ffffff',.7),w*.003,w*.015)}g.globalAlpha=1;g.restore();
}

 const modes={int:targetLock,fum:hammerStrike,downs:concrete},canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d'),start=performance.now()-Math.max(0,Number(options.elapsedMs)||0);let raf=0,timer=0,ended=false;
 function frame(now){if(ended)return;const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(g.devicePixelRatio||1,1.5);if(w&&h&&ctx){if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}ctx.setTransform(d,0,0,d,0,0);modes[event.kind](ctx,w,h,(now-start)/1000)}raf=requestAnimationFrame(frame)}
 function remove(){if(ended)return;ended=true;cancelAnimationFrame(raf);clearTimeout(timer);root.remove()}raf=requestAnimationFrame(frame);timer=setTimeout(remove,duration);return remove;
}
g.ManCaveFootballTurnoverFX={extract,detector,mount};
})(typeof window==='undefined'?globalThis:window);


(function(g){
const scoring=g.ManCaveTouchdownFX,turnovers=g.ManCaveFootballTurnoverFX;
if(!scoring||!turnovers)return;
g.ManCaveTouchdownFX={...scoring,detector(league='nfl'){
 const a=scoring.detector(league),b=turnovers.detector(league);
 return {ingest(d,now){const scores=a.ingest(d,now),changes=b.ingest(d,now);return [...changes.filter(e=>!scores.some(s=>s.id===e.id)),...scores];}};
},mount(host,kind,e,duration=8000,options={}){return e.turnover?turnovers.mount(host,kind,e,duration,options):scoring.mount(host,kind,e,duration,options);}};
})(typeof window==='undefined'?globalThis:window);
