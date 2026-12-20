// Run on the existing Termux host. Never prints credentials or replaces Xbox/Harmony code.
import {readFile,writeFile,mkdir,mkdtemp,copyFile,rename,stat,readdir,readlink,realpath,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn,execFile} from 'node:child_process';
import {promisify,parseEnv} from 'node:util';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const exec=promisify(execFile);
const files={
  "hardware-device-protocol.mjs": "326e6327763564e9c4173e20e9b869bd3d5cb3722072946f878afc335d585ff9",
  "hardware-device-handler.mjs": "a0fdf7e1a87f26d26844a2ec85262d135e94c21d8ef85d76dc61cdf4503f1c6a",
  "hardware-device-listener.mjs": "2d8dcba5a70be3b9d7ec00d0eb5fd732cdf99a270a2f5a354148830a4c20a842",
  "hardware-scene-protocol.mjs": "38069551cd4fd938c2e6705bec8e1461b25bc555361ba580db770bec84766605",
  "hardware-scene-executor.mjs": "f8d3cfba6309420725901dd5b72c2c0724a0c13c5e18f44b6e6da65d44f4d228",
  "hardware-scene-listener.mjs": "f4c4cb0c5a369ffcf483e73c582aab44aa7dd38f65f58277d8077ab94415f27d",
  "hardware-side-tv-adapter.mjs": "84e2c1c769f8713eca94ae8616cabd138b8d2e773c92eb2a47841ddcef7e0edc",
  "hardware-side-tv-control.mjs": "a3ee5763cf8449709f0efa920e878366c104ead200b9ad488ce0f913cbfe9860",
  "hardware-side-tv-transport.mjs": "740af6dd272501e57659f0c5e58917d43c5ddf74c39b11bd6e43a8fd0a5904b3"
};

// Select only Node's actual entry script, not an incidental later argument.
export function nodeEntryScript(args){
 const takesValue=new Set(['--env-file','--env-file-if-exists','--require','-r','--import','--loader','--experimental-loader','--inspect-port']);
 for(let index=1;index<args.length;index++){
  const arg=args[index];if(!arg)continue;
  if(['-e','--eval','-p','--print','--check','-c','--test'].includes(arg)||arg.startsWith('--eval=')||arg.startsWith('--print='))return null;
  if(arg==='--')return args[index+1]||null;
  if(takesValue.has(arg)){index++;continue}
  if(arg.startsWith('-'))continue;
  return arg;
 }
 return null;
}
export function companionRuntime(records,expectedEnv,shellEnv={}){
 if(!records.length)return {...shellEnv};
 const identity=['MANCAVE_OWNER_UID','MANCAVE_BRIDGE_UID','MANCAVE_DATABASE_URL'];
 for(const record of records)for(const key of identity){if(expectedEnv[key]&&record.effectiveEnv[key]!==expectedEnv[key])throw Error('A companion uses a different account configuration. Nothing changed.')}
 const critical=[...identity,'MANCAVE_BRIDGE_EMAIL','MANCAVE_BRIDGE_PASSWORD','MANCAVE_FIREBASE_API_KEY','HARMONY_TOKEN','HARMONY_IP','HARMONY_ID'];
 const newest=[...records].sort((a,b)=>b.pid-a.pid)[0];
 for(const record of records)for(const key of critical){if((record.effectiveEnv[key]||'')!==(newest.effectiveEnv[key]||''))throw Error('Companion configurations differ. Nothing changed; private values were withheld.')}
 const env={...shellEnv,...newest.initialEnv};
 for(const key of ['MANCAVE_ENABLE_XBOX_NETWORK','MANCAVE_ENABLE_LOCAL_HARMONY','MANCAVE_ENABLE_LOCAL_SCENES','MANCAVE_ENABLE_PLAYSTATION']){
  if(records.some(record=>record.effectiveEnv[key]==='1'))env[key]='1';
  else if(records.some(record=>record.effectiveEnv[key]==='0'))env[key]='0';
 }
 return env;
}
async function main(){
const ref=process.argv[2];
if(!/^[a-f0-9]{40}$/.test(ref||''))throw Error('A pinned repository commit is required');
const directory=join(homedir(),'mcsb-companion-v2'),playstation=join(homedir(),'mcsb-playstation');
const start=join(directory,'hardware-scoped-bridge-start.mjs'),envPath=join(directory,'.env.local');
await stat(join(directory,'node_modules'));await stat(join(playstation,'snapshot.mjs'));await stat(envPath);
const original=await readFile(start,'utf8'),originalEnv=await readFile(envPath,'utf8');
let patched=original;
if(!original.includes("const sideTVEnabled=e.MANCAVE_ENABLE_SIDE_TV==='1';")){
 const edits=[
  ["const xboxEnabled=","const sideTVEnabled=e.MANCAVE_ENABLE_SIDE_TV==='1';\nconst xboxEnabled="],
  ['checkHardwareScope({db,uid,sceneEnabled})','checkHardwareScope({db,uid,sceneEnabled:sceneEnabled||sideTVEnabled})'],
  ['startDeviceListener({schedule,db,uid,xboxEnabled,','startDeviceListener({schedule,db,uid,xboxEnabled,sideTVEnabled,'],
  ['if(sceneEnabled)stops.push(startSceneListener({schedule,db,uid,xboxEnabled,','if(sceneEnabled||sideTVEnabled)stops.push(startSceneListener({schedule,db,uid,xboxEnabled,sideTVEnabled,roomScenesEnabled:sceneEnabled,']
 ];
 for(const [before,after] of edits){if(patched.split(before).length!==2)throw Error('Unexpected companion startup version; nothing changed');patched=patched.replace(before,after)}
}
const matches=[],expectedEnv=parseEnv(originalEnv);
const canonicalStart=await realpath(start),canonicalNode=await realpath(process.execPath),canonicalEnv=await realpath(envPath);
for(const pid of await readdir('/proc')){
 if(!/^\d+$/.test(pid)||Number(pid)===process.pid)continue;
 let cwd,args,entry;
 try{
  cwd=await readlink('/proc/'+pid+'/cwd');
  args=(await readFile('/proc/'+pid+'/cmdline','utf8')).split('\0').filter(Boolean);
  const script=nodeEntryScript(args);if(!script)continue;
  entry=await realpath(resolve(cwd,script));if(entry!==canonicalStart)continue;
 }catch{continue}
 let initialEnv;
 try{
  if(await realpath('/proc/'+pid+'/exe')!==canonicalNode)throw Error();
  const envFiles=[];
  for(let i=1;i<args.length;i++){
   if(args[i]==='--env-file'||args[i]==='--env-file-if-exists')envFiles.push(args[++i]);
   else if(args[i].startsWith('--env-file='))envFiles.push(args[i].slice(11));
  }
  for(const file of envFiles)if(await realpath(resolve(cwd,file))!==canonicalEnv)throw Error();
  const entries=(await readFile('/proc/'+pid+'/environ','utf8')).split('\0').filter(v=>v.includes('='));
  initialEnv=Object.fromEntries(entries.map(v=>{const i=v.indexOf('=');return [v.slice(0,i),v.slice(i+1)]}));
  if(!envFiles.length&&!initialEnv.MANCAVE_OWNER_UID)throw Error();
 }catch{throw Error('Cannot verify one companion process configuration. Nothing changed.')}
 matches.push({pid:Number(pid),initialEnv,effectiveEnv:{...expectedEnv,...initialEnv}});
}
const runtimeEnv=companionRuntime(matches,expectedEnv,process.env);
if(matches.length>1)console.log('Found '+matches.length+' verified copies of this companion. They will be restarted as one after validation.');
const stage=await mkdtemp(join(directory,'.ps5-stage-'));
let backup,backupReady=false,mutated=false;const originals=new Set();
try{
 for(const [file,hash] of Object.entries(files)){
  const response=await fetch('https://raw.githubusercontent.com/Broncos5523/left-right-/'+ref+'/'+file,{signal:AbortSignal.timeout(45000)});
  if(!response.ok)throw Error('PlayStation update download failed');
  const source=await response.text();
  if(createHash('sha256').update(source).digest('hex')!==hash)throw Error('PlayStation update integrity check failed');
  await writeFile(join(stage,file),source,{mode:0o600});
  await exec(process.execPath,['--check',join(stage,file)]);
 }
 await writeFile(join(stage,'start-check.mjs'),patched,{mode:0o600});await exec(process.execPath,['--check',join(stage,'start-check.mjs')]);
 // Read-only Firebase scope preflight with the staged code; never sends a TV command.
 const {symlink}=await import('node:fs/promises');
 for(const name of await readdir(directory)){
  if((name.endsWith('.mjs')&&!Object.hasOwn(files,name)&&name!=='start-check.mjs')||name==='node_modules'){
   try{await symlink(join(directory,name),join(stage,name))}catch(error){if(error.code!=='EEXIST')throw error}
  }
 }
 try{await exec(process.execPath,['--env-file='+envPath,join(stage,'start-check.mjs')],{cwd:stage,env:{...runtimeEnv,MANCAVE_PREFLIGHT_ONLY:'1',MANCAVE_ENABLE_SIDE_TV:'1'},timeout:60000,maxBuffer:262144})}
 catch{throw Error('Existing Firebase scope preflight failed. Nothing changed; private output withheld.')}
 console.log('Existing companion permissions checked.');
 backup=join(directory,'backup-before-ps5','dashboard-'+Date.now());await mkdir(backup,{recursive:true,mode:0o700});
 await copyFile(start,join(backup,'hardware-scoped-bridge-start.mjs'));
 await writeFile(join(backup,'.env.local'),originalEnv,{mode:0o600});backupReady=true;
 for(const file of Object.keys(files)){try{await copyFile(join(directory,file),join(backup,file));originals.add(file)}catch(error){if(error.code!=='ENOENT')throw error}}
 mutated=true;for(const file of Object.keys(files))await copyFile(join(stage,file),join(directory,file));
 await writeFile(start+'.ps5-tmp',patched,{mode:0o600});await rename(start+'.ps5-tmp',start);
 const enabledEnv=originalEnv.replace(/^MANCAVE_ENABLE_SIDE_TV=.*(?:\r?\n|$)/gm,'');
 await writeFile(envPath+'.ps5-tmp',enabledEnv+'\nMANCAVE_ENABLE_SIDE_TV=1\n',{mode:0o600});await rename(envPath+'.ps5-tmp',envPath);
}catch(error){
 if(backupReady){await copyFile(join(backup,'hardware-scoped-bridge-start.mjs'),start);await copyFile(join(backup,'.env.local'),envPath);if(mutated)for(const file of Object.keys(files)){if(originals.has(file))await copyFile(join(backup,file),join(directory,file));else await rm(join(directory,file),{force:true})}}
 throw error;
}finally{await rm(stage,{recursive:true,force:true})}
if(matches.length){
 for(const record of matches){try{process.kill(record.pid,'SIGINT')}catch(error){if(error.code!=='ESRCH')throw error}}
 for(let count=0;count<65;count++){
  const alive=matches.some(record=>{try{process.kill(record.pid,0);return true}catch{return false}});
  if(!alive)break;if(count===64)throw Error('A companion is still stopping. No duplicate was started.');await delay(1000);
 }
}
console.log('Side TV and PS5 scene controls installed. Starting the existing companion.');
const child=spawn(process.execPath,['--env-file='+envPath,'hardware-scoped-bridge-start.mjs'],{cwd:directory,env:{...runtimeEnv,MANCAVE_ENABLE_SIDE_TV:'1'},stdio:'inherit'});
child.on('error',()=>{console.error('Companion could not start. Previous startup is saved in backup-before-ps5.');process.exitCode=1});
child.on('exit',code=>{process.exitCode=code??1});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));

}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){await main().catch(error=>{console.error(error.message||"Side TV installation stopped.");process.exitCode=1})}
