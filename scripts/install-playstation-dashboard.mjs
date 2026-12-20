// Run on the existing Termux host. Never prints credentials or replaces Xbox/Harmony code.
import {readFile,writeFile,mkdir,mkdtemp,copyFile,rename,stat,readdir,readlink,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
const exec=promisify(execFile);
const files={
 'playstation-snapshot.mjs':'faf3ac8ea5b027623dd72faa2811257fc73bf7a1af15c8c6bafa5ba2450e5a11',
 'hardware-playstation-publisher.mjs':'87ea36f6451314e765e5951fc056a63f5c8737ae1d20a11ef984ca7696bfdd19'
};
const ref=process.argv[2];
if(!/^[a-f0-9]{40}$/.test(ref||''))throw Error('A pinned repository commit is required');
const directory=join(homedir(),'mcsb-companion-v2'),playstation=join(homedir(),'mcsb-playstation');
const start=join(directory,'hardware-scoped-bridge-start.mjs'),envPath=join(directory,'.env.local');
await stat(join(directory,'node_modules'));await stat(join(playstation,'snapshot.mjs'));await stat(envPath);
const original=await readFile(start,'utf8'),originalEnv=await readFile(envPath,'utf8');
const marker="if(e.MANCAVE_ENABLE_PLAYSTATION==='1')stops.push(startPlayStationPublisher({db,uid}));";
let patched=original;
if(!original.includes(marker)){
 if(original.includes('startPlayStationPublisher')||(original.match(/let stopping=false;/g)||[]).length!==1)throw Error('Unexpected companion startup version. Nothing changed.');
 patched="import {startPlayStationPublisher} from './hardware-playstation-publisher.mjs';\n"+original.replace('let stopping=false;',marker+'\nlet stopping=false;');
}
const matches=[];
for(const pid of await readdir('/proc')){
 if(!/^\d+$/.test(pid)||Number(pid)===process.pid)continue;
 try{
  const cwd=await readlink('/proc/'+pid+'/cwd');
  const args=(await readFile('/proc/'+pid+'/cmdline','utf8')).split('\0');
  if(args.some(v=>v&&resolve(cwd,v)===start))matches.push(Number(pid));
 }catch{}
}
if(matches.length>1)throw Error('Multiple copies of the companion are running. Nothing changed.');
let runtimeEnv={...process.env};
if(matches.length){
 // Preserve the actual process flags, without printing or persisting its credentials.
 try{const entries=(await readFile('/proc/'+matches[0]+'/environ','utf8')).split('\0').filter(v=>v.includes('='));runtimeEnv={...process.env,...Object.fromEntries(entries.map(v=>{const i=v.indexOf('=');return [v.slice(0,i),v.slice(i+1)]}))}}
 catch{throw Error('Cannot preserve current companion settings. Nothing changed.');}
}
const stage=await mkdtemp(join(directory,'.ps5-stage-'));
let backup;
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
 // One consolidated read-only account check before touching the running companion.
 const {readPlayStationSnapshot}=await import('file://'+join(stage,'hardware-playstation-publisher.mjs'));
 const snapshot=await readPlayStationSnapshot({directory:playstation});
 console.log('PlayStation verified:',snapshot.onlineId||'profile unavailable','·',snapshot.consoleState,'·',snapshot.recentGames.length,'recent games');
 backup=join(directory,'backup-before-ps5','dashboard-'+Date.now());await mkdir(backup,{recursive:true,mode:0o700});
 await copyFile(start,join(backup,'hardware-scoped-bridge-start.mjs'));
 await writeFile(join(backup,'.env.local'),originalEnv,{mode:0o600});
 for(const file of Object.keys(files)){try{await copyFile(join(directory,file),join(backup,file))}catch(error){if(error.code!=='ENOENT')throw error}}
 for(const file of Object.keys(files))await copyFile(join(stage,file),join(directory,file));
 await writeFile(start+'.ps5-tmp',patched,{mode:0o600});await rename(start+'.ps5-tmp',start);
 const enabledEnv=originalEnv.replace(/^MANCAVE_ENABLE_PLAYSTATION=.*(?:\r?\n|$)/gm,'');
 await writeFile(envPath+'.ps5-tmp',enabledEnv+'\nMANCAVE_ENABLE_PLAYSTATION=1\n',{mode:0o600});await rename(envPath+'.ps5-tmp',envPath);
}catch(error){
 if(backup){await copyFile(join(backup,'hardware-scoped-bridge-start.mjs'),start);await copyFile(join(backup,'.env.local'),envPath)}
 throw error;
}finally{await rm(stage,{recursive:true,force:true})}
if(matches.length){
 process.kill(matches[0],'SIGINT');
 for(let count=0;count<65;count++){try{process.kill(matches[0],0)}catch{break}if(count===64)throw Error('Companion is still stopping. Do not start a duplicate.');await delay(1000)}
}
console.log('PS5 dashboard update installed. Starting the existing companion.');
const child=spawn(process.execPath,['--env-file='+envPath,'hardware-scoped-bridge-start.mjs'],{cwd:directory,env:{...runtimeEnv,MANCAVE_ENABLE_PLAYSTATION:'1'},stdio:'inherit'});
child.on('error',()=>{console.error('Companion could not start. Previous startup is saved in backup-before-ps5.');process.exitCode=1});
child.on('exit',code=>{process.exitCode=code??1});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
