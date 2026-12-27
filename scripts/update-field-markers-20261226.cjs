'use strict';
// Restart only this user's existing upper-TV gateway and verify served field code.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process'),https=require('node:https'),http=require('node:http');
const revision='c976fc1aeabcb82879023b062af170741c043218',marker='20261226-field-clean-r3';
const root=path.join(os.homedir(),'.man-cave-upper-tv'),script=path.join(root,'gateway-corrected.cjs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function get(url){return new Promise((resolve,reject)=>{const req=(url.startsWith('https:')?https:http).get(url,r=>{let body='';r.setEncoding('utf8');r.on('data',s=>{body+=s;if(body.length>1000000)r.destroy(Error('Unexpected response size'));});r.on('error',reject);r.on('end',()=>r.statusCode===200?resolve(body):reject(Error('HTTP '+r.statusCode)));});req.setTimeout(15000,()=>req.destroy(Error('Request timed out')));req.on('error',reject);});}
(async()=>{
 if(!fs.existsSync(script))throw Error('Existing gateway file not found; nothing was stopped.');
 console.log('Checking the tested field revision...');
 const source=await get('https://raw.githubusercontent.com/Broncos5523/left-right-/'+revision+'/virtual-playing-surface-model-v2.mjs');
 if(!source.includes(marker))throw Error('Field revision check failed; nothing was stopped.');
 const ownScript=fs.realpathSync(script),pids=[];
 for(const pid of fs.readdirSync('/proc').filter(p=>/^\d+$/.test(p))){
  if(Number(pid)===process.pid)continue;
  try{
   const args=fs.readFileSync('/proc/'+pid+'/cmdline','utf8').split('\0').filter(Boolean);
   if(!/^node(?:js)?$/.test(path.basename(args[0]||'')))continue;
   const cwd=fs.readlinkSync('/proc/'+pid+'/cwd');
   if(args.slice(1).some(arg=>path.basename(arg)==='gateway-corrected.cjs'&&fs.realpathSync(path.resolve(cwd,arg))===ownScript))pids.push(Number(pid));
  }catch{}
 }
 for(const pid of pids){console.log('Restarting upper-TV gateway PID '+pid);process.kill(pid,'SIGTERM');}
 for(let n=0;n<30;n++){let alive=false;for(const pid of pids)try{process.kill(pid,0);alive=true;}catch{}if(!alive)break;await delay(100);}
 for(const pid of pids)try{process.kill(pid,0);throw Error('Gateway did not stop; no replacement was started.');}catch(e){if(e.code!=='ESRCH')throw e;}
 const log=fs.openSync(path.join(root,'gateway-restart.log'),'a',0o600);
 const child=spawn(process.execPath,[script],{cwd:root,env:{...process.env,UPPER_TV_REVISION:revision,UPPER_TV_INTEGRATED:'1',UPPER_TV_FOOTBALL_PREVIEW:'1',UPPER_TV_LOCAL_SCENES:'1',UPPER_TV_LOCAL_FX:'1'},detached:true,stdio:['ignore',log,log]});
 child.on('error',e=>console.error('Gateway launch failed: '+e.message));child.unref();fs.closeSync(log);
 let verified=false,lastError;
 for(let n=0;n<6;n++){await delay(700);try{const served=await get('http://192.168.4.27:8794/virtual-playing-surface-model-v2.mjs');if(!served.includes(marker))throw Error('Port 8794 is serving another revision');verified=true;break;}catch(e){lastError=e;}}
 if(verified){const html=await get('http://192.168.4.27:8794/upper-football-dark-turf-live-review.html');if(!html.includes('LINE OF SCRIMMAGE'))throw Error('Updated marker renderer not served yet.');}
 if(!verified)throw Error('Field update not confirmed: '+lastError?.message+'. See gateway-restart.log.');
 console.log('READY: football field code verified on port 8794.');
 console.log('Refresh the existing page on the top-right TV once.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
