// Local-only, fixed five-board launch. No dynamic URL arguments from Firebase.
// Map is installed privately on the hardware host and pins each Android identity.
import {readFileSync,writeFileSync,mkdirSync,renameSync,existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join,dirname} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pathToFileURL} from 'node:url';
const run=promisify(execFile);
export const roles=Object.freeze(['top-left','top-right','left','right','bottom']);
const roleLabels=Object.freeze({'top-left':'Franchise HQ','top-right':'League Leaders',left:'Left Matchup Wing',right:'Right Matchup Wing',bottom:'Matchup Analytics'});
const pathRoot=join(homedir(),'.man-cave','madden-franchise');
const configPath=join(pathRoot,'scene-targets.json'),activePath=join(pathRoot,'scene-active.json');
const validTarget=t=>t==='emulator-5554'||(/^192\.168\.4\.(?:[1-9]|[1-9]\d|1\d\d|2[0-4]\d|25[0-4]):[1-9]\d{0,4}$/.test(t||'')&&Number(t.split(':')[1])<=65535);
const validIdentity=t=>typeof t==='string'&&/^[a-f\d]{1,16}$/i.test(t)&&!/^0+$/.test(t);
const canonicalIdentity=t=>validIdentity(t)?t.toLowerCase().padStart(16,'0'):null;
function isOrigin(v){try{const u=new URL(v);return u.protocol==='http:'&&/^192\.168\.4\.(?:[1-9]|[1-9]\d|1\d\d|2[0-4]\d|25[0-4])$/.test(u.hostname)&&u.port==='8796'&&u.pathname==='/'&&!u.search&&!u.hash&&!u.username&&!u.password;}catch{return false}}
const pcTarget=d=>d.role==='bottom'&&d.target==='pc-analytics';
const pcRestore='https://broncos5523.github.io/left-right-/analytics-tv.html';
function validRestore(v,origin,role){try{
 const u=new URL(v),o=new URL(origin);
 if(u.username||u.password||u.hash)return false;
 if(role==='top-right'||role==='bottom')return u.protocol==='http:'&&u.hostname===o.hostname&&u.port===(role==='top-right'?'8794':'8795')&&u.pathname===(role==='top-right'?'/follow.html':'/rotation-preview/index.html')&&!u.search;
 return u.protocol==='https:'&&u.hostname==='broncos5523.github.io'&&u.pathname==='/left-right-/'+(role==='top-left'?'upper-screen-integrated-review.html':role+'.html')&&u.search===(role==='top-left'?'?side=top-left':'');
}catch{return false}}
export function validateConfig(c,{pin=true}={}){
 if(!c||!isOrigin(c.origin)||!Array.isArray(c.targets)||c.targets.length!==5)throw Error('Missing approved five-board local map');
 if(new Set(c.targets.map(d=>d.role)).size!==5||!roles.every(r=>c.targets.some(d=>d.role===r))||new Set(c.targets.map(d=>d.target)).size!==5)throw Error('Duplicate or unsupported display target');
 for(const d of c.targets){
  const allowedPkgs=['left','right'].includes(d.role)?['com.amazon.cloud9','com.phlox.tvwebbrowser']:['com.phlox.tvwebbrowser'];
  if(pcTarget(d)){if(d.pkg!=='browser'||d.restoreUrl!==pcRestore||d.identity!==undefined)throw Error('Invalid PC analytics receiver');continue;}
  if(!validTarget(d.target)||!allowedPkgs.includes(d.pkg)||!validRestore(d.restoreUrl,c.origin,d.role)||(pin&&!validIdentity(d.identity)))throw Error('Invalid display map: '+d.role);
  if((d.role==='bottom')!==(d.target==='emulator-5554'))throw Error('Unexpected local display role');
 }
 if(pin&&new Set(c.targets.filter(d=>!pcTarget(d)).map(d=>canonicalIdentity(d.identity))).size!==c.targets.filter(d=>!pcTarget(d)).length)throw Error('Duplicate Android identity');
 return c;
}
const readJSON=p=>JSON.parse(readFileSync(p,'utf8'));
function atomic(p,data){mkdirSync(dirname(p),{recursive:true,mode:0o700});const tmp=p+'.tmp';writeFileSync(tmp,JSON.stringify(data,null,2)+'\n',{mode:0o600});renameSync(tmp,p)}
export function configReady(){try{validateConfig(readJSON(configPath));return true}catch{return false}}
function readActive(){if(!existsSync(activePath))return [];const a=readJSON(activePath);if(!Array.isArray(a)||a.some(r=>!roles.includes(r))||new Set(a).size!==a.length)throw Error('Invalid local active scene state');return a}
export function activeRoles(){try{return readActive()}catch{return []}}
export const boardURL=(origin,role)=>{if(!isOrigin(origin)||!roles.includes(role))throw Error('Invalid franchise board URL');return new URL('/board?role='+role,origin).toString()};
export function launchArgs(d,url){return ['-s',d.target,'shell','am','start','-a','android.intent.action.VIEW','-d',url,'-p',d.pkg,...(d.pkg==='com.phlox.tvwebbrowser'?['--ez','com.phlox.tvwebbrowser.EXTRA_OPEN_IN_SAME_TAB','true']:[])]}
const adb=async args=>(await run('adb',args,{timeout:12000,maxBuffer:1024*1024})).stdout.trim();
export function systemIO(){return {
 async ready(url){const r=await fetch(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(7000)});if(r.body)await r.body.cancel().catch(()=>{});return r.ok},
 async pcReady(origin){try{const r=await fetch(new URL('/pc-analytics/health',origin),{signal:AbortSignal.timeout(5000)});return r.ok&&(await r.json()).connected===true}catch{return false}},
 async connect(t){try{if(t!=='emulator-5554'&&await adb(['-s',t,'get-state']).catch(()=>null)!=='device')await adb(['connect',t]);return await adb(['-s',t,'get-state'])==='device'}catch{return false}},
 async identity(t){try{const v=(await adb(['-s',t,'shell','settings','get','secure','android_id'])).toLowerCase();return canonicalIdentity(v)}catch{return null}},
 async hasBrowser(d){try{return /^package:/.test(await adb(['-s',d.target,'shell','pm','path',d.pkg]))}catch{return false}},
 async launch(d,url){const v=await adb(launchArgs(d,url));if(!v||/error|unable to resolve|exception/i.test(v))throw Error('Browser launch not acknowledged')}
}}
async function eligible(d,io){return await io.connect(d.target)&&canonicalIdentity(await io.identity(d.target))===canonicalIdentity(d.identity)&&await io.hasBrowser(d)}
export async function executeFranchiseScene({restore=false,config=readJSON(configPath),io=systemIO(),loadActive=readActive,saveActive=a=>atomic(activePath,a)}={}){
 validateConfig(config);const active=new Set(loadActive());
 const selected=config.targets.filter(d=>!restore||active.has(d.role));
 if(restore&&!selected.length)return {status:'accepted',steps:[],manual:['The normal board receiver pages were already active or no franchise launch was recorded.']};
 const url=d=>restore?d.restoreUrl:boardURL(config.origin,d.role);
 const pcReady=d=>io.pcReady(config.origin);
 // Confirm every board URL and device before any launch. Never launch on an offline or reassigned address.
 const checks=await Promise.all(selected.map(async d=>{try{return pcTarget(d)?(await io.ready(new URL('/pc-analytics',config.origin).toString())&&(restore||await pcReady(d))):await io.ready(url(d))&&await eligible(d,io)}catch{return false}}));
 if(!checks.every(Boolean))return {status:'rejected',message:'Five-board preflight failed. No display changed.',steps:selected.map((d,i)=>({label:roleLabels[d.role],status:checks[i]?'ready':'failed',verified:false})),manual:['Check the board service and the five ADB display connections, then retry.']};
 const steps=[];
 for(const d of selected){
  try{
   if(pcTarget(d)){
    if(restore)active.delete(d.role);else{if(!await pcReady(d))throw Error('PC analytics receiver disconnected');active.add(d.role)}
    saveActive([...active]);steps.push({label:'PC Matchup Analytics',status:'accepted',verified:false});continue;
   }
   if(!await eligible(d,io))throw Error('Display connection changed');
   // Record intent before dispatch: an interrupted process must still offer recovery.
   if(!restore){active.add(d.role);saveActive([...active])}
   await io.launch(d,url(d));
   if(restore){active.delete(d.role);saveActive([...active])}
   steps.push({label:roleLabels[d.role],status:'accepted',verified:false});
  }catch(e){steps.push({label:roleLabels[d.role],status:'failed',verified:false,message:String(e.message).slice(0,120)})}
 }
 const passed=steps.filter(s=>s.status==='accepted').length;
 return {status:passed===steps.length?'accepted':passed?'partial':'failed',steps,manual:[restore?'Original receiver pages requested; existing assignments are unchanged.':'Five board pages requested; center Xbox, side TV, 32″ Live Game Center, portrait, Roku devices and soundbar unchanged.','Browser launch acknowledged; physical display/fullscreen verification remains manual.']};
}
// Explicit installation command: reads device identities and browser packages only, sends no VIEW intents.
export async function configureFranchiseScene({origin,targets,io=systemIO(),save=c=>atomic(configPath,c)}) {
 const c=validateConfig({origin,targets},{pin:false});
 const pinned=[];
 for(const role of roles){const d=c.targets.find(x=>x.role===role);if(pcTarget(d)){pinned.push({...d});continue;}if(!await io.connect(d.target)||!await io.hasBrowser(d))throw Error(role+' browser unavailable; map not saved');const identity=await io.identity(d.target);if(!validIdentity(identity))throw Error(role+' Android identity unavailable');pinned.push({...d,identity:canonicalIdentity(identity)})}
 const cfg=validateConfig({origin,targets:pinned}); save(cfg);return {roles:roles.slice(),saved:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const file=process.argv[3];
 if(process.argv[2]!=='--configure'||!file)throw Error('Use --configure with the private approved role map JSON.');
 if(existsSync(activePath)&&readActive().length)throw Error('Restore original boards before replacing the local map');
 const {origin,targets}=readJSON(file);
 configureFranchiseScene({origin,targets}).then(r=>console.log('Pinned '+r.roles.length+' approved displays; no display changed.')).catch(e=>{console.error(e.message);process.exitCode=1});
}
