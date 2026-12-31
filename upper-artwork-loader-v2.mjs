// Load only manifest-approved bytes. Avoid Image.decode(), which can stall
// indefinitely in Android WebView. The bounded attempt includes body, hash,
// and native image loading; a later attempt revalidates fresh bytes.
export const ATTEMPT_MS=10000, RETRY_MS=2000, MAX_TRANSITION_MS=10000;
export function transitionDelay(at,clock,now=Date.now()){
 const delay=at-(now+(Number.isFinite(clock)?clock:0));
 return Number.isFinite(delay)&&delay>0&&delay<=MAX_TRANSITION_MS?delay:0;
}
export async function loadApprovedArtwork(asset,{signal,attempt=0,timeout=Math.min(30000,ATTEMPT_MS*(attempt+1))}={}){
 const controller=new AbortController(),s=controller.signal;
 let url=null,timer;
 const stop=()=>controller.abort();
 if(signal?.aborted) stop();else signal?.addEventListener('abort',stop,{once:true});
 const check=()=>{if(s.aborted)throw Error('Artwork load interrupted')};
 const deadline=new Promise((_,reject)=>{
  if(s.aborted){reject(Error('Artwork load interrupted'));return}
  s.addEventListener('abort',()=>reject(Error('Artwork load interrupted')),{once:true});
  timer=setTimeout(stop,timeout);
 });
 const work=(async()=>{
  check();
  const path='./'+asset.path+'?approved='+asset.sha256;
  const response=await fetch(path,{cache:attempt?'reload':'force-cache',signal:s});
  if(!response.ok)throw Error('Approved artwork unavailable');
  const blob=await response.blob();check();
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
  check();
  if(digest!==asset.sha256)throw Error('Artwork hash does not match approved original');
  url=URL.createObjectURL(blob);
  await new Promise((resolve,reject)=>{
   const img=new Image();
   const finish=(error)=>{s.removeEventListener('abort',aborted);img.onload=img.onerror=null;if(error){img.removeAttribute('src');reject(error)}else resolve()};
   const aborted=()=>finish(Error('Artwork load interrupted'));
   if(s.aborted){aborted();return}
   s.addEventListener('abort',aborted,{once:true});
   img.onload=()=>finish(img.naturalWidth===asset.width&&img.naturalHeight===asset.height?null:Error('Artwork dimensions do not match manifest'));
   img.onerror=()=>finish(Error('Approved artwork could not be displayed'));
   img.src=url;
  });
  check();
  return url;
 })();
 try{const result=await Promise.race([work,deadline]);url=null;return result}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);controller.abort();if(url)URL.revokeObjectURL(url)}
}
