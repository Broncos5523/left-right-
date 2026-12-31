import {executeSideTVCommand} from './hardware-side-tv-adapter.mjs';
import {executePlayStationTVScene} from './hardware-side-tv-control.mjs';
// Confirmed scene subset, using the original local bridge endpoint mappings.
// No invented main-TV input switching or Xbox app launches.
import {launchInstalledRokuApp} from './hardware-roku-apps.mjs';
const rokuAddresses=Object.freeze({left19:'192.168.4.43',right19:'192.168.4.44',right65:'192.168.4.39'});
const rokuAppIds=Object.freeze({glance:'883742',xfinity:'123132',youtube:'837'});
import {executeXboxCommand} from './hardware-xbox-network-adapter.mjs';
const sceneGames=Object.freeze({'nba-2k27':'9N3D82TFF6C4','play-madden':'9NJ6F163VF8C','gta6':'9NL3WWNZLZZN'});
const xboxScenes=new Set(['xbox-and-chill','nba-2k27','play-madden','gta6','watch-wwe']);
import {executeFranchiseScene,configReady,activeRoles} from './madden-franchise-scene.mjs';
const franchiseCommands=new Set(['madden-franchise','madden-franchise-restore']);
import {sceneIds,validateRequest} from './hardware-scene-protocol.mjs';
export function sceneSteps(scene){
 if(!sceneIds.includes(scene))throw Error('Unsupported scene');
 if(scene==='playstation-5'||franchiseCommands.has(scene))return [];
 const step=(label,path,body)=>({label,path,body});
 const sound=step('Soundbar','/command',{command:['game-time','nfl-game-day','first-amendment-audits'].includes(scene)?'InputHdmi2':'InputHdmi3'});
 if(!['game-time','nfl-game-day'].includes(scene))return [sound];
 return [sound,
 step('Portrait board','/onn/launch',{device:'portrait'}),
 step('Analytics HDMI 1','/tcl',{action:'hdmi1'}),
 step('Left 19 GLANCE','/roku',{device:'left19',app:'glance'}),
 step('Right 19 GLANCE','/roku',{device:'right19',app:'glance'}),
 step('Right 65','/roku',{device:'right65',app:scene==='nfl-game-day'?'youtube':'xfinity'})];
}
export async function executeSceneRequest(request,{uid,now=Date.now(),seen,token,fetcher=fetch,xboxEnabled=false,xboxExecutor=executeXboxCommand,sideTVEnabled=false,roomScenesEnabled=true,sideTVExecutor=executeSideTVCommand,franchiseExecutor=executeFranchiseScene,franchiseReady=configReady,franchiseActive=activeRoles}){
 if(!validateRequest(request,uid,now))throw Error('Invalid or expired scene request');
 if(!(seen instanceof Map))throw Error('Replay protection required');
 if(request.scene!=='playstation-5'&&!roomScenesEnabled)throw Error('Room scenes are not enabled');
 if(request.scene!=='playstation-5'&&!/^[0-9a-f]{32}$/.test(token||''))throw Error('Local Harmony adapter disabled');
 for(const [id,expiry] of seen)if(expiry<=now)seen.delete(id);
 if(seen.has(request.id))throw Error('Duplicate scene request');
 seen.set(request.id,request.expiresAt);
 if(request.scene==='playstation-5'){
  if(!sideTVEnabled)throw Error('Side TV control is not enabled');
  const result=await executePlayStationTVScene({tv:key=>sideTVExecutor(key,{enabled:true})});
  return {...result,id:request.id};
 }
 if(franchiseCommands.has(request.scene)){
  if(!franchiseReady())throw Error('Install and configure the local Madden Franchise board map first');
  const result=await franchiseExecutor({restore:request.scene==='madden-franchise-restore'});
  return {...result,id:request.id,scene:request.scene};
 }
 // Leaving franchise mode must bring the five original receiver URLs back.
 // The regular scene request and assignment then function exactly as before.
 if(franchiseActive().length){
  const result=await franchiseExecutor({restore:true});
  if(result.status!=='accepted')return {...result,id:request.id,scene:request.scene,status:'rejected',message:'Original boards not fully restored; retry Return to previous layout.'};
 }
 const steps=[];
 for(const step of sceneSteps(request.scene)){
  try{
   if(step.path==='/roku'){
    const ip=rokuAddresses[step.body.device],app=rokuAppIds[step.body.app];
    if(!ip||!app)throw Error('Unmapped scene Roku or app');
    const result=await launchInstalledRokuApp(ip,app,fetcher);
    if(result.status!=='accepted')throw Error('Roku launch not acknowledged');
    steps.push({label:step.label,status:'accepted',verified:false});
    continue;
   }
   const response=await fetcher('http://127.0.0.1:8787'+step.path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(step.body),redirect:'error',signal:AbortSignal.timeout(25000)});
   if(!response.ok)throw Error('Local bridge HTTP '+response.status);
   const v=await response.json();
   if(step.path==='/command'&&v?.accepted!==true)throw Error('No Harmony acknowledgment');
   if(step.path==='/onn/launch'&&v?.onn?.launchSent!==true)throw Error('No board launch acknowledgment');
   if(step.path==='/tcl'&&typeof v?.message!=='string')throw Error('No device acknowledgment');
   steps.push({label:step.label,status:'accepted',verified:v?.verified===true});
  }catch(e){steps.push({label:step.label,status:'failed',verified:false,message:String(e.message).slice(0,120)})}
 }
 if(xboxScenes.has(request.scene)&&xboxEnabled){
  const product=sceneGames[request.scene],label=product?'Xbox Network Game Launch':'Xbox Network Power On';
  try{const result=await xboxExecutor(product?'WakeLaunch:'+product:'PowerOn',{enabled:true,scene:true});if(result.status!=='accepted')throw Error('Xbox operation not acknowledged');steps.push({label,status:'accepted',verified:false});}
  catch(e){steps.push({label,status:'failed',verified:false,message:String(e.message).slice(0,120)});}
 }
 return {id:request.id,scene:request.scene,status:steps.every(s=>s.status==='accepted')?'partial':'failed',steps,manual:[...(xboxScenes.has(request.scene)?[xboxEnabled?(sceneGames[request.scene]?'Verify game appeared on TV':'Select game or WWE manually'):'Xbox power control not yet connected; select game or WWE manually']:['Xbox power unchanged; select programming manually']),'Soundbar handles source selection; physical display and artwork verification separate']};
}
