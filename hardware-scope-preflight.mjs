// Read-only preflight using the dedicated Firebase client identity.
// A permitted read of unrelated data is a deployment blocker.
export async function checkHardwareScope({db,uid,sceneEnabled=false}){
 const results=[];
 async function check(path,expected){
  let allowed=false;
  try{await db.ref(path).once('value');allowed=true}
  catch(e){if(!/permission.denied|permission_denied/i.test(String(e?.code||'')+' '+String(e?.message||'')))throw Error('Preflight unavailable at '+path+': '+String(e?.code||'connection error'))}
  results.push({path,expected,allowed,pass:allowed===expected});
 }
 await check('hardwareDevices/'+uid+'/heartbeat',true);
 if(sceneEnabled)await check('hardwareScenes/'+uid+'/heartbeat',true);
 for(const path of ['screens','receiverStatus','hardwareDevices','hardwareScenes','hardwareDevices/__scope_probe__/heartbeat','hardwareScenes/__scope_probe__/heartbeat'])await check(path,false);
 return {pass:results.every(r=>r.pass),results};
}
