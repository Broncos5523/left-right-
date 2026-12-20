// Branch-only gaming library installer. Downloads pinned, checksum-verified modules.
import {readFile,writeFile,mkdir,copyFile,rename,stat,mkdtemp,rm} from 'node:fs/promises';
import {homedir} from 'node:os';import {join,resolve} from 'node:path';
import {execFile,spawn} from 'node:child_process';import {promisify} from 'node:util';
import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
const exec=promisify(execFile);
const files={
 'playstation-library-reader.mjs':'77499581a401914cceee057089925932b4bc528fa3c363fa7576958cf4770430',
 'playstation-played-library.mjs':'f3104afe225a79fb171256430493abf87fc331d51ee99d92c0cc404da3f2befc',
 'playstation-snapshot.mjs':'6e9736f996263208d1af2dc98a578194ea8db788e80c93c4a881610a68ebd744',
 'hardware-xbox-network.mjs':'f36197dae8fd96506cfdf794ef3a8ea45863d5f262b09f587d5e55eeb51ce675',
 'hardware-xbox-network-adapter.mjs':'20c577c8c12860fa0df94a4a8f490e85b4b2ae863b7ee18da286f51ee66b2679',
 'scripts/repair-gaming-companion.mjs':'f59c3236f867ad631129189efe209599241f958b27feb49d71edf3bf2b31a637',
};
export function addLibraryReader(source){
 const hook='await enrichPlayStationSnapshot(auth,snapshot);';
 if(source.includes(hook)&&source.includes("import {enrichPlayStationSnapshot} from './playstation-library-reader.mjs';"))return source;
 const markers=[...source.matchAll(/await writeFile\(["']snapshot\.tmp["']/g)];
 if(markers.length!==1||source.includes('enrichPlayStationSnapshot'))throw Error('Unexpected snapshot script. Nothing changed.');
 const offset=markers[0].index;
 return "import {enrichPlayStationSnapshot} from './playstation-library-reader.mjs';\n"+source.slice(0,offset)+hook+'\n'+source.slice(offset);
}
async function main(){
 const revision=process.argv[2],apply=process.argv[3]==='--apply';
 if(process.argv[3]&&process.argv[3]!=='--apply')throw Error('Use --apply to install; omit for preflight.');if(!/^[a-f0-9]{40}$/.test(revision||''))throw Error('Pinned release required');
 const home=homedir(),ps=join(home,'mcsb-playstation'),companion=join(home,'mcsb-companion-v2'),snapshotPath=join(ps,'snapshot.mjs');
 await stat(join(companion,'.env.local'));await stat(join(ps,'node_modules','psn-api'));const source=await readFile(snapshotPath,'utf8'),patched=addLibraryReader(source);
 const stage=await mkdtemp(join(companion,'.ps5-libraries-'));let backup,changed=false;
 const targets=[['playstation-played-library.mjs',join(ps,'playstation-played-library.mjs')],['hardware-xbox-network.mjs',join(companion,'hardware-xbox-network.mjs')],['hardware-xbox-network-adapter.mjs',join(companion,'hardware-xbox-network-adapter.mjs')],['playstation-library-reader.mjs',join(ps,'playstation-library-reader.mjs')],['playstation-snapshot.mjs',join(ps,'playstation-snapshot.mjs')],['playstation-snapshot.mjs',join(companion,'playstation-snapshot.mjs')],['scripts/repair-gaming-companion.mjs',join(home,'mcsb-repair-gaming.mjs')]];
 const originals=new Map();
 try{
  for(const [file,hash] of Object.entries(files)){
   const response=await fetch('https://raw.githubusercontent.com/Broncos5523/left-right-/'+revision+'/'+file,{signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error('Library update download failed');
   const text=await response.text();if(createHash('sha256').update(text).digest('hex')!==hash)throw Error('Library update integrity check failed');
   const target=join(stage,file.split('/').at(-1));await writeFile(target,text,{mode:0o600});await exec(process.execPath,['--check',target]);
  }
  await writeFile(join(stage,'snapshot-check.mjs'),patched,{mode:0o600});await exec(process.execPath,['--check',join(stage,'snapshot-check.mjs')]);
  if(!apply){console.log('Pinned files and existing PlayStation snapshot hook passed preflight. No files changed.');return}
  await Promise.all(['hardware-xbox-network.mjs','hardware-xbox-network-adapter.mjs'].map(file=>stat(join(companion,file))));
  backup=join(companion,'backup-before-ps5','gaming-libraries-'+Date.now());await mkdir(backup,{recursive:true,mode:0o700});
  await copyFile(snapshotPath,join(backup,'snapshot.mjs'));originals.set(snapshotPath,source);
  for(const [index,[file,target]] of targets.entries()){
   try{const value=await readFile(target);originals.set(target,value);await writeFile(join(backup,index+'-'+file.split('/').at(-1)),value,{mode:0o600})}catch(error){if(error.code!=='ENOENT')throw error;originals.set(target,null)}
  }
  changed=true;
  for(const [file,target] of targets){await copyFile(join(stage,file.split('/').at(-1)),target+'.gaming-stage');await rename(target+'.gaming-stage',target)}
  await writeFile(snapshotPath+'.library-tmp',patched,{mode:0o600});await rename(snapshotPath+'.library-tmp',snapshotPath);
  try{await exec(process.execPath,[snapshotPath],{cwd:ps,timeout:60000,maxBuffer:262144})}catch{throw Error('Profile refresh failed; restoring previous scripts. Private output withheld.')}
  const result=JSON.parse(await readFile(join(ps,'snapshot.json'),'utf8'));
  for(const [key,label] of [['owned','Owned'],['plus','Plus'],['installed','Installed'],['played','Played']]){const v=result.extended?.[key];console.log(label+': '+(v?.status||'unavailable')+(v&&v.status!=='unavailable'?' · '+(v.games?.length||0)+' titles':''))}
  console.log('Library update installed. Starting the existing gaming companion. Rollback backup: '+backup);
 }catch(error){
  if(changed)for(const [target,value] of originals){if(value===null)await rm(target,{force:true});else await writeFile(target,value,{mode:0o600})}
  throw error;
 }finally{await rm(stage,{recursive:true,force:true})}
 const child=spawn(process.execPath,[join(home,'mcsb-repair-gaming.mjs')],{stdio:'inherit'});
 child.on('error',()=>{console.error('Companion restart failed. Run the existing gaming repair command.');process.exitCode=1});child.on('exit',code=>{process.exitCode=code??1});
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main().catch(error=>{console.error(error.message||'Library install stopped');process.exitCode=1});
