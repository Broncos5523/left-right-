// Receiver-only delay queue. No controller writes, no per-play guesses.
// Reuses the parent's shared feed and effective per-screen delay.
export const boundedDelay=v=>Math.max(0,Math.min(120,Math.round(Number(v)||0)));
function parentOf(g){try{return g.parent&&g.parent!==g?g.parent:null}catch{return null}}
export function receiverDelay(g=globalThis){
 try{const p=parentOf(g);if(Number.isFinite(p?.ManCaveSyncSeconds))return boundedDelay(p.ManCaveSyncSeconds)}catch{}
 try{if(Number.isFinite(g.ManCaveSyncSeconds))return boundedDelay(g.ManCaveSyncSeconds);return boundedDelay(new URLSearchParams(g.location?.search||'').get('broadcastDelay'))}catch{return 0}
}
export function receiverShared(g=globalThis){try{return parentOf(g)?.ManCaveSharedSports||g.ManCaveSharedSports||null}catch{return g.ManCaveSharedSports||null}}
export async function readBoardSnapshot(league,id,fallback,{signal,global=globalThis,clock=()=>Date.now()}={}){
 const shared=receiverShared(global);
 if(shared?.snapshot&&typeof shared.localAt==='function'){try{
  const packet=await shared.snapshot(String(league).toLowerCase(),String(id),signal);
  if(!Number.isFinite(packet?.seq)||!Number.isFinite(packet?.releaseAt)||String(packet?.summary?.header?.id)!==String(id))throw Error('Shared game mismatch');
  const at=shared.localAt(packet.releaseAt);if(!Number.isFinite(at))throw Error('Shared clock unavailable');
  return {data:packet.summary,seq:packet.seq,at,source:'shared'};
 }catch(e){if(signal?.aborted)throw e}}
 if(signal?.aborted)throw Error('Aborted');
 const data=await fallback();
 if(String(data?.header?.id)!==String(id))throw Error('Wrong event');
 return {data,seq:null,at:clock(),source:'observed'};
}
const stage=p=>{const s=p?.header?.competitions?.[0]?.status?.type?.state;return s==='pre'?0:s==='post'?2:s==='in'?1:-1};
const playSeq=p=>{let n=-1;for(const x of Array.isArray(p?.plays)?p.plays:[]){const v=Number(x.sequenceNumber);if(Number.isFinite(v))n=Math.max(n,v)}return n};
export function createBoardPlayback({paint,delay=()=>receiverDelay(),now=()=>Date.now(),schedule=(fn,ms)=>setTimeout(fn,ms),cancel=clearTimeout,max=180}={}){
 if(typeof paint!=='function')throw Error('Paint callback required');
 let q=[],timer=null,lastAt=-Infinity,lastShared=-Infinity,lastStage=-1,lastPlay=-1,closed=false;
 const valid=p=>Number.isFinite(p?.at)&&!!p?.data;
 function pump(){
  if(timer!==null){cancel(timer);timer=null}if(closed)return;
  const t=now(),d=boundedDelay(delay())*1000;let next=null;
  while(q.length&&((stage(q[0].data)===0&&lastStage<1)||q[0].at+d<=t)){
   const p=q.shift(),phase=stage(p.data),play=playSeq(p.data);
   if(p.at<lastAt||phase<lastStage||phase===1&&lastStage===1&&play>=0&&lastPlay>=0&&play<lastPlay)continue;
   next=p;lastAt=p.at;lastStage=Math.max(lastStage,phase);lastPlay=Math.max(lastPlay,play);
  }
  if(next)try{paint(next.data,next)}catch(error){console.warn('Board playback ignored invalid paint',error?.message||error)}
  if(q.length)timer=schedule(pump,Math.max(1,Math.min(1000,q[0].at+d-now())));
 }
 function submit(p){
  if(closed||!valid(p)||p.at<lastAt)return false;
  if(p.source==='shared'){if(!Number.isFinite(p.seq)||p.seq<=lastShared)return false;lastShared=p.seq}
  q.push(p);q.sort((a,b)=>a.at-b.at);if(q.length>max)q.splice(0,q.length-max);pump();return true;
 }
 function clear(){q=[];lastAt=lastShared=-Infinity;lastStage=lastPlay=-1;if(timer!==null){cancel(timer);timer=null}}
 function dispose(){clear();closed=true}
 return {submit,pump,clear,dispose,pending:()=>q.length};
}
