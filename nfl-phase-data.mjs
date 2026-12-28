import {teamStory,periodStats,explosiveBreakdown} from './nfl-cinematic-data.mjs';
import {currentCoach} from './nfl-cinematic-coaches.mjs';
// Phase-only data derived from ESPN summary. Missing fields remain null.
const list=x=>Array.isArray(x)?x:[];
const id=x=>String(x??'');
const num=x=>x!==null&&x!==undefined&&x!==''&&Number.isFinite(Number(x))?Number(x):null;
const stats=(d,team)=>Object.fromEntries(list(list(d.boxscore?.teams).find(t=>id(t.team?.id)===id(team.id))?.statistics).map(s=>[s.name,s.displayValue??null]));
const eligible=(d,t,group,key)=>{const block=list(list(d.boxscore?.players).find(x=>id(x.team?.id)===id(t.id))?.statistics).find(s=>s.name===group),i=block?.keys?.indexOf(key)??-1;
 return i<0?[]:list(block.athletes).map(a=>({id:id(a.athlete?.id),name:a.athlete?.displayName,headshot:a.athlete?.headshot?.href,jersey:a.athlete?.jersey,value:num(a.stats?.[i]),tag:key,td:num(a.stats?.[block.keys.indexOf(group==='passing'?'passingTouchdowns':group==='receiving'?'receivingTouchdowns':group==='rushing'?'rushingTouchdowns':'__none__')])})).filter(a=>a.id&&a.name&&a.value!==null&&a.value>0).sort((a,b)=>b.value-a.value);};
function uniqueLeaders(d,t,groups,limit){
 const seen=new Set(),out=[];
 for(const [group,key,label] of groups){const best=eligible(d,t,group,key).find(a=>!seen.has(a.id));if(best){out.push({...best,label});seen.add(best.id)}if(out.length===limit)break}
 return out;
}
function total(d,t,group,key){
 const block=list(list(d.boxscore?.players).find(x=>id(x.team?.id)===id(t.id))?.statistics).find(s=>s.name===group),i=block?.keys?.indexOf(key)??-1;
 return i<0?null:num(block.totals?.[i]);
}
const offense=[['passing','passingYards','PASS YDS'],['rushing','rushingYards','RUSH YDS'],['receiving','receivingYards','REC YDS']];
const defense=[['interceptions','interceptions','INT'],['defensive','sacks','SACKS'],['defensive','totalTackles','TACKLES'],['defensive','passesDefended','PASSES DEFENDED']];
export function phaseData(d,event){
 if(id(d?.header?.id)!==id(event))throw Error('Unexpected game');
 const c=d.header?.competitions?.[0];const competitors=['away','home'].map(side=>list(c?.competitors).find(x=>x.homeAway===side));
 if(competitors.some(x=>!x?.team?.id))throw Error('Missing matchup');
 const raw=c.status?.type||{},phase=raw.state==='post'?(raw.completed===true&&/^STATUS_FINAL(?:_|$)/i.test(raw.name||'')?'post':'unknown'):(raw.state||'unknown');
 const teams=competitors.map(v=>{
  const t=v.team;const s=phase==='post'?stats(d,t):{};
  const drives=phase==='post'?list(d.drives?.previous).filter(x=>id(x.team?.id)===id(t.id)):[];
  const offensiveDrives=drives.filter(x=>num(x.offensivePlays)>0);
  const results={};for(const drive of offensiveDrives){const key=String(drive.result||'').trim();if(key)results[key]=(results[key]||0)+1;}
  const seasonLeaders=phase==='pre'?list(list(d.leaders).find(x=>id(x.team?.id)===id(t.id))?.leaders).flatMap(g=>list(g.leaders).slice(0,1).map(x=>({id:id(x.athlete?.id),name:x.athlete?.displayName||x.athlete?.fullName,headshot:x.athlete?.headshot?.href,display:x.displayValue,label:g.displayName||g.name}))).filter(x=>x.name&&x.display):[];
  const starts=offensiveDrives.map(x=>String(x.start?.text||'').trim()).map(text=>{
   if(text==='50')return 50;const m=text.match(/^([A-Z0-9]{1,6}) (\d{1,2})$/i);
   if(!m||Number(m[2])>50)return null;
   const code=m[1].toUpperCase(),own=String(t.abbreviation).toUpperCase();
   if(code===own)return Number(m[2]);if(competitors.some(a=>String(a.team.abbreviation).toUpperCase()===code))return 100-Number(m[2]);return null;
  }).filter(x=>x!==null);
  const pass=total(d,t,'passing','passingTouchdowns'),rush=total(d,t,'rushing','rushingTouchdowns');
  const units=phase==='post'?{offensiveTd:pass!==null&&rush!==null?pass+rush:null,defensiveTd:s.defensiveTouchdowns??null,kickingPts:total(d,t,'kicking','totalKickingPoints')}:null;
  const averageStart=starts.length?starts.reduce((a,b)=>a+b,0)/starts.length:null;
  return {id:id(t.id),name:t.displayName,location:t.location||null,nickname:t.name||t.shortDisplayName||t.abbreviation,abbr:t.abbreviation,logo:t.logo||list(t.logos)[0]?.href,color:/^[\da-f]{6}$/i.test(t.color)?'#'+t.color:'#273542',accent:/^[\da-f]{6}$/i.test(t.alternateColor)?'#'+t.alternateColor:null,division:teamDivision(d,t.id),splitRecord:list(v.record??v.records).find(r=>r.type===(v.homeAway==='home'?'home':'road'))?.summary??null,score:phase==='post'?v.score??null:null,record:list(v.record??v.records).find(r=>r.type==='total')?.summary??list(v.record??v.records)[0]?.summary??null,quarters:phase==='post'?list(v.linescores).map(x=>x.displayValue??null):[],stats:s,units,averageStart,driveCount:offensiveDrives.length,driveYards:offensiveDrives.length&&offensiveDrives.every(d=>num(d.yards)!=null)?offensiveDrives.reduce((a,d)=>a+num(d.yards),0):null,scoringDrivePoints:phase==='post'?scoringDrivePoints(d,t.id):null,explosiveDetail:phase==='post'?explosiveBreakdown(d,t.id):null,drives:phase==='post'&&drives.length?results:null,starts,offense:phase==='post'?uniqueLeaders(d,t,offense,3):[],defense:phase==='post'?uniqueLeaders(d,t,defense,3):[],seasonLeaders,homeAway:v.homeAway,coach:currentCoach(t.abbreviation,d.header?.season?.year,c.date),story:phase==='post'?teamStory(d,t.id):null,lastFive:lastFive(d,t.id,c.date),injuries:injuryRows(d,t.id),profile:teamProfile(d,t.id),projection:prediction(d,t.id),scoreTrail:phase==='post'?scoreTrail(d):[]};
 });
 const scoring=phase==='post'?list(d.scoringPlays).filter(p=>p.team?.id&&p.text).map(p=>({id:id(p.team.id),text:p.text,period:p.period?.number,clock:p.clock?.displayValue,type:p.type?.text??null})):[];
 return {phase,teams,scoring,date:c.date||d.header?.competitions?.[0]?.date||null,venue:d.gameInfo?.venue?.fullName??c.venue?.fullName??null,city:[d.gameInfo?.venue?.address?.city,d.gameInfo?.venue?.address?.state].filter(Boolean).join(", ")||null,season:d.header?.season?.year??null,seasonType:d.header?.season?.type??null,week:d.header?.week??null,status:c.status?.type?.shortDetail??null,winProbability:phase==='post'?list(d.winprobability).filter(w=>Number.isFinite(Number(w.homeWinPercentage))&&w.playId).map(w=>({playId:id(w.playId),home:Number(w.homeWinPercentage)})):[],event:id(event)};
}

function lastFive(d,tid,gameDate){
 const row=list(d.lastFiveGames).find(x=>id(x.team?.id)===id(tid));
 return list(row?.events).filter(e=>['W','L','T'].includes(e.gameResult)&&Date.parse(e.gameDate)<Date.parse(gameDate)&&/^\d+$/.test(id(e.id))).sort((a,b)=>Date.parse(b.gameDate)-Date.parse(a.gameDate)).slice(0,5).reverse().map(e=>({id:id(e.id),date:e.gameDate,result:e.gameResult,score:e.score,atVs:e.atVs==='@'?'@':e.atVs==='vs'?'VS':id(e.homeTeamId)===id(tid)?'VS':id(e.awayTeamId)===id(tid)?'@':null,opponent:e.opponent?.abbreviation,logo:e.opponentLogo||e.opponent?.logo,for:num(id(e.homeTeamId)===id(tid)?e.homeTeamScore:e.awayTeamScore),against:num(id(e.homeTeamId)===id(tid)?e.awayTeamScore:e.homeTeamScore)}));
}
function injuryRows(d,tid){return list(list(d.injuries).find(x=>id(x.team?.id)===id(tid))?.injuries).filter(x=>x.status&&x.athlete?.displayName).map(x=>({name:x.athlete.displayName,status:x.status}));}
function prediction(d,tid){const row=[d.predictor?.awayTeam,d.predictor?.homeTeam].find(x=>id(x?.id)===id(tid));const v=num(row?.gameProjection);return v!=null&&v>=0&&v<=100?v:null;}
function teamDivision(d,tid){
 const g=list(d.standings?.groups).find(g=>list(g.standings?.entries).some(x=>id(x.id)===id(tid)));
 return String(g?.header||'').match(/\b(?:AFC|NFC) (?:East|West|North|South)\b/i)?.[0]?.toUpperCase()||null;
}
function teamProfile(d,tid){
 const row=list(d.standings?.groups).flatMap(g=>list(g.standings?.entries)).find(x=>id(x.id)===id(tid));const m=Object.fromEntries(list(row?.stats).map(s=>[s.name,num(s.value)]));
 const gp=['wins','losses','ties'].every(k=>m[k]!=null)?m.wins+m.losses+m.ties:null;
 return {games:gp,ppg:gp&&m.pointsFor!=null?m.pointsFor/gp:null,allowed:gp&&m.pointsAgainst!=null?m.pointsAgainst/gp:null};
}
function scoreTrail(d){
 const seen=new Set();return list(d.drives?.previous).flatMap(dr=>list(dr.plays)).filter(p=>p.id&&!seen.has(id(p.id))&&seen.add(id(p.id))&&p.awayScore!=null&&p.homeScore!=null&&p.period?.number&&p.clock?.displayValue).map(p=>({id:id(p.id),away:num(p.awayScore),home:num(p.homeScore),period:p.period.number,clock:p.clock.displayValue}));
}
export function recentContext(team,summaries){
 const source=team.lastFive||[],rows=source.map(g=>({g,d:summaries[g.id]})).filter(({g,d})=>d?.header?.id===g.id&&d.header.competitions?.[0]?.status?.type?.completed===true&&d.header.competitions?.[0]?.status?.type?.state==='post'&&/FINAL/i.test(d.header.competitions[0]?.status?.type?.name||'')&&list(d.header.competitions[0]?.competitors).some(c=>id(c.team?.id)===team.id));
 if(!rows.length)return null;
 const stories=rows.map(({d})=>teamStory(d,team.id)),official=rows.map(({d})=>stats(d,{id:team.id}));
 const sum=(key)=>stories.every(s=>s[key]!=null)?stories.reduce((a,s)=>a+s[key],0):null,points=rows.map(({g})=>g).filter(g=>g.for!=null&&g.against!=null);
 const totals=k=>official.every(s=>num(s[k])!=null)?official.reduce((a,s)=>a+num(s[k]),0):null,ratio=(a,b)=>a!=null&&b>0?a/b:null;
 const attempts=totals('rushingAttempts'),playCount=totals('totalOffensivePlays'),dropbacks=attempts!=null&&playCount!=null?playCount-attempts:null,driveCount=sum('drives'),avg=key=>points.length===rows.length&&points.length?points.reduce((a,g)=>a+g[key],0)/points.length:null;
 const split=(k)=>{let pair=official.map(s=>String(s[k]||'').match(/^(\d+)[-\/](\d+)$/));return pair.every(Boolean)?pair.reduce((a,m)=>[a[0]+Number(m[1]),a[1]+Number(m[2])],[0,0]):null};
 const third=split('thirdDownEff'),red=split('redZoneAttempts');
 const normalized=rows.map(({g,d})=>phaseData(d,g.id).teams.find(t=>t.id===team.id)).filter(Boolean),starts=normalized.flatMap(t=>t.starts),turns=rows.map(({d})=>{const a=stats(d,{id:team.id}),opp=list(d.header.competitions[0].competitors).find(c=>id(c.team?.id)!==team.id),b=stats(d,{id:opp?.team?.id});return num(a.turnovers)==null||num(b.turnovers)==null?null:num(b.turnovers)-num(a.turnovers)});
 const opposing=rows.map(({d})=>stats(d,{id:list(d.header.competitions[0].competitors).find(c=>id(c.team?.id)!==team.id)?.team?.id}));
 const oppSum=k=>opposing.every(s=>num(s[k])!=null)?opposing.reduce((a,s)=>a+num(s[k]),0):null;
 const oppPair=k=>{let pair=opposing.map(s=>String(s[k]||'').match(/^(\d+)[-\/](\d+)$/));return pair.every(Boolean)?pair.reduce((a,m)=>[a[0]+Number(m[1]),a[1]+Number(m[2])],[0,0]):null;};
 const oppThird=oppPair('thirdDownEff'),oppRz=oppPair('redZoneAttempts'),opps=rows.map(({d})=>explosiveBreakdown(d,id(list(d.header.competitions[0].competitors).find(c=>id(c.team?.id)!==team.id)?.team?.id))),ownExpl=rows.map(({d})=>explosiveBreakdown(d,team.id));
 const aggExpl=xs=>xs.every(Boolean)?{total:xs.reduce((a,x)=>a+x.total,0),pass:xs.reduce((a,x)=>a+x.pass,0),rush:xs.reduce((a,x)=>a+x.rush,0),uncertain:xs.reduce((a,x)=>a+x.uncertain,0)}:null;
 const driveYards=normalized.length&&normalized.every(t=>t.driveYards!=null)?normalized.reduce((a,t)=>a+t.driveYards,0):null;
 return {startCount:starts.length,driveCount,scoringDrives:sum('scoringDrives'),driveYardsPer:ratio(driveYards,driveCount),yardsAllowedPerPlay:ratio(oppSum('totalYards'),oppSum('totalOffensivePlays')),thirdStops:oppThird?ratio(oppThird[1]-oppThird[0],oppThird[1]):null,redZoneStops:oppRz?ratio(oppRz[1]-oppRz[0],oppRz[1]):null,explosiveDetail:aggExpl(ownExpl),explosiveAllowed:aggExpl(opps),takeaways:oppSum('turnovers'),giveaways:totals('turnovers'),avgStart:starts.length?starts.reduce((a,b)=>a+b,0)/starts.length:null,turnoverMargin:turns.every(t=>t!=null)?turns.reduce((a,b)=>a+b,0):null,games:rows.length,runCount:attempts,passCount:dropbacks,run:ratio(attempts,playCount),pass:ratio(dropbacks,playCount),ypRush:ratio(totals('rushingYards'),attempts),ypPass:ratio(totals('netPassingYards'),dropbacks),ypPlay:ratio(totals('totalYards'),playCount),driveEff:ratio(sum('scoringDrives'),driveCount),explosive:sum('explosive'),third:third?third.join('/'):null,thirdPct:third?ratio(third[0],third[1]):null,redZone:red?red.join('/'):null,redZonePct:red?ratio(red[0],red[1]):null,avgPF:avg('for'),avgPA:avg('against')};
}
// Sum only scoring changes reported on the team's own TD/FG possessions.
function scoringDrivePoints(d,tid){
 const c=d.header?.competitions?.[0],team=list(c?.competitors).find(t=>id(t.team?.id)===id(tid)),key=team?.homeAway==='home'?'homeScore':'awayScore';
 if(!team||!list(d.drives?.previous).length)return null;
 let prior=0,total=0,seen=false;
 for(const dr of list(d.drives.previous)){
  const vals=list(dr.plays).map(p=>num(p[key])).filter(v=>v!=null);
  if(!vals.length)return null;
  const after=vals.at(-1);if(after<prior)return null;
  if(id(dr.team?.id)===id(tid)&&/^(TD|FG)$/i.test(dr.result)&&num(dr.offensivePlays)>0){const delta=after-prior;if(delta<=0||delta>8)return null;total+=delta;seen=true;}
  prior=after;
 }
 return prior===num(team.score)?total:null;
}
