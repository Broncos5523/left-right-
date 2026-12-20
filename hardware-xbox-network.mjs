// Local-only Xbox Network acceptance utility. Uses the documented public desktop OAuth
// registration and request shapes from python-xbox v0.4.0 (MIT).
// No IR, extra dependencies, Microsoft password handling or Firebase credentials.
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,chmod,readFile,writeFile,rename} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
const root=join(homedir(),'.mcsb-xbox-node'),redirect='http://localhost:8080/auth/callback',clientId='388ea51c-0b25-4029-aae2-17df49d23905',scope='Xboxlive.signin Xboxlive.offline_access';
const tokenPath=join(root,'tokens.json'),consolePath=join(root,'console.json');
const tokenUrl='https://login.live.com/oauth20_token.srf',base='https://xccs.xboxlive.com';
let signedInXuid=null;
async function save(path,value){await mkdir(root,{recursive:true,mode:0o700});await chmod(root,0o700);const tmp=path+'.'+randomUUID();await writeFile(tmp,JSON.stringify(value),{mode:0o600,flag:'wx'});await rename(tmp,path);}
async function ask(prompt,hidden=false){if(!process.stdin.isTTY)throw Error('Interactive terminal required');if(hidden)process.stdout.write(prompt);const muted=new Writable({write(_c,_e,done){done()}});const rl=createInterface({input:process.stdin,output:hidden?muted:process.stdout,terminal:true});try{return (await rl.question(hidden?'':prompt)).trim()}finally{rl.close();if(hidden)process.stdout.write('\n')}}
async function request(url,{method='GET',json,form,headers={},timeoutMs=20000}={}){const r=await fetch(url,{method,headers:{...headers,...(json?{'Content-Type':'application/json'}:form?{'Content-Type':'application/x-www-form-urlencoded'}:{})},body:json?JSON.stringify(json):form?new URLSearchParams(form):undefined,redirect:'error',signal:AbortSignal.timeout(timeoutMs)});if(!r.ok)throw Error('Xbox request failed (HTTP '+r.status+') at '+new URL(url).hostname);return r.json()}
async function oauth(form){const t=await request(tokenUrl,{method:'POST',form:{client_id:clientId,scope,...form}});if(typeof t.access_token!=='string'||!t.access_token||typeof t.refresh_token!=='string'||!t.refresh_token)throw Error('OAuth response did not include required tokens');await save(tokenPath,t);return t;}
// Only return a code when the callback target and current state both match.
export function parseCallback(input,state){
 let answer;
 try{answer=new URL(input.trim())}catch{return {error:'The full callback URL was not received. Copy the complete Safari address, not just localhost.'}}
 const expected=new URL(redirect);
 if(answer.origin!==expected.origin||answer.pathname!==expected.pathname||answer.username||answer.password)return {error:'Wrong callback address. Expected http://localhost:8080/auth/callback.'};
 if(answer.searchParams.getAll('state').length!==1||answer.searchParams.get('state')!==state)return {error:'Sign-in session does not match. Use the newest Microsoft sign-in link, not an older Safari tab.'};
 if(answer.searchParams.has('error'))return {error:'Microsoft declined or cancelled authorization. Restart sign-in and review the consent screen.'};
 const codes=answer.searchParams.getAll('code');
 if(codes.length!==1||!codes[0])return {error:'The callback is missing the authorization code. Copy the full address including its query string.'};
 return {code:codes[0]};
}
async function authorize(){
 const state=randomBytes(24).toString('base64url'),u=new URL('https://login.live.com/oauth20_authorize.srf');
 u.search=new URLSearchParams({client_id:clientId,response_type:'code',approval_prompt:'auto',scope,redirect_uri:redirect,state});
 console.log('Open this NEW Microsoft sign-in URL on your iPhone:\n'+u.href+'\nAfter login, tap the Safari address bar and copy the full localhost callback address. Paste only into this hidden prompt, never into chat.');
 for(let i=0;i<4;i++){
  const input=await ask('Callback address (or type cancel): ',true);
  if(input==='cancel')throw Error('Authorization cancelled');
  const result=parseCallback(input,state);
  if(result.code)return oauth({grant_type:'authorization_code',code:result.code,redirect_uri:redirect});
  console.log(result.error);
  if(i<3)console.log('You can paste again without restarting or generating a new sign-in link.');
 }
 throw Error('Callback validation failed');
}
async function refresh(){const t=JSON.parse(await readFile(tokenPath,'utf8'));return oauth({grant_type:'refresh_token',refresh_token:t.refresh_token});}
async function authHeader(t){const user=await request('https://user.auth.xboxlive.com/user/authenticate',{method:'POST',headers:{'x-xbl-contract-version':'1'},json:{RelyingParty:'http://auth.xboxlive.com',TokenType:'JWT',Properties:{AuthMethod:'RPS',SiteName:'user.auth.xboxlive.com',RpsTicket:'d='+t.access_token}}});if(!user.Token)throw Error('Xbox user token unavailable');const x=await request('https://xsts.auth.xboxlive.com/xsts/authorize',{method:'POST',headers:{'x-xbl-contract-version':'1'},json:{RelyingParty:'http://xboxlive.com',TokenType:'JWT',Properties:{UserTokens:[user.Token],SandboxId:'RETAIL'}}});const hash=x.DisplayClaims?.xui?.[0]?.uhs;if(!hash||!x.Token)throw Error('Xbox authorization unavailable');signedInXuid=/^\d{1,20}$/.test(x.DisplayClaims?.xui?.[0]?.xid)?x.DisplayClaims.xui[0].xid:null;return 'XBL3.0 x='+hash+';'+x.Token;}
// Wake once, wait for an observed On state, then let the dashboard settle.
export async function awaitXboxLaunchReady({readPower,wake,clock=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),wakeTimeoutMs=45000,pollMs=2500,settleMs=8000}){
 const on=async()=>{try{return await readPower()==='On'}catch{return false}};
 if(await on())return {woke:false};
 await wake();
 const deadline=clock()+wakeTimeoutMs;
 while(clock()<deadline){
  await sleep(Math.min(pollMs,deadline-clock()));
  if(clock()>=deadline)break;
  if(await on()){
   if(clock()>=deadline)break;
   await sleep(settleMs);
   if(await on())return {woke:true};
  }
 }
 throw Error('Xbox wake not confirmed; launch not sent');
}
// Read-only storage totals; reject incomplete, duplicate, or invalid device data.
export function storageFromConsoleList(value,target){
 const matches=Array.isArray(value?.result)?value.result.filter(c=>c?.id===target):[];
 return {status:value?.status,result:matches.length===1?matches[0].storageDevices:null};
}
export function normalizeStorage(value){
 if(value?.status?.errorCode!=='OK'||!Array.isArray(value.result)||!value.result.length||value.result.length>32)return null;
 const ids=new Set();let totalBytes=0,freeBytes=0;
 for(const d of value.result){
  if(typeof d?.storageDeviceId!=='string'||!d.storageDeviceId||ids.has(d.storageDeviceId)||!Number.isSafeInteger(d.totalSpaceBytes)||!Number.isSafeInteger(d.freeSpaceBytes)||d.totalSpaceBytes<=0||d.freeSpaceBytes<0||d.freeSpaceBytes>d.totalSpaceBytes)return null;
  ids.add(d.storageDeviceId);totalBytes+=d.totalSpaceBytes;freeBytes+=d.freeSpaceBytes;
 }
 return Number.isSafeInteger(totalBytes)&&Number.isSafeInteger(freeBytes)?{totalBytes,freeBytes,deviceCount:ids.size}:null;
}
// Microsoft title-history progress is scoped to achievements, not game ownership.
export function normalizeXboxTitleProgress(source){
 const uint=v=>Number.isSafeInteger(v)&&v>=0&&v<=4294967295?v:null;
 const seen=new Set(),out=[];
 for(const row of (Array.isArray(source)?source:[]).slice(0,250)){
  const titleId=String(row?.titleId??'');
  if(!/^\d{1,10}$/.test(titleId)||seen.has(titleId))continue;
  const earned=uint(row.earnedAchievements??row.earned),score=uint(row.currentGamerscore??row.score),max=uint(row.maxGamerscore??row.max);
  if(earned===null&&score===null)continue;
  if(score!==null&&max!==null&&score>max)continue;
  seen.add(titleId);out.push({titleId,earned,score,max});
 }
 return out;
}
// Opaque page cursors never leave the host or change the destination.
export async function readXboxAchievementHistory(xuid,{get=request,headers={},budgetMs=5000,clock=Date.now}={}){
 if(typeof xuid!=='string'||!/^\d{1,20}$/.test(xuid))return null;
 const seen=new Set(),rows=[],start=clock();
 let cursor=null;
 for(let page=0;page<5&&rows.length<250;page++){
  const remaining=budgetMs-(clock()-start);
  if(remaining<=0)break;
  const uri=new URL('https://achievements.xboxlive.com/users/xuid('+xuid+')/history/titles');
  uri.searchParams.set('maxItems','100');
  if(cursor)uri.searchParams.set('continuationToken',cursor);
  let result;
  try{result=await get(uri.href,{headers:{...headers,'x-xbl-contract-version':'2'},timeoutMs:remaining})}
  catch(error){if(!rows.length)throw error;break}
  if(!Array.isArray(result?.titles))break;
  // Dedupe by exact title ID before the bound; keep the first version.
  const ids=new Set(rows.map(r=>String(r.titleId)));
  let overflow=false;
  for(const row of result.titles){const id=String(row?.titleId??'');if(!/^\d{1,10}$/.test(id)||ids.has(id))continue;if(rows.length===250){overflow=true;break}ids.add(id);rows.push(row)}
  if(overflow)break;
  const paging=result.pagingInfo;
  if(paging&&paging.continuationToken===null)return {titles:rows,complete:!Number.isSafeInteger(paging.totalItems)||rows.length>=paging.totalItems};
  const next=paging?.continuationToken;
  if(typeof next!=='string'||!next||next.length>128||seen.has(next)||!result.titles.length)break;
  seen.add(next);cursor=next;
 }
 return {titles:rows,complete:false};
}
// Persist display-only progress to avoid repeating optional requests every minute.
export async function cachedXboxAchievementHistory(xuid,{load,save,read=readXboxAchievementHistory,clock=Date.now,headers}={}){
 if(typeof xuid!=='string'||!/^\d{1,20}$/.test(xuid))return null;
 let prior;try{const v=await load?.();if(v?.account===xuid&&Number.isSafeInteger(v.checkedAt)&&v.checkedAt<=clock()&&Array.isArray(v.result?.titles))prior=v}catch{}
 if(prior&&clock()-prior.checkedAt<(prior.result.complete?1800000:300000))return prior.result;
 try{
  const result=await read(xuid,{headers,clock});
  if(!result)return prior?{...prior.result,complete:false}:null;
  const safe={titles:normalizeXboxTitleProgress(result.titles),complete:result.complete===true};
  if(!safe.titles.length&&prior?.result.titles.length){safe.titles=prior.result.titles;safe.complete=false;}
  try{await save?.({account:xuid,checkedAt:clock(),result:safe})}catch{}
  return safe;
 }catch(err){
  if(!prior)throw err;
  const result={...prior.result,complete:false};
  try{await save?.({account:xuid,checkedAt:clock(),result})}catch{}
  return result;
 }
}
export async function readGamingSnapshot({readProfile,readPresence,readConsole,readHistory=async()=>null,readStorage=async()=>null,readAchievements=async()=>null,now=Date.now}){
 const results=await Promise.allSettled([readProfile(),readPresence(),readConsole(),readHistory(),readStorage(),readAchievements()]);
 const [profile,presence,consoleInfo,history]=results.map(r=>r.status==='fulfilled'?r.value:null);
 const clean=v=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,180):null;
 const settings=Array.isArray(profile?.profileUsers?.[0]?.settings)?profile.profileUsers[0].settings:[];
 const setting=id=>settings.find(s=>s.id===id)?.value;
 const score=String(setting('Gamerscore')??'');
 const diagnostic=(result,hasData)=>result.status==='fulfilled'?(hasData?'ok':'empty'):/HTTP (\d{3})/.test(String(result.reason?.message))?'http-'+String(result.reason.message).match(/HTTP (\d{3})/)[1]:/timeout|abort/i.test(String(result.reason?.name))?'timeout':'unavailable';
 const snapshot={observedAt:now(),gamertag:clean(setting('Gamertag')),gamerscore:/^\d{1,12}$/.test(score)?score:null,
  gamerpic:normalizeGamerpic(setting('GameDisplayPicRaw')),profileStatus:diagnostic(results[0],settings.length),presenceStatus:diagnostic(results[1],presence?.state),
  accountState:['Online','Away','Offline'].find(s=>s.toLowerCase()===String(presence?.state).toLowerCase())||null,
  consolePower:consoleInfo?.status?.errorCode==='OK'?clean(consoleInfo.powerState):null,currentTitle:null,lastTitle:null,currentTitleId:null,lastTitleId:null,currentProductId:null,lastProductId:null,lastPlayedAt:null,historyStatus:diagnostic(results[3],history?.titles?.length)};
 // Presence is account-wide. Only label foreground console activity as a title.
 const titles=(Array.isArray(presence?.devices)?presence.devices:[]).filter(d=>['XboxOne','XboxSeries','XboxSeriesX','XboxSeriesS','Xbox360'].includes(d.type)).flatMap(d=>Array.isArray(d.titles)?d.titles:[]);
 const activeTitles=titles.filter(t=>String(t.state).toLowerCase()==='active'&&t.name!=='Xbox Dashboard');
 const active=activeTitles.find(t=>['full','fill'].includes(String(t.placement).toLowerCase()))||(activeTitles.length===1?activeTitles[0]:null);
 const consoleOff=['off','connectedstandby','standby'].includes(String(snapshot.consolePower).toLowerCase());
 if(snapshot.accountState==='Online'&&!consoleOff){snapshot.currentTitle=clean(active?.name);snapshot.currentTitleId=clean(String(active?.id||''))||null}
 const consoleHistory=(Array.isArray(history?.titles)?history.titles:[]).filter(t=>String(t.type).toLowerCase()==='game'&&Array.isArray(t.devices)&&t.devices.some(d=>/^xbox/i.test(d))&&Number.isFinite(Date.parse(t.titleHistory?.lastTimePlayed))&&Date.parse(t.titleHistory.lastTimePlayed)<=now()+60000).sort((a,b)=>Date.parse(b.titleHistory.lastTimePlayed)-Date.parse(a.titleHistory.lastTimePlayed));
 const recent=consoleHistory[0];
 const productId=t=>typeof t?.productId==='string'&&/^[A-Z0-9]{12}$/.test(t.productId)?t.productId:null;
 if(snapshot.currentTitleId)snapshot.currentProductId=productId(consoleHistory.find(t=>String(t.titleId)===snapshot.currentTitleId));
 if(recent){snapshot.lastTitle=clean(recent.name);snapshot.lastTitleId=clean(String(recent.titleId||''))||null;snapshot.lastProductId=productId(recent);snapshot.lastPlayedAt=new Date(recent.titleHistory.lastTimePlayed).toISOString()}
 else if(snapshot.accountState==='Offline')snapshot.lastTitle=clean(presence?.lastSeen?.titleName);
 const progressResponse=results[5].status==='fulfilled'?results[5].value:null;
 snapshot.titleProgress=normalizeXboxTitleProgress(progressResponse?.titles);
 snapshot.titleProgressStatus=progressResponse?.complete===false&&snapshot.titleProgress.length?'partial':diagnostic(results[5],snapshot.titleProgress.length);
 snapshot.storage=normalizeStorage(results[4].status==='fulfilled'?results[4].value:null);
 snapshot.storageStatus=diagnostic(results[4],snapshot.storage);
 return snapshot;
}
export function normalizeGamerpic(value){
 if(typeof value!=='string'||value.length>4096)return null;
 try{const url=new URL(value);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return null;
  if(!['xboxlive.com','xbox.com','s-microsoft.com'].some(host=>url.hostname===host||url.hostname.endsWith('.'+host)))return null;
  url.protocol='https:';return url.href;
 }catch{return null}
}
async function run(action){if(!['authorize','select','status','on','off','apps','library','launch','wake-launch'].includes(action))throw Error('Choose authorize, select, status, on, off, apps or launch');const auth=await authHeader(await(action==='authorize'?authorize():refresh()));const sg=(path,options={})=>request(base+path,{...options,headers:{Authorization:auth,'x-xbl-contract-version':'4',skillplatform:'RemoteManagement','MS-CV':randomBytes(16).toString('base64').replace(/=+$/,'')+'.0'}});const valid=r=>{if(r?.status?.errorCode!=='OK')throw Error('Xbox Network rejected request');return r};if(['authorize','select'].includes(action)){const r=valid(await sg('/lists/devices?queryCurrentDevice=false&includeStorageDevices=false'));const items=(Array.isArray(r.result)?r.result:[]).filter(c=>c.remoteManagementEnabled===true&&typeof c.id==='string');if(!items.length)throw Error('No remote-enabled console found');items.forEach((c,i)=>console.log((i+1)+'. '+String(c.name)+' ('+String(c.consoleType)+', '+String(c.powerState)+')'));const index=Number(await ask('Select console number: '));if(!Number.isInteger(index)||index<1||index>items.length)throw Error('Invalid console selection');await save(consolePath,{id:items[index-1].id});console.log('Xbox selected. No power command sent.');return}const target=JSON.parse(await readFile(consolePath,'utf8')).id;if(typeof target!=='string'||!target)throw Error('Select console first');if(action==='apps'||action==='library'||action==='launch'||action==='wake-launch'){
 if(action==='wake-launch'){
 await awaitXboxLaunchReady({
 readPower:async()=>{const r=await sg('/consoles/'+encodeURIComponent(target));return r?.status?.errorCode==='OK'?r.powerState:null},
 wake:async()=>valid(await sg('/commands',{method:'POST',json:{destination:'Xbox',type:'Power',command:'WakeUp',sessionId:randomUUID(),sourceId:'com.microsoft.smartglass',parameters:[{}],linkedXboxId:target}}))
 });
 }
 const inventory=valid(await sg('/lists/installedApps?'+new URLSearchParams({deviceId:target})));
 const apps=(Array.isArray(inventory.result)?inventory.result:[]).filter(a=>typeof a.oneStoreProductId==='string'&&/^[a-zA-Z0-9]{8,32}$/.test(a.oneStoreProductId)&&typeof a.name==='string').map(a=>({name:a.name.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,180),productId:a.oneStoreProductId,type:String(a.contentType||'').slice(0,50)}));
 if(action==='apps'){console.log(JSON.stringify(apps,null,2));return}
 if(action==='library'){
  const headers={Authorization:auth,'x-xbl-contract-version':'2',Accept:'application/json','Content-Type':'application/json','Accept-Language':'en-US'};
  const profileUser=signedInXuid?'xuid('+signedInXuid+')':'me';
  const snapshot=await readGamingSnapshot({readProfile:()=>request('https://profile.xboxlive.com/users/'+profileUser+'/profile/settings?settings=Gamertag,Gamerscore,GameDisplayPicRaw',{headers}),readPresence:()=>request('https://userpresence.xboxlive.com/users/'+profileUser+'?level=all',{headers:{...headers,'x-xbl-contract-version':'3'}}),readStorage:async()=>storageFromConsoleList(await sg('/lists/devices?queryCurrentDevice=false&includeStorageDevices=true'),target),readConsole:()=>sg('/consoles/'+encodeURIComponent(target)),readAchievements:()=>cachedXboxAchievementHistory(signedInXuid,{headers,load:async()=>{const s=await readFile(join(root,'title-progress.json'),'utf8');return s.length<100000?JSON.parse(s):null},save:value=>save(join(root,'title-progress.json'),value)}),readHistory:()=>request('https://titlehub.xboxlive.com/users/'+profileUser+'/titles/titlehistory/decoration/detail,image,productId?maxItems=20',{headers:{...headers,'x-xbl-client-name':'XboxApp','x-xbl-client-type':'UWA','x-xbl-client-version':'39.39.22001.0'}})});
  console.log(JSON.stringify({apps,snapshot}));return;
 }
 const productId=process.argv[3];
 const chosen=apps.find(a=>a.productId===productId);
 if(!chosen)throw Error('Selected title is not in the installed library');

 const result=valid(await sg('/commands',{method:'POST',json:{destination:'Xbox',type:'Shell',command:'ActivateApplicationWithOneStoreProductId',sessionId:randomUUID(),sourceId:'com.microsoft.smartglass',parameters:[{oneStoreProductId:chosen.productId}],linkedXboxId:target}}));
 console.log(JSON.stringify({status:'accepted',verified:false,name:chosen.name,message:'Xbox Network acknowledged launch; check the TV.'}));return;
 }if(action==='status'){const r=valid(await sg('/consoles/'+encodeURIComponent(target)));console.log(JSON.stringify({status:'accepted',power:r.powerState}));return}valid(await sg('/commands',{method:'POST',json:{destination:'Xbox',type:'Power',command:action==='on'?'WakeUp':'TurnOff',sessionId:randomUUID(),sourceId:'com.microsoft.smartglass',parameters:[{}],linkedXboxId:target}}));console.log(JSON.stringify({status:'accepted',verified:false,message:'Xbox Network acknowledged power command; inspect the console.'}));}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)try{await run(process.argv[2])}catch(e){console.error('Xbox operation failed: '+(e instanceof SyntaxError?'Invalid response':String(e.message).startsWith('Xbox request failed')?e.message:['Authorization cancelled','Callback validation failed','No remote-enabled console found','Selected title is not in the installed library','Xbox wake not confirmed; launch not sent','Invalid console selection','Xbox Network rejected request'].includes(e.message)?e.message:e.code==='ENOENT'?'Authorize and select console first':'Check local configuration or network connection'));process.exitCode=1}

