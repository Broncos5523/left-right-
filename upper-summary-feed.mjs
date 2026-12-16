// Read-only ESPN summary loader for upper receivers. No fabricated or cross-game data.
const edge='https://man-cave-room-feed.broncos5523.workers.dev';
const routes={NFL:'football/nfl',CFB:'football/college-football',NBA:'basketball/nba',WNBA:'basketball/wnba',CBB:'basketball/mens-college-basketball',MLB:'baseball/mlb',NHL:'hockey/nhl'};
function verify(summary,id){if(String(summary?.header?.id)!==id||!Array.isArray(summary?.header?.competitions)||!summary.header.competitions.length)throw Error('Invalid summary for selected game');return summary;}
export async function upperSummary(league,event,{signal,fetcher=fetch}={}){
 const id=String(event),route=routes[league];if(!route||!/^\d{5,15}$/.test(id))throw Error('Invalid game assignment');
 const get=async url=>{const r=await fetcher(url,{cache:'no-store',signal});if(!r.ok)throw Error('HTTP '+r.status);return r.json()};
 try{return verify(await get('https://site.api.espn.com/apis/site/v2/sports/'+route+'/summary?event='+encodeURIComponent(id)),id)}catch(error){
  if(signal?.aborted)throw error;
  const packet=await get(edge+'/feed/'+league.toLowerCase()+'/'+id+'?since=0');
  if(packet.ok!==true||packet.league!==league.toLowerCase()||String(packet.event)!==id||!Number.isFinite(packet.serverNow)||!Number.isFinite(packet.snapshotValidatedAt)||!Array.isArray(packet.snapshots))throw Error('Invalid shared feed');
  const record=packet.snapshots.find(s=>s.seq===packet.latestSeq);
  if(!record||!Number.isFinite(record.seq)||!Number.isFinite(record.releaseAt)||record.releaseAt<record.seq)throw Error('Missing shared snapshot');
  const summary=verify(record.summary,id),live=summary.header.competitions[0]?.status?.type?.state==='in';
  if(packet.snapshotValidatedAt>packet.serverNow+5000||packet.serverNow-packet.snapshotValidatedAt>(live?15000:90000))throw Error('Shared feed stale');
  return summary;
 }
}
