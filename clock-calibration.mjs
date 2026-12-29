// Calibrate against observed ESPN game-clock changes, not the numeric difference
// between game clocks (which is wrong whenever the clock stops).
const PATHS={NFL:'football/nfl',NBA:'basketball/nba',NHL:'hockey/nhl',WNBA:'basketball/wnba',NCAAF:'football/college-football',NCAAB:'basketball/mens-college-basketball'};
const MAX=120000;
export function gameTarget(state){
 const a=state?.analytics,league=String(a?.league||'').toUpperCase(),id=String(a?.eventId||'');
 if(a?.type!=='analytics'||!PATHS[league]||!/^\d+$/.test(id))return null;
 for(const role of ['left','right']){
  const w=state[role];if(w?.type==='team'&&String(w.eventId||w.game?.split('-').pop()||'')!==id)return null;
 }
 return {id,league,path:PATHS[league],key:league+':'+id};
}
export function seconds(clock){
 const s=String(clock??'').trim(),m=s.match(/^(\d{1,2}):([0-5]\d)(?:\.\d)?$/);
 if(!m)return null;return +m[1]*60 + +m[2];
}
export function observation(summary,target,at){
 const h=summary?.header,c=h?.competitions?.[0],st=c?.status,period=Number(st?.period),clock=seconds(st?.displayClock);
 if(String(h?.id||c?.id||'')!==target.id||st?.type?.state!=='in'||!/IN_PROGRESS/i.test(st?.type?.name||'')||!Number.isInteger(period)||period<1||clock===null||clock===0||!Number.isFinite(at))return null;
 return {key:target.key,period,clock,at,label:st.displayClock};
}
export function record(history,obs){
 if(!obs)return []; // Do not bridge pregame, breaks, outages or malformed data.
 let out=history.filter(x=>x.key===obs.key&&obs.at-x.at<=MAX+10000);
 const prev=out.at(-1);
 if(prev&&obs.at<=prev.at)return out;
 const eligible=!!prev&&prev.period===obs.period&&prev.clock>obs.clock&&obs.at-prev.at<=6500;
 // A repeated stopped-clock value must not overwrite its first arrival.
 out.push({...obs,eligible,uncertainty:eligible?obs.at-prev.at:null});
 return out;
}
export function match(history,{key,period,clock,at}){
 const value=seconds(clock),p=Number(period);
 if(value===null||value<=0||!Number.isInteger(p)||p<1||!Number.isFinite(at))return {error:'Enter a valid period and game clock (MM:SS).'};
 const matches=history.filter(x=>x.key===key&&x.period===p&&x.clock===value&&x.eligible&&x.at<=at&&at-x.at<=MAX);
 if(matches.length!==1)return {error:matches.length?'That clock occurred more than once. Choose a new reference.':'No recent observed clock match. Keep sampling and try a new clock.'};
 const m=matches[0],delay=Math.round((at-m.at)/1000);
 return {delay,uncertainty:Math.ceil(m.uncertainty/1000),period:p,clock:value,observedAt:m.at};
}
