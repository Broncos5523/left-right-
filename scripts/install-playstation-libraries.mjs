// Install in the stopped companion's Termius tab, then restart that same companion.
import {readFile,writeFile,mkdir,copyFile,rename,stat,mkdtemp,rm} from 'node:fs/promises';
import {homedir} from 'node:os';import {join,resolve} from 'node:path';
import {execFile,spawn} from 'node:child_process';import {promisify} from 'node:util';
import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
const exec=promisify(execFile);
const files={
 'playstation-library-reader.mjs':'1ee5ec7c1719334235c232758af825d497ab29c317c27070268c46fca08d7101',
 'playstation-snapshot.mjs':'c796aae0183e4338d0292ba1c81e39fffc1094703140a32605f6e0f1f465ad17',
 'scripts/repair-gaming-companion.mjs':'f59c3236f867ad631129189efe209599241f958b27feb49d71edf3bf2b31a637'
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
 const revision=process.argv[2];if(!/^[a-f0-9]{40}$/.test(revision||''))throw Error('Pinned release required');
 const home=homedir(),ps=join(home,'mcsb-playstation'),companion=join(home,'mcsb-companion-v2'),snapshotPath=join(ps,'snapshot.mjs');
 await stat(join(companion,'.env.local'));await stat(join(ps,'node_modules','psn-api'));const source=await readFile(snapshotPath,'utf8'),patched=addLibraryReader(source);
 const stage=await mkdtemp(join(companion,'.ps5-libraries-'));let backup,changed=false;
 const targets=[['playstation-library-reader.mjs',join(ps,'playstation-library-reader.mjs')],['playstation-snapshot.mjs',join(ps,'playstation-snapshot.mjs')],['playstation-snapshot.mjs',join(companion,'playstation-snapshot.mjs')],['scripts/repair-gaming-companion.mjs',join(home,'mcsb-repair-gaming.mjs')]];
 const originals=new Map();
 try{
  for(const [file,hash] of Object.entries(files)){
   const response=await fetch('https://raw.githubusercontent.com/Broncos5523/left-right-/'+revision+'/'+file,{signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error('Library update download failed');
   const text=await response.text();if(createHash('sha256').update(text).digest('hex')!==hash)throw Error('Library update integrity check failed');
   const target=join(stage,file.split('/').at(-1));await writeFile(target,text,{mode:0o600});await exec(process.execPath,['--check',target]);
  }
  await writeFile(join(stage,'snapshot-check.mjs'),patched,{mode:0o600});await exec(process.execPath,['--check',join(stage,'snapshot-check.mjs')]);
  backup=join(companion,'backup-before-ps5','libraries-'+Date.now());await mkdir(backup,{recursive:true,mode:0o700});
  await copyFile(snapshotPath,join(backup,'snapshot.mjs'));originals.set(snapshotPath,source);
  for(const [index,[file,target]] of targets.entries()){
   try{const value=await readFile(target);originals.set(target,value);await writeFile(join(backup,index+'-'+file.split('/').at(-1)),value,{mode:0o600})}catch(error){if(error.code!=='ENOENT')throw error;originals.set(target,null)}
  }
  changed=true;
  for(const [file,target] of targets){await copyFile(join(stage,file.split('/').at(-1)),target)}
  await writeFile(snapshotPath+'.library-tmp',patched,{mode:0o600});await rename(snapshotPath+'.library-tmp',snapshotPath);
  try{await exec(process.execPath,[snapshotPath],{cwd:ps,timeout:60000,maxBuffer:262144})}catch{throw Error('Profile refresh failed; restoring previous scripts. Private output withheld.')}
  const result=JSON.parse(await readFile(join(ps,'snapshot.json'),'utf8'));
  for(const [key,label] of [['owned','Owned'],['plus','Plus'],['installed','Installed']]){const v=result.extended?.[key];console.log(label+': '+(v?.status||'unavailable')+' · '+(v?.games?.length||0)+' titles')}
  console.log('Library update installed. Starting the existing gaming companion.');
 }catch(error){
  if(changed)for(const [target,value] of originals){if(value===null)await rm(target,{force:true});else await writeFile(target,value,{mode:0o600})}
  throw error;
 }finally{await rm(stage,{recursive:true,force:true})}
 const child=spawn(process.execPath,[join(home,'mcsb-repair-gaming.mjs')],{stdio:'inherit'});
 child.on('error',()=>{console.error('Companion restart failed. Run the existing gaming repair command.');process.exitCode=1});child.on('exit',code=>{process.exitCode=code??1});
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main().catch(error=>{console.error(error.message||'Library install stopped');process.exitCode=1});
