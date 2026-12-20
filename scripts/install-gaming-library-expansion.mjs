// Branch-only gaming library installer. Downloads pinned, checksum-verified modules.
import {readFile,writeFile,mkdir,copyFile,rename,stat,mkdtemp,rm,readlink,realpath} from 'node:fs/promises';
import {homedir,tmpdir} from 'node:os';import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {createHash} from 'node:crypto';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';
const exec=promisify(execFile);
const files={
 'playstation-library-reader.mjs':'77499581a401914cceee057089925932b4bc528fa3c363fa7576958cf4770430',
 'playstation-played-library.mjs':'f3104afe225a79fb171256430493abf87fc331d51ee99d92c0cc404da3f2befc',
 'playstation-snapshot.mjs':'6e9736f996263208d1af2dc98a578194ea8db788e80c93c4a881610a68ebd744',
 'hardware-xbox-network.mjs':'b69287272af5089ed163b6f97514789d487bcd8b5704b7ef923532c95fcaf7a7',
 'hardware-xbox-network-adapter.mjs':'2009211ebb81e76e833b3d33c1d8e716088f540efa51063184cc93ae3c2cd05b',
};
const knownXboxModules={
 'hardware-xbox-network.mjs':['f4c7b3df2f520a3d5df6154b3941bc101fa26fa37f3cc288778b38f0e6cadbe7', 'f36197dae8fd96506cfdf794ef3a8ea45863d5f262b09f587d5e55eeb51ce675'],
 'hardware-xbox-network-adapter.mjs':['253470085f5aa982509a6ab24745c972ddb27b2070f265f29369ae8423afc1ab', '20c577c8c12860fa0df94a4a8f490e85b4b2ae863b7ee18da286f51ee66b2679'],
};
export function addLibraryReader(source){
 const hook='await enrichPlayStationSnapshot(auth,snapshot);';
 if(source.includes(hook)&&source.includes("import {enrichPlayStationSnapshot} from './playstation-library-reader.mjs';"))return source;
 const markers=[...source.matchAll(/await writeFile\(["']snapshot\.tmp["']/g)];
 if(markers.length!==1||source.includes('enrichPlayStationSnapshot'))throw Error('Unexpected snapshot script. Nothing changed.');
 const offset=markers[0].index;
 return "import {enrichPlayStationSnapshot} from './playstation-library-reader.mjs';\n"+source.slice(0,offset)+hook+'\n'+source.slice(offset);
}
// Only compatibility flags and aggregate counts leave this check. The installed
// snapshot script is not executed, and stored authentication files are not read.
export async function readGamingReadiness({home=homedir(),now=Date.now()}={}){
 const ps=join(home,'mcsb-playstation'),bridge=join(home,'mcsb-companion-v2');
 const exists=async file=>{try{return (await stat(file)).isFile()}catch{return false}};
 const state=['ready','partial','stale','unavailable'];
 let snapshot,client=null;
 try{const path=join(ps,'snapshot.json');if((await stat(path)).size<=2e6)snapshot=JSON.parse(await readFile(path,'utf8'))}catch{}
 try{
  const path=createRequire(join(ps,'snapshot.mjs')).resolve('psn-api');
  client=await import(pathToFileURL(path).href);
 }catch{}
 const supports=fn=>typeof client?.[fn]==='function'||typeof client?.default?.[fn]==='function';
 const library={};
 for(const key of ['installed','owned','plus','played']){
  const row=snapshot?.extended?.[key],status=state.includes(row?.status)?row.status:'not-observed';
  const observed=Number.isSafeInteger(row?.observedAt)&&row.observedAt<=now+5000;
  library[key]={status:status==='ready'&&!observed?'stale':status,count:Array.isArray(row?.games)&&status!=='unavailable'?row.games.length:null};
 }
 const age=Number.isSafeInteger(snapshot?.observedAt)&&snapshot.observedAt>0?now-snapshot.observedAt:NaN;
 return {
  nodeMajor:Number(process.versions.node.split('.')[0]),
  companionEntry:await exists(join(bridge,'hardware-scoped-bridge-start.mjs')),
  xboxSetupFilesPresent:await exists(join(home,'.mcsb-xbox-node','tokens.json'))&&await exists(join(home,'.mcsb-xbox-node','console.json')),
  psnClient:{played:supports('getUserPlayedGames'),trophies:supports('getUserTrophiesForSpecificTitle')},
  cachedPlayStationSnapshot:Number.isFinite(age)&&age>=-5000?(age<120000?'recent':'older'):'not-observed',
  library
 };
}
const serviceName='hardware-companion';
export function managedCompanionPid(value){
 const m=/^run: (?:[^\n]*\/)?hardware-companion: \(pid (\d+)\) /m.exec(String(value||''));
 const n=Number(m?.[1]);return Number.isSafeInteger(n)&&n>1?n:null;
}
export async function verifyManagedCompanionPid(pid,home){
 const proc='/proc/'+pid;
 const [cwd,args,exe]=await Promise.all([readlink(join(proc,'cwd')),readFile(join(proc,'cmdline'),'utf8'),realpath(join(proc,'exe'))]);
 const [expected,node]=await Promise.all([realpath(join(home,'mcsb-companion-v2','hardware-scoped-bridge-start.mjs')),realpath(process.execPath)]);
 if(exe!==node)throw Error('Unexpected executable behind the companion service.');
 const argv=args.split('\0').filter(Boolean);
 let entry;
 for(let i=1;i<argv.length;i++){
  const a=argv[i];
  if(['--env-file','--env-file-if-exists','--require','--import','--loader','-r'].includes(a)){i++;continue}
  if(['-e','--eval','-p','--print','--test','--check'].includes(a))break;
  if(a==='--'){entry=argv[i+1];break}
  if(a.startsWith('-'))continue;
  entry=a;break;
 }
 if(!entry||await realpath(resolve(cwd,entry))!==expected)throw Error('The service does not use the expected companion entry.');
}
export function managedCompanionService({home=homedir(),run=exec,verify=verifyManagedCompanionPid}={}){
 const status=async()=>{
  try{
   const value=await run('sv',['status',serviceName],{timeout:5000,maxBuffer:8192});
   const pid=managedCompanionPid(value.stdout);if(!pid)throw Error();
   await verify(pid,home);return pid;
  }catch{throw Error('Could not verify the running hardware-companion service. No alternate process will be started.')}
 };
 return {status,async restart(previous){
  const verified=await status();
  if(verified!==previous)throw Error('The companion PID changed before restart.');
  await run('sv',['restart',serviceName],{timeout:20000,maxBuffer:8192});
  const next=await status();if(next===previous)throw Error('The service did not report a new process.');
  return next;
 },async restore(){
  // Used only after this installer already verified and attempted to restart it.
  await run('sv',['restart',serviceName],{timeout:20000,maxBuffer:8192});
  return status();
 }};
}
export async function installGamingLibraries({revision,apply=false,home=homedir(),fetcher=fetch,run=exec,log=console.log,service=null}={}){
 if(!/^[a-f0-9]{40}$/.test(revision||''))throw Error('Pinned release required');
 const ps=join(home,'mcsb-playstation'),companion=join(home,'mcsb-companion-v2'),snapshotPath=join(ps,'snapshot.mjs');
 await stat(join(companion,'.env.local'));await stat(join(ps,'node_modules','psn-api'));const source=await readFile(snapshotPath,'utf8'),patched=addLibraryReader(source);
 const stage=await mkdtemp(join(apply?companion:tmpdir(),'mcsb-gaming-check-'));let backup,changed=false,restartAttempted=false;
 const targets=[['playstation-played-library.mjs',join(ps,'playstation-played-library.mjs')],['hardware-xbox-network.mjs',join(companion,'hardware-xbox-network.mjs')],['hardware-xbox-network-adapter.mjs',join(companion,'hardware-xbox-network-adapter.mjs')],['playstation-library-reader.mjs',join(ps,'playstation-library-reader.mjs')],['playstation-snapshot.mjs',join(ps,'playstation-snapshot.mjs')],['playstation-snapshot.mjs',join(companion,'playstation-snapshot.mjs')]];
 const originals=new Map();
 try{
  const downloads=await Promise.allSettled(Object.entries(files).map(async ([file,hash])=>{
   const response=await fetcher('https://raw.githubusercontent.com/Broncos5523/left-right-/'+revision+'/'+file,{redirect:'error',signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('Library update download failed');
   const text=await response.text();if(createHash('sha256').update(text).digest('hex')!==hash)throw Error('Library update integrity check failed');
   const target=join(stage,file.split('/').at(-1));await writeFile(target,text,{mode:0o600});await run(process.execPath,['--check',target]);
  }));
  const failure=downloads.find(item=>item.status==='rejected');if(failure)throw failure.reason;
  await writeFile(join(stage,'snapshot-check.mjs'),patched,{mode:0o600});await run(process.execPath,['--check',join(stage,'snapshot-check.mjs')]);
  for(const [file,known] of Object.entries(knownXboxModules)){const actual=createHash('sha256').update(await readFile(join(companion,file))).digest('hex');if(actual!==files[file]&&!known.includes(actual))throw Error('Existing Xbox module differs from the validated versions. Nothing changed.');}
  if(!apply){const readiness=await readGamingReadiness({home});log('Gaming branch files and local module compatibility passed. No installed files changed.');log(JSON.stringify(readiness));return {applied:false,readiness}}
  if(!service)throw Error('Apply requires the verified hardware-companion service. Nothing changed.');
  const previousPid=await service.status();
  backup=join(companion,'backup-before-ps5','gaming-libraries-'+Date.now());await mkdir(backup,{recursive:true,mode:0o700});
  await copyFile(snapshotPath,join(backup,'snapshot.mjs'));originals.set(snapshotPath,source);
  for(const [index,[file,target]] of targets.entries()){
   try{const value=await readFile(target);originals.set(target,value);await writeFile(join(backup,index+'-'+file.split('/').at(-1)),value,{mode:0o600})}catch(error){if(error.code!=='ENOENT')throw error;originals.set(target,null)}
  }
  changed=true;
  for(const [file,target] of targets){await copyFile(join(stage,file.split('/').at(-1)),target+'.gaming-stage');await rename(target+'.gaming-stage',target)}
  await writeFile(snapshotPath+'.library-tmp',patched,{mode:0o600});await rename(snapshotPath+'.library-tmp',snapshotPath);
  try{await run(process.execPath,[snapshotPath],{cwd:ps,timeout:60000,maxBuffer:262144})}catch{throw Error('Profile refresh failed; restoring previous scripts. Private output withheld.')}
  const result=JSON.parse(await readFile(join(ps,'snapshot.json'),'utf8'));
  for(const [key,label] of [['owned','Owned'],['plus','Plus'],['installed','Installed'],['played','Played']]){const v=result.extended?.[key];log(label+': '+(v?.status||'unavailable')+(v&&v.status!=='unavailable'?' · '+(v.games?.length||0)+' titles':''))}
  restartAttempted=true;
  await service.restart(previousPid);
  log('Library update installed and the existing companion service restarted. Rollback backup: '+backup);
  return {applied:true,backup};
 }catch(error){
  if(changed)for(const [target,value] of originals){if(value===null)await rm(target,{force:true});else {await writeFile(target+'.gaming-rollback',value,{mode:0o600});await rename(target+'.gaming-rollback',target)}}
  if(restartAttempted){try{await service.restore()}catch{throw Error('Previous files restored, but the managed companion status could not be verified. Do not launch a second copy.')}throw Error('Companion restart did not verify. Previous files restored and the existing service is running.')}
  throw error;
 }finally{await rm(stage,{recursive:true,force:true})}
}
async function main(){
 const revision=process.argv[2],apply=process.argv[3]==='--apply';
 if(process.argv[3]&&!apply)throw Error('Use --apply to install; omit for preflight.');
 await installGamingLibraries({revision,apply,service:apply?managedCompanionService():null});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main().catch(error=>{console.error(error.message||'Library install stopped');process.exitCode=1});
