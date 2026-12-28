// Approved December 28 NBA cinematic package. Derived only from ESPN data and preserved court art.
// Existing live wings and analytics continue to own their lineup/shot/stat engines.
import {competition,phaseOf,orderedPlays,summary,buildModel,standings,cdn,code} from './cbb-model.mjs';
export const number=v=>v===null||v===undefined||v===''||v==='—'||!Number.isFinite(Number(v))?null:Number(v);
const id=v=>String(v??'');
export const periodLabel=q=>q===1?'1H':q===2?'2H':q>2?'OT'+(q-2):'—';
const pk=p=>Number(p?.period?.number)||null;
export function athletes(j){
 const map=new Map();
 for(const t of j.boxscore?.players||[])for(const g of t.statistics||[])for(const p of g.athletes||[]){const a=p.athlete;if(a?.id)map.set(id(a.id),{id:id(a.id),name:a.displayName||a.fullName||'',photo:cdn(a.headshot?.href),jersey:a.jersey||'',team:id(t.team?.id),starter:p.starter===true,stats:Object.fromEntries((g.labels||[]).map((k,i)=>[k,p.stats?.[i]]))});}
 return map;
}
export function classifyPlay(p,roster=new Map()){
 const t=String(p?.type?.text||''),detail=String(p?.text||''),raw=t+' '+detail;
 const actors=(p?.participants||[]).map(x=>roster.get(id(x.athlete?.id))||null);
 const first=actors[0]||null,second=actors[1]||null;
 let team=id(p?.team?.id),actor=first,other=null,kind='neutral',title=(t||'PLAY UPDATE').toUpperCase(),credited=false;
 const attempt=number(p.pointsAttempted),scored=p.scoringPlay===true?number(p.scoreValue):0;
 if(/^End Game$/i.test(t)){title='FINAL';kind='status';actor=null}
 else if(/^End Period$/i.test(t)){title='HALF BREAK';kind='status';actor=null}
 else if(/challenge|replay|review/i.test(t)){title=/overturned/i.test(raw)?'CALL OVERTURNED':/stands|confirmed/i.test(raw)?'CALL STANDS':'REPLAY REVIEW';kind='status';actor=null}
 else if(/timeout/i.test(t)){title='TIMEOUT';kind='status';actor=null}
 else if(/substitution/i.test(t)){title='SUBSTITUTION';kind='status';other=second}
 else if(/jump ?ball/i.test(t)){title='JUMP BALL';kind='status';other=second}
 else if(/ejection/i.test(t)){title='EJECTION';kind='foul'}
 else if(/injury/i.test(t)){title='INJURY STOPPAGE';kind='status'}
 else if(/goaltending|basket interference/i.test(t)){title=/goaltend/i.test(t)?'GOALTENDING':'BASKET INTERFERENCE';kind='foul'}
 else if(/lane violation/i.test(t)){title='LANE VIOLATION';kind='foul'}
 else if(p.shootingPlay===true&&[1,2,3].includes(attempt)){
  if(/\bblocks?\b/i.test(detail)&&scored===0){kind='block';title='BLOCK';actor=second;other=first;credited=!!actor;if(actor)team=actor.team;else team='';}
  else if(attempt===1){kind=scored===1?'make':'miss';title=scored===1?'FREE THROW':'MISSED FREE THROW'}
  else if(scored===attempt){kind='make';title=attempt===3?'THREE POINTER':/dunk/i.test(raw)?'DUNK':'TWO POINTS'}
  else if(scored===0){kind='miss';title=attempt===3?'MISSED THREE':'MISSED TWO'}
 }
 else if(/^Steal$/i.test(t)){kind='steal';title='STEAL';credited=!!actor;if(actor)team=actor.team}
 else if(/^Block Shot$/i.test(t)){kind='block';title='BLOCK';credited=!!actor;if(actor)team=actor.team}
 else if(/rebound/i.test(t)){kind=/offensive/i.test(t)?'oreb':'dreb';title=(actor?'':'TEAM ')+(kind==='oreb'?'OFFENSIVE REBOUND':'DEFENSIVE REBOUND')}
 else if(/turnover|traveling|shot clock violation|double dribble/i.test(raw)){
  if(/\bsteals?\b/i.test(detail)){kind='steal';title='STEAL';actor=second;other=first;credited=!!actor;if(actor)team=actor.team;else team=''}
  else{kind='turnover';title=/shot clock/i.test(raw)?'SHOT CLOCK VIOLATION':/offensive foul/i.test(raw)?'OFFENSIVE FOUL TURNOVER':'TURNOVER'}
 }
 else if(/foul/i.test(t)){kind='foul';title=t.toUpperCase()}
 if(actor&&kind!=='jumpball'&&!team)team=actor.team;
 return {kind,title,detail,actor,other,actors,team,attempt,scored,credited,period:pk(p),key:id(p.id||p.sequenceNumber)};
}
const statKeys=['points','fg','fga','three','threeA','ft','fta','reb','ast','to','stl','blk'];
const blank=()=>Object.fromEntries(statKeys.map(k=>[k,0]));
const playerBlank=()=>({points:0,reb:0,ast:0});
const exactScore=v=>Number.isInteger(number(v))&&Number(v)>=0?Number(v):null;
export function breakScope(j){
 const c=competition(j,j.header.id);if(c.status?.type?.state!=='in')return null;
 const p=orderedPlays(j).at(-1),q=pk(p),reported=number(c.status?.period);
 if(phaseOf(c)==='half'||(/^End Period$/i.test(p?.type?.text||'')&&q===1&&!(reported>1)))return {periods:[1],label:'HALFTIME',subtitle:'FIRST HALF',next:'SECOND HALF COMING UP'};
 if(/^End Period$/i.test(p?.type?.text||'')&&q>=2&&!(reported>q)){
  const a=exactScore(p.awayScore),h=exactScore(p.homeScore);
  if(a!==null&&a===h)return {periods:[q],label:q===2?'END OF REGULATION':'END OF OVERTIME',subtitle:q===2?'SECOND HALF':'OVERTIME '+(q-2),next:q===2?'OVERTIME COMING UP':'NEXT OVERTIME COMING UP'};
 }
 return null;
}
export function periodStats(j,periods){
 const c=competition(j,j.header.id),teams=['away','home'].map(side=>c.competitors.find(t=>t.homeAway===side));
 const map=new Map(teams.map(t=>[id(t.id),blank()])),roster=athletes(j),players=new Map(),seen=new Set();let scoringComplete=true;
 const plays=orderedPlays(j).filter(p=>periods.includes(pk(p)));
 const player=(a,k,d=1)=>{if(!a?.id||!map.has(a.team))return;let row=players.get(a.id)||{...a,...playerBlank()};row[k]+=d;players.set(a.id,row)};
 for(const p of plays){
  const key=id(p.id||p.sequenceNumber);if(key&&seen.has(key))continue;if(key)seen.add(key);
  const event=classifyPlay(p,roster),rawTeam=id(p.team?.id),s=map.get(rawTeam),def=map.get(event.team),shooter=event.actors[0];
  if(p.scoringPlay===true&&(!s||![1,2,3].includes(event.scored)))scoringComplete=false;
  if(p.shootingPlay===true&&s&&[1,2,3].includes(event.attempt)){
   if(event.attempt===1){s.fta++;if(event.scored===1)s.ft++;}
   else{s.fga++;if(event.attempt===3)s.threeA++;if(event.scored===event.attempt){s.fg++;if(event.attempt===3)s.three++;if(/\bassists?\b/i.test(p.text||'')&&event.actors[1]?.team===rawTeam){s.ast++;player(event.actors[1],'ast');}}}
   if(event.scored===event.attempt){s.points+=event.scored;player(shooter,'points',event.scored);}
  }else if(p.scoringPlay===true)scoringComplete=false;
  if((event.kind==='oreb'||event.kind==='dreb')&&s&&event.actor?.team===rawTeam){s.reb++;player(event.actor,'reb')}
  if(event.kind==='turnover'&&s)s.to++;
  if(event.kind==='steal'&&def&&event.credited)def.stl++;
  if(event.kind==='block'&&def&&event.credited)def.blk++;
 }
 const complete=periods.every(q=>plays.some(p=>pk(p)===q&&/^End Period$/i.test(p.type?.text||'')))&&scoringComplete;
 const verified=complete&&teams.every(t=>{const a=periods.map(q=>exactScore(t.linescores?.[q-1]?.displayValue??t.linescores?.[q-1]?.value));return a.every(v=>v!==null)&&a.reduce((x,y)=>x+y,0)===map.get(id(t.id)).points;});
 const line=teams.map(t=>{const s=map.get(id(t.id)),off=Array.from(players.values()).filter(p=>p.team===id(t.id));const max=Math.max(0,...off.map(p=>p.points));return {...s,team:id(t.id),leaders:off.filter(p=>max>0&&p.points===max).sort((a,b)=>b.reb-a.reb||b.ast-a.ast||a.id.localeCompare(b.id))}});
 const fmt=(a,b)=>b>0?`${a}/${b} · ${Math.round(100*a/b)}%`:`${a}/${b} · —`;
 const rows=[['POINTS',s=>s.points],['FG',s=>fmt(s.fg,s.fga)],['3PT',s=>fmt(s.three,s.threeA)],['FT',s=>fmt(s.ft,s.fta)],['PLAYER REB (PBP)',s=>s.reb],['ASSISTS (PBP)',s=>s.ast],['TURNOVERS',s=>s.to],['STEALS',s=>s.stl],['BLOCKS',s=>s.blk]].map(([label,f])=>({label,values:line.map(s=>verified?f(s):'—')}));
 return {verified,rows,teams:line,leaders:line.map(t=>verified?t.leaders:[])};
}
const pair=v=>typeof v==='string'&&/^\d+-\d+$/.test(v)?v.split('-').map(Number):[null,null];
const sum=(...xs)=>xs.every(Number.isFinite)?xs.reduce((a,b)=>a+b,0):null;
const scale=(a,s)=>Number.isFinite(a)?a*s:null;
const ratio=(a,b,f=1)=>Number.isFinite(a)&&Number.isFinite(b)&&b>0?a/b*f:null;
export function boxMetrics(b={}){
 const [fg,fga]=pair(b['fieldGoalsMade-fieldGoalsAttempted']),[three,threeA]=pair(b['threePointFieldGoalsMade-threePointFieldGoalsAttempted']),[ft,fta]=pair(b['freeThrowsMade-freeThrowsAttempted']);const two=Number.isFinite(fg)&&Number.isFinite(three)?fg-three:null,twoA=Number.isFinite(fga)&&Number.isFinite(threeA)?fga-threeA:null;
 return {fg,fga,three,threeA,ft,fta,two,twoA,oreb:number(b.offensiveRebounds),dreb:number(b.defensiveRebounds),reb:number(b.totalRebounds),ast:number(b.assists),to:number(b.totalTurnovers),paint:number(b.pointsInPaint),fast:number(b.fastBreakPoints)};
}
export function recentEntries(j,t){
 const date=Date.parse(j.header?.competitions?.[0]?.date);return (j.lastFiveGames?.find(x=>id(x.team?.id)===id(t.id))?.events||[]).filter(x=>/^\d{5,15}$/.test(id(x.id))&&id(x.id)!==id(j.header.id)&&Number.isFinite(Date.parse(x.gameDate))&&Date.parse(x.gameDate)<date&&['W','L'].includes(x.gameResult)&&[id(x.homeTeamId),id(x.awayTeamId)].includes(id(t.id))).sort((a,b)=>Date.parse(a.gameDate)-Date.parse(b.gameDate)).slice(-5).map(x=>({id:id(x.id),date:x.gameDate,result:x.gameResult,opp:code(x.opponent?.abbreviation),logo:cdn(x.opponentLogo||x.opponent?.logo),home:id(x.homeTeamId)===id(t.id),score:exactScore(id(x.homeTeamId)===id(t.id)?x.homeTeamScore:x.awayTeamScore),oppScore:exactScore(id(x.homeTeamId)===id(t.id)?x.awayTeamScore:x.homeTeamScore)}));
}
const aggregate=(items,k)=>items.length&&items.every(x=>Number.isFinite(x[k]))?items.reduce((a,b)=>a+b[k],0):null;
export function recentProfile(entries,verifiedSummaries,team){
 // Explicit full sample requirement. Missing summary never silently becomes zero or a smaller denominator.
 if(!entries.length)return {sample:0};let data=[];
 for(const e of entries){const j=verifiedSummaries.get(e.id);if(!j)continue;try{const c=competition(j,e.id);if(phaseOf(c)!=='post'||Date.parse(c.date)!==Date.parse(e.date))continue;const t=c.competitors.find(x=>id(x.id)===id(team)),opp=c.competitors.find(x=>id(x.id)!==id(team));if(!t||!opp||exactScore(t.score)!==e.score||exactScore(opp.score)!==e.oppScore)continue;const a=boxMetrics(standings(j,t)),b=boxMetrics(standings(j,opp));data.push({a,b,score:e.score,oppScore:e.oppScore,poss:ratio(sum(sum(a.fga,scale(a.fta,.44),scale(a.oreb,-1),a.to),sum(b.fga,scale(b.fta,.44),scale(b.oreb,-1),b.to)),2)})}catch{}}
 const result={sample:data.length,expected:entries.length};if(data.length!==entries.length)return result;
 const a=data.map(x=>x.a),b=data.map(x=>x.b),total=k=>aggregate(a,k),op=k=>aggregate(b,k),p=aggregate(data,'poss'),score=aggregate(data,'score'),opp=aggregate(data,'oppScore');
 return {...result,points:ratio(score,data.length),allowed:ratio(opp,data.length),offRating:ratio(score,p,100),defRating:ratio(opp,p,100),netRating:Number.isFinite(ratio(score,p,100))&&Number.isFinite(ratio(opp,p,100))?ratio(score-opp,p,100):null,
 fgPct:ratio(total('fg'),total('fga'),100),twoPct:ratio(total('two'),total('twoA'),100),threePct:ratio(total('three'),total('threeA'),100),threeMix:ratio(total('threeA'),total('fga'),100),twoA:total('twoA'),threeA:total('threeA'),
 efg:ratio(sum(total('fg'),scale(total('three'),.5)),total('fga'),100),oppEfg:ratio(sum(op('fg'),scale(op('three'),.5)),op('fga'),100),astTo:ratio(total('ast'),total('to')),astFg:ratio(total('ast'),total('fg'),100),ast:ratio(total('ast'),data.length),turnovers:ratio(total('to'),data.length),forced:ratio(op('to'),data.length),
 oreb:ratio(total('oreb'),data.length),dreb:ratio(total('dreb'),data.length),reb:ratio(total('reb'),data.length),reboundMargin:Number.isFinite(total('reb'))&&Number.isFinite(op('reb'))?ratio(total('reb')-op('reb'),data.length):null,astTotal:total('ast'),fgTotal:total('fg'),turnoverMargin:Number.isFinite(op('to'))&&Number.isFinite(total('to'))?ratio(op('to')-total('to'),data.length):null,twoPPG:ratio(scale(total('two'),2),data.length),threePPG:ratio(scale(total('three'),3),data.length),ftPPG:ratio(total('ft'),data.length),orbRate:ratio(total('oreb'),sum(total('oreb'),op('dreb')),100),twoPoints:ratio(scale(total('two'),2),score,100),threePoints:ratio(scale(total('three'),3),score,100),ftPoints:ratio(total('ft'),score,100),paint:ratio(total('paint'),data.length),fast:ratio(total('fast'),data.length)};
}
function lastPlayers(j,team){
 if(!j)return [];return Array.from(athletes(j).values()).filter(p=>p.team===id(team)&&number(p.stats.PTS)!==null&&number(p.stats.MIN)!==0&&!/^0:00$/.test(p.stats.MIN||''));
}
const rank=arr=>arr.slice().sort((a,b)=>(number(b.stats.PTS)??-1)-(number(a.stats.PTS)??-1)||(number(b.stats.REB)??-1)-(number(a.stats.REB)??-1)||(number(b.stats.AST)??-1)-(number(a.stats.AST)??-1)||a.id.localeCompare(b.id));
export function supports(arr,exclude){
 return arr.filter(p=>p.id!==exclude&&number(p.stats.PTS)!==null&&number(p.stats.REB)!==null).sort((a,b)=>(Number(b.stats.PTS)+Number(b.stats.REB))-(Number(a.stats.PTS)+Number(a.stats.REB))||Number(b.stats.PTS)-Number(a.stats.PTS)||(number(b.stats.AST)??-1)-(number(a.stats.AST)??-1)).slice(0,3);
}
function seasonLeader(j,t){
 const r=j.leaders?.find(x=>id(x.team?.id)===id(t.id))?.leaders?.find(x=>x.name==='pointsPerGame')?.leaders?.[0],a=r?.athlete;
 return a?.id?{id:id(a.id),name:a.displayName,photo:cdn(a.headshot?.href),ppg:r.displayValue,fg:r.statistics?.find(x=>x.name==='fieldGoalPct')?.displayValue,ft:r.statistics?.find(x=>x.name==='freeThrowPct')?.displayValue}:null;
}
const timeOf=p=>{const q=pk(p),clock=p.clock?.displayValue;if(!q||typeof clock!=='string')return null;const m=clock.match(/^(\d+):(\d{2})(?:\.\d+)?$/);const total=m?Number(m[1])*60+Number(m[2]):/^\d+(?:\.\d+)?$/.test(clock)?Number(clock):NaN;if(!Number.isFinite(total))return null;const duration=q<=2?1200:300;return total<=duration?(q<=2?(q-1)*1200:2400+(q-3)*300)+duration-total:null};
export function gameStory(j,team){
 const c=competition(j,j.header.id),tid=id(team),t=c.competitors.find(x=>id(x.id)===tid),side=t?.homeAway,opp=c.competitors.find(x=>id(x.id)!==tid),roster=athletes(j);if(!side||!opp)return {moments:[],decisions:[]};
 const short=(tm)=>code(tm.team?.abbreviation)||tm.team?.abbreviation||'TEAM';
 const points=p=>side==='home'?[exactScore(p.homeScore),exactScore(p.awayScore)]:[exactScore(p.awayScore),exactScore(p.homeScore)];
 const scoreLabel=s=>s.every(v=>v!==null)?s.join('–'):'—';
 const marginTag=(s,final=false)=>{if(!s.every(v=>v!==null))return 'SCORE NOT REPORTED';const diff=s[0]-s[1];return diff===0?(final?'TIE':'TIED'):(diff>0?(final?'WIN BY ':'LEAD BY '):(final?'LOSS BY ':'TRAIL BY '))+Math.abs(diff)};
 const make=(p,label,tag='')=>{const s=points(p);return {id:id(p.id),period:pk(p),clock:p.clock?.displayValue,label,score:scoreLabel(s),tag:tag||marginTag(s),detail:p.text,time:timeOf(p)}};
 let ends=[],decisions=[],run={team:'',points:0,start:null},best=null,tally=new Map(),seen=new Set();
 for(const p of orderedPlays(j)){
  const k=id(p.id||p.sequenceNumber);if(k&&seen.has(k))continue;if(k)seen.add(k);
  const e=classifyPlay(p,roster),s=points(p),rawTeam=id(p.team?.id);
  if(/^End Period$/i.test(p.type?.text||'')){ends.push(make(p,pk(p)===1?'HALFTIME':pk(p)===2?'END OF REGULATION':'OT'+(pk(p)-2)+' END'))}
  if(e.scored&&[1,2,3].includes(e.scored)&&rawTeam){tally.set(rawTeam,(tally.get(rawTeam)||0)+e.scored);if(run.team!==rawTeam)run={team:rawTeam,points:0,start:p};run.points+=e.scored;if(!best||run.points>best.points)best={...run,end:p};}
  if(rawTeam===tid&&/timeout|challenge|substitution/i.test(p.type?.text||'')){
   const title=/timeout/i.test(p.type.text)?'TIMEOUT':/challenge/i.test(p.type.text)?e.title:'SUBSTITUTION',previous=decisions.at(-1);
   if(title==='SUBSTITUTION'&&previous?.label===title&&previous.clock===p.clock?.displayValue&&previous.period===pk(p)){previous.detail+=' · '+p.text;previous.count++;continue;}
   const choice=make(p,title);choice.count=1;decisions.push(choice);
  }
 }
 const finals=[exactScore(t.score),exactScore(opp.score)];
 const final=phaseOf(c)==='post'&&finals.every(v=>v!==null)?{label:'FINAL',score:scoreLabel(finals),tag:marginTag(finals,true),period:null,clock:'',time:Math.max(2400,...ends.map(e=>e.time||0)),detail:'ESPN FINAL SCORE'}:null;
 const timeouts=decisions.filter(d=>d.label==='TIMEOUT'),challenge=decisions.find(d=>d.label!=='SUBSTITUTION'&&d.label!=='TIMEOUT'),sub=decisions.find(d=>d.label==='SUBSTITUTION'&&d.period>=2&&d.clock!=='20:00')||decisions.find(d=>d.label==='SUBSTITUTION');
 const laterTimeout=timeouts.find(d=>d.period>=2)||timeouts.at(-1);
 const q1=ends.find(m=>m.period===1),half=null;
 if(q1){const s=periodStats(j,[1]),st=s.teams.find(r=>r.team===tid);if(s.verified&&st?.three>0)q1.tag=st.three+' MADE THREES'}
 const first=finals.every(v=>v!==null)&&finals[0]<finals[1]&&timeouts[0]?{...timeouts[0],label:periodLabel(timeouts[0].period)+' '+timeouts[0].clock,tag:'FIRST TIMEOUT'}:q1;
 const runMoment=best&&best.points>=8&&tally.get(tid)===finals[0]&&tally.get(id(opp.id))===finals[1]?make(best.end,periodLabel(pk(best.end))+' '+(best.end.clock?.displayValue||'—'),best.points+'–0 '+short(best.team===tid?t:opp)+' RUN'):null;
 let keep=[first,runMoment,final].filter(Boolean);if(keep.length<4)for(const end of ends){if(!keep.some(x=>x.id&&x.id===end.id)){keep.push(end);if(keep.length===4)break}}
 keep.sort((a,b)=>(a.time??0)-(b.time??0));keep=keep.slice(0,4);
 const sel=Array.from(new Set([timeouts[0],challenge||laterTimeout,sub].filter(Boolean))).sort((a,b)=>(a.time??0)-(b.time??0));
 const ps=lastPlayers(j,team),bench=ps.filter(p=>!p.starter).map(p=>number(p.stats.PTS));return {moments:keep,decisions:sel,bench:bench.length&&bench.every(Number.isFinite)?bench.reduce((a,b)=>a+b,0):null};
}
const recentCache=new Map();
export async function preContext(j,{full=true,fetchSummary=summary}={}){
 const c=competition(j,j.header.id),order=['away','home'].map(s=>c.competitors.find(t=>t.homeAway===s)),entries=order.map(t=>recentEntries(j,t));
 const unique=[...new Set(entries.flatMap(e=>full?e.map(x=>x.id):e.slice(-1).map(x=>x.id)))];
 const jobs=await Promise.all(unique.map(async x=>{try{const v=recentCache.get(x)||await fetchSummary(x);const cc=competition(v,x);if(phaseOf(cc)!=='post')return [x,null];recentCache.set(x,v);return [x,v]}catch{return [x,null]}}));
 const map=new Map(jobs.filter(x=>x[1]));
 return order.map((t,i)=>{const list=entries[i],last=list.at(-1),prior=last?map.get(last.id):null,valid=prior&&recentProfile([last],map,t.id).sample===1;
  const leader=seasonLeader(j,t);const prev=valid?lastPlayers(prior,t.id):[];
  const inj=j.injuries?.find(x=>id(x.team?.id)===id(t.id));
  return {id:id(t.id),leader,recent:list,profile:recentProfile(list,map,t.id),last:valid?last:null,supports:supports(prev,leader?.id),injuries:inj?inj.injuries?.map(x=>({name:x.athlete?.displayName,status:x.status})).filter(x=>x.name&&x.status)||[]:null,splitRecord:t.record?.find(x=>x.type===(i?'home':'road')||(!i&&x.type==='away'))?.summary||null,prediction:([j.predictor?.awayTeam,j.predictor?.homeTeam].find(x=>id(x?.id)===id(t.id))?.gameProjection??null)};
 });
}
export async function cinematicGame(j,{fullPre=true,fetchSummary=summary}={}){
 const c=competition(j,j.header.id),phase=phaseOf(c),base=buildModel(j,j.header.id);
 let pre=phase==='pre'?await preContext(j,{full:fullPre,fetchSummary}):null;
 const teams=base.teams.map((t,i)=>({...t,location:c.competitors.find(x=>id(x.id)===id(t.id))?.team?.location||'',nickname:c.competitors.find(x=>id(x.id)===id(t.id))?.team?.name||t.abbr,
 ...(pre?.[i]||{}),boxMetrics:boxMetrics(t.box),gamePlayers:phase==='post'?rank(lastPlayers(j,t.id)):[],story:phase==='post'?gameStory(j,t.id):null}));
 // Use actual game-clock timestamps, not play indices; never derive a probability.
 const clock=new Map(orderedPlays(j).map(p=>[id(p.id),timeOf(p)]));
 const wp=(j.winprobability||[]).map(p=>({index:clock.get(id(p.playId)),chance:scale(number(p.homeWinPercentage),100)})).filter(p=>Number.isFinite(p.index)&&Number.isFinite(p.chance)&&p.chance>=0&&p.chance<=100).sort((a,b)=>a.index-b.index);
 const margin=orderedPlays(j).map(p=>({index:timeOf(p),margin:exactScore(p.homeScore)!==null&&exactScore(p.awayScore)!==null?Number(p.homeScore)-Number(p.awayScore):null})).filter(p=>Number.isFinite(p.index)&&Number.isFinite(p.margin)).sort((a,b)=>a.index-b.index);
 return {...base,teams,phase,date:c.date,kickoff:c.date,win:wp,margin,source:j};
}
