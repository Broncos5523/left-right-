import {readFile,stat} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {PLAYSTATION_RECEIPT_ID,normalizePlayStationSnapshot,playStationIsFresh} from './playstation-snapshot.mjs';
const exec=promisify(execFile);
export async function readPlayStationSnapshot({directory=join(homedir(),'mcsb-playstation'),run=exec,clock=Date.now}={}){
 try{await run(process.execPath,[join(directory,'snapshot.mjs')],{cwd:directory,timeout:45000,maxBuffer:256*1024})}catch{throw Error('PlayStation snapshot refresh failed. Check local PSN sign-in; private process output withheld.')}
 let raw;
 try{const file=join(directory,'snapshot.json');if((await stat(file)).size>2e6)throw Error();raw=JSON.parse(await readFile(file,'utf8'))}catch{throw Error('PlayStation snapshot file unavailable')}
 const value=normalizePlayStationSnapshot(raw,clock());
 if(!playStationIsFresh(value,clock()))throw Error('PlayStation snapshot is stale');
 return value;
}
// Reuses the existing bridge's scoped receipt rights. No request/rule additions,
// HTTP port, second Firebase login, Harmony service, or console power command.
export function startPlayStationPublisher({db,uid,readSnapshot=readPlayStationSnapshot,clock=Date.now,onError=console.error,intervalMs=60000}){
 if(typeof uid!=='string'||!uid||/[.#$\[\]/]/.test(uid))throw Error('Invalid PlayStation owner');
 const target=db.ref('hardwareDevices/'+uid+'/receipts/'+PLAYSTATION_RECEIPT_ID);
 let stopped=false,pending=null;
 function poll(){
  if(stopped||pending)return pending;
  pending=(async()=>{
   let value;
   try{value={id:PLAYSTATION_RECEIPT_ID,status:'accepted',at:clock(),snapshot:await readSnapshot()}}
   catch{value={id:PLAYSTATION_RECEIPT_ID,status:'unavailable',at:clock(),message:'PlayStation refresh unavailable. Check the existing local PSN snapshot.'}}
   if(!stopped)try{await target.set(value)}catch{onError('PlayStation status could not be published; existing hardware control continues.')}
  })().finally(()=>{pending=null});return pending;
 }
 const timer=setInterval(poll,Math.max(60000,intervalMs));poll();
 return async()=>{stopped=true;clearInterval(timer);await pending};
}
