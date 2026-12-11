/* NHL wing enhancements; exact ESPN matchup, official NHL play-by-play for situation/streaks. */
(function(g){
'use strict';
const arr=x=>Array.isArray(x)?x:[],id=x=>String(x??''),norm=x=>String(x??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,''),n=x=>x==null||x===''||!Number.isFinite(Number(x))?null:Number(x);
const aliases={LAK:'LA',SJS:'SJ',NJD:'NJ',TBL:'TB',WAS:'WSH',UTAH:'UTA',UT:'UTA'};
const abbr=x=>aliases[String(x||'').toUpperCase()]||String(x||'').toUpperCase();
const slogans={"ANA":"LET'S GO DUCKS","BOS":"BLEED BLACK & GOLD","BUF":"LET'S GO BUFFALO","CGY":"C OF RED","CAR":"BUNCH OF JERKS","CHI":"LET'S GO HAWKS","COL":"GO AVS GO","CBJ":"THE 5TH LINE","DAL":"VICTORY GREEN","DET":"HOCKEYTOWN","EDM":"OIL COUNTRY","FLA":"RAT TRICK","LA":"GO KINGS GO","MIN":"STATE OF HOCKEY","MTL":"GO HABS GO","NSH":"SMASHVILLE","NJ":"LET'S GO DEVILS","NYI":"YES! YES! YES!","NYR":"LET'S GO RANGERS","OTT":"GO SENS GO","PHI":"BROAD STREET BULLIES","PIT":"LET'S GO PENS","SJ":"THE SHARK TANK","SEA":"RELEASE THE KRAKEN","STL":"LET'S GO BLUES","TB":"BE THE THUNDER","TOR":"GO LEAFS GO","UTA":"TUSKS UP","VAN":"GO CANUCKS GO","VGK":"GO KNIGHTS GO","WPG":"TRUE NORTH","WSH":"ROCK THE RED"};
const clock=x=>{const m=String(x||'').match(/^(\d+):(\d{2})$/);return m?+m[1]*60+ +m[2]:null};
const time=(period,c)=>{const v=clock(c);return period>=1&&v!=null?(period-1)*1200+v:null};
const fmt=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
function model(play,box){
 const ids=[id(play.awayTeam?.id),id(play.homeTeam?.id)];
 if(ids.some(x=>!x)||!Array.isArray(play.plays))return null;
 const roster=new Map(arr(play.rosterSpots).map(x=>[id(x.playerId),{id:id(x.playerId),team:id(x.teamId),name:[x.firstName?.default,x.lastName?.default].filter(Boolean).join(' '),jersey:id(x.sweaterNumber),position:x.positionCode,headshot:x.headshot}]));
 const period=n(play.periodDescriptor?.number),remain=n(play.clock?.secondsRemaining),length=play.periodDescriptor?.periodType==='OT'&&play.gameType===2?300:1200;const now=period!=null&&remain!=null&&remain>=0&&remain<=length?(period-1)*1200+length-remain:null;
 const isLive=['LIVE','CRIT'].includes(play.gameState)&&!play.clock?.inIntermission&&play.periodDescriptor?.periodType!=='SO';
 const situation=play.situation||box?.situation||{},code=String(situation.situationCode||'');
 const valid=/^[01][3-6][3-6][01]$/.test(code),skaters=valid?[+code[1],+code[2]]:null,goalies=valid?[+code[0],+code[3]]:null;
 const labels=ids.map((_,i)=>!isLive||!valid?null:goalies[i]===0?'EMPTY NET':skaters[i]>skaters[1-i]&&goalies[1-i]===1?'POWER PLAY':skaters[i]<skaters[1-i]&&goalies[i]===1?'PENALTY KILL':null);
 const points=new Map(),goalie=new Map(),penalties=[],counts=new Map(),seen=new Set();
 const state=k=>{if(!points.has(k))points.set(k,{g:0,p:0,last:null});return points.get(k)};
 const gs=k=>{if(!goalie.has(k))goalie.set(k,{saves:0,streak:0,goals:0,recent:[],goaltimes:[],cold:false});return goalie.get(k)};
 const plays=arr(play.plays).slice().sort((a,b)=>(n(a.sortOrder)??0)-(n(b.sortOrder)??0));
 for(const p of plays){
  const k=id(p.eventId),pd=p.periodDescriptor||{},t=time(n(pd.number),p.timeInPeriod),d=p.details||{},kind=p.typeDescKey;
  if(!k||seen.has(k)||pd.periodType==='SO'||t==null)continue;seen.add(k);
  if(kind==='penalty'){if(d.committedByPlayerId&&n(d.duration)>0&&ids.includes(id(d.eventOwnerTeamId)))penalties.push({id:k,team:id(d.eventOwnerTeamId),player:id(d.committedByPlayerId),t,duration:n(d.duration)*60,reason:String(d.descKey||'penalty').replace(/-/g,' ').toUpperCase()});continue}
  if(kind==='goal'){
   for(const [raw,scorer] of [[d.scoringPlayerId,true],[d.assist1PlayerId,false],[d.assist2PlayerId,false]]){const a=id(raw);if(!roster.has(a))continue;const s=state(a);s.p++;if(scorer)s.g++;s.last=t;}
  }
  if(!['goal','shot-on-goal'].includes(kind))continue;
  const a=id(d.goalieInNetId);if(!a||!roster.has(a))continue;const s=gs(a),goal=kind==='goal';
  s.recent.push(goal);s.recent=s.recent.slice(-5);
  if(goal){s.goals++;s.streak=0;s.goaltimes.push(t);if(s.goaltimes.filter(v=>t-v<=600).length>=3||s.recent.filter(Boolean).length>=3)s.cold=true;}
  else{s.saves++;s.streak++;if(s.streak>=5)s.cold=false;}
 }
 // Reconcile goalie event totals against official box score: never claim a partial streak.
 for(const i of [0,1]){const side=i?'homeTeam':'awayTeam';for(const v of arr(box?.playerByGameStats?.[side]?.goalies)){const s=goalie.get(id(v.playerId));if(s&&(s.saves!==n(v.saves)||s.goals!==n(v.goalsAgainst)))goalie.delete(id(v.playerId));}}
 // Only attribute an active penalty timer when one simple minor matches the provider clock.
 const left=clock(situation.timeRemaining),active=[];
 if(isLive&&valid&&left!=null&&left>0&&now!=null){
  for(const i of [0,1]){if(skaters[i]>=5||goalies[i]!==1)continue;
   const matches=penalties.filter(p=>p.team===ids[i]&&p.duration===120&&now>=p.t&&Math.abs(p.duration-(now-p.t)-left)<=2);
   if(matches.length===1)active.push({...matches[0],remaining:left});
  }
 }
 return {ids,roster,points,goalie,labels,active,now,isLive,skaters,goalies,period:n(play.periodDescriptor?.number),abbreviations:[abbr(play.awayTeam?.abbrev),abbr(play.homeTeam?.abbrev)]};
}
function matchPlayer(a,model,side){
 const jersey=id(a?.jersey),name=norm(a?.displayName||a?.fullName);
 const m=[...model.roster.values()].filter(x=>x.team===model.ids[side]&&norm(x.name)===name&&(!jersey||x.jersey===jersey));
 return m.length===1?m[0]:null;
}
function stateFor(m,r){
 if(!m?.isLive||!r)return null;const p=m.points.get(r.id),s=m.goalie.get(r.id);
 if(r.position==='G'&&s)return {streak:s.streak,brick:s.streak>=20,cold:s.cold};
 return p&&m.now!=null&&(p.g>=2||p.p>=3)&&m.now-p.last<600?{hot:true}:null;
}
g.ManCaveNHLWingModel={model,matchPlayer,stateFor,slogans};
if(typeof document==='undefined'||new URLSearchParams(location.search).get('sport')!=='nhl')return;
const style=document.createElement('style');style.textContent=
'.nhl-toi{display:block;margin-top:4px;color:#bfc9d7;font-size:clamp(10px,1.8vh,19px);font-weight:900;white-space:normal}.nhl-toi.cyan{color:#00e5ff}.nhl-hot,.nhl-brick,.nhl-cold{position:relative;isolation:isolate;border-radius:5px}.nhl-hot{outline:2px solid #ff8b25;box-shadow:inset 0 0 13px #ff4500,0 0 9px #ff8c00;animation:nhlFire 1.2s alternate infinite}.nhl-brick{outline:2px solid #9a5c43;background:repeating-linear-gradient(0deg,transparent 0 13px,#b76b4d88 13px 15px),repeating-linear-gradient(90deg,#773c2822 0 25px,#c18e7288 25px 27px);box-shadow:inset 0 0 12px #a7522a}.nhl-cold{outline:2px solid #89dcff;box-shadow:inset 0 0 15px #a9e7ff,0 0 8px #53bfff;background:linear-gradient(115deg,#80dfff22,transparent,#b9eeff22)}.nhl-situation-pp{color:#ffd64b!important;box-shadow:inset 0 0 18px #d7922866;animation:nhlElectric .9s alternate infinite}.nhl-situation-pk{color:#ff5050!important;box-shadow:inset 0 0 12px #e32b2b66}.nhl-situation-empty{color:#ff704e!important}.nhl-penalty-extra{display:block;font-size:clamp(9px,1.3vh,15px);line-height:1.15;letter-spacing:.02em;color:#ffe88d}.nhl-prison{position:relative;background:repeating-linear-gradient(90deg,transparent 0 16%,#b7b7b7aa 16% 19%,#111 19% 21%)!important;outline:2px solid #d3d3d3;border-radius:4px}.nhl-streak-label{display:block;font-size:clamp(9px,1.2vh,14px);line-height:1.1;margin-top:3px;color:#ffab45}.nhl-brick .nhl-streak-label{color:#00e5ff}.nhl-cold .nhl-streak-label{color:#9bdeff}@keyframes nhlFire{to{box-shadow:inset 0 0 23px #ff7900,0 0 15px #ffbd29}}@keyframes nhlElectric{to{box-shadow:inset 0 0 22px #ffd64b99,0 0 9px #ffe472}}';
document.head.appendChild(style);
let latest=null,pending=false,lastFetch=0,bundle=null;
async function refreshOfficial(event){
 if(pending||Date.now()-lastFetch<7500)return;pending=true;lastFetch=Date.now();
 try{const response=await fetch('https://man-cave-nhl-preview-relay.onrender.com/espn/'+encodeURIComponent(event),{cache:'no-store',signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(75000):undefined});if(!response.ok)throw Error('relay '+response.status);const d=await response.json();if(!d.play||!d.box)throw Error('missing official data');const m=model(d.play,d.box);if(m){bundle=m;}}
 catch(e){console.debug('NHL wing official data unavailable',e)}finally{pending=false;}
}
function apply(summary,match,rows,chosen,roster,renderRow){
 const status=summary.header?.competitions?.[0]?.status||{},live=status.type?.state==='in',event=String(summary.header?.id||new URLSearchParams(location.search).get('eventId')||''),a=abbr(match.team?.abbreviation),band=document.querySelector('#app .band');
 if(!band)return;
 if(live&&/^\d{5,15}$/.test(event))refreshOfficial(event);
 const comp=summary.header?.competitions?.[0],esTeams=arr(comp?.competitors).map(x=>abbr(x.team?.abbreviation)).sort().join('|'),ofTeams=bundle?.abbreviations.slice().sort().join('|'),side=bundle?.abbreviations.indexOf(a)??-1;
 // Never show a future official snapshot against a delayed ESPN board.
 const sc=clock(status.displayClock??status.clock?.displayValue),per=n(status.period),esNow=per&&sc!=null?(per-1)*1200+1200-sc:null;
 const fresh=live&&side>=0&&esTeams===ofTeams&&bundle.isLive&&esNow!=null&&bundle.now!=null&&bundle.now<=esNow&&esNow-bundle.now<=30;
 const m=fresh?bundle:null,label=m?.labels[side],approved=slogans[a]||'ON ICE';
 const display=chosen.slice();
 if(m&&band.textContent==='ON ICE'&&roster&&renderRow){for(const pen of m.active.filter(p=>p.team===m.ids[side])){const player=m.roster.get(pen.player),data=[...roster.values()].find(v=>matchPlayer(v.a.athlete,m,side)?.id===player?.id);if(!data||display.some(x=>x.id===data.id)||display.length>=rows.length)continue;renderRow(rows[display.length],data);display.push(data);}}
 band.classList.remove('nhl-situation-pp','nhl-situation-pk','nhl-situation-empty');band.querySelectorAll('.nhl-penalty-extra').forEach(x=>x.remove());
 if((live||status.type?.state==='post'||status.type?.completed===true||status.type?.state==='pre')&&(label||approved)){band.textContent=label||approved;if(label)band.classList.add(label==='POWER PLAY'?'nhl-situation-pp':label==='PENALTY KILL'?'nhl-situation-pk':'nhl-situation-empty');
 const pen=m?.active.find(p=>p.team===m.ids[label==='POWER PLAY'?1-side:side]);if(pen&&label!=='EMPTY NET'){const r=m.roster.get(pen.player),el=document.createElement('small');el.className='nhl-penalty-extra';el.textContent=[r?.name,pen.reason,fmt(pen.remaining)].filter(Boolean).join(' · ');band.appendChild(el);}}
 for(let i=0;i<rows.length;i++){const row=rows[i],data=display[i],name=row.querySelector('.player');row.classList.remove('nhl-hot','nhl-brick','nhl-cold','nhl-prison');name?.querySelectorAll('.nhl-toi,.nhl-streak-label').forEach(x=>x.remove());if(!data||!name)continue;
 const ix=data.keys.findIndex(x=>x==='timeonice'),value=ix>=0?data.a.stats?.[ix]:null,player=m?matchPlayer(data.a.athlete,m,side):null,st=m?stateFor(m,player):null;
 const pen=player&&m.active.find(p=>p.player===player.id);const sub=document.createElement('span');sub.className='nhl-toi';sub.textContent=pen?fmt(pen.remaining)+' · '+pen.reason:value?'TOI '+value:'TOI —';if(pen){row.classList.add('nhl-prison');sub.textContent='PENALTY BOX · '+fmt(pen.remaining)+' · '+pen.reason;}name.appendChild(sub);
 if(st){const mark=document.createElement('span');mark.className='nhl-streak-label';if(st.hot){row.classList.add('nhl-hot');mark.textContent='ON FIRE';}else if(st.brick){row.classList.add('nhl-brick');mark.textContent='BRICK WALL · '+st.streak+' SAVES';}else if(st.cold){row.classList.add('nhl-cold');mark.textContent='COLD STREAK';}else if(st.streak>0){mark.className='nhl-toi cyan';mark.textContent=st.streak+' CONSECUTIVE SAVES';}if(mark.textContent)name.appendChild(mark);}
 }
}
g.ManCaveNHLWing={apply};
})(typeof window==='undefined'?globalThis:window);
