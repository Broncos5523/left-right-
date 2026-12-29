/* NBA presentation only. Existing selection, scoring and takeover engines own game behavior. */
(function(){
 'use strict';
 const q=new URLSearchParams(location.search);
 if(q.get('sport')!=='nba'||q.get('wingArt')!=='arena-v1')return;
 const app=document.getElementById('app');if(!app)return;
 // Load neon only inside this already-opted-in sport-specific presentation adapter.
 const neonEnabled=q.get('neonWing')!=='0';
 if(neonEnabled){
  const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href='./wing-neon-theme.css?v=1';document.head.append(sheet);
  const script=document.createElement('script');script.src='./wing-neon-theme.js?v=1';script.onload=()=>refresh();document.head.append(script);
 }

 const aliases={GS:'GSW',SA:'SAS',NY:'NYK',NO:'NOP',BRK:'BKN',PHO:'PHX',UTAH:'UTA',WSH:'WAS'};
 const names={atlantahawks:'ATL',bostonceltics:'BOS',brooklynnets:'BKN',charlottehornets:'CHA',chicagobulls:'CHI',clevelandcavaliers:'CLE',dallasmavericks:'DAL',denvernuggets:'DEN',detroitpistons:'DET',goldenstatewarriors:'GSW',houstonrockets:'HOU',indianapacers:'IND',laclippers:'LAC',losangelesclippers:'LAC',losangeleslakers:'LAL',memphisgrizzlies:'MEM',miamiheat:'MIA',milwaukeebucks:'MIL',minnesotatimberwolves:'MIN',neworleanspelicans:'NOP',newyorkknicks:'NYK',oklahomacitythunder:'OKC',orlandomagic:'ORL',philadelphia76ers:'PHI',phoenixsuns:'PHX',portlandtrailblazers:'POR',sacramentokings:'SAC',sanantoniospurs:'SAS',torontoraptors:'TOR',utahjazz:'UTA',washingtonwizards:'WAS'};
 const norm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const available=new Set(Object.values(names));
 const bg=document.createElement('img');bg.className='nba-arena-backdrop';bg.alt='';bg.setAttribute('aria-hidden','true');document.body.prepend(bg);
 const info=document.createElement('div');info.className='arena-game-state';info.hidden=true;app.querySelector('.header')?.after(info);
 const role=document.createElement('div');role.className='arena-lineup-state';app.querySelector('.band')?.after(role);
 const formation=document.createElement('div');formation.className='arena-formation';
 const rows=[...app.querySelectorAll('.row')];const sectionLabels=[];
 const footer=document.createElement('div');footer.className='arena-formation-footer';
 const mountFormation=()=>{if(formation.isConnected)return;for(let i=0;i<3;i++){const label=document.createElement('div');label.className='arena-formation-label';label.style.gridRow=String(i*2+1);sectionLabels.push(label);formation.append(label)}rows.forEach((row,i)=>{row.dataset.slot=String(i);formation.append(row)});app.querySelector('.note')?.before(formation,footer)};
 const review=document.createElement('div');review.className='arena-review-label';document.body.append(review);
 let latest=null,selected='',loaded='',failed='',disposed=false;
 const count=x=>x!==null&&x!==undefined&&x!==''&&Number.isInteger(Number(x))&&Number(x)>=0?Number(x):null;
 function refresh(){
  if(disposed)return;
  const comp=latest?.header?.competitions?.[0]||{};
  const match=(comp.competitors||[]).find(x=>norm(x.team?.displayName)===norm(q.get('team'))||norm(x.team?.name)===norm(q.get('team')));
  const raw=String(match?.team?.abbreviation||app.querySelector('.team-abbr')?.textContent||'').toUpperCase();
  const club=aliases[raw]||raw;const key=available.has(club)?club:names[norm(q.get('team'))]||'';
  if(key&&selected!==key){selected=key;loaded='';failed='';bg.dataset.club=key;bg.onload=()=>{if(bg.dataset.club!==key)return;loaded=key;refresh()};bg.onerror=()=>{if(bg.dataset.club!==key)return;failed=key;refresh()};bg.src='./assets/nba-wing-arenas/'+key.toLowerCase()+'.jpg'}
  const state=comp.status?.type?.state||latest?.header?.status?.type?.state||'';
  const preview=q.get('arenaPreview')==='1';
  const active=!!key&&(loaded===key&&failed!==key||!!globalThis.ManCaveNBAFormationState)&&(state==='in'||preview);
  bg.style.visibility=loaded===key&&failed!==key?'visible':'hidden';
  document.documentElement.classList.toggle('nba-arena-wing',active);
  if(neonEnabled&&key)globalThis.ManCaveWingNeon?.apply(document.documentElement,'nba',{abbr:key});
  const side=(latest?.boxscore?.players||[]).find(x=>String(x.team?.id)===String(match?.team?.id));
  const people=(side?.statistics||[]).flatMap(x=>(x.athletes||[]).filter(a=>!a.didNotPlay&&!a.athlete?.didNotPlay));
  const five=people.filter(a=>a.active===true||a.athlete?.active===true).length===5;
  const halftime=String(comp.status?.type?.name||'').includes('HALFTIME');
  const plan=globalThis.ManCaveNBAFormationState;
  if(plan){
    mountFormation();
    const show=(a,b)=>{role.replaceChildren();for(const v of [a,b]){const span=document.createElement('span');span.textContent=v;role.append(span)}};
    const label=plan.half?(plan.pending?'FIRST-HALF DATA PENDING':'FIRST-HALF STANDOUTS'):plan.verified?'ON COURT · 5':'GAME PARTICIPANTS';
    show(label,plan.half?'24 MINUTES PLAYED':'LIVE PLAYER STATS');
    const pos=rows.map(r=>r.dataset.arenaPosition||'');
    const section=plan.half?['FIRST HALF PLAYER REPORT','SCORING & ALL-AROUND IMPACT','FIRST HALF STANDOUT']:['G,G'===pos.slice(0,2).join(',')?'BACKCOURT':'PLAYER UNIT','WING / FRONTCOURT',pos[4]==='C'?'CENTER':'FIFTH PLAYER'];
    sectionLabels.forEach((el,i)=>el.textContent=section[i]);
    rows.forEach(r=>r.dataset.longName=r.querySelector('.player')?.firstChild?.textContent?.length>21?'1':'0');
    footer.textContent='';for(const v of plan.half?[plan.pending?'DATA PENDING':'TOP 5 SCORERS','FIRST HALF ONLY']: [plan.verified?'5 ACTIVE PLAYERS':'PARTICIPANTS','NBA',plan.verified?'LINEUP VERIFIED':'LINEUP UNCONFIRMED']){const e=document.createElement('span');e.textContent=v;footer.append(e)}
  }
  if(!plan)role.textContent=state==='post'?'GAME PARTICIPANTS':halftime?'HALFTIME':five?'ON COURT':'GAME PARTICIPANTS';
  review.textContent=preview?'DESIGN REVIEW · '+(state==='post'?'FINAL GAME DATA':state==='pre'?'PREGAME DATA':'GAME DATA'):'';
  // These fields were verified in the ESPN NBA live summary. Never infer quarter fouls from game totals.
  const fouls=count(match?.fouls?.teamFoulsCurrent),timeouts=count(match?.timeoutsRemaining);
  const bonus=String(match?.fouls?.bonusState||'').toUpperCase();
  const parts=[];if(fouls!==null)parts.push('TEAM FOULS '+fouls);if(timeouts!==null&&timeouts<=7)parts.push('TIMEOUTS '+timeouts);if(['SINGLE','DOUBLE','BONUS'].includes(bonus))parts.push('BONUS');
  const text=parts.join('  ·  ');if(plan){const status=comp.status||{};const phase=plan.half?'HALFTIME · FIRST HALF':(status.type?.shortDetail||status.type?.detail||'LIVE GAME');info.replaceChildren();for(const v of [plan.half?'FIRST HALF':text||'LIVE',phase]){const el=document.createElement('span');el.textContent=v;info.append(el)}info.hidden=false;}else{if(info.textContent!==text)info.textContent=text;info.hidden=!text;}
  const accent=getComputedStyle(app).getPropertyValue('--accent').trim();if(/^#[\da-f]{6}$/i.test(accent))app.style.setProperty('--arena-band',accent+'80');
 }
 const onSnapshot=e=>{const d=e.detail||{};if(d.sport!=='nba'||String(d.eventId)!==String(q.get('eventId'))||!d.summary)return;latest=d.summary;refresh()};
 addEventListener('mancave-basketball-snapshot',onSnapshot);refresh();
 addEventListener('pagehide',()=>{disposed=true;removeEventListener('mancave-basketball-snapshot',onSnapshot);bg.onload=bg.onerror=null},{once:true});
 window.ManCaveArenaWing={refresh,status:()=>({selected,loaded,failed,state:latest?.header?.competitions?.[0]?.status?.type?.state||''})};
})();
