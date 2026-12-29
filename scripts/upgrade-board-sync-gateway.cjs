'use strict';
// Surgical overlay on the already-installed LAN V2 sports gateway.
// Does not change the NFL/NBA/NCAA base release pointers, scenes or TV assignments.
const vm=require('node:vm'),http=require('node:http'),https=require('node:https'),crypto=require('node:crypto');
const legacy=require('./upgrade-nfl-nba-cinematic-gateway.cjs');
const BASE='https://raw.githubusercontent.com/Broncos5523/left-right-/',LOCAL='http://192.168.4.27:8794',MARK='MAN_CAVE_PER_BOARD_SYNC_V1';
const hash=s=>crypto.createHash('sha256').update(s).digest('hex'),sha=x=>/^[a-f0-9]{40}$/.test(String(x||''));
const REQUIRED=['board-playback-sync.mjs','nba-review/court-preview.html','nfl-field-art-review.html'];
function exact(src,a,b){if(src.split(a).length!==2)throw Error('Unexpected gateway source; stopped before changes: '+a.slice(0,60));return src.replace(a,b)}
function patchInstalled(source,revision){
 if(!sha(revision)||!source.includes(legacy.MARKER)||!source.includes("const HOST='192.168.4.27',PORT=8794")||!source.includes('privateCoachVault')||!source.includes('nflNbaRoot'))throw Error('Expected installed cinematic gateway V2; no changes made');
 if(source.includes(MARK)){if(!source.includes('const boardSyncRevision='+JSON.stringify(revision)))throw Error('Different board-sync overlay installed; no changes made');return source;}
 const hasCbb=source.includes('MAN_CAVE_CBB_RELEASE_V1');
 const fields='liveSync:Number.isFinite(a?.liveSync)?a.liveSync:null';
 let out=exact(source,fields,'liveSync:Number.isFinite(a?.topRightLiveSync)?a.topRightLiveSync:Number.isFinite(a?.liveSync)?a.liveSync:null');
 const names=[...REQUIRED,...(hasCbb?['cbb-review/court-preview.html','cbb-review/cbb-phase-router.mjs']:[])];
 const start=out.indexOf('const followPage='),end=out.indexOf('\n',start);if(start<0||end<0)throw Error('Missing follow page');let page=new vm.Script('('+out.slice(start+'const followPage='.length,end).trim().slice(0,-1)+')').runInNewContext({}, {timeout:100});
 page=exact(page,'var phaseKey="",phaseRank=0;','var phaseKey="",phaseRank=0,finalHoldKey="",finalHoldAt=0,finalHoldTimer=null;');
 page=exact(page,'if(r<phaseRank)return;phaseRank=r;','if(r<phaseRank)return;if(r===3&&phaseRank===2){if(finalHoldKey!==k){finalHoldKey=k;finalHoldAt=Date.now()}var wait=finalHoldAt+Math.max(0,Math.min(120,Number(window.ManCaveSyncSeconds)||0))*1000-Date.now();if(wait>0){clearTimeout(finalHoldTimer);finalHoldTimer=setTimeout(function(){window.ManCaveGatewayRouteSnapshot(a,d)},Math.max(1,Math.min(1000,wait)));return}}phaseRank=r;');
 out=out.slice(0,start)+'const followPage='+JSON.stringify(page)+';'+out.slice(end);
 const helper=`
 // ${MARK}
 const boardSyncRevision=${JSON.stringify(revision)},boardSyncRoot=${JSON.stringify(BASE)}+boardSyncRevision+"/",boardSyncAllowed=new Set(${JSON.stringify(names)}),boardSyncCache=new Map();
 async function boardSyncAsset(name,request){
  if(boardSyncCache.has(name))return boardSyncCache.get(name);
  const {body}=await request(boardSyncRoot+name);
  if(!Buffer.isBuffer(body)||body.length<1||body.length>2000000)throw Error("Invalid board sync asset");
  let src=body.toString("utf8");
  if(name.startsWith("cbb-review/")&&typeof cbbTransform==="function")src=cbbTransform(name,src);
  else if(name!=="board-playback-sync.mjs")src=nflNbaTransform(name,src);
  const v={type:name.endsWith(".html")?"text/html; charset=utf-8":"application/javascript; charset=utf-8",body:Buffer.from(src)};
  boardSyncCache.set(name,v);return v;
 }
 `;
 out=exact(out,'function createServer({readAssignment=assignment,',helper+'\nfunction createServer({readAssignment=assignment,');
 const before='if(allowFootballPreview&&nflNbaRoot&&nflNbaAllowed.has(p.slice(1)))';
 const routes=`
 if(p==='/board-sync-release-status')return send(res,200,'application/json',JSON.stringify({enabled:!!allowFootballPreview,revision:boardSyncRevision,college:${hasCbb}}));
 if(allowFootballPreview&&boardSyncAllowed.has(p.slice(1))){const asset=await boardSyncAsset(p.slice(1),request);return send(res,200,asset.type,asset.body)}
 `;
 out=exact(out,before,routes+before);
 new vm.Script(out);legacy.validateCandidate(out);return out;
}
function get(u){return new Promise((resolve,reject)=>{const req=(u.startsWith('https:')?https:http).get(u,{headers:{'User-Agent':'ManCave-BoardSync/1'}},r=>{if(r.statusCode!==200){r.resume();reject(Error('HTTP '+r.statusCode+' '+new URL(u).pathname));return}let n=0,parts=[];r.on('data',x=>{n+=x.length;if(n>2000000)r.destroy(Error('Oversize asset'));else parts.push(x)});r.on('end',()=>resolve(Buffer.concat(parts)));r.on('error',reject)});req.setTimeout(16000,()=>req.destroy(Error('Request timeout')));req.on('error',reject)})}
async function preflight(revision,college){for(const name of [...REQUIRED,...(college?['cbb-review/court-preview.html','cbb-review/cbb-phase-router.mjs']:[])]){const src=(await get(BASE+revision+'/'+name)).toString();if(!src.includes(name.endsWith('phase-router.mjs')?'pumpFinal':'createBoardPlayback'))throw Error('Unexpected synced release '+name)}}
async function healthSync(revision,college){for(let i=0;i<20;i++){try{const a=JSON.parse((await get(LOCAL+'/board-sync-release-status')).toString());if(!a.enabled||a.revision!==revision||a.college!==college)throw Error('Sync release status differs');for(const p of [...REQUIRED,...(college?['cbb-review/court-preview.html','cbb-review/cbb-phase-router.mjs']:[])]){const b=(await get(LOCAL+'/'+p)).toString();if(!b.includes(p.endsWith('phase-router.mjs')?'pumpFinal':'createBoardPlayback'))throw Error('Sync asset unavailable '+p)}return}catch(e){if(i===19)throw e;await new Promise(r=>setTimeout(r,750))}}}
async function run({revision,apply=false,io=legacy.makeSystemIO(),check=preflight,health=healthSync}){
 const before=await io.inspect();
 if(!sha(before.revision)||before.pointer!==before.revision||before.fallback!==legacy.FALLBACK||!before.identity)throw Error('Existing release pointer or service unverified; no changes made');
 const college=before.source.includes('MAN_CAVE_CBB_RELEASE_V1'),proposed=patchInstalled(before.source,revision);
 await io.health(before.revision,true,before.identity);
 if(proposed===before.source){await health(revision,college);return {status:'already-installed',college}}
 await check(revision,college);
 const current=await io.inspect();if(current.identity!==before.identity||hash(current.source)!==hash(before.source)||current.pointer!==before.pointer)throw Error('Gateway changed during preflight; no changes made');
 if(!apply)return{status:'ready',college};
 let backup,restarted,stopped=false;
 try{backup=await io.backup(before);await io.stop(before.identity);stopped=true;await io.install(proposed,before.revision,before,backup);restarted=await io.start(before);await io.health(before.revision,true,restarted);await health(revision,college);return {status:'installed',college}}
 catch(e){if(stopped){if(restarted)await io.stop(restarted,{ifGone:true});await io.restore(backup,before);const id=await io.start(before);await io.health(before.revision,true,id);throw Error('Sync update stopped; original gateway restored and verified: '+e.message)}if(backup&&io.recoverStoppedOriginal)await io.recoverStoppedOriginal(before);throw e}
}
module.exports={patchInstalled,run,REQUIRED};
if(require.main===module){const [revision,flag,...extra]=process.argv.slice(2);if(!sha(revision)||extra.length||flag&&flag!=='--apply'){console.error('Usage: node upgrade-board-sync-gateway.cjs <verified-revision> [--apply]');process.exitCode=2}else run({revision,apply:flag==='--apply'}).then(r=>console.log('SUCCESS: five-board sync '+r.status+'; base NFL/NBA and NCAA release preserved.')).catch(e=>{console.error('STOPPED: '+e.message);process.exitCode=1})}
