// Review-only NCAA MBB transition and major-moment detector.
// No production receiver or NBA/NFL behavior changes. No record threshold assumed.
import {competition,phaseOf,orderedPlays} from './cbb-model.mjs';
const seconds=c=>{const m=/^(\d{1,2}):(\d{2}(?:\.\d+)?)$/.exec(String(c||''));return m?Number(m[1])*60+Number(m[2]):null};
const integer=v=>v!==null&&v!==undefined&&v!==''&&Number.isInteger(Number(v))?Number(v):null;
const scores=p=>[integer(p?.awayScore),integer(p?.homeScore)];
const equal=(a,b)=>a.every((x,i)=>x===b[i]);
const period=p=>integer(p?.period?.number);
const tId=p=>String(p?.team?.id||'');
const actor=p=>String(p?.participants?.[0]?.athlete?.id||'');
const stamp=p=>String(p?.id||'');
const milestones=[40,50,60,70,80,90,100]; // proposal, not NCAA record claims
const runs=[15,20,25,30]; // proposed major-event levels
export function inspectCbbMoments(summary,eventId){
 const c=competition(summary,eventId),phase=phaseOf(c),teams=['away','home'].map(s=>c.competitors.find(t=>t.homeAway===s)),plays=orderedPlays(summary);
 const moments=[],counts=new Map();let prev=[0,0],runTeam='',run=0,valid=true,lastDecisive=null;
 function push(kind,p,more={}){moments.push({kind,key:kind+':'+(stamp(p)||more.key||''),period:period(p),clock:seconds(p?.clock?.displayValue),playId:stamp(p),...more})}
 for(const p of plays){
  const n=period(p);if(!n||!stamp(p)){valid=false;continue}
  if(p.scoringPlay!==true)continue;
  const id=tId(p),i=teams.findIndex(t=>String(t.team?.id||t.id)===id),points=integer(p.scoreValue);
  if(i<0||points===null||points<1||points>3){valid=false;continue}
  // ESPN score fields occasionally contain a correction on a later non-scoring
  // row. A full scoring-play ledger is accepted only when its totals reconcile
  // against the reported current/final scoreboard. Do not infer a make from a
  // score delta or a play type called MadeFreeThrow.
  const curr=[...prev];curr[i]+=points;
  const a=actor(p),clock=seconds(p.clock?.displayValue),oldLead=prev[i]-prev[1-i],newLead=curr[i]-curr[1-i],ctx={teamId:id,playerId:a||null,points,score:curr};
  const oldRun=runTeam===id?run:0;runTeam=id;run=oldRun+points;
  for(const level of runs)if(oldRun<level&&run>=level)push('unanswered-run',p,{...ctx,level,key:'run:'+stamp(p)+':'+level});
  if(a){const k=id+':'+a,old=counts.get(k)||0,total=old+points;counts.set(k,total);
   for(const level of milestones)if(old<level&&total>=level)push('player-milestone',p,{...ctx,level,key:'pts:'+stamp(p)+':'+level});}
  const scoreAligned=equal(scores(p),curr);
  if(newLead===0)lastDecisive=null;
  else if(newLead>0&&oldLead<=0)lastDecisive=scoreAligned?{...ctx,p}:null;
  if(scoreAligned&&n>=2&&clock!==null&&clock<=10&&oldLead<0&&newLead===0)push('late-tie',p,ctx);
  if(scoreAligned&&n>=2&&clock!==null&&clock<=10&&oldLead<=0&&newLead>0)push('late-go-ahead',p,ctx);
  // Require an actual end-period marker and no subsequent score in that period.
  if(scoreAligned&&points>=2&&clock===0&&n>=1&&!/free throw/i.test(p.text||'')){const after=plays.slice(plays.indexOf(p)+1).filter(x=>period(x)===n);const end=after.findIndex(x=>/End Period|End Game/i.test(x.type?.text||''));if(end>=0&&!after.slice(0,end).some(x=>x.scoringPlay===true))push('buzzer-beater',p,ctx);}
  prev=curr;
 }
 const final=teams.map(t=>integer(t.score));const finalWinner=final[0]>final[1]?0:final[1]>final[0]?1:-1;
 if(phase==='post'&&valid&&finalWinner>=0&&equal(final,prev)&&lastDecisive&&lastDecisive.teamId===String(teams[finalWinner]?.team?.id)&&period(lastDecisive.p)>=2&&seconds(lastDecisive.p.clock?.displayValue)!==null&&seconds(lastDecisive.p.clock.displayValue)<=10)
  push('game-winner',lastDecisive.p,{...lastDecisive,p:undefined,score:final,clock:0});
 // Missing/corrected/conflicting scoring history invalidates counting-based claims.
 return {phase,valid:valid&&(!['live','half','post'].includes(phase)||equal(final,prev)),moments:valid&&equal(final,prev)?moments:[],teams};
}
export function createCbbTransitionDetector(eventId,{introWindow=10000,startClockTolerance=5}={}){
 const seen=new Set(),seenPlays=new Set(),seenMoments=new Set();let prior=null,lastPeriod=0,introDone=false;
 const id=String(eventId);
 function observe(summary,now=Date.now()){
  const c=competition(summary,id),p=phaseOf(c),n=integer(c.status?.period),clock=seconds(c.status?.displayClock),scheduled=Date.parse(c.date||summary.header?.competitions?.[0]?.date),result=[];
  const analysis=inspectCbbMoments(summary,id),playIDs=orderedPlays(summary).map(stamp).filter(Boolean);
  function add(kind,extra={}){const key=id+':'+kind+':'+(extra.period??'')+':'+(extra.key??'');if(seen.has(key))return;seen.add(key);result.push({kind,period:n,clock,...extra,key})}
  if(p==='pre'&&!introDone&&Number.isFinite(scheduled)&&now>=scheduled&&now-scheduled<=introWindow){introDone=true;add('game-start',{period:1,scheduled});}
  if(p==='live'||p==='half'||p==='post')introDone=true;
  // First observation is baseline: never replay historic breaks or scoring moments.
  if(prior!==null){
   if(p==='half'&&prior==='live'&&n===1&&clock===0)add('halftime',{period:1});
   if(p==='live'&&n===2&&lastPeriod<2&&clock!==null&&clock>=1200-startClockTolerance)add('second-half-start',{period:2});
   if(p==='live'&&n>=3&&lastPeriod<n&&clock!==null&&clock>=300-startClockTolerance)add('overtime-start',{period:n});
   if(p==='post'&&['live','half'].includes(prior))add('game-final',{period:n});
   if(analysis.valid)for(const m of analysis.moments){
    const newPeriodEnd=m.kind==='buzzer-beater'&&orderedPlays(summary).some(x=>period(x)===m.period&&/End Period|End Game/i.test(x.type?.text||'')&&!seenPlays.has(stamp(x)));
    if(!seenMoments.has(m.key)&&((!seenPlays.has(m.playId)&&p!=='post')||newPeriodEnd||(m.kind==='game-winner'&&p==='post'&&prior!=='post')))add(m.kind,m);
   }
  }
  if(analysis.valid)analysis.moments.forEach(m=>seenMoments.add(m.key));playIDs.forEach(x=>seenPlays.add(x));if(n)lastPeriod=Math.max(lastPeriod,n);if(p!=='unknown')prior=p;
  return result;
 }
 return {observe};
}
