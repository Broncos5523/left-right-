// Generate a review-only pair of RTDB rule subtrees for a dedicated hardware account.
// Never edits/deploys the live database rules. Existing ancestor grants MUST be audited.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const validUid=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
export function makeScopedHardwareRules({ownerUid,bridgeUid,deviceFragment,sceneFragment}){
 if(!validUid(ownerUid)||!validUid(bridgeUid)||ownerUid===bridgeUid)throw Error('Distinct owner and bridge Firebase UIDs required');
 const owner="auth != null && auth.uid === '"+ownerUid+"' && auth.token.firebase.sign_in_provider !== 'anonymous'";
 const bridge="auth != null && auth.uid === '"+bridgeUid+"' && auth.token.firebase.sign_in_provider !== 'anonymous'";
 const result={rules:{}};
 for(const [name,fragment] of [['hardwareDevices',deviceFragment],['hardwareScenes',sceneFragment]]){
  const original=fragment?.rules?.[name]?.$uid;
  if(!original)throw Error('Missing draft rules '+name);
  // Use an explicit owner path, not a wildcard giving the bridge access to other users.
  const branch=JSON.parse(JSON.stringify(original).replaceAll('$uid',"'"+ownerUid+"'"));
  branch['.read']='('+owner+') || ('+bridge+')';
  branch.heartbeat['.write']=bridge;
  branch.receipts['.write']=bridge;
  const request=name==='hardwareDevices'?branch.requests.$id:branch.request;
  const prior=request['.write'];
  request['.write']='('+prior+') || (('+bridge+') && data.exists() && !newData.exists())';
  result.rules[name]={[ownerUid]:branch};
 }
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
 const load=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'));
 console.log(JSON.stringify(makeScopedHardwareRules({ownerUid:process.env.MANCAVE_OWNER_UID,bridgeUid:process.env.MANCAVE_BRIDGE_UID,deviceFragment:load('./hardware-device-rules.fragment.json'),sceneFragment:load('./hardware-scene-rules.fragment.json')}),null,2));
 }catch(e){console.error(e.message);process.exitCode=1}
}
