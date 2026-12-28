// Dec 28 NFL cinematic review: scope-limited, derived only from reported PBP.
// Missing or contradictory feed fields stay null. No final box totals leak into a live quarter.
const arr=v=>Array.isArray(v)?v:[], id=v=>String(v??''), n=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
const clock=v=>{let m=String(v??'').match(/^(\d{1,2}):([0-5]\d)$/);return m?60*Number(m[1])+Number(m[2]):null};
const clockfmt=v=>v==null?null:Math.floor(v/60)+':'+String(v%60).padStart(2,'0');
const type=p=>String(p?.type?.text||'');
const desc=p=>String(p?.text||'');
function scrimmageYards(p,k){
 const y=n(p.statYardage),d=desc(p);
 if(k==='incomplete'||k==='interception')return 0;
 // Provider net movement and return yards are not always credited offensive yardage.
 if(/Fumble Recovery/i.test(type(p))){
  const before=d.split(/\bFUMBLES?\b/i)[0],m=before.match(/\bfor (-?\d+) yards?\b/i);
  if(m)return Number(m[1]);if(/for no gain/i.test(before))return 0;return null;
 }
 if(/\bPENALTY\b/i.test(d)&&!/(?:declined|offsetting)\.?$/i.test(d)){
  const before=d.split(/\bPENALTY\b/i)[0],m=before.match(/\bfor (-?\d+) yards?\b/i);
  // Accepted fouls can change officially credited gain; don't substitute ball movement.
  if(m&&Number(m[1])!==y)return null;
 }
 return y;
}
export const offensiveKind=p=>{
 if(/\bno play\b/i.test(desc(p)))return null;
 let t=type(p);
 if(/^Sack$/i.test(t))return 'sack';
 if(/^Pass Incompletion$/i.test(t))return 'incomplete';
 if(/^Pass Interception Return$/i.test(t))return 'interception';
 if(/^(Pass Reception|Passing Touchdown)$/i.test(t))return 'pass';
 if(/^(Rush|Rushing Touchdown)$/i.test(t))return 'rush';
 if(/^Fumble Recovery \((Own|Opponent)\)$/i.test(t)){
   if(/\b(pass|pass incomplete)\b/i.test(desc(p))&&!/\bpunt[s]?\b|kickoff/i.test(desc(p)))return 'pass';
   if(/\bsacked\b/i.test(desc(p)))return 'sack';
   if(/\b(?:left|right) (?:end|tackle|guard)|up the middle|rush(?:es|ed)?\b/i.test(desc(p))&&!/\bpunt[s]?\b|kickoff|field goal/i.test(desc(p)))return 'rush';
 }
 return null;
};
export function reportedDriveRows(data){const all=arr(data?.drives?.previous).concat(data?.drives?.current?[data.drives.current]:[]);let seen=new Set();return all.filter(d=>d&&(!d.id||!seen.has(id(d.id))&&seen.add(id(d.id))));}
export function playRows(data){let seen=new Set();const rows=reportedDriveRows(data).flatMap(d=>arr(d.plays).map(p=>({p,owner:id(d.team?.id)})));return rows.filter(({p})=>p?.id&&!seen.has(id(p.id))&&seen.add(id(p.id)))}
function elapsed(x,allowNoClock=false){const q=n(x?.period?.number),c=clock(x?.clock?.displayValue);if(q==null||q<1||q>4||c==null&&!allowNoClock||c>900)return null;return (q-1)*900+900-(c??0)}
function scopePossession(data,ids,periods){
 const sums=Object.fromEntries(ids.map(t=>[t,0])), invalid=new Set();
 for(const d of reportedDriveRows(data)){const team=id(d.team?.id);if(!ids.includes(team))continue;
  const duration=clock(d.timeElapsed?.displayValue),start=elapsed(d.start),end=elapsed(d.end,true);
  if(start==null||end==null||duration==null||end<start||end-start!==duration){if(arr(d.plays).some(p=>periods.includes(n(p.period?.number))))invalid.add(team);continue;}
  for(const q of periods)sums[team]+=Math.max(0,Math.min(end,q*900)-Math.max(start,(q-1)*900));
 }
 return ids.map(t=>invalid.has(t)?null:sums[t]);
}
function roster(data,tid){let m=new Map();for(const g of arr(arr(data.boxscore?.players).find(x=>id(x.team?.id)===tid)?.statistics))for(const row of arr(g.athletes)){
 const a=row.athlete;if(a?.id)m.set(id(a.id),a);
 }return [...m.values()]}
const alias=a=>[a.firstName&&a.lastName?a.firstName[0]+'.'+a.lastName:'',a.displayName,a.fullName].filter(Boolean);
function resolveActor(p,data,tid,kind){
 const rs=roster(data,tid),part=arr(p.participants);
 // Use credited passing role when explicitly reported.
 const role=part.find(x=>/passer|quarterback/i.test(x.type?.text||x.type?.name||x.role||''));
 if(role?.athlete?.id){const a=rs.find(a=>id(a.id)===id(role.athlete.id));if(a)return a}
 const lead=desc(p).replace(/^\s*(?:\([^)]*\)\s*)*/,'').match(/^([^\s]+)\s+(?:pass|sacked)\b/i)?.[1];
 if(!lead)return null;
 const hits=rs.filter(a=>alias(a).some(v=>v.toLowerCase()===lead.toLowerCase()));return hits.length===1?hits[0]:null;
}
function pointsFor(c,periods){const ls=arr(c.linescores),vals=periods.map(q=>n(ls[q-1]?.value??ls[q-1]?.displayValue));return vals.some(v=>v==null)?null:vals.reduce((a,b)=>a+b,0)}
function statsBlank(team){return {id:team,plays:0,rushes:0,dropbacks:0,rushYards:0,netPass:0,grossPass:0,attempts:0,completions:0,passTd:0,ints:0,giveaways:0,thirdAttempts:0,thirdMakes:0,yardsKnown:true,rushKnown:true,passKnown:true,qbs:new Map()}}
export function periodStats(data,periods){
 const comp=data?.header?.competitions?.[0],cs=['away','home'].map(s=>arr(comp?.competitors).find(c=>c.homeAway===s));
 if(cs.some(c=>!c?.team?.id)||!Array.isArray(periods)||!periods.length||periods.some(q=>q<1||q>4))return null;
 const ids=cs.map(c=>id(c.team.id)),stats=ids.map(statsBlank);let count=0;
 for(const {p,owner} of playRows(data)){
  const q=n(p.period?.number);if(!periods.includes(q))continue;count++;
  if(/\bno play\b/i.test(desc(p)))continue;
  const team=id(p.start?.team?.id||p.team?.id||owner),side=ids.indexOf(team);if(side<0)continue;
  const t=stats[side],k=offensiveKind(p),yards=scrimmageYards(p,k);
  const isInt=k==='interception',lost=/^Fumble Recovery \(Opponent\)$/i.test(type(p));
  // Fumbled kick returns count as giveaways, not offensive plays.
  if(isInt||lost){const special=lost&&!k&&/\bpunts?\b|kickoff/i.test(desc(p));stats[special?1-side:side].giveaways++;}
  if(!k)continue;
  t.plays++;if(k==='rush')t.rushes++;else t.dropbacks++;
  if(yards==null&&k!=='incomplete'&&k!=='interception'){t.yardsKnown=false;if(k==='rush')t.rushKnown=false;else t.passKnown=false;}
  if(k==='rush')t.rushYards+=yards??0;
  if(k==='pass'||k==='sack'){t.netPass+=yards??0;if(k==='pass')t.grossPass+=yards??0}
  if(k!=='rush'&&k!=='sack'){t.attempts++;if(k==='pass')t.completions++;if(isInt)t.ints++;if(k==='pass'&&p.scoringPlay===true&&/Passing Touchdown/i.test(type(p)))t.passTd++;}
  if(n(p.start?.down)===3){t.thirdAttempts++;if(!isInt&&!lost&&(id(p.end?.team?.id)===team&&n(p.end?.down)===1||p.scoringPlay===true&&/touchdown/i.test(type(p))))t.thirdMakes++;}
  if(k==='sack'||k==='rush')continue;
  const a=resolveActor(p,data,team,k);
  if(a){const key=id(a.id);let qb=t.qbs.get(key);if(!qb){qb={id:key,name:a.displayName||a.fullName,headshot:a.headshot?.href,attempts:0,completions:0,yards:0,td:0,ints:0};t.qbs.set(key,qb)}qb.attempts++;if(k==='pass'){qb.completions++;qb.yards+=yards??0;if(p.scoringPlay===true&&/Passing Touchdown/i.test(type(p)))qb.td++;}if(isInt)qb.ints++}
 }
 if(!count)return null;
 const pos=scopePossession(data,ids,periods);
 const teams=stats.map((t,i)=>{
  const qb=[...t.qbs.values()].sort((a,b)=>b.attempts-a.attempts)[0]||null;
  // With more than one (or unattributed) QB, never assign all team passing to one player.
  const exact=qb&&qb.attempts===t.attempts&&t.passKnown;
  return {...t,qbs:undefined,points:pointsFor(cs[i],periods),totalYards:t.yardsKnown?t.netPass+t.rushYards:null,netPass:t.passKnown?t.netPass:null,rushYards:t.rushKnown?t.rushYards:null,yardsPerPlay:t.yardsKnown&&t.plays?(t.netPass+t.rushYards)/t.plays:null,third:t.thirdMakes+'/'+t.thirdAttempts,top:clockfmt(pos[i]),qb:exact?qb:null}
 });
 return {periods,teams};
}
export function periodBreak(data){
 const s=data?.header?.competitions?.[0]?.status||data?.header?.status||{},t=s.type||{},q=n(s.period),d=[t.name,t.description,t.detail,t.shortDetail].join(' ');
 if(t.state!=='in')return null;
 if(/HALFTIME/i.test(d))return {label:'HALFTIME',periods:[1,2]};
 if(![1,3].includes(q))return null;
 const rows=playRows(data),last=rows.at(-1)?.p;
 const explicit=/END (?:OF )?(?:1ST|FIRST|3RD|THIRD)|END_PERIOD/i.test(d);
 if(explicit||clock(s.displayClock)===0&&n(last?.period?.number)===q&&/^End Period$/i.test(type(last)))return {label:'END OF Q'+q,periods:[q]};
 return null;
}
export function currentDriveStats(d){if(!d)return {plays:null,yards:null,time:null};return {plays:n(d.offensivePlays)??(Array.isArray(d.plays)?d.plays.filter(p=>offensiveKind(p)).length:null),yards:n(d.yards),time:d.timeElapsed?.displayValue??null};}
export function reportedPlayActor(p,data,teams){
 const kind=offensiveKind(p),tid=id(p.start?.team?.id||p.team?.id||''),side=teams.findIndex(t=>t.id===tid);
 if(side<0)return [];
 const rs=roster(data,tid),lookup=token=>{const hits=rs.filter(a=>alias(a).some(v=>v.toLowerCase()===String(token||'').toLowerCase()));return hits.length===1?hits[0]:null};
 const rows=[],add=(a,role)=>{if(a&& !rows.some(x=>x.id===id(a.id)))rows.push({id:id(a.id),name:a.displayName||a.fullName,headshot:a.headshot?.href||'',side,jersey:a.jersey||'',role});};
 if(['pass','incomplete','interception','sack'].includes(kind)){
  add(resolveActor(p,data,tid,kind),kind==='sack'?'QUARTERBACK':'PASSER');
  if(kind!=='sack'){const receiver=desc(p).match(/\b(?:intended for|to)\s+([A-Z]\.[A-Za-z'-]+)\b/i)?.[1];add(lookup(receiver),kind==='pass'?'RECEIVER':'INTENDED TARGET')}
 }else if(kind==='rush'||/^(Field Goal|Punt|Kickoff)/i.test(type(p))){
  const d=desc(p).replace(/^\s*(?:\([^)]*\)\s*)*/,'').replace(/^[^.]+reported in as eligible\.\s*/i,'');
  const token=d.match(/^([A-Z]\.[A-Za-z'-]+)\s+(?:left|right|up|scrambles?|kneels?|rushes?|punts?|kicks?|(?:\d+\s+yard\s+field goal)|field goal)\b/i)?.[1];
  add(lookup(token),kind==='rush'?'BALL CARRIER':'KICKER / PUNTER');
 }
 return rows;
}
export function teamStory(data,teamId){
 const tid=id(teamId),rows=playRows(data),own=rows.filter(({p,owner})=>id(p.start?.team?.id||p.team?.id||owner)===tid);
 const plays=own.filter(({p})=>offensiveKind(p)),runs=plays.filter(({p})=>offensiveKind(p)==='rush'),passes=plays.filter(({p})=>offensiveKind(p)!=='rush');
 const statSum=(rows,kind)=>rows.every(({p})=>scrimmageYards(p,offensiveKind(p))!=null)?rows.reduce((a,{p})=>a+scrimmageYards(p,offensiveKind(p)),0):null;
 const rushYds=statSum(runs,false),passYds=statSum(passes,true);
 const isHome=arr(data.header?.competitions?.[0]?.competitors).find(c=>id(c.team?.id)===tid)?.homeAway==='home';
 let prior=null;const momentRows=[];
 rows.forEach(({p,owner},index)=>{
  const ownScore=n(p[isHome?'homeScore':'awayScore']),oppScore=n(p[isHome?'awayScore':'homeScore']),margin=ownScore!=null&&oppScore!=null?ownScore-oppScore:null;
  const lost=/^Fumble Recovery \(Opponent\)|^Pass Interception Return/i.test(type(p)),turnOnDown=n(p.start?.down)===4&&offensiveKind(p)&&id(p.end?.team?.id)&&id(p.end.team.id)!==id(p.start?.team?.id),score=p.scoringPlay===true;
  const changed=margin!=null&&prior!=null&&margin*prior<0, tied=margin===0&&prior!=null&&prior!==0;
  const team=id(p.team?.id||p.start?.team?.id||owner),endTeam=id(p.end?.team?.id);
  if(!/\bno play\b/i.test(desc(p))&&(score||lost||turnOnDown)){
   const tag=changed?'LEAD CHANGE':tied?'TIED GAME':lost&&endTeam===tid?'TAKEAWAY':lost&&team===tid&&endTeam&&endTeam!==tid?'GIVEAWAY':turnOnDown?'FOURTH DOWN':score?'SCORING PLAY':'TURNOVER';
   const rank=(changed||tied?8:0)+(lost||turnOnDown?4:0)+(team===tid||endTeam===tid?2:0)+(n(p.period?.number)===4?1:0);
   momentRows.push({index,rank,period:p.period?.number,clock:p.clock?.displayValue,description:tag+' · '+p.text,id:id(p.id),ownScore,oppScore});
  }
  if(margin!=null)prior=margin;
 });
 const moments=momentRows.sort((a,b)=>b.rank-a.rank||b.index-a.index).slice(0,4).sort((a,b)=>a.index-b.index);
 const club=arr(data.header?.competitions?.[0]?.competitors).find(c=>id(c.team?.id)===tid)?.team?.abbreviation;
 const decisions=rows.filter(({p,owner})=>/^Timeout$/i.test(type(p))?!!club&&desc(p).match(/\bby\s+([A-Z0-9]{2,4})\b/i)?.[1]?.toUpperCase()===club.toUpperCase():id(p.start?.team?.id||p.team?.id||owner)===tid&&n(p.start?.down)===4&&offensiveKind(p)).map(({p})=>({period:p.period?.number,clock:p.clock?.displayValue,description:p.text})).slice(-3);
 const downs=[1,2,3,4].map(d=>{const rows=plays.filter(({p})=>n(p.start?.down)===d);return {down:d,run:rows.filter(({p})=>offensiveKind(p)==='rush').length,pass:rows.filter(({p})=>offensiveKind(p)!=='rush').length}});
 const dr=reportedDriveRows(data).filter(d=>id(d.team?.id)===tid);
 const finished=dr.filter(d=>d.result&&n(d.offensivePlays)>0),scoring=finished.filter(d=>/^(TD|FG)$/i.test(d.result));
 return {turnoverDetail:turnoverReport(data,tid),pointsOffTurnovers:turnoverPoints(data,tid),plays:plays.length,runs:runs.length,passes:passes.length,rushYds,passYds,moments,decisions,highLeverage:highLeverage(data,tid),downs,explosive:plays.filter(({p})=>['pass','rush'].includes(offensiveKind(p))).some(({p})=>scrimmageYards(p,offensiveKind(p))==null)?null:plays.filter(({p})=>['pass','rush'].includes(offensiveKind(p))&&(scrimmageYards(p,offensiveKind(p))??-1)>=20).length,drives:finished.length,scoringDrives:scoring.length};
}
function turnoverReport(data,tid){
 const c=data?.header?.competitions?.[0],cs=arr(c?.competitors),team=cs.find(x=>id(x.team?.id)===tid),opp=cs.find(x=>id(x.team?.id)!==tid);
 if(!team||!opp||c.status?.type?.completed!==true)return null;
 const reported=arr(arr(data.boxscore?.teams).find(x=>id(x.team?.id)===id(opp.team.id))?.statistics).find(x=>x.name==='turnovers');
 const expected=n(reported?.displayValue);if(expected==null)return null;
 const ds=reportedDriveRows(data),scoreKey=team.homeAway==='home'?'homeScore':'awayScore';let count=0,total=0,details=[];
 for(let i=0;i<ds.length;i++)for(const p of arr(ds[i].plays)){
  if(/\bno play\b/i.test(desc(p)))continue;
  if(!/^Pass Interception Return|^Fumble Recovery \(Opponent\)$/i.test(type(p)))continue;
  const k=offensiveKind(p),special=!k&&/\bpunt[s]?\b|kickoff/i.test(desc(p)),owner=id(p.start?.team?.id||ds[i].team?.id),receiver=id(p.end?.team?.id);
  if(receiver!==tid||(!special&&owner===tid))continue;
  count++;
  const event={period:p.period?.number,kind:/interception/i.test(type(p))?'INTERCEPTION':'FUMBLE',points:0,result:'NO OFFENSIVE DRIVE'};details.push(event);
  if(p.scoringPlay===true){event.result='RETURN TD · EXCLUDED';continue;} // Return TD is not an ensuing offensive drive.
  const next=ds.slice(i+1).find(d=>n(d.offensivePlays)>0);
  if(!next||id(next.team?.id)!==tid)continue;
  event.result=next.result||'UNREPORTED';if(!/^(TD|FG)$/i.test(next.result||''))continue;
  const before=n(p[scoreKey]),after=n(arr(next.plays).at(-1)?.[scoreKey]);
  if(before==null||after==null||after<before||after-before>8)return null;event.points=after-before;total+=event.points;
 }
 return count===expected?{total,count,details}:null;
}
function turnoverPoints(data,tid){return turnoverReport(data,tid)?.total??null;}
// Positive scrimmage gains only. PBP may disagree with an accepted foul; report
// the verified minimum rather than treating disputed yardage as confirmed.
export function explosiveBreakdown(data,tid){
 const rows=playRows(data).filter(({p,owner})=>id(p.start?.team?.id||p.team?.id||owner)===id(tid)&&['pass','rush'].includes(offensiveKind(p)));
 if(!rows.length)return null;
 let pass=0,rush=0,longest=0,uncertain=0;
 for(const {p} of rows){const k=offensiveKind(p),v=scrimmageYards(p,k);if(v==null){const raw=n(p.statYardage),before=desc(p).split(/\bPENALTY\b/i)[0],m=before.match(/\bfor (-?\d+) yards?\b/i);if(raw==null||!m||Math.max(raw,Number(m[1]))>=20)uncertain++;continue;}if(v>=20){if(k==='pass')pass++;else rush++;longest=Math.max(longest,v)}}
 return {pass,rush,total:pass+rush,longest:longest||null,uncertain};
}

function highLeverage(data,tid){
 const club=arr(data.header?.competitions?.[0]?.competitors).find(c=>id(c.team?.id)===tid)?.team?.abbreviation,rows=playRows(data),out=[];
 rows.forEach(({p,owner},idx)=>{
 const team=id(p.start?.team?.id||p.team?.id||owner),k=offensiveKind(p);if(team!==tid||n(p.start?.down)!==4||!k)return;
 const prev=rows[idx-1]?.p,called=!!(prev&&/^Timeout$/i.test(type(prev))&&prev.period?.number===p.period?.number&&prev.clock?.displayValue===p.clock?.displayValue&&desc(prev).match(/\bby\s+([A-Z0-9]{2,4})\b/i)?.[1]?.toUpperCase()===club?.toUpperCase());
 const converted=(p.scoringPlay===true&&/Touchdown/i.test(type(p)))||id(p.end?.team?.id)===tid&&n(p.end?.down)===1;
 const touchdown=p.scoringPlay===true&&/Touchdown/i.test(type(p));
 const result=touchdown?(k==='rush'?'RUSH TD':'PASS TD'):k==='incomplete'?'INCOMPLETE':k==='pass'?'COMPLETION':k==='rush'?'RUSH':k==='sack'?'SACK':'INTERCEPTION';
 const label=called?'TIMEOUT → '+result:result+' · '+(converted?'CONVERTED':'NO CONVERSION');
 const down=p.start?.shortDownDistanceText||p.start?.downDistanceText,spot=p.start?.possessionText;
 if(!down||!spot)return;out.push({idx,period:p.period?.number,clock:p.clock?.displayValue,down:down.toUpperCase(),spot,label,converted,rank:(touchdown?10:0)+(called?8:0)+(!converted?3:0)});
 });return out.sort((a,b)=>b.rank-a.rank||b.idx-a.idx).slice(0,3).sort((a,b)=>a.idx-b.idx);
}
