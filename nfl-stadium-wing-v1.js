/* Presentation adapter: never fetches scores, chooses players, or replaces rows. */
(function(){
 'use strict';
 const q=new URLSearchParams(location.search);
 if(q.get('sport')!=='nfl'||q.get('wingArt')!=='stadium-v1')return;
 const app=document.getElementById('app');if(!app)return;
 // Load neon only inside this already-opted-in sport-specific presentation adapter.
 const neonEnabled=q.get('neonWing')!=='0';
 if(neonEnabled){
  const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href='./wing-neon-theme.css?v=1';document.head.append(sheet);
  const script=document.createElement('script');script.src='./wing-neon-theme.js?v=1';script.onload=()=>update();document.head.append(script);
 }

 const codeAliases={WSH:'WAS',JAC:'JAX',LA:'LAR',OAK:'LV',SD:'LAC',STL:'LAR'};
 const names={'arizonacardinals':'ARI','atlantafalcons':'ATL','baltimoreravens':'BAL','buffalobills':'BUF','carolinapanthers':'CAR','chicagobears':'CHI','cincinnatibengals':'CIN','clevelandbrowns':'CLE','dallascowboys':'DAL','denverbroncos':'DEN','detroitlions':'DET','greenbaypackers':'GB','houstontexans':'HOU','indianapoliscolts':'IND','jacksonvillejaguars':'JAX','kansascitychiefs':'KC','lasvegasraiders':'LV','losangeleschargers':'LAC','losangelesrams':'LAR','miamidolphins':'MIA','minnesotavikings':'MIN','newenglandpatriots':'NE','neworleanssaints':'NO','newyorkgiants':'NYG','newyorkjets':'NYJ','philadelphiaeagles':'PHI','pittsburghsteelers':'PIT','sanfrancisco49ers':'SF','seattleseahawks':'SEA','tampabaybuccaneers':'TB','tennesseetitans':'TEN','washingtoncommanders':'WAS'};
 const norm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const available=new Set(Object.values(names));
 const bg=document.createElement('img');bg.className='nfl-stadium-backdrop';bg.alt='';bg.setAttribute('aria-hidden','true');document.body.prepend(bg);
 const role=document.createElement('div');role.className='stadium-role';role.setAttribute('aria-live','polite');
 const strip=document.createElement('div');strip.className='stadium-indicator-strip';
 const timeoutLabel=document.createElement('span');timeoutLabel.textContent='TIMEOUTS';strip.append(timeoutLabel);
 const review=document.createElement('div');review.className='stadium-review-label';document.body.append(review);
 const header=app.querySelector('.header'),band=app.querySelector('.band');header?.after(strip);band?.after(role);
 let selected='',loaded='',failed='',disposed=false;
 function active(on){document.documentElement.classList.toggle('nfl-stadium-wing',on)}
 function update(){
  if(disposed)return;
  const raw=String(app.querySelector('.team-abbr')?.textContent||'').trim().toUpperCase();
  const key=codeAliases[raw]||raw;
  const club=available.has(key)?key:names[norm(q.get('team'))]||'';
  const state=window.__LR_NFL_SYNC__||{};
  const preview=q.get('stadiumPreview')==='1';
  const isLive=state.state==='in';
  if(club&&club!==selected){selected=club;loaded='';failed='';active(false);bg.onload=()=>{if(bg.dataset.club!==club)return;loaded=club;update()};bg.onerror=()=>{if(bg.dataset.club!==club)return;failed=club;active(false)};bg.dataset.club=club;bg.src='./assets/nfl-wing-stadiums/'+club.toLowerCase()+'.jpg'}
  // Never substitute this live design for separately approved pre/postgame layouts.
  const enabled=!!club&&loaded===club&&failed!==club&&(isLive||preview);
  active(enabled);
  if(neonEnabled&&club)globalThis.ManCaveWingNeon?.apply(document.documentElement,'nfl',{abbr:club});
  role.textContent=state.mode==='offense'?'OFFENSE':state.mode==='defense'?'DEFENSE':'POSSESSION PENDING';
  review.textContent=preview?'DESIGN REVIEW • '+(state.state==='post'?'FINAL GAME DATA':state.state==='pre'?'PREGAME DATA':'GAME DATA'):'';
  const indicators=app.querySelector('.nfl-indicators');
  if(indicators){
   const destination=enabled?strip:app.querySelector('.logo-group');
   if(destination&&indicators.parentElement!==destination)destination.append(indicators);
   const dots=indicators.querySelectorAll('.nfl-dots');
   const hasT=!dots[0]?.hidden,hasC=!dots[1]?.hidden;
   timeoutLabel.textContent=hasT&&hasC?'TIMEOUTS / CHALLENGES':hasT?'TIMEOUTS':'CHALLENGES';
   strip.hidden=!enabled||indicators.hidden;
  }else strip.hidden=true;
  const accent=getComputedStyle(app).getPropertyValue('--accent').trim();
  if(/^#[\da-f]{6}$/i.test(accent))app.style.setProperty('--stadium-band',accent+'80');
  app.querySelectorAll('.stats').forEach(s=>{const compact=[...s.querySelectorAll('b')].some(b=>b.textContent.length>=5);s.classList.toggle('compact-stats',compact)});
 }
 const timer=setInterval(update,500);update();
 addEventListener('pagehide',()=>{disposed=true;clearInterval(timer);bg.onload=bg.onerror=null;active(false)},{once:true});
 window.ManCaveStadiumWing={refresh:update,status:()=>({selected,loaded,failed})};
})();
