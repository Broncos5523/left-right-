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
 if(side<0||!kind)return [];
 const a=resolveActor(p,data,tid,kind);if(!a)return [];
 return [{id:id(a.id),name:a.displayName||a.fullName,headshot:a.headshot?.href||'',side,jersey:a.jersey||'',role:kind==='sack'?'QUARTERBACK':kind==='incomplete'?'PASSER':'PASSER'}]
}
export function teamStory(data,teamId){
 const tid=id(teamId),rows=playRows(data),own=rows.filter(({p,owner})=>id(p.start?.team?.id||p.team?.id||owner)===tid);
 const plays=own.filter(({p})=>offensiveKind(p)),runs=plays.filter(({p})=>offensiveKind(p)==='rush'),passes=plays.filter(({p})=>offensiveKind(p)!=='rush');
 const statSum=(rows,kind)=>rows.every(({p})=>n(p.statYardage)!=null)?rows.reduce((a,{p})=>a+((kind&&(offensiveKind(p)==='incomplete'||offensiveKind(p)==='interception'))?0:n(p.statYardage)),0):null;
 const rushYds=statSum(runs,false),passYds=statSum(passes,true);
 const moments=rows.filter(({p,owner})=>p.scoringPlay===true||/^Fumble Recovery \(Opponent\)|^Pass Interception Return/i.test(type(p))||n(p.start?.down)===4&&offensiveKind(p)&&id(p.end?.team?.id)!==id(p.start?.team?.id)).map(({p,owner})=>({period:p.period?.number,clock:p.clock?.displayValue,description:p.text,id:id(p.id)})).slice(-4);
 const decisions=own.filter(({p})=>/^Timeout$/i.test(type(p))||n(p.start?.down)===4&&offensiveKind(p)).map(({p})=>({period:p.period?.number,clock:p.clock?.displayValue,description:p.text})).slice(-3);
 const downs=[1,2,3,4].map(d=>{const rows=plays.filter(({p})=>n(p.start?.down)===d);return {down:d,run:rows.filter(({p})=>offensiveKind(p)==='rush').length,pass:rows.filter(({p})=>offensiveKind(p)!=='rush').length}});
 const dr=reportedDriveRows(data).filter(d=>id(d.team?.id)===tid);
 const finished=dr.filter(d=>d.result&&n(d.offensivePlays)>0),scoring=finished.filter(d=>/^(TD|FG)$/i.test(d.result));
 return {plays:plays.length,runs:runs.length,passes:passes.length,rushYds,passYds,moments,decisions,downs,explosive:plays.filter(({p})=>['pass','rush'].includes(offensiveKind(p))&&(n(p.statYardage)??-1)>=20).length,drives:finished.length,scoringDrives:scoring.length};
}