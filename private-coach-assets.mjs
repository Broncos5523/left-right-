// Private user-owned pack only; no coach image bytes are embedded in public code.
const aliases={NFL:{WAS:'WSH',JAC:'JAX',LVR:'LV',LA:'LAR'},NBA:{GS:'GSW',NO:'NOP',NY:'NYK',SA:'SAS',UTAH:'UTA',WSH:'WAS',BRK:'BKN',PHO:'PHX'}};
const norm=s=>String(s??'').trim().toUpperCase();
export function coachKey(league,code){const l=norm(league),c=norm(code);return aliases[l]&&/^[A-Z]{2,4}$/.test(c)?[l,aliases[l][c]||c].join('/'):null}
const same=(a,b)=>String(a||'').trim().toLowerCase()===String(b||'').trim().toLowerCase();
const dbName='man-cave-private-coach-art-v1',storeName='portraits',MAX=1024*1024;
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(dbName,1);r.onupgradeneeded=()=>r.result.createObjectStore(storeName);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function localEntry(key,name){try{const db=await openDB();try{return await new Promise((resolve,reject)=>{const r=db.transaction(storeName,'readonly').objectStore(storeName).get(key);r.onsuccess=()=>resolve(r.result&&same(r.result.name,name)?r.result.blob:null);r.onerror=()=>reject(r.error)})}finally{db.close()}}catch{return null}}
const cache=new Map();
export async function loadPrivateCoach(league,code,name,{fetcher=fetch,locationRef=globalThis.location,fromStore=localEntry,createURL=URL.createObjectURL.bind(URL)}={}){
 const key=coachKey(league,code);if(!key||!String(name||'').trim())return null;
 const q=new URLSearchParams(locationRef?.search||'');
 if(q.get('privateCoach')!=='1'&&locationRef?.hostname!=='192.168.4.27')return null;
 const id=key+':'+name,old=cache.get(id);if(old&&Date.now()-old.at<300000)return old.promise;
 const promise=(async()=>{
  const saved=await fromStore(key,name);if(saved instanceof Blob&&saved.type==='image/webp'&&saved.size<=MAX)return createURL(saved);
  try{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),2500);
   try{
    const r=await fetcher('http://192.168.4.27:8794/private-coach/'+key+'.webp?name='+encodeURIComponent(name),{mode:'cors',credentials:'omit',cache:'no-store',targetAddressSpace:'local',signal:controller.signal});
    if(!r.ok||!/^image\/webp(?:;|$)/i.test(r.headers.get('content-type')||''))return null;const b=await r.blob();
    if(b.size>MAX||b.size<32||!/^image\/webp/i.test(b.type))return null;return createURL(b);
   }finally{clearTimeout(timer)}
  }catch{return null}
 })();
 cache.set(id,{at:Date.now(),promise});return promise;
}
export function clearPrivateCoachCache(){cache.clear()}
function decodeBase64(s){const raw=atob(s),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes}
export async function validatePrivateCoachPack(pack){
 if(pack?.schema!==1||pack.privateUseOnly!==true||!Array.isArray(pack.entries)||pack.entries.length!==62)throw Error('Complete private coach pack required');
 const counts={NFL:0,NBA:0},seen=new Set(),data=[];
 for(const e of pack.entries){const key=coachKey(e.league,e.code);if(!key||seen.has(key)||!e.name||e.name.length>120||e.contentType!=='image/webp'||!/^[a-f0-9]{64}$/.test(e.sha256)||typeof e.imageBase64!=='string'||e.imageBase64.length>MAX*1.4)throw Error('Invalid coach row');
  const b=decodeBase64(e.imageBase64);if(b.length<32||b.length>MAX||String.fromCharCode(...b.slice(0,4))!=='RIFF'||String.fromCharCode(...b.slice(8,12))!=='WEBP')throw Error('Invalid WebP');
  const hex=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(n=>n.toString(16).padStart(2,'0')).join('');if(hex!==e.sha256)throw Error('Photo integrity check failed');
  seen.add(key);counts[e.league]++;data.push({key,name:e.name,blob:new Blob([b],{type:'image/webp'})});
 }
 if(counts.NFL!==32||counts.NBA!==30)throw Error('Wrong team counts');return data;
}
export async function importPrivateCoachPack(pack){const rows=await validatePrivateCoachPack(pack),db=await openDB();try{await new Promise((resolve,reject)=>{const tx=db.transaction(storeName,'readwrite'),s=tx.objectStore(storeName);s.clear();rows.forEach(e=>s.put({name:e.name,blob:e.blob},e.key));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});cache.clear();return rows.length}finally{db.close()}}
