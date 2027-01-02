import {db,auth,ref,update,onValue,onAuthStateChanged} from './firebase.js';
import {chooseUpperInput,switchUpperInput} from './upper-tv-input-ui.mjs';
import {savedGame,launchGame} from './xbox-chill-picker.mjs?v=upper-samsung-r2';
const catalog=window.ManCaveSceneCatalog,sides=['left','right','analytics'],assignments={},ready=new Set(),receipts={};
const restoreKey='mcsb-custom-scenes-previous-layout-v1';let user=null,busy=false,message='',clockOffset=0,clockReady=false,unsubs=[],restore=null,hardwareStatus='',hardwareSequence=0;
try{const saved=JSON.parse(localStorage.getItem(restoreKey)||'null');if(validRestore(saved))restore=saved}catch{}
const allowed=new Set(['team','analytics','live','upcoming','rotation','wrestling','gta-gallery','gta6','gta-neon','gta-street','gta-crew','gta-firefight','gta-map','broncos-legends','broncos-moments']);
function validRestore(v){return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>sides.includes(k))&&sides.every(k=>v[k]===null||v[k]&&typeof v[k]==='object'&&v[k].type!=='scene-artwork')}
function canSend(){return !!user&&!user.isAnonymous&&ready.size===3&&clockReady&&!busy&&!window.ManCaveBridge?.wingStatus?.().busy}
function gtaWing(v){return v?.type==='gta6'||(v?.type==='gta-gallery'&&v.view==='random')}
function gtaSceneWing(side){const v=assignments[side],map=assignments.analytics;return gtaWing(v)&&map?.type==='gta-map'&&map.map==='leonida'&&v.updatedAt===map.updatedAt}
function activeGta(){return gtaSceneWing('left')&&gtaSceneWing('right')}
function activeScene(){if(activeGta())return 'gta6';const values=sides.map(s=>assignments[s]);return values.every(v=>v?.type==='scene-artwork'&&v.scene===values[0]?.scene&&v.transitionId===values[0]?.transitionId)?values[0].scene:''}
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const franchiseReady=()=>window.ManCaveHardwareScenes?.franchiseReady?.()===true;
const franchiseActive=()=>window.ManCaveHardwareScenes?.franchiseActive?.()===true;
const franchiseCanSend=()=>!!user&&!user.isAnonymous&&!busy&&franchiseReady();
window.addEventListener('mancave-franchise-capability',()=>render());
function render(){
 const node=document.getElementById('customScenes');if(!node)return;
 const selected=franchiseActive()?'madden-franchise':activeScene(),scene=catalog.get(selected),loaded=sides.filter(side=>receipts[side]?.scene?.stage==='loaded'&&receipts[side].scene.transitionId===assignments[side]?.transitionId&&receipts[side].scene.scene===selected).length;
 const status=message||(!user||user.isAnonymous?'Connect your controller to enable scenes.':ready.size!==3||!clockReady?'Loading your display assignments…':scene?scene.label+' · '+loaded+'/3 receivers report artwork loaded.':selected==='gta6'?'GTA VI 21-photo slideshow assigned to both wings and Leonida map to the 32″ Analytics Center.':'Choose a scene to configure your displays.');
 node.className='customScenes';node.innerHTML='<h2>Custom Scenes</h2><p>Each scene uses its approved display assignments.</p><div class="customSceneGrid">'+[
 {id:'game-time',label:'Game Time',image:'game-time',navigate:true},
 {id:'nfl-game-day',label:'NFL Game Day',image:'nfl-game-day',navigate:true},
 {id:'xbox-and-chill',label:'Xbox & Chill',image:'xbox-and-chill'},
 {id:'playstation-5',label:'PlayStation 5',image:'playstation-5'},
 {id:'nba-2k27',label:'NBA 2K27',image:'nba-2k-27'},
 {id:'play-madden',label:'Madden 27',image:'madden-27'},
 {id:'madden-franchise',label:'Madden Franchise',image:'madden-27',franchise:true},
 {id:'gta6',label:'GTA 6',image:'gta-6'},
 {id:'watch-wwe',label:'Wrestling',image:'wrestling'},
 {id:'first-amendment-audits',label:'Time to Audit',image:'time-to-audit'}
 ].map(s=>'<button type="button" class="customSceneTile" '+(s.restore?'data-custom-scene-restore':s.navigate?'data-custom-scene-sports="'+s.id+'"':'data-custom-scene="'+s.id+'"')+' aria-label="'+escape(s.label)+'" aria-pressed="'+(selected===s.id)+'" '+(!s.navigate&&(s.id==='playstation-5'?(!user||user.isAnonymous||busy):s.franchise?!franchiseCanSend():(!canSend()||(s.restore&&!restore)))?'disabled':'')+(s.pending?' title="Control mapping pending"':'')+'>'+('<img src="./assets/scene-buttons/'+s.image+(s.id==='playstation-5'?'.svg':'.jpeg')+'" alt="'+escape(s.label)+'" loading="eager" decoding="async">')+(s.franchise?'<span class="customSceneFranchiseLabel">FRANCHISE</span>':'')+'</button>').join('')+'</div><p class="customSceneStatus" role="status" aria-live="polite">'+escape(status+(hardwareStatus?' '+hardwareStatus:''))+'</p><div class="customSceneActions"><button type="button" data-custom-scene-restore '+(franchiseActive()?(!franchiseCanSend()?'disabled':''):(!canSend()||!restore?'disabled':''))+'>Return to previous layout</button>'+(!user||user.isAnonymous?'<a href="./command-center-2-controls.html?tab=settings&section=liveBridge">Connect controller</a>':'')+'</div><p class="customSceneMain">'+escape(scene?'Main TV: '+scene.mainProgramming+'. Select its source using your existing TV controls.':'Main TV programming uses your existing TV controls.')+'</p>';
}
function preloadScene(scene){return Promise.all(Object.values(scene.assets).map(asset=>new Promise((resolve,reject)=>{const img=new Image();img.onload=resolve;img.onerror=()=>reject(Error('Artwork could not load. Your displays were left unchanged.'));img.src='./'+asset.path})))}
function restoreAssignment(v,now){if(v===null)return null;if(!allowed.has(v?.type))throw Error('Previous layout contains an unsupported board.');const {fxTest,receiverRefresh,...clean}=v;return {...clean,updatedAt:now}}
async function selectScene(id){
 if(id==='playstation-5')return selectPlayStationScene();
 if(id==='madden-franchise')return selectFranchiseScene(false);
 if(!canSend())return;
 const mode=await chooseUpperInput(id);if(!mode||!canSend())return;
 return runScene(id,mode);
}
async function selectFranchiseScene(restoreMode){
 if(!franchiseCanSend())return;
 const uid=user.uid;busy=true;hardwareSequence++;hardwareStatus='';message=restoreMode?'Returning to normal board receivers…':'Starting Madden Franchise on five board TVs…';render();
 try{
  const client=window.ManCaveHardwareScenes;
  const receipt=await client.waitForReceipt(await client.request(restoreMode?'madden-franchise-restore':'madden-franchise'));
  if(user?.uid!==uid)return;
  if(!['accepted','partial'].includes(receipt.status))throw Error(receipt.message||'Franchise board request rejected');
  const steps=Array.isArray(receipt.steps)?receipt.steps:[];
  message=(restoreMode?'Original board receivers':'Madden Franchise boards')+': '+steps.filter(s=>s.status==='accepted').length+'/5 browser launches acknowledged. Physical displays unverified.';
  if(steps.some(s=>s.status==='failed'))message+=' '+steps.filter(s=>s.status==='failed').map(s=>s.label+' not confirmed').join(' · ')+'.';
  if(!restoreMode&&receipt.status==='accepted')message+=await upperInput('boards');
  if(!restoreMode)message+=' Center Xbox is unchanged.';
 }catch(e){if(user?.uid===uid)message=e.message||'Madden Franchise unavailable';}
 finally{busy=false;render()}
}
async function selectPlayStationScene(){
 if(!user||user.isAnonymous||busy)return;
 const uid=user.uid;busy=true;hardwareSequence++;hardwareStatus='';message='Starting PlayStation 5 scene…';render();
 try{
  const client=await import('./hardware-scene-client.mjs?v=side-tv-home-1');
  const receipt=await client.waitForReceipt(await client.request('playstation-5'));
  if(user?.uid!==uid)return;
  if(!['accepted','partial'].includes(receipt.status))throw Error(receipt.message||'PlayStation scene was rejected');
  message=receipt.message||'Side TV scene acknowledged. Wake PS5 with its controller.';
 }catch(error){if(user?.uid===uid)message=error.message||'PlayStation scene unavailable.'}
 finally{busy=false;render()}
}
async function upperInput(mode){try{return ' '+await switchUpperInput(mode)}catch(e){return ' Upper TV input not confirmed: '+String(e.message||e)}}
async function runScene(id,mode){
 if(!canSend())return;
 if(id==='gta6'){await selectGta(mode);return;}
 const scene=catalog.get(id);if(!scene)return;
 busy=true;message='Preparing '+scene.label+'…';render();
 try{
  await preloadScene(scene);
  if(!user||user.isAnonymous||ready.size!==3)throw Error('Controller connection changed. Reconnect before selecting a scene.');
  if(!activeGta()&&sides.every(k=>!['scene-artwork','gta6'].includes(assignments[k]?.type))){
   const previous=Object.fromEntries(sides.map(k=>[k,assignments[k]??null]));
   for(const value of Object.values(previous))if(value!==null&&!allowed.has(value.type))throw Error('Your current layout cannot be saved for automatic return.');
   restore=JSON.parse(JSON.stringify(previous));try{localStorage.setItem(restoreKey,JSON.stringify(restore))}catch{}
  }
  const now=Math.round(Date.now()+clockOffset),transitionId='scene-'+now.toString(36)+'-'+crypto.randomUUID().replaceAll('-','').slice(0,12),upgrade=sides.filter(side=>receipts[side]?.scene?.revision!==catalog.revision),patch=catalog.assignments(id,{now,transitionId,transitionAt:now+(upgrade.length?6000:2200)});
  // R8 receivers already understand this maintenance command. Upgrade only the
  // selected three players whose reported code does not yet support scenes.
  for(const side of upgrade)patch[side].receiverRefresh={id:'refresh-'+transitionId,at:now,expires:now+90000};
  await update(ref(db,'screens'),patch);
  message=scene.label+' sent to all three displays.';message+=await requestSceneHardware(id);message+=await upperInput(mode);if(id==='first-amendment-audits'){try{if(!window.XfinityStreaming?.launchAuditYouTube)throw Error('Main Xfinity launcher unavailable');await window.XfinityStreaming.launchAuditYouTube();window.dispatchEvent(new CustomEvent('mancave-native-audit-accepted'));message+=' Main Xfinity box accepted YouTube launch; TV input and playback unverified.';}catch(e){message+=' Main Xfinity YouTube not confirmed: '+e.message;}}try{if(!window.ManCaveSceneFX)throw Error('FX controls unavailable');await window.ManCaveSceneFX.setEnabled(false);}catch(e){message+=' FX not changed: '+e.message;}
 }catch(e){message=String(e?.message||e)}finally{busy=false;render()}
}
async function selectGta(mode){
 if(!canSend())return;
 busy=true;message='Preparing GTA VI…';render();
 try{
  if(!activeGta()&&sides.every(k=>!['scene-artwork','gta6'].includes(assignments[k]?.type))){
   const previous=Object.fromEntries(sides.map(k=>[k,assignments[k]??null]));
   for(const value of Object.values(previous))if(value!==null&&!allowed.has(value.type))throw Error('Current layout cannot be saved for automatic return.');
   restore=JSON.parse(JSON.stringify(previous));try{localStorage.setItem(restoreKey,JSON.stringify(restore))}catch{}
  }
  const now=Math.round(Date.now()+clockOffset);
  await update(ref(db,'screens'),{left:{type:'gta-gallery',view:'random',seconds:7,updatedAt:now},right:{type:'gta-gallery',view:'random',seconds:7,updatedAt:now},analytics:{type:'gta-map',map:'leonida',updatedAt:now}});
  message='GTA VI 21-photo slideshow sent to both wings and Leonida map to the 32″ Analytics Center. Cable assignments unchanged.';message+=await requestSceneHardware('gta6');message+=await upperInput(mode);try{if(!window.ManCaveSceneFX)throw Error('FX controls unavailable');await window.ManCaveSceneFX.setEnabled(false);}catch(e){message+=' FX not changed: '+e.message;}
 }catch(e){message=String(e?.message||e)}finally{busy=false;render()}
}
async function restoreLayout(){
 if(franchiseActive())return selectFranchiseScene(true);
 if(!canSend()||!restore)return;busy=true;message='Restoring previous layout…';render();
 try{const now=Math.round(Date.now()+clockOffset),targets=sides.filter(side=>assignments[side]?.type==='scene-artwork'||(side!=='analytics'&&gtaSceneWing(side))||(side==='analytics'&&['left','right'].some(gtaSceneWing))),patch=Object.fromEntries(targets.map(side=>[side,restoreAssignment(restore[side],now)]));if(!targets.length)throw Error('No scene-controlled boards remain to restore.');await update(ref(db,'screens'),patch);message='Previous layout restored on scene-controlled displays.'}catch(e){message='Could not restore layout: '+String(e?.message||e)}finally{busy=false;render()}
}
async function requestSceneHardware(id){
 const seq=++hardwareSequence;hardwareStatus='';
 const client=window.ManCaveHardwareScenes;
 if(!client?.request)return ' Hardware automation not connected.';
 try{
  const game=id==='xbox-and-chill'?savedGame():null;
  const requestId=await client.request(id);
  if(client.waitForReceipt)client.waitForReceipt(requestId).then(async receipt=>{
   if(seq!==hardwareSequence)return;
   const steps=Array.isArray(receipt.steps)?receipt.steps:[];
   window.dispatchEvent(new CustomEvent('mancave-native-scene-receipt',{detail:{scene:id,steps}}));
   hardwareStatus=receipt.status==='rejected'?'Hardware rejected: '+(receipt.message||'Unknown reason'):'Hardware: '+steps.map(s=>s.label+' '+s.status).join(' · ')+'. '+(receipt.manual||[]).join('. ');
   render();
   if(game&&seq===hardwareSequence&&activeScene()==='xbox-and-chill'&&steps.some(s=>s.label==='Xbox Network Power On'&&s.status==='accepted')){
    hardwareStatus+=' Launching '+game.name+'…';render();
    try{await launchGame(game);if(seq===hardwareSequence){hardwareStatus+=' Xbox acknowledged '+game.name+'; verify on TV.';render()}}catch(e){if(seq===hardwareSequence){hardwareStatus+=' Game launch not confirmed: '+e.message;render()}}
   }else if(game&&seq===hardwareSequence){hardwareStatus+=' Saved game was not launched because the scene or Xbox power acknowledgment was not confirmed.';render()}
  }).catch(e=>{if(seq===hardwareSequence){hardwareStatus=e.message;render()}});
  return ' Hardware request submitted; see receipt below.';
 }catch(e){return ' Hardware request failed: '+String(e?.message||e);}
}
// Leave entertainment assignments without selecting a new game.
function sportsRoomPatch(now){
 const patch={};
 for(const side of sides){
  const v=assignments[side];
  const isSports=side==='analytics'?v?.type==='analytics':['team','live','upcoming','rotation'].includes(v?.type);
  if(isSports)continue;
  const previous=restore?.[side];
  const validPrevious=side==='analytics'?previous?.type==='analytics':['team','live','upcoming','rotation'].includes(previous?.type);
  patch[side]=validPrevious?restoreAssignment(previous,now):side==='analytics'?null:{type:'live',updatedAt:now};
 }
 return patch;
}
async function activateSportsRoom(nfl){
 if(busy)return;const mode=await chooseUpperInput(nfl?'nfl-game-day':'game-time');if(!mode||busy)return;
 const bridge=window.ManCaveBridge;
 document.querySelector('[data-nav="games"]')?.click();
 if(nfl)document.querySelector('[data-league="NFL"]')?.click();
 if(!bridge?.presetStatus?.().ready){message='Games opened. Connect board controls before configuring the room.';render();return;}
 busy=true;message='Preparing '+(nfl?'NFL Game Day':'Game Time')+'…';render();
 try{
  if(!user||user.isAnonymous||ready.size!==3||!clockReady)throw Error('Display assignments not ready; reconnect before restoring sports boards.');
  const patch=sportsRoomPatch(Math.round(Date.now()+clockOffset));
  if(Object.keys(patch).length)await update(ref(db,'screens'),patch);
  if(!user||user.isAnonymous||ready.size!==3||!clockReady||!bridge.presetStatus().ready)throw Error('Display assignments not ready; reconnect before assigning Player Central.');
  await bridge.sendPresetAssignments({third:{type:'board',board:'player-central'}});
  message='Player Central portrait sent. Sports displays restored; select your games manually.';message+=await requestSceneHardware(nfl?'nfl-game-day':'game-time');message+=await upperInput(mode);try{if(!window.ManCaveSceneFX)throw Error('FX controls unavailable');await window.ManCaveSceneFX.setEnabled(true);}catch(e){message+=' FX not changed: '+e.message;}
 }catch(e){message='Games opened; portrait setup failed: '+String(e?.message||e)}
 finally{busy=false;render();}
}
document.addEventListener('click',event=>{const sports=event.target.closest('[data-custom-scene-sports]');if(sports){const nfl=sports.dataset.customSceneSports==='nfl-game-day';activateSportsRoom(nfl);return;}const b=event.target.closest('[data-custom-scene],[data-custom-scene-restore]');if(!b)return;if(b.hasAttribute('data-custom-scene')){if(!['playstation-5','madden-franchise'].includes(b.dataset.customScene)&&!canSend())return;selectScene(b.dataset.customScene);}else restoreLayout()});
onValue(ref(db,'.info/serverTimeOffset'),snapshot=>{const n=snapshot.val();clockReady=Number.isFinite(n);if(clockReady)clockOffset=n;render()},()=>{clockReady=false;render()});
onAuthStateChanged(auth,next=>{
 user=next;unsubs.forEach(fn=>fn());unsubs=[];ready.clear();hardwareSequence++;hardwareStatus='';for(const key of sides)delete assignments[key];message='';
 if(next&&!next.isAnonymous){
  for(const side of sides)unsubs.push(onValue(ref(db,'screens/'+side),snapshot=>{assignments[side]=snapshot.val();ready.add(side);render();const v=assignments[side];if(v?.type==='scene-artwork')window.dispatchEvent(new CustomEvent('man-cave-board-update',{detail:{side,label:catalog.get(v.scene)?.label||'Scene artwork',assignment:v}}))},()=>{ready.delete(side);render()}));
  unsubs.push(onValue(ref(db,'receiverStatus'),snapshot=>{const value=snapshot.val()||{};for(const side of sides)receipts[side]=value[side]||null;render()},()=>{}));
 }
 render();
});
window.ManCaveScenes=Object.freeze({render,selectScene,restoreLayout});
// Existing page renderers create this mount point; no approved layout is replaced.
new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&(n.id==='customScenes'||n.querySelector?.('#customScenes')))))render()}).observe(document.body,{childList:true,subtree:true});
render();
