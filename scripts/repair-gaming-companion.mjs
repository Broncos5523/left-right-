// Repair only the existing gaming companion runtime flags. Auth and console modules remain untouched.
import {readFile,writeFile,mkdir,copyFile,rename,stat,readdir,readlink,realpath} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join,resolve,basename} from 'node:path';
import {spawn,execFile} from 'node:child_process';
import {promisify,parseEnv} from 'node:util';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const exec=promisify(execFile);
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

export function sameCompanionOwner(actual,expected){
 return ['MANCAVE_OWNER_UID','MANCAVE_BRIDGE_UID','MANCAVE_DATABASE_URL'].every(key=>typeof expected[key]==='string'&&expected[key]&&actual[key]===expected[key]);
}
export function enableGamingFlags(source,runtime){
 let text=source;
 const flags={MANCAVE_ENABLE_XBOX_NETWORK:'1',MANCAVE_ENABLE_PLAYSTATION:'1',MANCAVE_ENABLE_SIDE_TV:'1'};
 for(const key of ['MANCAVE_ENABLE_LOCAL_HARMONY','MANCAVE_ENABLE_LOCAL_SCENES'])if(['0','1'].includes(runtime[key]))flags[key]=runtime[key];
 for(const [key,value] of Object.entries(flags)){text=text.replace(new RegExp('^(?:export\\s+)?'+key+'\\s*=.*(?:\\r?\\n|$)','gm'),'');text+='\n'+key+'='+value+'\n'}
 return text;
}
async function main(){
 const h=homedir(),directory=join(h,'mcsb-companion-v2'),start=join(directory,'hardware-scoped-bridge-start.mjs'),envPath=join(directory,'.env.local');
 await stat(start);await stat(join(directory,'node_modules'));
 for(const file of ['tokens.json','console.json']){try{await stat(join(h,'.mcsb-xbox-node',file))}catch{throw Error('Existing Xbox sign-in/console files were not found. Nothing changed.')}}
 const originalEnv=await readFile(envPath,'utf8'),expectedEnv=parseEnv(originalEnv),homeRoot=await realpath(h),canonicalNode=await realpath(process.execPath);
 const matches=[];
 for(const pid of await readdir('/proc')){
  if(!/^\d+$/.test(pid)||Number(pid)===process.pid)continue;
  let cwd,args,entry;
  try{cwd=await readlink('/proc/'+pid+'/cwd');args=(await readFile('/proc/'+pid+'/cmdline','utf8')).split('\0').filter(Boolean);const script=nodeEntryScript(args);if(!script)continue;entry=await realpath(resolve(cwd,script));if(basename(entry)!=='hardware-scoped-bridge-start.mjs'||!entry.startsWith(homeRoot+'/'))continue}catch{continue}
  let initialEnv,effectiveEnv={};
  try{
   if(await realpath('/proc/'+pid+'/exe')!==canonicalNode)throw Error();
   const envFiles=[];
   for(let i=1;i<args.length;i++){if(['--env-file','--env-file-if-exists'].includes(args[i]))envFiles.push(args[++i]);else if(args[i].startsWith('--env-file='))envFiles.push(args[i].slice(11))}
   for(const file of envFiles){const path=await realpath(resolve(cwd,file));if(!path.startsWith(homeRoot+'/'))throw Error();Object.assign(effectiveEnv,parseEnv(await readFile(path,'utf8')))}
   const entries=(await readFile('/proc/'+pid+'/environ','utf8')).split('\0').filter(v=>v.includes('='));initialEnv=Object.fromEntries(entries.map(v=>{const i=v.indexOf('=');return [v.slice(0,i),v.slice(i+1)]}));Object.assign(effectiveEnv,initialEnv);
   if(!effectiveEnv.MANCAVE_OWNER_UID)throw Error();
  }catch{throw Error('Cannot verify a scoped companion configuration. Nothing changed.')}
  // Different accounts and differently named services remain untouched.
  if(sameCompanionOwner(effectiveEnv,expectedEnv))matches.push({pid:Number(pid),initialEnv,effectiveEnv});
 }
 const runtime=companionRuntime(matches,expectedEnv,process.env);
 const enabled={...runtime,MANCAVE_ENABLE_XBOX_NETWORK:'1',MANCAVE_ENABLE_PLAYSTATION:'1',MANCAVE_ENABLE_SIDE_TV:'1'};
 try{await exec(process.execPath,['--env-file='+envPath,start],{cwd:directory,env:{...enabled,MANCAVE_PREFLIGHT_ONLY:'1'},timeout:60000,maxBuffer:262144})}catch{throw Error('Read-only companion scope check failed. Nothing changed; private output withheld.')}
 const backup=join(directory,'backup-before-ps5','runtime-'+Date.now());await mkdir(backup,{recursive:true,mode:0o700});await copyFile(envPath,join(backup,'.env.local'));
 await writeFile(envPath+'.gaming-tmp',enableGamingFlags(originalEnv,enabled),{mode:0o600});await rename(envPath+'.gaming-tmp',envPath);
 console.log('Xbox, PlayStation updates and side TV enabled. Existing sign-in files preserved.');
 if(matches.length){
  console.log('Restarting '+matches.length+' verified companion process'+(matches.length===1?'':'es')+' as one.');
  for(const record of matches){try{process.kill(record.pid,'SIGINT')}catch(error){if(error.code!=='ESRCH')throw error}}
  for(let attempt=0;attempt<65;attempt++){const alive=matches.some(record=>{try{process.kill(record.pid,0);return true}catch{return false}});if(!alive)break;if(attempt===64)throw Error('A companion is still stopping. No duplicate started.');await delay(1000)}
 }
 const child=spawn(process.execPath,['--env-file='+envPath,start],{cwd:directory,env:enabled,stdio:'inherit'});
 child.on('error',()=>{console.error('Companion did not start; original environment saved in backup-before-ps5.');process.exitCode=1});child.on('exit',code=>{process.exitCode=code??1});
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){await main().catch(error=>{console.error(error.message||'Gaming companion repair stopped.');process.exitCode=1})}
