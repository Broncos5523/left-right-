import {loadPrivateCoach} from '../private-coach-assets.mjs';
import {parseQuery,summary,competition,phaseOf,unavailable,court,cdn,val} from './nba-model.mjs';
import {cinematicGame,number,supports} from './cinematic-model.mjs?v=20261228-r3';
const $=x=>document.getElementById(x);
const el=(tag,cls,txt)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(txt!=null)x.textContent=txt;return x};
const img=(u,alt='',cls='')=>{const im=el('img',cls);if(u)im.src=u;im.alt=alt;im.decoding='async';return im};
const dateTime=d=>Number.isFinite(Date.parse(d))?new Date(d).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/New_York'})+' ET':'TIME NOT REPORTED';
const dateLabel=d=>Number.isFinite(Date.parse(d))?new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'America/New_York'}).toUpperCase():'DATE NOT REPORTED';
const fm=(v,d=1,s='')=>number(v)===null?'—':Number(v).toFixed(d)+s;
const pct=v=>fm(v,1,'%');
const ratio=(a,b,f=1)=>Number.isFinite(a)&&Number.isFinite(b)&&b>0?a/b*f:null;
const tint=t=>{const approved={CLE:'#eebb7a',MIA:'#ff9c82',BOS:'#70e4aa'};if(approved[t.abbr])return approved[t.abbr];const c=t.color||'008348',r=[0,2,4].map(i=>parseInt(c.slice(i,i+2),16));return '#'+r.map(x=>Math.round(x*.42+255*.58).toString(16).padStart(2,'0')).join('')};
const rally={ATL:'TRUE TO ATLANTA',BOS:'CELTIC PRIDE',BKN:'BROOKLYN! BROOKLYN!',CHA:'BUZZ CITY',CHI:'SEE RED',CLE:'LET EM KNOW',DAL:'MFFL',DEN:'MILE HIGH BASKETBALL',DET:'DEEE-TROIT BASKETBALL!',GSW:'DUB NATION',HOU:'CLUTCH CITY',IND:'BOOM BABY',LAC:'CLIPPER NATION',LAL:'LAKE SHOW',MEM:'GRIT & GRIND',MIA:'HEAT CULTURE',MIL:'FEAR THE DEER',MIN:'RAISED BY WOLVES',NOP:'PELS 12',NYK:'BING BONG',OKC:'THUNDER UP',ORL:"LET'S GO MAGIC",PHI:'TRUST THE PROCESS',PHX:'VALLEY BOYZ',POR:'RIP CITY',SAC:'LIGHT THE BEAM',SAS:'GO SPURS GO',TOR:'WE THE NORTH',UTA:'TAKE NOTE',WAS:'DC FAMILY'};
const divs={ATL:'SOUTHEAST',BOS:'ATLANTIC',BKN:'ATLANTIC',CHA:'SOUTHEAST',CHI:'CENTRAL',CLE:'CENTRAL',DAL:'SOUTHWEST',DEN:'NORTHWEST',DET:'CENTRAL',GSW:'PACIFIC',HOU:'SOUTHWEST',IND:'CENTRAL',LAC:'PACIFIC',LAL:'PACIFIC',MEM:'SOUTHWEST',MIA:'SOUTHEAST',MIL:'CENTRAL',MIN:'NORTHWEST',NOP:'SOUTHWEST',NYK:'ATLANTIC',OKC:'NORTHWEST',ORL:'SOUTHEAST',PHI:'ATLANTIC',PHX:'PACIFIC',POR:'NORTHWEST',SAC:'PACIFIC',SAS:'SOUTHWEST',TOR:'ATLANTIC',UTA:'NORTHWEST',WAS:'SOUTHEAST'};
const themed=(e,t)=>{e.style.setProperty('--accent','#'+t.color);e.style.setProperty('--tint',tint(t));return e};
const stageTheme=(e,teams)=>{e.style.setProperty('--away','#'+teams[0].color);e.style.setProperty('--home','#'+teams[1].color);e.style.setProperty('--away-ink',tint(teams[0]));e.style.setProperty('--home-ink',tint(teams[1]))};
const logo=t=>t.logo||'';
const isPost=m=>m.phase==='post';
let coachMemo=null;
async function coaches(){if(!coachMemo)coachMemo=fetch('./coach-headshots.json').then(r=>r.ok?r.json():{}).catch(()=>({}));return coachMemo}
function mast(m){
 const post=isPost(m),x=el('div','mast');const team=(t,i)=>{const d=themed(el('div','team'+(i?' r':'')),t),n=el('div','names',t.nickname||t.name);n.prepend(el('small','',t.location));if((t.nickname||t.name||'').length>11)n.classList.add('long');d.append(img(logo(t),t.name),n,el('b','score',post?t.score:t.record));return d};
 const middle=el('div','mid');if(post){const winner=whoWon(m),ribbon=themed(el('div','winner-ribbon',winner?winner.nickname.toUpperCase()+' WIN':'FINAL SCORE'),winner||m.teams[1]);ribbon.id='foot';ribbon.setAttribute('aria-label',winner?winner.name.toUpperCase()+' WINS':'FINAL SCORE');middle.append(el('small','','NBA / POSTGAME'),el('b','','FINAL'),ribbon)}
 else middle.append(el('b','','PREGAME'),el('small','','TIPOFF '+dateTime(m.kickoff)),el('small','',dateLabel(m.date)+' / NBA'));x.append(team(m.teams[0],0),middle,team(m.teams[1],1));return x;
}
function major(t,i,post){
 const p=post?t.gamePlayers[0]:t.leader,card=themed(el('section','major '+(i?'h':'a')),t);
 card.append(el('div','captiontop',t.location.toUpperCase()+' / SCORING LEADER'),img(p?.photo||logo(t),p?.name||t.name,'face'));
 const cap=el('div','cap');cap.append(el('h2','',p?.name||'SCORING LEADER NOT REPORTED'));
 const vals=el('div','vals'),main=el('div','mainstat',val(post?p?.stats?.PTS:p?.ppg));main.append(el('small','',post?'PTS':'PPG'));
 if(post){vals.append(main);for(const [k,label] of [['REB','REB'],['AST','AST']]){const v=el('div','heroStat');v.append(el('b','',val(p?.stats?.[k])),el('small','',label));vals.append(v)}}
 else{const ex=el('div','extras');ex.append(el('div','',number(p?.fg)!==null?p.fg+' FG%':'FG% —'),el('div','',number(p?.ft)!==null?p.ft+' FT%':'FT% —'));vals.append(main,ex)}
 cap.append(vals);card.append(cap);return card;
}
function supportsRow(t,post){
 let list=post?supports(t.gamePlayers,t.gamePlayers[0]?.id):t.supports||[];if(post&&list.length>1){const first=list.slice().sort((a,b)=>Number(b.stats.PTS)-Number(a.stats.PTS))[0];list=[first,...list.filter(x=>x!==first).sort((a,b)=>(number(b.stats.AST)??-1)-(number(a.stats.AST)??-1)||(number(b.stats.PTS)??-1)-(number(a.stats.PTS)??-1))]}const out=[];
 for(let k=0;k<3;k++){const p=list[k],card=themed(el('article','support'),t),mini=el('div','mini');card.append(img(p?.photo||logo(t),p?.name||t.name));mini.append(el('h3','',p?.name||'NOT REPORTED'));for(const stat of ['PTS','REB','AST']){const r=el('div','srow',stat);r.append(el('b','',val(p?.stats?.[stat])));mini.append(r)}card.append(mini);out.push(card)}return out;
}
function renderMatch(m,root){
 const a=m.teams[0],h=m.teams[1],post=isPost(m),stage=el('main','stage'+(post?' poststage':''));stageTheme(stage,m.teams);stage.append(img(court(h.abbr),h.name+' approved court artwork','court'),el('div','shade'),mast(m));
 if(!post){const title=el('div','modeheading','MARQUEE MATCHUP');title.append(el('small','','REPORTED SEASON LEADERS'));stage.append(title)}stage.append(...m.teams.map((t,i)=>major(t,i,post)));
 if(post){
  const quarter=el('section','quarter');quarter.append(el('h2','','GAME RECAP'));const qr=el('div','');qr.id='quarters';const max=Math.max(4,...m.teams.map(t=>t.quarters.length));
  const row=(vals,t)=>{const r=el('div','qrow');r.style.gridTemplateColumns='1.3fr repeat('+max+',minmax(0,1fr)) 1.2fr';if(t)themed(r,t);for(const [i,v] of vals.entries()){if(i===0&&t){const name=el('div','qteam');name.append(img(logo(t),t.name),el('b','',v));r.append(name)}else r.append(el('span',i===vals.length-1?'final':'',v));}return r};
  qr.append(row(['TEAM',...Array.from({length:max},(_,i)=>i<4?'Q'+(i+1):'OT'+(i-3)),'FINAL']));for(const t of m.teams)qr.append(row([t.abbr,...Array.from({length:max},(_,i)=>val(t.quarters[i])),t.score],t));quarter.append(qr);quarter.id='post';stage.append(quarter);
 }else{
  const predict=el('div','predict','ESPN MATCHUP PREDICTOR'),vals=el('div','predictionvals');predict.id='pre';for(const t of m.teams){let x=el('div','',number(t.prediction)!==null?Math.round(Number(t.prediction))+'%':'—');x.style.color=tint(t);x.append(el('small','',t.abbr));vals.append(x)}predict.append(vals);stage.append(predict);
 }
 const label=el('div','supportbar');for(const [i,t] of m.teams.entries()){const v=el('span','sideword',post?(t.location||t.abbr).toUpperCase()+' / GAME STANDOUTS':t.abbr+' LAST GAME / '+(t.last?.opp||'NOT VERIFIED'));v.style.color=tint(t);if(i===1&&!post)label.append(el('b','','LAST GAME STANDOUTS'));label.append(v)}stage.append(label);
 const strip=el('div','strips');for(const t of m.teams)strip.append(...supportsRow(t,post));stage.append(strip,el('div','footnote',post?m.venue.toUpperCase()+' / APPROVED COURT ARTWORK / ESPN REPORTED FINAL BOX SCORE':'NBA / ESPN REPORTED SEASON LEADERS & LAST GAME BOX SCORES / APPROVED COURT ARTWORK'));root.replaceChildren(stage);
}
function metrics(items){const row=el('div','metrics');row.style.setProperty('--n',String(items.length));for(const [value,label] of items){const m=el('div','metric');m.append(el('b','',val(value)),el('small','',label));row.append(m)}return row}
function pane(title,note='',cls=''){const box=el('section','pane '+cls),h=el('h2','',title);if(note)h.append(el('small','',note));box.append(h);return box}
function wingHead(m,t,right){
 const post=isPost(m),head=el('div','head'+(right?' right':'')),mark=el('div','logoSlot'),score=el('div','score'+(post?'':' record'),post?t.score:t.record),nm=el('div','nm',t.abbr);
 mark.append(img(logo(t),t.name),el('small','',post?t.record:divs[t.abbr]||''));nm.prepend(el('small','',t.side.toUpperCase()));if(!post)score.prepend(el('small','','RECORD'));head.append(mark,nm,score);return head;
}
function coachCard(t,data,post,m){
 const coach=el('section','pane coach'),received=data[t.abbr],valid=received&&received.verifiedAsOf&&received.name;
 // The verified private coach pack is separate. Never fetch/rehost restricted sources from public Pages.
 if(valid&&received.photoPath&&received.publicRedistributionPermitted===true&&/^asset\/coaches\/[A-Z]{3}\.png$/.test(received.photoPath))coach.append(img(received.photoPath,received.name));
 else {const fallback=el('div','photo-unavailable','COACH PHOTO NOT LOADED');coach.append(fallback);if(valid)loadPrivateCoach('NBA',t.abbr,received.name).then(url=>{if(!url||!fallback.isConnected)return;const face=img(url,received.name);face.onload=()=>{if(fallback.isConnected)fallback.replaceWith(face)};if(face.complete&&face.naturalWidth>0)fallback.replaceWith(face);}).catch(()=>{});}
 const copy=el('div','');if(valid)copy.title='Coach identity verified '+received.verifiedAsOf;copy.append(el('small','',valid?(received.role||'HEAD COACH').toUpperCase():'HEAD COACH'));const nm=el('h3','');if(post&&valid){const names=received.name.trim().split(/\s+/);if(names.length>1){nm.append(el('small','coach-first',names.slice(0,-1).join(' ')),el('span','coach-last',names.at(-1)))}else nm.textContent=received.name;}else nm.textContent=valid?received.name:'NOT VERIFIED';copy.append(nm);
 if(post){const stamp=Number.isFinite(Date.parse(m.date))?new Date(m.date).toLocaleDateString('en-US',{month:'long',day:'numeric',timeZone:'America/New_York'}).toUpperCase():dateLabel(m.date);copy.append(el('div','poststamp',stamp+' / POSTGAME'))}
 else{const st=el('div','coachStat',t.side==='home'?'HOME RECORD':'ROAD RECORD');st.append(el('b','',val(t.splitRecord)));copy.append(st)}coach.append(copy);return coach;
}
function shootBox(t,profile,post){
 const b=post?t.boxMetrics:profile,mix=post?ratio(b.threeA,b.fga,100):number(b.threeMix),three=post?ratio(b.three,b.threeA,100):number(b.threePct),two=post?ratio(b.two,b.twoA,100):number(b.twoPct),effective=post?t.efg:number(b.efg);
 if(post){const panel=el('section','postshoot');panel.append(el('h2','wingsectiontitle','SHOT SELECTION & EFFICIENCY'));const strip=el('div','postshotstrip'),mixrow=el('div','postmixrow');
 const left=el('div','twoattempt'),right=el('div','threeattempt');left.append(el('small','','TWO-POINT ATTEMPTS'),el('b','',mix===null?'—':Math.round(100-mix)+'%'));right.append(el('small','','THREE-POINT ATTEMPTS'),el('b','',mix===null?'—':Math.round(mix)+'%'));mixrow.append(left,el('div','fga',val(b.fga)+' FG ATTEMPTS'),right);const track=el('div','postshottrack');if(mix!==null){const a=el('i','two');a.style.width=(100-mix)+'%';const c=el('i','three');c.style.width=mix+'%';track.append(a,c)}strip.append(mixrow,track);panel.append(strip);const grid=el('div','postmetrics');for(const [v,l] of [[pct(two),'2PT FG'],[pct(three),'3PT FG'],[pct(effective),'EFFECTIVE FG']]){const cell=el('div','');cell.append(el('b','',v),el('small','',l));grid.append(cell)}panel.append(grid);return panel}
 const s=pane('SHOOTING PROFILE',post?'FINAL':(`LAST ${profile.sample||0}/${profile.expected||5} GAMES`),'shootprofile'),r=el('div','shootmix'),track=el('div','track'+(mix===null?' unknown':'')),bar=el('i');
 r.append(el('span','','3PT ATTEMPTS '+(mix!==null?Math.round(mix)+'%':'—')),el('span','','2PT ATTEMPTS '+(mix!==null?Math.round(100-mix)+'%':'—')));if(mix!==null)bar.style.width=Math.max(0,Math.min(100,mix))+'%';track.append(bar);
 const lab=el('div','mixlabels');lab.append(el('span','',val(b.threeA)+' THREE-POINT ATTEMPTS'),el('span','',val(b.twoA)+' TWO-POINT ATTEMPTS'));s.append(r,track,lab,metrics([[pct(three),'3PT %'],[pct(two),'2PT %'],[pct(effective),'EFFECTIVE FG %']]));return s;
}
function renderWing(m,root,coaches){
 const side=new URLSearchParams(location.search).get('side'),tid=new URLSearchParams(location.search).get('teamId'),chosen=side==='left'||side==='right'?(tid?m.teams.find(t=>String(t.id)===tid):m.teams[side==='left'?0:1]):null;if((side==='left'||side==='right')&&!chosen)throw Error('Assigned team unavailable');
 root.classList.toggle('single',!!chosen);root.replaceChildren();
 const post=isPost(m),teams=chosen?[chosen]:m.teams;
 for(const t of teams){const right=side?side==='right':t.side==='home',w=themed(el('section','wing'+(post?' postwing':'')),t);const p=t.profile||{};if(new URLSearchParams(location.search).get('neonWing')!=='0')globalThis.ManCaveWingNeon?.apply(w,'nba',t);
  const finalWon=post&&Number(t.score)>Number(m.teams.find(x=>x.id!==t.id).score);
  w.append(img('../assets/nba-wing-arenas/'+t.abbr.toLowerCase()+'.jpg','Approved '+t.name+' arena artwork','art'),wingHead(m,t,right),el('div','wingstatus',post?'FINAL · '+(finalWon?'WIN':'LOSS'):'PREGAME · TIPOFF '+dateTime(m.kickoff)),el('div','banner',(post&&t.abbr==='BOS'?'CELTICS PRIDE':rally[t.abbr])||t.name.toUpperCase()),el('div','role',post?'THE SIDELINE':'THE SIDELINE / PREGAME SCOUTING REPORT'));
  const body=el('section',post?'breakdown postbody':'rows');body.append(coachCard(t,coaches,post,m));
  if(post){
   const story=el('section','storysection');story.append(el('h2','wingsectiontitle','HOW THE GAME TURNED'));const cards=el('div','storycards');
   for(let i=0;i<4;i++){const x=t.story?.moments?.[i],r=el('div','storyline');r.append(el('small','',x?.label||'NOT REPORTED'),el('strong','',x?.score||'—'),el('b','',x?.tag||'NO VERIFIED EVENT'));if(x?.detail)r.title=x.detail;cards.append(r)}story.append(cards);body.append(story,shootBox(t,p,true));
   const decisions=el('section','decisionsection');decisions.append(el('h2','wingsectiontitle','COACHING DECISIONS'));
   const dcards=el('div','decisioncards');for(let i=0;i<3;i++){const x=t.story?.decisions?.[i],row=el('div','decisionline'),lt=el('div',''),summary=el('b','',x?.label||'NOT REPORTED');let what=x?.label||'NOT REPORTED',extra='';if(x?.label==='TIMEOUT'){what=/full timeout/i.test(x.detail||'')?'FULL TIMEOUT':'TIMEOUT';const [own,other]=String(x.score||'').split('–').map(Number);extra=Number.isFinite(own)&&Number.isFinite(other)?t.abbr+' '+(own>other?'LEADS ':own<other?'TRAILS ':'TIED ')+x.score:'SCORE NOT REPORTED'}
   else if(x?.label==='CALL OVERTURNED'){what='CHALLENGE SUCCESSFUL';extra=/retain their timeout/i.test(x.detail||'')?'CALL OVERTURNED / TIMEOUT KEPT':'CALL OVERTURNED'}
   else if(x?.label==='SUBSTITUTION'){what=({1:'ONE',2:'TWO',3:'THREE',4:'FOUR',5:'FIVE'})[x.count]||String(x.count||'');what+=' SUBSTITUTION'+(x.count===1?'':'S');const names=(x.detail||'').split(' · ').map(y=>y.match(/^(.*?) enters the game/i)?.[1]).filter(Boolean).map(n=>n.trim().split(/\s+/).at(-1));extra=names.length?names.join(' / ')+' IN':'LINEUP CHANGE REPORTED'}
   else if(x)extra=x.detail||'REPORTED GAME EVENT';summary.textContent=what;lt.append(el('small','',x?'Q'+x.period+' '+x.clock:'NO VERIFIED EVENT'),summary);row.append(lt,el('span','',extra));if(x?.detail)row.title=x.detail;dcards.append(row)}
   decisions.append(dcards);body.append(decisions);
   const battle=el('section','postmetrics battlemetrics');for(const [v,l] of [[val(t.box.totalRebounds),'REBOUNDS'],[val(t.story?.bench),'BENCH POINTS'],[val(t.box.totalTurnovers),'TURNOVERS']]){const card=el('div','');card.append(el('b','',v),el('small','',l));battle.append(card)}body.append(battle);
  }else{
   const recent=t.recent||[],wins=recent.filter(x=>x.result==='W').length,form=pane('RECENT FORM',recent.length?(`${wins}–${recent.length-wins} / LAST ${recent.length} GAMES`):'NOT REPORTED'),cards=el('div','formlist');
   for(const e of recent){let card=el('article','formcard'+(e.result==='L'?' loss':'')),s=el('span','',(e.home?'VS ':'@ ')+(e.opp||'—'));s.append(el('i','',e.result));card.append(img(e.logo,e.opp),s,el('strong','',val(e.score)+'–'+val(e.oppScore)));cards.append(card)}if(!recent.length)form.append(el('div','muted','NO VERIFIED PRIOR GAMES'));else form.append(cards);body.append(form,shootBox(t,p,false));
   const prof=pane('TEAM PROFILE',`LAST ${p.sample||0}/${p.expected||5} GAMES`);prof.append(metrics([[fm(p.points),'PTS / GAME'],[fm(p.allowed),'PTS ALLOWED'],[pct(p.oppEfg),'OPP EFG %'],[fm(p.astTo),'AST / TO']]));const injuries=pane('KEY AVAILABILITY','REPORTED STATUS');
   if(t.injuries===null||!Array.isArray(t.injuries))injuries.append(el('div','muted','INJURY FEED UNAVAILABLE'));else if(!t.injuries.length)injuries.append(el('div','muted','NO INJURY ENTRIES REPORTED IN THIS FEED'));else for(const i of t.injuries.slice(0,4)){const r=el('div','injury');r.append(el('span','',i.name),el('strong','',i.status));injuries.append(r)}body.append(prof,injuries);
  }
  const banner=w.querySelector('.banner');if(banner?.textContent.length>21)banner.style.fontSize='4.4cqw';w.append(body,el('div','footnote',post?'REPORTED GAME EVENTS / NO INFERRED COACH MOTIVES · ESPN FINAL BOX SCORE':'ESPN REPORTED DATA / APPROVED ARENA ARTWORK'));root.append(w)
 }
}
const signed=(v,d=1)=>number(v)===null?'—':(Number(v)>=0?'+':'')+Number(v).toFixed(d);
const whoWon=m=>{const [a,h]=m.teams;return number(a.score)===null||number(h.score)===null||Number(a.score)===Number(h.score)?null:Number(a.score)>Number(h.score)?a:h};
const sideName=t=>t?.abbr||'TEAM';
function leaderFor(m,values){return values.every(v=>number(v)!==null)?(Number(values[0])===Number(values[1])?null:m.teams[Number(values[0])>Number(values[1])?0:1]):null}
function noteCompare(m,av,hv,fmt,unit){if(number(av)===null||number(hv)===null)return {text:'INSUFFICIENT VERIFIED DATA'};const t=leaderFor(m,[av,hv]);return t?{team:t,text:sideName(t)+' '+fmt(Math.abs(Number(av)-Number(hv)))+' '+unit}:{text:'EVEN · '+unit}}
function panelHead(p,title,sub){p.replaceChildren();const hd=el('div','ph');hd.append(el('h2','',title),el('div','subhead',sub));p.append(hd)}
function teamLabel(t){const d=themed(el('div','teammark'),t);d.append(img(logo(t),t.name),el('span','',t.abbr));return d}
function teamCompare(m){const d=el('div','compareteams');for(const t of m.teams)d.append(teamLabel(t));return d}
function panelFoot(p,info){const f=el('div','insight',typeof info==='string'?info:info?.text||'INSUFFICIENT VERIFIED DATA');if(info?.team)f.style.color=tint(info.team);p.append(f)}
function comparePanel(p,title,sub,rows,m,foot,{bars=false,stripes=false}={}){
 panelHead(p,title,sub);p.append(teamCompare(m));const box=el('div','crows'+(bars?' with-bars':'')+(stripes?' with-stripes':''));box.style.setProperty('--n',rows.length);
 for(const [label,a,b,rawA,rawB] of rows){const row=el('div','crow'),center=el('div','rowcenter');center.append(el('label','',label));if(bars){const track=el('div','factorbar');if(number(rawA)!==null&&number(rawB)!==null&&Number(rawA)>=0&&Number(rawB)>=0&&Number(rawA)+Number(rawB)>0){for(const [i,v] of [rawA,rawB].entries()){const seg=el('i',i?'h':'a');seg.style.width=Number(v)/(Number(rawA)+Number(rawB))*100+'%';track.append(seg)}}else track.classList.add('unknown');center.append(track)}row.append(el('strong','',val(a)),center,el('strong','',val(b)));box.append(row)}
 p.append(box);panelFoot(p,foot);
}
function rolePanel(p,t,m){
 const opp=m.teams.find(x=>x.id!==t.id),winning=whoWon(m)===t,lead=number(t.score)!==null&&number(opp?.score)!==null?Number(t.score)-Number(opp.score):null;themed(p,t);
 panelHead(p,(t.location||t.name).toUpperCase()+' OFFENSE','FINAL TEAM TOTALS / GAME PERFORMANCE');
 const mark=img(logo(t),'','watermark');mark.setAttribute('aria-hidden','true');p.append(mark);
 const head=el('div','teamhead offensehead');head.append(img(logo(t),t.name),el('span','',t.nickname.toUpperCase()),el('b','',t.score));p.append(head);
 const grid=el('div','offensegrid');const values=[['FG %',t.box.fieldGoalPct,'%'],['3PT %',t.box.threePointFieldGoalPct,'%'],['REBOUNDS',t.box.totalRebounds],['ASSISTS',t.box.assists],['TURNOVERS',t.box.totalTurnovers],['PAINT POINTS',t.box.pointsInPaint]];
 for(const [label,v,unit] of values){const card=el('div','offensecard');card.append(el('b','',number(v)!==null?String(v)+(unit||''):'—'),el('small','',label));grid.append(card)}p.append(grid);
 const threes=t.boxMetrics.three;panelFoot(p,winning&&lead!==null?{team:t,text:sideName(t)+' '+signed(lead,0)+' FINAL MARGIN'}:number(threes)!==null?{team:t,text:(t.location||t.abbr).toUpperCase()+' '+threes+' MADE THREES'}:'FINAL BOX SCORE');
}
const windowLabel=(m,desc)=>m.teams.every(t=>t.profile?.sample===5&&t.profile?.expected===5)?'LAST 5 GAMES / '+desc:'VERIFIED '+m.teams.map(t=>(t.profile?.sample||0)+'/'+(t.profile?.expected||5)).join(' · ')+' / '+desc;
function scoreMixPanel(p,m){
 panelHead(p,'SCORING MIX',windowLabel(m,'POINTS PER GAME BY SHOT VALUE'));
 const list=el('div','mixlist');
 for(const t of m.teams){const r=themed(el('div','mixteam'),t),info=t.profile||{},head=el('div','mixhead');head.append(teamLabel(t),el('b','',fm(info.points)+' PPG'));r.append(head);
  const track=el('div','mixtrack'),vals=[info.twoPoints,info.threePoints,info.ftPoints];if(vals.every(v=>number(v)!==null&&Number(v)>=0)&&vals.reduce((a,b)=>a+Number(b),0)>0){const total=vals.reduce((a,b)=>a+Number(b),0);for(const [i,v] of vals.entries()){const seg=el('span','seg-'+i,Number(v)>=6?Math.round(Number(v))+'%':'');seg.style.width=Number(v)/total*100+'%';seg.title=Math.round(Number(v))+'%';track.append(seg)}}else{track.classList.add('unknown');track.textContent='NO VERIFIED SHOT MIX'}
  const details=el('div','mixdetail');for(const [i,k] of ['twoPPG','threePPG','ftPPG'].entries())details.append(el('span','seg-'+i,['2PT','3PT','FT'][i]+' '+fm(info[k])));r.append(track,details);list.append(r)}p.append(list);
 const v=m.teams.map(t=>t.profile?.threePoints),leader=leaderFor(m,v);panelFoot(p,leader?{team:leader,text:leader.abbr+' '+Math.round(leader.profile.threePoints)+'% OF POINTS FROM THREES'}:v.every(x=>number(x)!==null)?'EVEN THREE-POINT SCORING SHARE':'INSUFFICIENT VERIFIED DATA');
}
function splitHeroPanel(p,m,type){
 const move=type==='move';panelHead(p,move?'BALL MOVEMENT':'TURNOVER PRESSURE',windowLabel(m,move?'CREDITED ASSISTS':'TEAM TURNOVERS'));const body=el('div','split-heroes');
 for(const t of m.teams){const prof=t.profile||{},r=themed(el('div','halfhero'),t);if(move)r.append(img(logo(t),'','ghostmark'));r.append(img(logo(t),t.name,'heromark'),el('b','huge',move?pct(prof.astFg):signed(prof.turnoverMargin)),el('small','heroLabel',move?'ASSISTS / MADE FG':'MARGIN PER GAME'));
  if(move){r.append(el('b','secondary',fm(prof.ast)+' APG'),el('small','detail',val(prof.astTotal)+' AST / '+val(prof.fgTotal)+' FGM'))}
  else{const two=el('div','twonums');for(const [k,lab] of [['forced','OPP TO'],['turnovers','OWN TO']]){const x=el('div','');x.append(el('b','',fm(prof[k])),el('small','',lab));two.append(x)}r.append(two)}
  body.append(r)
 }p.append(body);const [a,h]=m.teams.map(t=>t.profile||{});panelFoot(p,noteCompare(m,move?a.astFg:a.turnoverMargin,move?h.astFg:h.turnoverMargin,v=>'+'+fm(v),move?'PERCENTAGE POINTS AST / FGM':'BETTER TURNOVER MARGIN'));
}
function paintPanel(p,m){
 panelHead(p,'PAINT & TRANSITION',windowLabel(m,'REPORTED POINTS PER GAME'));p.append(teamCompare(m));const list=el('div','paintgroups');
 for(const [key,label] of [['paint','POINTS IN PAINT'],['fast','FAST-BREAK POINTS']]){const group=el('div','paintgroup');group.append(el('h3','',label));const vals=m.teams.map(t=>t.profile?.[key]);const good=vals.every(v=>number(v)!==null&&Number(v)>=0),max=good?Math.max(10,Math.ceil(Math.max(...vals)*1.16/10)*10):null;
 for(const [i,t] of m.teams.entries()){const row=themed(el('div','paintrow'),t),track=el('div','painttrack');if(good&&max){const bar=el('i','');bar.style.width=Number(vals[i])/max*100+'%';track.append(bar)}else track.classList.add('unknown');row.append(el('span','',t.abbr),track,el('b','',fm(vals[i])));group.append(row)}list.append(group)}
 p.append(list);const [a,h]=m.teams.map(t=>t.profile||{});panelFoot(p,noteCompare(m,a.paint,h.paint,v=>'+'+fm(v),'POINTS IN PAINT PER GAME'));
}
function chart(p,points,key,min,max,m,{step=false,pctAxis=false}={}){
 if(!points.length){p.append(el('div','chart-empty','NO VERIFIED PLAY-BY-PLAY DATA'));return}
 const root=el('div','chart'),ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 600 275');svg.setAttribute('preserveAspectRatio','none');
 const create=(tag,attrs,t)=>{const x=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,String(v));if(t!=null)x.textContent=t;svg.append(x);return x};
 const end=Math.max(2880,...points.map(x=>x.index)),X=v=>46+544*v/end,Y=v=>243-(v-min)*227/(max-min||1),ticks=pctAxis?[0,25,50,75,100]:Array.from({length:Math.round((max-min)/Math.max(10,Math.ceil((max-min)/60)*10))+1},(_,i)=>min+i*Math.max(10,Math.ceil((max-min)/60)*10)).filter(x=>x<=max);
 for(const n of ticks){create('line',{x1:46,x2:590,y1:Y(n),y2:Y(n),stroke:'#4f6a7a','stroke-width':.75});create('text',{x:38,y:Y(n)+5,fill:'#b9cbd8','text-anchor':'end','font-size':17},Math.round(n)+(pctAxis?'%':''))}
 let q=1;while(q<=4||2880+(q-4)*300<=end){const sec=q<=4?q*720:2880+(q-4)*300;create('line',{x1:X(sec),x2:X(sec),y1:16,y2:243,stroke:'#4f6a7a','stroke-width':.75});create('text',{x:X(sec)-5,y:267,fill:'#b9cbd8','text-anchor':'end','font-size':17},q<=4?'Q'+q:'OT'+(q-4));q++}
 if(step){let line='M'+X(points[0].index)+' '+Y(points[0][key]);for(let i=1;i<points.length;i++)line+=' H'+X(points[i].index)+' V'+Y(points[i][key]);create('path',{d:line,fill:'none',stroke:tint(m.teams[1]),'stroke-width':3.2,'stroke-linejoin':'round'})}
 else create('polyline',{fill:'none',stroke:tint(m.teams[1]),'stroke-width':3.2,'stroke-linejoin':'round',points:points.map(a=>X(a.index)+','+Y(a[key])).join(' ')});
 const last=points.at(-1);create('circle',{cx:X(last.index),cy:Y(last[key]),r:5.5,fill:tint(m.teams[1])});root.append(svg);p.append(root);
}
function analyticsWin(p,m){
 const [,h]=m.teams;panelHead(p,'WIN PROBABILITY','ESPN MODEL / HOME TEAM THROUGHOUT GAME');const row=themed(el('div','charttop'),h),lead=el('div','');lead.append(img(logo(h),h.name),el('b','',fm(m.win[0]?.chance,0,'%')+' OPENING'));row.append(lead,el('b','',fm(m.win.at(-1)?.chance,0,'%')+' FINAL'));p.append(row);chart(p,m.win,'chance',0,100,m,{pctAxis:true});panelFoot(p,{team:h,text:(h.location||h.abbr).toUpperCase()+' WIN PROBABILITY BY GAME CLOCK'});
}
function analyticsMomentum(p,m){
 const [a,h]=m.teams,homeLead=number(h.box.largestLead),awayLead=number(a.box.largestLead),winner=whoWon(m),large=leaderFor(m,[awayLead,homeLead]);
 panelHead(p,'MOMENTUM TRACKER','POINT DIFFERENTIAL / '+(h.location||h.abbr).toUpperCase()+' MINUS '+(a.location||a.abbr).toUpperCase());
 const head=el('div','charttop'),maxLead=large?Math.max(awayLead,homeLead):null;head.append(el('span','','LARGEST LEAD'),el('b','',large?large.abbr+' '+signed(maxLead,0):'—'));if(large)head.lastChild.style.color=tint(large);p.append(head);
 const vals=m.margin.map(x=>x.margin),min=Math.min(-10,Math.floor(Math.min(0,...vals)/10)*10),max=Math.max(10,Math.ceil(Math.max(0,...vals)/10)*10);chart(p,m.margin,'margin',min,max,m,{step:true});const leadChanges=number(h.box.leadChanges)??number(a.box.leadChanges);const diff=number(a.score)!==null&&number(h.score)!==null?Math.abs(Number(h.score)-Number(a.score)):null;panelFoot(p,winner&&diff!==null?{team:winner,text:'FINAL MARGIN '+signed(diff,0)+(leadChanges!==null?' / '+leadChanges+' LEAD CHANGES':'')}:'FINAL SCORE MARGIN');
}
function renderAnalytics(m,root){
 const post=isPost(m),[a,h]=m.teams,board=el('main','analyticsboard locked-analytics '+(post?'post-analytics':'pre-analytics'));stageTheme(board,m.teams);
 const head=el('section','ahead');head.append(img('../assets/analytics-header/cinematic-nba-1872x92.webp','','ahbg'),img('asset/advanced-analytics-logo.webp','Advanced Analytics Center','brand'));
 const headerTeam=(t,i)=>{const d=themed(el('div','teamhead '+(i?'home':'away')),t),l=img(logo(t),t.name),name=el('span','',t.abbr),v=el('b','',post?t.score:t.record);d.append(...(i?[v,name,l]:[l,name,v]));return d};
 const v=el('div','venue');v.append(el('b','',m.venue.toUpperCase()),el('small','',(m.city?m.city.toUpperCase()+' · ':'')+'NBA'));const phase=el('div','phase',post?'FINAL':'PREGAME'),w=whoWon(m);phase.append(el('small','',post?(w?w.nickname.toUpperCase()+' WIN':'FINAL SCORE'):'TIPOFF '+dateTime(m.kickoff)));if(post&&w)phase.lastChild.style.color=tint(w);head.append(headerTeam(a,0),v,headerTeam(h,1),phase);board.append(head);
 const panels=['away','topcenter','home','bottomleft','bottomcenter','bottomright'].map(id=>{const p=el('section','panel');p.id=id;board.append(p);return p});
 if(post){
  const A=a.box,H=h.box;rolePanel(panels[0],a,m);rolePanel(panels[2],h,m);const frows=[['EFFECTIVE FG %',a.efg,h.efg],['TURNOVER RATE (EST.)',a.toRate,h.toRate],['OFFENSIVE REBOUND RATE',a.orbRate,h.orbRate],['FT MADE / FGA',a.ftr,h.ftr]].map(([label,x,y])=>[label,pct(x),pct(y),x,y]);comparePanel(panels[1],'THE FOUR FACTORS','SHOOTING / BALL SECURITY / REBOUNDING',frows,m,noteCompare(m,a.efg,h.efg,v=>'+'+fm(v),'PERCENTAGE POINTS eFG%'),{bars:true,stripes:true});
  analyticsWin(panels[3],m);analyticsMomentum(panels[4],m);
  comparePanel(panels[5],'SITUATIONAL BASKETBALL','FINAL TEAM COMPARISON / REPORTED BOX SCORE',[['POINTS IN PAINT',A.pointsInPaint,H.pointsInPaint],['OFFENSIVE REBOUNDS',A.offensiveRebounds,H.offensiveRebounds],['TOTAL TURNOVERS',A.totalTurnovers,H.totalTurnovers],['FAST BREAK POINTS',A.fastBreakPoints,H.fastBreakPoints],['PERSONAL FOULS',A.fouls,H.fouls]],m,noteCompare(m,A.pointsInPaint,H.pointsInPaint,v=>'+'+fm(v,0),'POINTS IN THE PAINT'),{stripes:true});
  board.append(el('div','analytics-source','FINAL GAME ANALYTICS / ESPN REPORTED BOX SCORE AND PLAY-BY-PLAY / '+dateLabel(m.date)));
 }else{
  const A=a.profile||{},H=h.profile||{},note=(suffix)=>A.sample===5&&H.sample===5?'LAST 5 GAMES / '+suffix:'VERIFIED '+(A.sample||0)+'/'+(A.expected||5)+' · '+(H.sample||0)+'/'+(H.expected||5)+' / '+suffix;
  comparePanel(panels[0],'POSSESSION EFFICIENCY',note('ESTIMATED PER 100 POSSESSIONS'),[['OFFENSIVE RATING',fm(A.offRating),fm(H.offRating)],['DEFENSIVE RATING',fm(A.defRating),fm(H.defRating)],['NET RATING',signed(A.netRating),signed(H.netRating)]],m,noteCompare(m,A.netRating,H.netRating,v=>'+'+fm(v),'NET RATING ADVANTAGE'));
  scoreMixPanel(panels[1],m);
  const best=leaderFor(m,[A.reboundMargin,H.reboundMargin]);comparePanel(panels[2],'REBOUND BATTLE',note('REBOUNDS PER GAME'),[['OFFENSIVE REBOUNDS',fm(A.oreb),fm(H.oreb)],['DEFENSIVE REBOUNDS',fm(A.dreb),fm(H.dreb)],['REBOUND MARGIN',signed(A.reboundMargin),signed(H.reboundMargin)]],m,best?{team:best,text:best.abbr+' '+signed(best.profile.reboundMargin)+' REBOUND MARGIN PER GAME'}:number(A.reboundMargin)!==null&&number(H.reboundMargin)!==null?'EVEN REBOUND MARGIN':'INSUFFICIENT VERIFIED DATA');
  splitHeroPanel(panels[3],m,'move');splitHeroPanel(panels[4],m,'turnovers');paintPanel(panels[5],m);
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
