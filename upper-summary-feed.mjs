// Read-only ESPN summary loader for upper receivers. No fabricated or cross-game data.
const edge='https://man-cave-room-feed.broncos5523.workers.dev';
const cloud='https://man-cave-upper-basketball.broncos5523.workers.dev';
function scriptSummary(url,signal){return new Promise((resolve,reject)=>{
 if(typeof document==='undefined'||typeof window==='undefined')return reject(Error('Script transport unavailable'));
 if(signal?.aborted)return reject(Error('Aborted'));
 const key='__upperSummary_'+Date.now().toString(36)+Math.random().toString(36).slice(2),script=document.createElement('script');let finished=false,timer;
 const finish=(err,value)=>{if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);script.remove();delete window[key];err?reject(err):resolve(value)};
 const cancel=()=>finish(Error('Script request aborted'));
 window[key]=value=>finish(value?.error?Error(value.error):null,value);script.onerror=()=>finish(Error('Cloud script unreachable'));script.onload=()=>{if(!finished)finish(Error('Cloud script returned no data'))};
 signal?.addEventListener('abort',cancel,{once:true});timer=setTimeout(()=>finish(Error('Cloud script timed out')),12000);script.src=url+'?callback='+key;document.head.appendChild(script);
})}
const routes={NFL:'football/nfl',CFB:'football/college-football',NBA:'basketball/nba',WNBA:'basketball/wnba',CBB:'basketball/mens-college-basketball',MLB:'baseball/mlb',NHL:'hockey/nhl'};
function verify(summary,id){if(String(summary?.header?.id)!==id||!Array.isArray(summary?.header?.competitions)||!summary.header.competitions.length)throw Error('Invalid summary for selected game');return summary;}
export async function upperSummary(league,event,{signal,fetcher=fetch}={}){
 const id=String(event),route=routes[league];if(!route||!/^\d{5,15}$/.test(id))throw Error('Invalid game assignment');
 const get=async url=>{const r=await fetcher(url,{cache:'no-store',signal});if(!r.ok)throw Error('HTTP '+r.status);return r.json()};
 if(['NBA','WNBA','CBB'].includes(league)){
  const url=cloud+'/upper-tv/summary/'+league.toLowerCase()+'/'+id;
  const failures=[];const describe=e=>String(e?.message||e||'failed').slice(0,36);
  try{return verify(await scriptSummary(url,signal),id)}catch(e){failures.push('script: '+describe(e));if(signal?.aborted)throw Error(failures.join(' | '));}
  try{return verify(await get(url),id)}catch(e){failures.push('worker JSON: '+describe(e));if(signal?.aborted)throw Error(failures.join(' | '));}
  try{return verify(await get('https://site.api.espn.com/apis/site/v2/sports/'+route+'/summary?event='+encodeURIComponent(id)),id)}catch(e){failures.push('ESPN: '+describe(e));if(signal?.aborted)throw Error(failures.join(' | '));}
  try{return await sharedSummary(league,id,get)}catch(e){failures.push('room: '+describe(e));throw Error(failures.join(' | '));}
 }
 try{return verify(await get('https://site.api.espn.com/apis/site/v2/sports/'+route+'/summary?event='+encodeURIComponent(id)),id)}catch(error){
  if(signal?.aborted)throw error;
  return sharedSummary(league,id,get);
 }
}
async function sharedSummary(league,id,get){
  const packet=await get(edge+'/feed/'+league.toLowerCase()+'/'+id+'?since=0');
  if(packet.ok!==true||packet.league!==league.toLowerCase()||String(packet.event)!==id||!Number.isFinite(packet.serverNow)||!Number.isFinite(packet.snapshotValidatedAt)||!Array.isArray(packet.snapshots))throw Error('Invalid shared feed');
  const record=packet.snapshots.find(s=>s.seq===packet.latestSeq);
  if(!record||!Number.isFinite(record.seq)||!Number.isFinite(record.releaseAt)||record.releaseAt<record.seq)throw Error('Missing shared snapshot');
  const summary=verify(record.summary,id),live=summary.header.competitions[0]?.status?.type?.state==='in';
  if(packet.snapshotValidatedAt>packet.serverNow+5000||packet.serverNow-packet.snapshotValidatedAt>(live?15000:90000))throw Error('Shared feed stale');
  return summary;
}
