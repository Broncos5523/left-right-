// Private user-only NCAA coach assets. Separate store: never clears NFL/NBA portraits.
const DB='man-cave-private-cbb-coach-art-v1', STORE='portraits', MAX=1024*1024;
const norm=s=>String(s||'').trim().toLowerCase();
const key=id=>/^\d{1,6}$/.test(String(id))?'CBB/'+id:null;
const cache=new Map();
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function stored(id,name){try{const db=await openDB();try{return await new Promise((resolve,reject)=>{const r=db.transaction(STORE).objectStore(STORE).get(key(id));r.onsuccess=()=>resolve(norm(r.result?.name)===norm(name)?r.result.blob:null);r.onerror=()=>reject(r.error)})}finally{db.close()}}catch{return null}}
export async function loadCbbCoach(id,name,{locationRef=globalThis.location,fetcher=fetch,fromStore=stored,createURL=URL.createObjectURL.bind(URL)}={}){
 if(!key(id)||!norm(name))return null;
 const q=new URLSearchParams(locationRef?.search||'');const host=locationRef?.hostname;
 // Only local development uses attached private image files; not GitHub Pages.
 if(['localhost','127.0.0.1'].includes(host)&&q.get('privateCoachPreview')==='1')return '../assets/private-cbb-coaches/'+id+'.webp';
 if(q.get('privateCoach')!=='1'&&host!=='192.168.4.27')return null;
 const k=key(id)+':'+norm(name),old=cache.get(k);if(old)return old;
 const promise=(async()=>{const b=await fromStore(id,name);if(b instanceof Blob&&b.type==='image/webp'&&b.size<=MAX)return createURL(b);return null})();cache.set(k,promise);return promise;
}
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export async function validateCbbCoachPack(pack,registry){
 if(pack?.schema!==1||pack.league!=='CBB'||pack.privateUseOnly!==true||!Array.isArray(pack.entries)||pack.entries.length!==Object.keys(registry).length)throw Error('Complete NCAA coach pack required');
 const seen=new Set(),rows=[];
 for(const e of pack.entries){const k=key(e.teamId),expected=registry[String(e.teamId)];if(!k||seen.has(k)||!expected||norm(e.name)!==norm(expected.name)||e.contentType!=='image/webp'||!/^[0-9a-f]{64}$/.test(e.sha256)||typeof e.imageBase64!=='string'||e.imageBase64.length>MAX*1.4)throw Error('Invalid coach identity or asset');const b=decode(e.imageBase64);if(b.length<32||b.length>MAX||String.fromCharCode(...b.slice(0,4))!=='RIFF'||String.fromCharCode(...b.slice(8,12))!=='WEBP')throw Error('Invalid WebP');const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(n=>n.toString(16).padStart(2,'0')).join('');if(digest!==e.sha256)throw Error('Image integrity mismatch');seen.add(k);rows.push({key:k,name:e.name,blob:new Blob([b],{type:'image/webp'})})}return rows;
}
export async function importCbbCoachPack(pack,registry){const rows=await validateCbbCoachPack(pack,registry),db=await openDB();try{await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite'),s=tx.objectStore(STORE);s.clear();rows.forEach(e=>s.put({name:e.name,blob:e.blob},e.key));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});cache.clear();return rows.length}finally{db.close()}}
