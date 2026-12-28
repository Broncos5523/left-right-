import {parseQuery,summary,competition,phaseOf,unavailable,court,cdn,val} from './nba-model.mjs';
import {cinematicGame,number,supports} from './cinematic-model.mjs';
const $=x=>document.getElementById(x);
const el=(tag,cls,txt)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(txt!=null)x.textContent=txt;return x};
const img=(u,alt='',cls='')=>{const im=el('img',cls);if(u)im.src=u;im.alt=alt;im.decoding='async';return im};
const dateTime=d=>Number.isFinite(Date.parse(d))?new Date(d).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/New_York'})+' ET':'TIME NOT REPORTED';
const dateLabel=d=>Number.isFinite(Date.parse(d))?new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'America/New_York'}).toUpperCase():'DATE NOT REPORTED';
const fm=(v,d=1,s='')=>number(v)===null?'—':Number(v).toFixed(d)+s;
const pct=v=>fm(v,1,'%');
const ratio=(a,b,f=1)=>Number.isFinite(a)&&Number.isFinite(b)&&b>0?a/b*f:null;
const tint=t=>{const c=t.color||'008348',r=[0,2,4].map(i=>parseInt(c.slice(i,i+2),16));return '#'+r.map(x=>Math.round(x*.42+255*.58).toString(16).padStart(2,'0')).join('')};
const rally={ATL:'TRUE TO ATLANTA',BOS:'CELTIC PRIDE',BKN:'BROOKLYN! BROOKLYN!',CHA:'BUZZ CITY',CHI:'SEE RED',CLE:'LET EM KNOW',DAL:'MFFL',DEN:'MILE HIGH BASKETBALL',DET:'DEEE-TROIT BASKETBALL!',GSW:'DUB NATION',HOU:'CLUTCH CITY',IND:'BOOM BABY',LAC:'CLIPPER NATION',LAL:'LAKE SHOW',MEM:'GRIT & GRIND',MIA:'HEAT CULTURE',MIL:'FEAR THE DEER',MIN:'RAISED BY WOLVES',NOP:'PELS 12',NYK:'BING BONG',OKC:'THUNDER UP',ORL:"LET'S GO MAGIC",PHI:'TRUST THE PROCESS',PHX:'VALLEY BOYZ',POR:'RIP CITY',SAC:'LIGHT THE BEAM',SAS:'GO SPURS GO',TOR:'WE THE NORTH',UTA:'TAKE NOTE',WAS:'DC FAMILY'};
const divs={ATL:'SOUTHEAST',BOS:'ATLANTIC',BKN:'ATLANTIC',CHA:'SOUTHEAST',CHI:'CENTRAL',CLE:'CENTRAL',DAL:'SOUTHWEST',DEN:'NORTHWEST',DET:'CENTRAL',GSW:'PACIFIC',HOU:'SOUTHWEST',IND:'CENTRAL',LAC:'PACIFIC',LAL:'PACIFIC',MEM:'SOUTHWEST',MIA:'SOUTHEAST',MIL:'CENTRAL',MIN:'NORTHWEST',NOP:'SOUTHWEST',NYK:'ATLANTIC',OKC:'NORTHWEST',ORL:'SOUTHEAST',PHI:'ATLANTIC',PHX:'PACIFIC',POR:'NORTHWEST',SAC:'PACIFIC',SAS:'SOUTHWEST',TOR:'ATLANTIC',UTA:'NORTHWEST',WAS:'SOUTHEAST'};
const themed=(e,t)=>{e.style.setProperty('--accent','#'+t.color);e.style.setProperty('--tint',tint(t));return e};
const stageTheme=(e,teams)=>{e.style.setProperty('--away','#'+teams[0].color);e.style.setProperty('--home','#'+teams[1].color);e.style.setProperty('--away-ink',tint(teams[0]));e.style.setProperty('--home-ink',tint(teams[1]))};
const logo=t=>t.logo||'';
const isPost=m=>m.phase==='post';
let coachMemo=null;
async function coaches(){if(!coachMemo)coachMemo=fetch('./coach-headshots.json').then(r=>r.ok?r.json():{}).catch(()=>({}));return coachMemo}
function mast(m){
 const x=el('div','mast');const team=(t,i)=>{const d=themed(el('div','team'+(i?' r':'')),t),n=el('div','names',t.nickname||t.name);n.prepend(el('small','',t.location));if((t.nickname||t.name||'').length>11)n.classList.add('long');d.append(img(logo(t),t.name),n,el('b','score',isPost(m)?t.score:t.record));return d};let middle=el('div','mid',isPost(m)?'FINAL':'PREGAME');middle.append(el('small','',isPost(m)?dateLabel(m.date):'TIPOFF '+dateTime(m.kickoff)),el('small','',isPost(m)?'GAME COMPLETE':dateLabel(m.date)+' / NBA'));x.append(team(m.teams[0],0),middle,team(m.teams[1],1));return x;
}
function major(t,i,post){
 const p=post?t.gamePlayers[0]:t.leader,card=themed(el('section','major '+(i?'h':'a')),t);
 card.append(el('div','captiontop',t.location.toUpperCase()+' / SCORING LEADER'),img(p?.photo||logo(t),p?.name||t.name,'face'));
 const cap=el('div','cap');cap.append(el('h2','',p?.name||'SCORING LEADER NOT REPORTED'));
 const vals=el('div','vals'),main=el('div','mainstat',val(post?p?.stats?.PTS:p?.ppg));main.append(el('small','',post?'PTS':'PPG'));const ex=el('div','extras');ex.append(el('div','',post?val(p?.stats?.REB)+' REB':(number(p?.fg)!==null?p.fg+' FG%':'FG% —')),el('div','',post?val(p?.stats?.AST)+' AST':(number(p?.ft)!==null?p.ft+' FT%':'FT% —')));vals.append(main,ex);cap.append(vals);card.append(cap);return card;
}
function supportsRow(t,post){
 const list=post?supports(t.gamePlayers,t.gamePlayers[0]?.id):t.supports||[],out=[];
 for(let k=0;k<3;k++){const p=list[k],card=themed(el('article','support'),t),mini=el('div','mini');card.append(img(p?.photo||logo(t),p?.name||t.name));mini.append(el('h3','',p?.name||'NOT REPORTED'));for(const stat of ['PTS','REB','AST']){const r=el('div','srow',stat);r.append(el('b','',val(p?.stats?.[stat])));mini.append(r)}card.append(mini);out.push(card)}return out;
}
function renderMatch(m,root){
 const a=m.teams[0],h=m.teams[1],post=isPost(m),stage=el('main','stage');stageTheme(stage,m.teams);stage.append(img(court(h.abbr),h.name+' approved court artwork','court'),el('div','shade'),mast(m));
 const title=el('div','modeheading',post?'GAME IN REVIEW':'MARQUEE MATCHUP');title.append(el('small','',post?'FINAL SCORING LEADERS':'REPORTED SEASON LEADERS'));stage.append(title,...m.teams.map((t,i)=>major(t,i,post)));
 if(post){
  const quarter=el('section','quarter');quarter.append(el('h2','','SCORING BY QUARTER'));const qr=el('div','',null);qr.id='quarters';const max=Math.max(4,...m.teams.map(t=>t.quarters.length));const row=(vals)=>{const r=el('div','qrow');r.style.gridTemplateColumns='1.25fr repeat('+max+',1fr) 1fr';for(const [i,v] of vals.entries())r.append(el('span',i===vals.length-1?'final':'',v));return r};qr.append(row(['TEAM',...Array.from({length:max},(_,i)=>i<4?'Q'+(i+1):'OT'+(i-3)),'FINAL']));for(const t of m.teams)qr.append(row([t.abbr,...Array.from({length:max},(_,i)=>val(t.quarters[i])),t.score]));quarter.append(qr);quarter.id='post';stage.append(quarter);
  const winner=Number(h.score)>Number(a.score)?h:Number(a.score)>Number(h.score)?a:null;const w=themed(el('div','winner',winner?winner.name.toUpperCase()+' WINS':'FINAL SCORE'),winner||h);w.id='foot';if(winner)w.append(el('div','', '· '+winner.score+'–'+(winner===a?h.score:a.score)));stage.append(w);
 }else{
  const predict=el('div','predict','ESPN MATCHUP PREDICTOR'),vals=el('div','predictionvals');predict.id='pre';for(const t of m.teams){let x=el('div','',number(t.prediction)!==null?Math.round(Number(t.prediction))+'%':'—');x.style.color=tint(t);x.append(el('small','',t.abbr));vals.append(x)}predict.append(vals);stage.append(predict);
 }
 const label=el('div','supportbar');for(const [i,t] of m.teams.entries()){const v=el('span','sideword',post?t.abbr+' SUPPORTING STANDOUTS':t.abbr+' LAST GAME / '+(t.last?.opp||'NOT VERIFIED'));v.style.color=tint(t);if(i===1)label.append(el('b','',post?'GAME STANDOUTS':'LAST GAME STANDOUTS'));label.append(v)}stage.append(label);
 const strip=el('div','strips');for(const t of m.teams)strip.append(...supportsRow(t,post));stage.append(strip,el('div','footnote','NBA / '+(post?'ESPN REPORTED FINAL BOX SCORE':'ESPN REPORTED SEASON LEADERS & LAST GAME BOX SCORES')+' / APPROVED COURT ARTWORK'));root.replaceChildren(stage);
}
function metrics(items){const row=el('div','metrics');row.style.setProperty('--n',String(items.length));for(const [value,label] of items){const m=el('div','metric');m.append(el('b','',val(value)),el('small','',label));row.append(m)}return row}
function pane(title,note='',cls=''){const box=el('section','pane '+cls),h=el('h2','',title);if(note)h.append(el('small','',note));box.append(h);return box}
function wingHead(m,t,right){
 const post=isPost(m),head=el('div','head'+(right?' right':'')),mark=el('div','logoSlot'),score=el('div','score'+(post?'':' record'),post?t.score:t.record),nm=el('div','nm',t.abbr);
 mark.append(img(logo(t),t.name),el('small','',divs[t.abbr]||''));nm.prepend(el('small','',t.side.toUpperCase()));score.prepend(el('small','',post?'FINAL':'RECORD'));head.append(mark,nm,score);return head;
}
function coachCard(t,data,post){
 const coach=el('section','pane coach'),received=data[t.abbr],valid=received&&received.verifiedAsOf&&received.name;
 // The verified private coach pack is separate. Never fetch/rehost restricted sources from public Pages.
 if(valid&&received.photoPath&&received.publicRedistributionPermitted===true&&/^asset\/coaches\/[A-Z]{3}\.png$/.test(received.photoPath))coach.append(img(received.photoPath,received.name));
 else coach.append(el('div','photo-unavailable','COACH PHOTO NOT AVAILABLE'));
 const copy=el('div','');if(valid)copy.title='Coach identity verified '+received.verifiedAsOf;copy.append(el('small','',valid?(received.role||'HEAD COACH').toUpperCase():'HEAD COACH'),el('h3','',valid?received.name:'NOT VERIFIED'));const st=el('div','coachStat',post?'RECORD':(t.side==='home'?'HOME RECORD':'ROAD RECORD'));st.append(el('b','',post?t.record:val(t.splitRecord)));copy.append(st);coach.append(copy);return coach;
}
function shootBox(t,profile,post){
 const b=post?t.boxMetrics:profile,mix=post?ratio(b.threeA,b.fga,100):number(b.threeMix),three=post?ratio(b.three,b.threeA,100):number(b.threePct),two=post?ratio(b.two,b.twoA,100):number(b.twoPct),effective=post?t.efg:number(b.efg);
 const s=pane('SHOOTING PROFILE',post?'FINAL':(`LAST ${profile.sample||0}/${profile.expected||5} GAMES`),'shootprofile'),r=el('div','shootmix'),track=el('div','track'+(mix===null?' unknown':'')),bar=el('i');
 r.append(el('span','','3PT ATTEMPTS '+(mix!==null?Math.round(mix)+'%':'—')),el('span','','2PT ATTEMPTS '+(mix!==null?Math.round(100-mix)+'%':'—')));if(mix!==null)bar.style.width=Math.max(0,Math.min(100,mix))+'%';track.append(bar);
 const lab=el('div','mixlabels');lab.append(el('span','',val(b.threeA)+' THREE-POINT ATTEMPTS'),el('span','',val(b.twoA)+' TWO-POINT ATTEMPTS'));s.append(r,track,lab,metrics([[pct(three),'3PT %'],[pct(two),'2PT %'],[pct(effective),'EFFECTIVE FG %']]));return s;
}
function renderWing(m,root,coaches){
 const side=new URLSearchParams(location.search).get('side'),tid=new URLSearchParams(location.search).get('teamId'),chosen=side==='left'||side==='right'?(tid?m.teams.find(t=>String(t.id)===tid):m.teams[side==='left'?0:1]):null;if((side==='left'||side==='right')&&!chosen)throw Error('Assigned team unavailable');
 root.classList.toggle('single',!!chosen);root.replaceChildren();
 const post=isPost(m),teams=chosen?[chosen]:m.teams;
 for(const t of teams){const right=side?side==='right':t.side==='home',w=themed(el('section','wing'),t);const p=t.profile||{};
  const finalWon=post&&Number(t.score)>Number(m.teams.find(x=>x.id!==t.id).score);
  w.append(img('../assets/nba-wing-arenas/'+t.abbr.toLowerCase()+'.jpg','Approved '+t.name+' arena artwork','art'),wingHead(m,t,right),el('div','wingstatus',post?'FINAL · '+(finalWon?'WIN':'LOSS')+' · '+t.record:'PREGAME · TIPOFF '+dateTime(m.kickoff)),el('div','banner',rally[t.abbr]||t.name.toUpperCase()),el('div','role','THE SIDELINE / '+(post?'POSTGAME BREAKDOWN':'PREGAME SCOUTING REPORT')));
  const body=el('section',post?'breakdown postbody':'rows');body.append(coachCard(t,coaches,post));
  if(post){
   const s=pane('HOW THE GAME TURNED','VERIFIED PLAY BY PLAY');for(const x of t.story?.moments||[]){const r=el('div','storyline');const a=el('span','',`Q${x.period||'—'} ${x.clock||'—'} / ${x.label}`);r.append(a,el('strong','',x.score));s.append(r)}if(!t.story?.moments?.length)s.append(el('div','muted','NO VERIFIED GAME MOMENTS'));body.append(s,shootBox(t,p,true));
   const d=pane('COACHING DECISIONS','REPORTED EVENTS');for(const x of t.story?.decisions||[]){const r=el('div','decisionline');const label=el('span','',`Q${x.period||'—'} ${x.clock||'—'} / ${x.label}`);label.title=x.detail||'';r.append(label,el('strong','',x.score));if(x.detail&&x.label!=='TIMEOUT'){const detail=x.label==='SUBSTITUTION'?x.detail.split(' · ').map(y=>y.match(/^(.*?) enters the game/i)?.[1]||y).join(' / ')+' ENTER':/retain their timeout/i.test(x.detail)?'TIMEOUT RETAINED':x.detail;const small=el('b','',detail);small.style.gridColumn='1/-1';small.style.fontSize='1.95cqw';small.style.lineHeight='1.05';small.style.maxHeight='4.2cqw';small.style.overflow='hidden';small.style.whiteSpace='normal';r.append(small);}d.append(r)}if(!t.story?.decisions?.length)d.append(el('div','muted','NO VERIFIED TEAM EVENT REPORTED'));const b=pane('POSSESSION BATTLE');b.append(metrics([[t.box.totalRebounds,'REB'],[val(t.story?.bench),'BENCH PTS'],[t.box.totalTurnovers,'TURNOVERS']]));body.append(d,b);
  }else{
   const recent=t.recent||[],wins=recent.filter(x=>x.result==='W').length,form=pane('RECENT FORM',recent.length?(`${wins}–${recent.length-wins} / LAST ${recent.length} GAMES`):'NOT REPORTED'),cards=el('div','formlist');
   for(const e of recent){let card=el('article','formcard'+(e.result==='L'?' loss':'')),s=el('span','',(e.home?'VS ':'@ ')+(e.opp||'—'));s.append(el('i','',e.result));card.append(img(e.logo,e.opp),s,el('strong','',val(e.score)+'–'+val(e.oppScore)));cards.append(card)}if(!recent.length)form.append(el('div','muted','NO VERIFIED PRIOR GAMES'));else form.append(cards);body.append(form,shootBox(t,p,false));
   const prof=pane('TEAM PROFILE',`LAST ${p.sample||0}/${p.expected||5} GAMES`);prof.append(metrics([[fm(p.points),'PTS / GAME'],[fm(p.allowed),'PTS ALLOWED'],[pct(p.oppEfg),'OPP EFG %'],[fm(p.astTo),'AST / TO']]));const injuries=pane('KEY AVAILABILITY','REPORTED STATUS');
   if(t.injuries===null||!Array.isArray(t.injuries))injuries.append(el('div','muted','INJURY FEED UNAVAILABLE'));else if(!t.injuries.length)injuries.append(el('div','muted','NO INJURY ENTRIES REPORTED IN THIS FEED'));else for(const i of t.injuries.slice(0,4)){const r=el('div','injury');r.append(el('span','',i.name),el('strong','',i.status));injuries.append(r)}body.append(prof,injuries);
  }
  const banner=w.querySelector('.banner');if(banner?.textContent.length>21)banner.style.fontSize='4.4cqw';w.append(body,el('div','footnote','ESPN REPORTED DATA / APPROVED ARENA ARTWORK'));root.append(w)
 }
}
function teamLabel(t){const d=el('div','');d.append(img(logo(t),t.name),el('span','',t.abbr));return d}
function analyticsHeading(p,title,note,m){p.replaceChildren();const h=el('h2','',title);if(note)h.append(el('small','',note));const ts=el('div','compareteams');ts.append(...m.teams.map(t=>teamLabel(t)));p.append(h,ts)}
function comparePanel(p,title,note,rows,m,foot=''){
 analyticsHeading(p,title,note,m);const box=el('div','crows');box.style.setProperty('--n',rows.length);
 for(const [label,a,b] of rows){const row=el('div','crow');row.append(el('strong','',val(a)),el('label','',label),el('strong','',val(b)));box.append(row)}p.append(box);if(foot)p.append(el('div','rowsNote',foot));}
function rolePanel(p,t){p.replaceChildren();const head=themed(el('div','teamhead'),t);head.append(img(logo(t),t.name),el('span','',t.name.toUpperCase()));p.append(head,el('div','teamscore',t.score),el('div','rowsNote','OFFENSE / FINAL BOX SCORE'));
 const rows=el('div','crows');const values=[['FIELD GOAL %',t.box.fieldGoalPct],['3PT %',t.box.threePointFieldGoalPct],['REBOUNDS',t.box.totalRebounds],['ASSISTS',t.box.assists],['TURNOVERS',t.box.totalTurnovers],['PAINT POINTS',t.box.pointsInPaint]];rows.style.setProperty('--n',values.length);
 for(const [label,v] of values){const r=el('div','crow');r.style.gridTemplateColumns='64% 36%';r.append(el('label','',label),el('strong','',val(v)+(number(v)!==null&&label.endsWith('%')?'%':'')));r.lastChild.style.color=tint(t);rows.append(r)}p.append(rows);
}
function chart(p,points,key,min,max,m){
 if(!points.length){p.append(el('div','rowsNote','NO VERIFIED PLAY-BY-PLAY DATA'));return}
 const root=el('div','chart'),ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 600 230');
 const create=(tag,attrs,t)=>{const x=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,String(v));if(t!=null)x.textContent=t;svg.append(x);return x};
 const end=Math.max(2880,...points.map(x=>x.index)),X=v=>47+532*v/end,Y=v=>198-(v-min)*177/(max-min||1);
 for(const n of [min,(min+max)/2,max]){create('line',{x1:47,x2:579,y1:Y(n),y2:Y(n),stroke:'#5a7481','stroke-width':.7});create('text',{x:40,y:Y(n)+5,fill:'#bfd1dc','text-anchor':'end','font-size':14},Math.round(n))}
 for(let q=1;q<=4;q++){const sec=q*720;create('line',{x1:X(sec),x2:X(sec),y1:21,y2:198,stroke:'#587382','stroke-width':.7,'stroke-dasharray':'5 5'});create('text',{x:X(sec)-5,y:220,fill:'#bfd1dc','text-anchor':'end','font-size':14},'Q'+q)}
 create('polyline',{fill:'none',stroke:tint(m.teams[1]),'stroke-width':3,'stroke-linejoin':'round',points:points.map(a=>X(a.index)+','+Y(a[key])).join(' ')});root.append(svg);p.append(root);
}
function renderAnalytics(m,root){
 const post=isPost(m),[a,h]=m.teams,board=el('main','analyticsboard');stageTheme(board,m.teams);
 const head=el('section','ahead');head.append(img('../assets/analytics-header/cinematic-nba-1872x92.webp','','ahbg'),img('asset/advanced-analytics-logo.webp','Advanced Analytics Center','brand'));
 const headerTeam=(t,ix)=>{const d=themed(el('div','teamhead'),t),l=img(logo(t),t.name),name=el('span','',t.abbr),v=el('b','',post?t.score:t.record);d.append(...(ix?[v,name,l]:[l,name,v]));return d};
 const v=el('div','venue');v.append(el('b','',m.venue.toUpperCase()),el('small','',(m.city?m.city.toUpperCase()+' · ':'')+'NBA'));head.append(headerTeam(a,0),v,headerTeam(h,1),el('div','phase',post?'FINAL':'PREGAME / '+dateTime(m.kickoff)));board.append(head);
 const panels=['away','topcenter','home','bottomleft','bottomcenter','bottomright'].map(id=>{const p=el('section','panel');p.id=id;board.append(p);return p});
 if(post){
  const A=a.box,H=h.box;rolePanel(panels[0],a);rolePanel(panels[2],h);comparePanel(panels[1],'THE FOUR FACTORS','FINAL', [['EFFECTIVE FG %',pct(a.efg),pct(h.efg)],['TURNOVER RATE (EST.)',pct(a.toRate),pct(h.toRate)],['OFF. REBOUND RATE',pct(a.orbRate),pct(h.orbRate)],['FT MADE / FGA',pct(a.ftr),pct(h.ftr)]],m,'Estimated turnover rate · FT made/FGA');
  analyticsHeading(panels[3],'WIN PROBABILITY','ESPN / GAME CLOCK',m);chart(panels[3],m.win,'chance',0,100,m);const notes=el('div','chartnotes');notes.append(el('span','','OPENING '+pct(m.win[0]?.chance)),el('span','','FINAL '+pct(m.win.at(-1)?.chance)));panels[3].append(notes);
  analyticsHeading(panels[4],'MOMENTUM TRACKER','SCORE MARGIN / GAME CLOCK',m);const max=Math.max(10,...m.margin.map(p=>Math.abs(p.margin)));chart(panels[4],m.margin,'margin',-max,max,m);const chip=el('div','chartnotes');chip.append(el('span','',`LARGEST LEAD ${val(A.largestLead)} / ${val(H.largestLead)}`),el('span','',`LEAD CHANGES ${val(H.leadChanges)}`));panels[4].append(chip);
  comparePanel(panels[5],'SITUATIONAL BASKETBALL','FINAL TOTALS',[['PAINT POINTS',A.pointsInPaint,H.pointsInPaint],['OFFENSIVE REBOUNDS',A.offensiveRebounds,H.offensiveRebounds],['TURNOVERS',A.totalTurnovers,H.totalTurnovers],['FAST BREAK POINTS',A.fastBreakPoints,H.fastBreakPoints],['PERSONAL FOULS',A.fouls,H.fouls]],m);
 }else{
  const A=a.profile||{},H=h.profile||{},note=`VERIFIED ${A.sample||0}/${A.expected||5} · ${H.sample||0}/${H.expected||5}`;
  const rows=(pairs)=>pairs.map(([l,k,fn=()=>{}])=>[l,fn(A[k]),fn(H[k])]);const show=(x)=>fm(x,1);
  comparePanel(panels[0],'POSSESSION EFFICIENCY',note,rows([['OFFENSIVE RATING','offRating',show],['DEFENSIVE RATING','defRating',show],['NET RATING','netRating',show]]),m,'Estimated possessions · per 100 possessions');
  comparePanel(panels[1],'SCORING MIX',note,rows([['2-POINT SCORING','twoPoints',pct],['3-POINT SCORING','threePoints',pct],['FREE THROW SCORING','ftPoints',pct]]),m,'Share of points scored');
  comparePanel(panels[2],'REBOUNDING BATTLE',note,rows([['TOTAL REBOUNDS / G','reb',show],['OFF. REBOUNDS / G','oreb',show],['DEF. REBOUNDS / G','dreb',show],['OFF. REBOUND %','orbRate',pct]]),m);
  comparePanel(panels[3],'BALL MOVEMENT',note,rows([['ASSISTS / GAME','ast',show],['ASSISTS / FIELD GOALS MADE','astFg',pct],['ASSIST / TURNOVER','astTo',show]]),m);
  comparePanel(panels[4],'TURNOVER PRESSURE',note,rows([['TURNOVERS / GAME','turnovers',show],['OPPONENT TURNOVERS / GAME','forced',show]]),m);
  comparePanel(panels[5],'PAINT & TRANSITION',note,rows([['PAINT POINTS / GAME','paint',show],['FAST BREAK POINTS / GAME','fast',show]]),m,'Separate reported categories; not additive');
 }
 root.replaceChildren(board);
}
const view=document.body.dataset.view,root=$('root');
async function load(phase){
 const {q,event}=parseQuery();let j,fetchSummary=summary;
 if(event){j=await summary(event);const actual=phaseOf(competition(j,event));if(!['pre','post'].includes(actual)||phase&&phase!=='auto'&&actual!==phase)throw Error('Reported phase differs from this phase board');}
 else if(phase==='post'){j=await(await fetch('actual-fixture.json')).json();}
 else{j=await(await fetch('cinematic-pre-fixture.json')).json();const f=await(await fetch('cinematic-recent-fixture.json')).json();fetchSummary=async n=>f[n]}
 const m=await cinematicGame(j,{fullPre:view!=='match',fetchSummary});if(!['pre','post'].includes(m.phase))throw Error('Unsupported phase');
 if(view==='match')renderMatch(m,root);else if(view==='wing')renderWing(m,root,await coaches());else renderAnalytics(m,root);
}
(async()=>{const {q,event}=parseQuery();if(q.get('tv')==='1')document.documentElement.classList.add('tv');if(!event){$('preBtn').onclick=()=>load('pre').catch(unavailable);$('postBtn').onclick=()=>load('post').catch(unavailable)}else document.querySelectorAll('.tools button').forEach(b=>b.hidden=true);await load(q.get('phase')||'auto')})().catch(unavailable);
