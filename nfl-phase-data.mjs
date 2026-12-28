// Phase-only data derived from ESPN summary. Missing fields remain null.
const list=x=>Array.isArray(x)?x:[];
const id=x=>String(x??'');
const num=x=>x!==null&&x!==''&&Number.isFinite(Number(x))?Number(x):null;
const stats=(d,team)=>Object.fromEntries(list(list(d.boxscore?.teams).find(t=>id(t.team?.id)===id(team.id))?.statistics).map(s=>[s.name,s.displayValue??null]));
const eligible=(d,t,group,key)=>{const block=list(list(d.boxscore?.players).find(x=>id(x.team?.id)===id(t.id))?.statistics).find(s=>s.name===group),i=block?.keys?.indexOf(key)??-1;
 return i<0?[]:list(block.athletes).map(a=>({id:id(a.athlete?.id),name:a.athlete?.displayName,headshot:a.athlete?.headshot?.href,jersey:a.athlete?.jersey,value:num(a.stats?.[i]),tag:key})).filter(a=>a.id&&a.name&&a.value!==null&&a.value>0).sort((a,b)=>b.value-a.value);};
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
  const results={};for(const drive of drives){const key=String(drive.result||'').trim();if(key)results[key]=(results[key]||0)+1;}
  const seasonLeaders=phase==='pre'?list(list(d.leaders).find(x=>id(x.team?.id)===id(t.id))?.leaders).flatMap(g=>list(g.leaders).slice(0,1).map(x=>({id:id(x.athlete?.id),name:x.athlete?.displayName||x.athlete?.fullName,headshot:x.athlete?.headshot?.href,display:x.displayValue,label:g.displayName||g.name}))).filter(x=>x.name&&x.display):[];
  const starts=drives.map(x=>String(x.start?.text||'').match(/^([A-Z0-9]{1,6}) (\d{1,2})$/i)).map(m=>{
   if(!m||Number(m[2])>50)return null;
   const code=m[1].toUpperCase(),own=String(t.abbreviation).toUpperCase();
   if(code===own)return Number(m[2]);if(competitors.some(a=>String(a.team.abbreviation).toUpperCase()===code))return 100-Number(m[2]);return null;
  }).filter(x=>x!==null);
  const pass=total(d,t,'passing','passingTouchdowns'),rush=total(d,t,'rushing','rushingTouchdowns');
  const units=phase==='post'?{offensiveTd:pass!==null&&rush!==null?pass+rush:null,defensiveTd:s.defensiveTouchdowns??null,kickingPts:total(d,t,'kicking','totalKickingPoints')}:null;
  const averageStart=starts.length?starts.reduce((a,b)=>a+b,0)/starts.length:null;
  return {id:id(t.id),name:t.displayName,abbr:t.abbreviation,logo:t.logo||list(t.logos)[0]?.href,color:/^[\da-f]{6}$/i.test(t.color)?'#'+t.color:'#273542',score:phase==='post'?v.score??null:null,record:list(v.record??v.records).find(r=>r.type==='total')?.summary??list(v.record??v.records)[0]?.summary??null,quarters:phase==='post'?list(v.linescores).map(x=>x.displayValue??null):[],stats:s,units,averageStart,driveCount:drives.length,drives:phase==='post'&&drives.length?results:null,starts,offense:phase==='post'?uniqueLeaders(d,t,offense,2):[],defense:phase==='post'?uniqueLeaders(d,t,defense,2):[],seasonLeaders};
 });
 const scoring=phase==='post'?list(d.scoringPlays).filter(p=>p.team?.id&&p.text).map(p=>({id:id(p.team.id),text:p.text,period:p.period?.number,clock:p.clock?.displayValue})):[];
 return {phase,teams,scoring,date:c.date||d.header?.competitions?.[0]?.date||null,venue:d.gameInfo?.venue?.fullName??c.venue?.fullName??null,status:c.status?.type?.shortDetail??null};
}
