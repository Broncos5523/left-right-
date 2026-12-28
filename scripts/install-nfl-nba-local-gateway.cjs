'use strict';
// Local, explicit one-command installer for the existing unmanaged Termux gateway.
// Default mode is read-only validation; --apply changes only that gateway after preflight.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),http=require('node:http'),https=require('node:https'),cp=require('node:child_process');
const {patch,marker}=require('./gateway-nfl-nba-patcher.cjs');
const root=path.join(os.homedir(),'.man-cave-upper-tv'),file=path.join(root,'gateway-corrected.cjs'),configFile=path.join(root,'nfl-nba-release-revision.txt'),url='http://192.168.4.27:8794';
const revision=process.argv[2],apply=process.argv[3]==='--apply';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const get=(u,max=12000000)=>new Promise((resolve,reject)=>{const req=(u.startsWith('https:')?https:http).get(u,{headers:{'User-Agent':'ManCave-Release/1'}},r=>{let size=0,chunks=[];r.on('data',b=>{size+=b.length;if(size>max)r.destroy(Error('Response too large'));else chunks.push(b)});r.on('error',reject);r.on('end',()=>r.statusCode===200?resolve(Buffer.concat(chunks)):reject(Error('HTTP '+r.statusCode+' '+new URL(u).pathname)));});req.setTimeout(12000,()=>req.destroy(Error('Timeout')));req.on('error',reject)});
function pids(){
 const real=fs.realpathSync(file);return fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x)).map(Number).filter(pid=>{try{const args=fs.readFileSync('/proc/'+pid+'/cmdline','utf8').split('\0').filter(Boolean);if(!/^node(?:js)?$/.test(path.basename(args[0]||'')))return false;const cwd=fs.readlinkSync('/proc/'+pid+'/cwd');return args.slice(1).some(a=>path.basename(a)==='gateway-corrected.cjs'&&fs.realpathSync(path.resolve(cwd,a))===real)}catch{return false}});
}
function envFor(pid){const vals=Object.fromEntries(fs.readFileSync('/proc/'+pid+'/environ','utf8').split('\0').filter(x=>x.startsWith('UPPER_TV_')&&x.includes('=')).map(x=>[x.slice(0,x.indexOf('=')),x.slice(x.indexOf('=')+1)]));if(!/^[0-9a-f]{40}$/.test(vals.UPPER_TV_REVISION||''))throw Error('Unable to verify the currently running revision');for(const k of ['UPPER_TV_INTEGRATED','UPPER_TV_FOOTBALL_PREVIEW','UPPER_TV_LOCAL_SCENES','UPPER_TV_LOCAL_FX'])if(vals[k]!=='1')throw Error('The existing gateway options differ; no changes made');return vals}
async function stop(pid){if(!pids().includes(pid))throw Error('Gateway process changed unexpectedly');process.kill(pid,'SIGTERM');for(let i=0;i<40;i++){await wait(100);if(!pids().includes(pid))return}throw Error('Gateway failed to stop')}
function start(env){const fd=fs.openSync(path.join(root,'gateway-restart.log'),'a',0o600);try{const child=cp.spawn(process.execPath,[file],{cwd:root,env:{...process.env,...env},detached:true,stdio:['ignore',fd,fd]});child.on('error',()=>{});child.unref();return child.pid}finally{fs.closeSync(fd)}}
async function health(newBuild){let error;for(let i=0;i<10;i++){try{const page=(await get(url+'/follow.html')).toString();if(newBuild&&!page.includes('releasePhase(a)'))throw Error('New follow route not served');const a=JSON.parse((await get(url+'/assignment')).toString());if(!a||typeof a.mode!=='string')throw Error('Invalid assignment');if(newBuild){const release=JSON.parse((await get(url+'/nfl-nba-release-status')).toString());if(!release.enabled)throw Error('New release not enabled');const field=await get(url+'/nfl-field-assets/den.jpg');if(field[0]!==255||field[1]!==216)throw Error('NFL asset not served');const court=await get(url+'/nba-review/asset/courts/bos.jpg');if(court[0]!==255||court[1]!==216)throw Error('NBA asset not served');const m=(await get(url+'/nba-review/nba-model.mjs')).toString();if(!m.includes('/summary?league=NBA&event='))throw Error('Local NBA data path not served')}return}catch(e){error=e;await wait(750)}}throw error;}
(async()=>{
 if(!/^[a-f0-9]{40}$/.test(revision||''))throw Error('Supply the exact tested release revision');
 if(!fs.existsSync(file))throw Error('Existing gateway not found; no changes made');
 if(fs.existsSync(configFile))throw Error('Existing release configuration found; no changes made');
 const prefix=process.env.PREFIX;if(prefix&&fs.existsSync(path.join(prefix,'var/service/upper-board-gateway/run')))throw Error('Managed gateway detected; this unmanaged installer will not change its launcher');
 const active=pids();if(active.length!==1)throw Error('Expected exactly one existing gateway process; no changes made');
 const before=envFor(active[0]),original=fs.readFileSync(file,'utf8'),candidate=patch(original);
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'mancave-nfl-nba-')),temp=path.join(scratch,'candidate.cjs');
 try{fs.writeFileSync(temp,candidate,{mode:0o600});cp.execFileSync(process.execPath,['--check',temp],{stdio:'pipe'});const g=require(temp);for(const h of [g.followPage,g.fxPage()])for(const m of h.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))if(m[1])new vm.Script(m[1]);if(!g.followPage.includes('releasePhase(a)')||!g.fxPage().includes('syncFX(a)'))throw Error('Receiver/FX compatibility check failed');}finally{fs.rmSync(scratch,{recursive:true,force:true})}
 await health(false);
 const base='https://raw.githubusercontent.com/Broncos5523/left-right-/'+revision+'/';
 for(const name of ['nfl-field-art-review.html','nfl-phase-review.html','nba-review/court-preview.html','nba-review/basketball-phase-preview.html','nba-review/nba-model.mjs']){const b=await get(base+name);if(b.length<100)throw Error('Incomplete release file '+name)}
 const oldModel=(await get('https://raw.githubusercontent.com/Broncos5523/left-right-/'+before.UPPER_TV_REVISION+'/virtual-playing-surface-model-v2.mjs')).toString();if(!oldModel.includes('20261226-field-clean-r3'))throw Error('The active fallback is not the confirmed R3 revision; no change made');
 if(!apply){console.log('READY FOR RELEASE: gateway identity, exact source patch, FX syntax, active service and release files verified. Nothing changed.');return;}
 if(pids().length!==1||!pids().includes(active[0])||fs.readFileSync(file,'utf8')!==original)throw Error('Gateway changed during preflight; no changes made');
 const backup=file+'.before-nfl-nba-'+new Date().toISOString().replace(/[:.]/g,'-');fs.copyFileSync(file,backup,fs.constants.COPYFILE_EXCL);
 const mode=fs.statSync(file).mode&0o777,staging=file+'.nfl-nba.tmp';
 let stopped=false,newPid=null,configCreated=false;
 try{
  fs.writeFileSync(staging,candidate,{mode,flag:'wx'});await stop(active[0]);stopped=true;fs.renameSync(staging,file);fs.writeFileSync(configFile,revision+'\n',{mode:0o600,flag:'wx'});configCreated=true;newPid=start({...before,UPPER_TV_NFL_NBA_REVISION:revision});await health(true);console.log('SUCCESS: NFL/NBA gateway ready. Refresh the original top-right address once. Previous fallback revision and backup retained.'); 
 }catch(e){
  try{if(newPid&&pids().includes(newPid))await stop(newPid);if(stopped){if(configCreated)fs.rmSync(configFile);fs.copyFileSync(backup,file);if(pids().length===0)start(before);await health(false)}console.error('Release stopped; original gateway retained or restored: '+e.message)}catch(re){console.error('Release stopped; backup retained. Recovery check failed: '+re.message)}process.exitCode=1;
 }finally{if(fs.existsSync(staging))fs.rmSync(staging)}
})().catch(e=>{console.error('STOPPED: '+e.message);process.exitCode=1;});
