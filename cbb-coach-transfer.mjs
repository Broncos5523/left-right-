// One-time top-level transfer from the user's LAN. No coach bytes are sent
// to the public server: URL fragments are stripped immediately and data is
// stored only into the site's IndexedDB in this TV's browser.
import {importCbbCoachPack} from './cbb-review/cbb-private-coaches.mjs';
import {registry} from './cbb-coach-registry.mjs';
const LOCAL='http://192.168.4.27:8795', p=new URLSearchParams(location.hash.slice(1));
history.replaceState(null,'',location.pathname);
const t=p.get('t')||'',side=p.get('side')||'',i=Number(p.get('i')),n=Number(p.get('n')),chunk=p.get('data');
const status=document.querySelector('#status'),fallback=document.querySelector('#fallback'),returnPage=side==='right'?'right.html':'left.html';
fallback.href='./'+returnPage;
const valid=/^[a-f0-9]{48}$/.test(t)&&['left','right'].includes(side)&&Number.isInteger(i)&&Number.isInteger(n)&&i>=0&&i<n&&n>=1&&n<=100&&typeof chunk==='string'&&chunk.length<=110000;
function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open('man-cave-cbb-coach-local-transfer',1);r.onupgradeneeded=()=>r.result.createObjectStore('chunks');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function write(db){return new Promise((resolve,reject)=>{const tx=db.transaction('chunks','readwrite');tx.objectStore('chunks').put(chunk,t+':'+i);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}
function read(db){return new Promise((resolve,reject)=>{const tx=db.transaction('chunks','readonly'),store=tx.objectStore('chunks'),parts=[];for(let j=0;j<n;j++){const r=store.get(t+':'+j);r.onsuccess=()=>{parts[j]=r.result};r.onerror=()=>reject(r.error)}tx.oncomplete=()=>resolve(parts);tx.onerror=()=>reject(tx.error)})}
function clear(db){return new Promise((resolve,reject)=>{const tx=db.transaction('chunks','readwrite'),s=tx.objectStore('chunks');for(let j=0;j<n;j++)s.delete(t+':'+j);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
async function run(){
 if(!valid)throw Error('Invalid private transfer link.');
 status.textContent='Installing coach portraits · '+(i+1)+' / '+n;
 const db=await open();
 try{
  await write(db);
  if(i<n-1){db.close();location.replace(LOCAL+'/transfer/'+side+'/'+t+'/'+(i+1));return}
  const parts=await read(db);
  if(parts.length!==n||parts.some(x=>typeof x!=='string')||Array.from({length:n},(_,j)=>typeof parts[j]!=='string').some(Boolean))throw Error('Transfer incomplete; please retry from local setup.');
  const raw=parts.join(''),pack=JSON.parse(raw);
  const count=await importCbbCoachPack(pack, Object.fromEntries(Object.entries(registry).map(([id,name])=>[id,{name}])));
  if(count!==96)throw Error('Expected 96 private NCAA portraits.');
  await clear(db);status.textContent='All 96 NCAA portraits installed. Returning to your board…';
  db.close();location.replace(LOCAL+'/done/'+side+'/'+t);
 }catch(e){db.close();throw e}
}
run().catch(e=>{status.textContent='Setup stopped: '+String(e.message||e).slice(0,180);fallback.hidden=false});
