
const arr=x=>Array.isArray(x)?x:[];
const id=x=>String(x??'');
const num=x=>x===null||x===undefined||x===''?null:Number.isFinite(Number(x))?Number(x):null;
export const ROLES=Object.freeze(['top-left','top-right','left-wing','right-wing','analytics']);
export const NFL_KINDS=Object.freeze(['touchdown','fieldgoal','pick6','safety','interception','fumble','downs','twoPoint','blockedKick']);
export const NBA_THRESHOLDS=Object.freeze([40,50,60,70,80,90,100]);
export const RUN_THRESHOLDS=Object.freeze([15,20,25,30]);
const PRIORITY={gameWinner:100,record:95,quarterBuzzer:85,halfBuzzer:85,pick6:80,touchdown:80,goAhead:76,tie:75,points:70,run:65,fieldgoal:60,safety:60,interception:58,fumble:58,downs:58,twoPoint:55,blockedKick:55,final:50,half:45,break:44,ot:43,start:30,intro:20};
export const LABELS=Object.freeze({touchdown:['TOUCHDOWN','TOUCH','DOWN'],fieldgoal:['FIELD GOAL','FIELD','GOAL'],pick6:['PICK SIX','PICK','SIX'],safety:['SAFETY','SAFETY','DEFENSE'],interception:['INTERCEPTION','DEFENSE','PICK OFF'],fumble:['FUMBLE RECOVERY','FUMBLE','RECOVERY'],downs:['TURNOVER ON DOWNS','TURNOVER','ON DOWNS'],twoPoint:['TWO-POINT CONVERSION','TWO POINT','CONVERSION'],blockedKick:['BLOCKED KICK','BLOCKED','KICK'],gameWinner:['GAME WINNER','GAME','WINNER'],quarterBuzzer:['QUARTER BUZZER-BEATER','BEAT THE','BUZZER'],halfBuzzer:['HALFTIME BUZZER-BEATER','BEAT THE','BUZZER'],goAhead:['GO-AHEAD BASKET','TAKE THE','LEAD'],tie:['GAME TYING BASKET','TIE','GAME']});
export function seconds(v){
 if(typeof v==='number')return Number.isFinite(v)&&v>=0?v:null;
 const s=id(v).trim(),m=s.match(/^(\d+):([0-5]\d(?:\.\d+)?)$/);
 return m?+m[1]*60+ +m[2]:/^\d+(?:\.\d+)?$/.test(s)?+s:null;
}
function playClock(p){return seconds(p?.clock?.displayValue??p?.clock?.value)}
function period(p){return num(p?.period?.number??p?.period)}
function comp(d){return d?.header?.competitions?.[0]||{}}
function status(d){return comp(d).status||{}}
function teams(d){
 const ts=arr(comp(d).competitors).map(c=>({...c.team,id:id(c.team?.id??c.id),side:c.homeAway,score:num(c.score?.value??c.score),linescores:arr(c.linescores).map(x=>num(x?.displayValue??x?.value)),winner:c.winner===true}));
 return ts.length===2&&ts.every(t=>t.id&&['home','away'].includes(t.side))&&ts[0].side!==ts[1].side?ts:[];
}
const scoreFor=(p,t)=>num(p?.[t?.side+'Score']);
const teamBy=(ts,tid)=>ts.find(t=>t.id===id(tid));
const other=(ts,tid)=>ts.find(t=>t.id!==id(tid));
const textOf=p=>id(p?.text||p?.shortText||p?.type?.text);
const disallowed=p=>/\bno play\b|\bnullified\b|\boverturned\b|\bno touchdown\b|\bno basket\b|\bno score\b/i.test(textOf(p));
function order(p){
 const n=num(p.sequenceNumber);if(n!==null)return n;
 const v=id(p.id);return /^\d+$/.test(v)&&Number.isSafeInteger(Number(v))?Number(v):0;
}
function actualPlays(d,league){
 const rows=league==='nfl'?[...arr(d.drives?.previous).flatMap(q=>arr(q.plays)),...arr(d.drives?.current?.plays),...arr(d.plays)]:arr(d.plays);
 return [...new Map(rows.filter(p=>p?.id).map(p=>[id(p.id),p])).values()].sort((a,b)=>order(a)-order(b));
}
function roster(d,tid){
 const members=arr(d?.boxscore?.players).filter(q=>id(q.team?.id)===id(tid)).flatMap(q=>arr(q.statistics).flatMap(s=>arr(s.athletes).map(x=>x.athlete).filter(Boolean)));
 return [...new Map(members.filter(a=>a.id).map(a=>[id(a.id),a])).values()];
}
function player(d,p,tid,league,rolePattern,creditedName){
 const members=roster(d,tid);
 let a;
 if(league==='nba')a=members.find(x=>id(x.id)===id(p?.participants?.[0]?.athlete?.id));
 else{
  const part=arr(p?.participants).find(x=>rolePattern?.test(id(x.type?.text??x.type?.name??x.role??x.type)));
  a=members.find(x=>id(x.id)===id(part?.athlete?.id));
  if(!a&&creditedName){
   const norm=s=>id(s).toLowerCase().replace(/[^a-z0-9]/g,'');
   const matches=members.filter(x=>{const names=[x.displayName,x.fullName,x.shortName].filter(Boolean);return names.some(n=>{const w=n.replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/i,'').split(/\s+/);return norm(n)===norm(creditedName)||norm(w[0]?.[0]+w.slice(1).join(' '))===norm(creditedName)||norm(w.join(' '))===norm(creditedName)})});
   if(matches.length===1)a=matches[0];
  }
 }
 return a?{id:id(a.id),name:a.displayName||a.fullName||a.shortName,face:/^https:\/\/a\.espncdn\.com\/i\/headshots\//.test(a.headshot?.href||'')?a.headshot.href:/^\d+$/.test(id(a.id))?'https://a.espncdn.com/i/headshots/'+league+'/players/full/'+a.id+'.png':''}:null;
}
function event(kind,p,tid,ts,extra={}){
 const t=teamBy(ts,tid);if(!t||!p?.id)return null;
 return {id:kind+':'+id(p.id),playId:id(p.id),kind,team:t,teams:ts,period:period(p),clock:playClock(p),clockText:id(p.clock?.displayValue),description:textOf(p),scores:Object.fromEntries(ts.map(x=>[x.side,scoreFor(p,x)])),wallAt:Date.parse(p.wallclock??p.wallClock??''),...extra};
}
function fresh(e,d,league,now){
 const s=status(d),p=num(s.period),clock=seconds(s.displayClock);
 // A last-period confirmed basket may be published with the final, whose clock is absent.
 if(e.kind==='gameWinner')return !Number.isFinite(e.wallAt)||now-e.wallAt<=120000;
 if(p!==null&&e.period!==null){
  if(p<e.period||p-e.period>1)return false;
  if(p!==e.period){
   if(!['quarterBuzzer','halfBuzzer'].includes(e.kind)||p!==e.period+1)return false;
   if(clock!==null&&clock<(league==='nba'?720:900))return false;
  }
  if(p===e.period&&clock!==null&&e.clock!==null&&e.clock-clock>90)return false;
 }
 // The age is game clock based; wall time guards stale replay in prolonged stoppages.
 if(Number.isFinite(e.wallAt)&&(e.wallAt>now+10000||now-e.wallAt>180000))return false;
 return true;
}
function nflCandidates(d,ts){
 const plays=actualPlays(d,'nfl'),byId=new Map(plays.map(p=>[id(p.id),p])),out=[];
 const coreScoring=arr(d.coreConfirmedEvents).filter(e=>e.kind==='score'&&e.play?.id&&teamBy(ts,e.team)&&Number.isFinite(num(d.scoreboardScores?.[id(e.team)]))&&num(d.scoreboardScores[id(e.team)])===scoreFor(e.play,teamBy(ts,e.team))).map(e=>({...e.play,team:{id:id(e.team)},scoringPlay:true}));
 const scoreRows=[...new Map([...coreScoring,...arr(d.scoringPlays)].filter(p=>p?.id).map(p=>[id(p.id),p])).values()].sort((a,b)=>order(a)-order(b));
 const defenderName=(p,k)=>textOf(p).match(k==='fumble'?/\bRECOVERED\s+by\s+(?:[A-Z]{2,4}-)?(.+?)(?=\s+(?:at|to|for)\b|[,;]|$)/i:k==='interception'?/\bINTERCEPTED\s+by\s+(?:[A-Z]{2,4}-)?(.+?)(?=\s+(?:at|to|for)\b|,|$)/i:/\bBLOCKED\s+by\s+(?:[A-Z]{2,4}-)?(.+?)(?=\s+(?:at|to|for)\b|,|$)/i)?.[1]?.trim();
 const driveFor=new Map(arr(d.drives?.previous).flatMap(q=>arr(q.plays).map(p=>[id(p.id),q])));
 const scoreIncrements=new Map(ts.map(t=>[t.id,0]));
 for(const raw of scoreRows){
  const p={...byId.get(id(raw.id)),...raw},t=teamBy(ts,p.scoringTeam?.id??p.scoringTeamId??p.team?.id);
  if(!t||disallowed(p))continue;
  const v=scoreFor(p,t),prev=scoreIncrements.get(t.id);
  if(v===null||v<prev)continue;
  const delta=v-prev;scoreIncrements.set(t.id,v);
  if(t.score===null||v>t.score||!delta)continue;
  const ty=id(p.type?.text)+' '+id(p.scoringType?.name)+' '+id(p.scoringType?.displayName),txt=textOf(p),summary=ty+' '+txt;
  let kind='',name='',role=null,detail=txt;
  const first=txt.match(/^(.+?)\s+\d+\s*[- ]?(?:Yd|yard)/i)?.[1]?.trim();
  if(/\btouchdown\b/i.test(ty)&&delta>=6&&delta<=8){
   kind=/interception return|pick[\s-]*six|intercepted.*touchdown/i.test(summary)?'pick6':'touchdown';name=first;
   role=/receiver|receiving|scorer|rusher|returner|recover|intercept/i;
  }else if(/\bfield goal\b/i.test(ty)&&!/\bmissed\b|\bno good\b|\bblocked\b/i.test(summary)&&delta===3){kind='fieldgoal';name=first;role=/kicker|placekick/i;}
  else if(/\bsafety\b/i.test(ty)&&delta===2){kind='safety';role=/tackler|defender|sacker/i;}
  else if(/two.point|2.point/i.test(summary)&&/success|good|conversion|succeeds/i.test(summary)&&!/\bfail(?:ed|s)?\b|unsuccessful|no good/i.test(summary)&&delta===2){kind='twoPoint';role=/runner|receiver|scorer/i;name=first;}
  if(!kind)continue;
  const full=byId.get(id(p.id))||p,drive=driveFor.get(id(p.id)),actor=player(d,full,t.id,'nfl',role,name);
  const conversion=(kind==='touchdown'||kind==='pick6')&&(/two.point.*(?:succeeds|successful|good)|run for two.point conversion|pass for two.point conversion/i.test(summary+' '+textOf(full))||delta===8);
  out.push(event(kind,p,t.id,ts,{description:detail,actor,drive:drive?.description||'',combinedConversion:conversion,points:delta}));
 }
 // A conversion recorded as a separate scoring row at the same period/clock belongs to
 // the touchdown, not a second wall takeover. Preserve the reported score and merge details.
 for(const conv of out.filter(e=>e.kind==='twoPoint')){
  const td=out.find(e=>['touchdown','pick6'].includes(e.kind)&&e.team.id===conv.team.id&&e.period===conv.period&&e.clock!==null&&e.clock===conv.clock&&order({id:e.playId})<order({id:conv.playId}));
  if(td){td.combinedConversion=true;td.scores=conv.scores;td.points+=conv.points;td.conversionPlayId=conv.playId;}
 }
 for(let i=out.length-1;i>=0;i--)if(out[i].kind==='twoPoint'&&out.some(e=>e.conversionPlayId===out[i].playId))out.splice(i,1);
 const scoringById=new Set(out.map(e=>e.playId));
 // A drive result plus an explicit opponent end-team confirms possession-changing takeaways.
 // Core entries from the existing confirmed feed may arrive before drive summary.
 const defensive=new Map();
 const findKind=p=>{
  const ty=id(p.type?.text),txt=textOf(p),both=ty+' '+txt;
  if(disallowed(p))return '';
  if(/blocked (?:field goal|punt|kick)|(?:field goal|punt|kick).*blocked/i.test(both)&&!/unblocked/i.test(both))return 'blockedKick';
  if(/interception|intercepted/i.test(ty+' '+txt)&&!/incomplete|no interception/i.test(both))return 'interception';
  if(/fumble recovery\s*\(opponent\)|fumble.*recovered by/i.test(both))return 'fumble';
  if(/turnover on downs/i.test(both))return 'downs';
  return '';
 };
 for(const [index,drive] of arr(d.drives?.previous).entries()){
  const result=id(drive.result),off=id(drive.team?.id),opp=other(ts,off);
  if(!opp||!teamBy(ts,off))continue;
  const next=[...arr(d.drives?.previous),d.drives?.current][index+1];
  const nextTeam=id(next?.team?.id);
  for(const p of arr(drive.plays)){
   if(!p?.id||scoringById.has(id(p.id)))continue;
   const k=findKind(p),start=id(p.start?.team?.id)||off,end=id(p.end?.team?.id);
   if(!k||start!==off)continue;
   if(k==='blockedKick'){
    defensive.set(id(p.id),event(k,p,opp.id,ts,{actor:player(d,p,opp.id,'nfl',/blocker/i,defenderName(p,'blockedKick'))}));continue;
   }
   const matches=k==='interception'&&/\bint\b|interception/i.test(result)||k==='fumble'&&/\bfum(?:ble)?\b/i.test(result)||k==='downs'&&/downs/i.test(result);
   if(!matches||!(end===opp.id||nextTeam===opp.id))continue;
   defensive.set(id(p.id),event(k,p,opp.id,ts,{actor:player(d,p,opp.id,'nfl',/interceptor|recoverer|recovered|tackler/i,defenderName(p,k))}));
  }
  // A final fourth-down non-scoring play followed by a confirmed next possession.
  if(/downs/i.test(result)&&nextTeam===opp.id){
   const candidates=arr(drive.plays).filter(p=>!disallowed(p)&&num(p.start?.down)===4&&p.id);
   const last=candidates.at(-1);
   if(last&&!scoringById.has(id(last.id)))defensive.set(id(last.id),event('downs',last,opp.id,ts));
  }
 }
 for(const p of plays){
  if(!p.id||scoringById.has(id(p.id))||defensive.has(id(p.id)))continue;
  const k=findKind(p),off=id(p.start?.team?.id??p.team?.id),opp=other(ts,off);
  if(k==='blockedKick'&&teamBy(ts,off)&&opp)defensive.set(id(p.id),event(k,p,opp.id,ts,{actor:player(d,p,opp.id,'nfl',/blocker/i,defenderName(p,'blockedKick'))}));
  // On punts/returns the start team may also recover the receiving team's fumble.
  // Require the provider's opponent-recovery type, explicit recovery team text and end team.
  const recovered=teamBy(ts,p.end?.team?.id),code=textOf(p).match(/\bRECOVERED\s+by\s+([A-Z]{2,4})-/)?.[1];
  if(k==='fumble'&&/fumble recovery\s*\(opponent\)/i.test(id(p.type?.text))&&recovered&&code===recovered.abbreviation)defensive.set(id(p.id),event(k,p,recovered.id,ts,{actor:player(d,p,recovered.id,'nfl',/recoverer|recovered/i,defenderName(p,k))}));
 }
 for(const entry of arr(d.coreConfirmedEvents)){
  const p=entry.play,off=id(entry.offense),def=id(entry.defense);
  if(entry.kind!=='turnover'||!p?.id||scoringById.has(id(p.id))||!teamBy(ts,off)||!teamBy(ts,def)||off===def)continue;
  const k=findKind(p);if(k==='interception'||k==='fumble'||k==='downs')defensive.set(id(p.id),event(k,p,def,ts,{actor:player(d,p,def,'nfl',/interceptor|recoverer|recovered|tackler/i,defenderName(p,k))}));
 }
 return [...out,...[...defensive.values()].filter(Boolean)];
}
function NBA(d,ts,verifiedLeagueRecord){
 const plays=actualPlays(d,'nba'),points=new Map(),out=[],baskets=[];
 let score={away:0,home:0},runTeam='',run=0,chain=true,lastLeadChange=null;
 for(const p of plays){
  const t=teamBy(ts,p.team?.id),opp=t&&other(ts,t.id),value=num(p.scoreValue);
  if(p.scoringPlay!==true||!t||![1,2,3].includes(value)||disallowed(p))continue;
  // Require reported score increment to match the claimed points, not a guessed basket.
  const after={away:scoreFor(p,ts.find(x=>x.side==='away')),home:scoreFor(p,ts.find(x=>x.side==='home'))};
  if(after.away===null||after.home===null||after[t.side]-score[t.side]!==value||after[opp.side]!==score[opp.side]||t.score===null||opp.score===null||after[t.side]>t.score||after[opp.side]>opp.score){chain=false;continue}
  if(!chain)continue; // incomplete history or correction: do not synthesize running totals
  const beforeMargin=score[t.side]-score[opp.side],afterMargin=after[t.side]-after[opp.side];
  const actor=player(d,p,t.id,'nba',null,null);
  const candidate=(kind,extra={})=>event(kind,p,t.id,ts,{actor,...extra});
  if(afterMargin>0&&beforeMargin<=0)lastLeadChange={p,actor,t,margin:afterMargin};
  if(afterMargin===0)lastLeadChange=null;
  const pc=playClock(p),per=period(p);
  if(per>=4&&pc!==null&&pc<=10&&value>=2){
   if(beforeMargin<=0&&afterMargin>0)out.push(candidate('goAhead'));
   if(beforeMargin<0&&afterMargin===0)out.push(candidate('tie'));
  }
  if(actor?.id){
   const before=points.get(actor.id)||0,current=before+value;points.set(actor.id,current);
   const threshold=NBA_THRESHOLDS.filter(n=>before<n&&current>=n).at(-1);
   if(threshold)out.push(candidate('points',{id:'points:'+actor.id+':'+threshold,number:current,threshold}));
   if(Number.isInteger(verifiedLeagueRecord)&&verifiedLeagueRecord>=100&&before<=verifiedLeagueRecord&&current>verifiedLeagueRecord)out.push(candidate('record',{id:'record:'+actor.id,number:current,threshold:verifiedLeagueRecord+1}));
  }else if(p.participants?.[0]?.athlete?.id){
   // Preserve exact totals even if roster name/headshot are not yet supplied.
   const a=id(p.participants[0].athlete.id);
   points.set(a,(points.get(a)||0)+value);
  }
  const priorRun=t.id===runTeam?run:0;run=priorRun+value;runTeam=t.id;
  const threshold=RUN_THRESHOLDS.filter(n=>priorRun<n&&run>=n).at(-1);
  if(threshold)out.push(candidate('run',{id:'run:'+id(p.id)+':'+threshold,number:run,threshold,actor:null}));
  baskets.push({p,t,actor});
  score=after;
 }
 if(!chain)return [];
 for(const end of plays.filter(p=>/end period|end of the .*quarter/i.test(id(p.type?.text)+' '+textOf(p))&&playClock(p)===0)){
  const per=period(end);if(![1,2,3].includes(per))continue;
  const last=baskets.filter(b=>period(b.p)===per&&order(b.p)<order(end)).at(-1);
  if(last&&playClock(last.p)===0&&num(last.p.scoreValue)>=2){
   const kind=per===2?'halfBuzzer':'quarterBuzzer';
   out.push(event(kind,last.p,last.t.id,ts,{actor:last.actor,id:kind+':'+id(last.p.id)}));
  }
 }
 const st=status(d),isFinal=st.type?.state==='post'&&st.type?.completed===true&&/final/i.test(st.type?.name||st.type?.description||'');
 if(isFinal&&lastLeadChange&&lastLeadChange.t.score>other(ts,lastLeadChange.t.id).score&&score.home===teamBy(ts,ts.find(t=>t.side==='home').id).score&&score.away===ts.find(t=>t.side==='away').score){
  const {p,t,actor}=lastLeadChange,pc=playClock(p);
  // A last decisive go-ahead basket near the end (not a basket in a blowout lead).
  if(period(p)>=4&&pc!==null&&pc<=10&&num(p.scoreValue)>=2)out.push(event('gameWinner',p,t.id,ts,{actor,id:'winner:'+id(p.id)}));
 }
 return out.filter(Boolean);
}
function phase(kind,ts,extra={}){return {id:'phase:'+kind+':'+(extra.period??''),kind,phase:true,teams:ts,duration:kind==='start'?1000:2300,...extra}}
function phaseState(d,league,ts){
 const s=status(d),st=s.type||{},state=st.state||'',p=num(s.period),c=seconds(s.displayClock);
 const final=state==='post'&&st.completed===true&&/final/i.test(st.name||st.description||'');
 const validScore=ts.every(x=>x.score!==null);
 const tie=validScore&&ts[0].score===ts[1].score;
 const endPeriod=arr(actualPlays(d,league)).some(play=>period(play)===p&&playClock(play)===0&&/end period|end of (the )?.*(quarter|half)/i.test(id(play.type?.text)+' '+textOf(play)));
 const breakConfirmed=state==='in'&&p!==null&&c===0&&(endPeriod||/status_end_period|status_halftime|end of|halftime/i.test(st.name+' '+st.description+' '+st.detail));
 return {state,p,c,final,tie,breakConfirmed,validScore};
}
function noPlayYet(d,league,p){
 const candidates=actualPlays(d,league).filter(x=>period(x)===p);
 return !candidates.some(x=>!/end period|start period|start of|end of|period start|game start|quarter start/i.test(id(x.type?.text)+' '+textOf(x)));
}
function scheduleDate(d){
 const raw=comp(d).date??d.header?.competitions?.[0]?.startDate;
 return typeof raw==='string'?Date.parse(raw):NaN;
}
export function createDetector({league,eventId,verifiedLeagueRecord=null}={}){
 if(!['nfl','nba'].includes(league))throw Error('Unsupported five-board league');
 let previous=null,seen=new Set(),sequence=-Infinity,lastRaw=null;
 function ingest(d,{now=Date.now(),seq=now,recoveryBaseline=false}={}){
  if(id(d?.header?.id)!==id(eventId)||!Number.isFinite(seq)||(!recoveryBaseline&&seq<sequence))return [];
  const ts=teams(d);if(ts.length!==2)return [];
  const st=phaseState(d,league,ts);if(!st.state)return [];
  const candidates=league==='nfl'?nflCandidates(d,ts):NBA(d,ts,verifiedLeagueRecord);
  const selected=[];
  const newSnapshot=recoveryBaseline||seq>sequence;sequence=recoveryBaseline?seq:Math.max(sequence,seq);lastRaw=d;
  // Pre-game intro is schedule-based and not a fake game-start signal. A recent pregame
  // sample can display only in the window before the scheduled time, even on initial load.
  const scheduled=scheduleDate(d);
  const intro=phase('intro',ts,{period:1,startAt:scheduled-30000,scheduled,venue:comp(d).venue?.fullName||d.gameInfo?.venue?.fullName||''});
  if(st.state==='pre'&&Number.isFinite(scheduled)&&now>=intro.startAt&&now<intro.startAt+2300&&!seen.has(intro.id)){
   seen.add(intro.id);selected.push(intro);
  }
  if(!newSnapshot)return selected;
  if(!previous||recoveryBaseline||previous.state==='post'){
   for(const e of candidates)seen.add(e.id);previous=st;return selected;
  }
  if(st.state!=='pre'){
   for(const e of candidates){
    if(seen.has(e.id))continue;
    seen.add(e.id);
    if(fresh(e,d,league,now)&&(st.state==='in'||st.final))selected.push(e);
   }
   let ph=null;
   if(st.final&&st.validScore&&!previous.final){ph=phase('final',ts,{period:st.p,team:st.tie?null:ts.find(t=>t.winner)||ts.reduce((a,b)=>a.score>b.score?a:b),tie:st.tie});}
   else if(st.breakConfirmed&&[1,2,3].includes(st.p)){ph=phase(st.p===2?'half':'break',ts,{period:st.p});}
   else if(st.breakConfirmed&&st.p>=4&&st.tie){ph=phase('ot',ts,{period:st.p+1});}
   else if(st.p!==null&&st.p>=2&&st.p<=4&&st.p!==previous.p&&st.state==='in'&&st.c===(league==='nba'?720:900)&&noPlayYet(d,league,st.p)){ph=phase('start',ts,{period:st.p});}
   if(ph&&!seen.has(ph.id)){seen.add(ph.id);selected.push(ph);}
  }else{for(const e of candidates)seen.add(e.id);}
  previous=st;
  // A single highest-priority event is delivered. Same-play and phase collisions are combined,
  // never queued as additional takeovers. Stale lower-priority events are consumed.
  selected.sort((a,b)=>(PRIORITY[b.kind]||0)-(PRIORITY[a.kind]||0)||order({id:b.playId})-order({id:a.playId}));
  const winner=selected[0];
  if(!winner)return [];
  const related=selected.slice(1).filter(e=>e.playId&&e.playId===winner.playId||e.phase);
  return [{...winner,duration:winner.duration||2400,combined:related.map(e=>({kind:e.kind,number:e.number,period:e.period,team:e.team,phase:e.phase})),...(related.some(e=>e.kind==='twoPoint')?{combinedConversion:true}:{})}];
 }
 function nextIntroAt(){
  if(!lastRaw||previous?.state!=='pre'||seen.has('phase:intro:1'))return null;
  const n=scheduleDate(lastRaw);return Number.isFinite(n)?n-30000:null;
 }
 return {ingest,nextIntroAt};
}
export function confirmedCandidate(event,d,league,verifiedLeagueRecord=null){
 if(!event||event.phase)return event;
 const ts=teams(d);if(ts.length!==2)return null;
 return (league==='nfl'?nflCandidates(d,ts):NBA(d,ts,verifiedLeagueRecord)).find(e=>e.id===event.id)||null;
}
export {nflCandidates,NBA,actualPlays,teams,phaseState,PRIORITY};
