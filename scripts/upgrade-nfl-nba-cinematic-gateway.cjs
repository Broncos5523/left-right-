'use strict';
// Upgrade only the already installed, unmanaged NFL/NBA LAN gateway V1.
// Read-only by default. --apply is explicit. No Firebase writes, controller,
// Harmony, host/port, or assignment edits. The immutable R3 source stays pinned.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),http=require('node:http'),https=require('node:https'),cp=require('node:child_process'),crypto=require('node:crypto');
const CURRENT_RELEASE='85c8f7bdb1629cd6a74d6c4ae57290cb077aab13';
const FALLBACK='97626913a2b78b48e87c11ab08b3c28385143699';
const MARKER='MAN_CAVE_CINEMATIC_UPGRADE_V2',V1='MAN_CAVE_NFL_NBA_RELEASE_V1';
const BASE='https://raw.githubusercontent.com/Broncos5523/left-right-/';
const LOCAL='http://192.168.4.27:8794';
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const text=(x)=>Buffer.isBuffer(x)?x.toString('utf8'):String(x);
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const EXTRA=Object.freeze([
 'cinematic-gateway-fx-bootstrap.mjs','cinematic-team-branding.mjs',
 'five-board-fx-model.mjs','five-board-fx.mjs','five-board-fx.css',
 'nfl-cinematic-data.mjs','nfl-cinematic-coaches.mjs',
 'nba-review/cinematic-model.mjs','nba-review/cinematic-phase.mjs','nba-review/cinematic.css'
]);
const REQUIRED=Object.freeze([
 ...EXTRA,
 'nfl-field-art-review.html','nfl-field-model-r3.mjs','nfl-field-art.mjs','nfl-field-catalog.mjs','nfl-phase-review.html','nfl-phase-data.mjs',
 'nba-review/court-preview.html','nba-review/basketball-phase-preview.html','nba-review/nba-model.mjs',
 'nfl-field-assets/den.jpg','nba-review/asset/courts/bos.jpg'
]);
function exact(src,from,to,label){
 if(src.split(from).length!==2)throw Error('Unsupported installed gateway structure: '+label);
 return src.replace(from,to);
}
function assertIdentity(source){
 if(typeof source!=='string'||!source.includes("const HOST='192.168.4.27',PORT=8794")||
 !source.includes('UPPER_TV_REVISION')||!source.includes('UPPER_TV_NFL_NBA_REVISION')||!source.includes(V1)||
 !source.includes("if(!accept(req)||req.method!=='GET')")||!source.includes('nfl-nba-release-revision.txt')||
 !source.includes("'/shared-feed'")||!source.includes("'/espn-image"))throw Error('Installed gateway identity not recognized');
}
function patchInstalled(source){
 assertIdentity(source);
 if(source.includes(MARKER))return source; // Only used after active revision checks.
 // Parse the literal already-generated V1 allowlist, then extend it with an exact
 // set of candidate dependencies. No directory, arbitrary URL, or path proxy.
 const allowedAnchor='const nflNbaAllowed = new Set(';
 const i=source.indexOf(allowedAnchor);
 if(i<0||source.indexOf(allowedAnchor,i+1)!==-1)throw Error('Unexpected release asset allowlist');
 const a=i+allowedAnchor.length,b=source.indexOf(');',a);
 if(b<0)throw Error('Unexpected release asset allowlist terminator');
 const previous=JSON.parse(source.slice(a,b));
 if(!Array.isArray(previous)||previous.some(v=>typeof v!=='string'||!/^[a-zA-Z0-9_./-]+$/.test(v)||v.includes('..'))||
 !['nfl-field-art-review.html','nba-review/court-preview.html','nba-review/nba-model.mjs'].every(x=>previous.includes(x)))throw Error('Existing release allowlist invalid');
 let out=source.slice(0,a)+JSON.stringify([...new Set([...previous,...EXTRA])])+source.slice(b);
 // V1 only served HTML, MJS, JSON, JPG and PNG. CSS is immutable and allowlisted.
 out=exact(out,"mjs:'application/javascript; charset=utf-8',json:","mjs:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:",'release content types');
 out=exact(out,"['html','mjs','json'].includes(ext)","['html','mjs','json','css'].includes(ext)",'release payload types');
 out=exact(out,"JSON.stringify({enabled:!!nflNbaRoot&&allowFootballPreview})","JSON.stringify({enabled:!!nflNbaRoot&&allowFootballPreview,revision:nflNbaRevision,cinematic:true})",'release health identity');
 // V1's followPage is one escaped literal. Decode only that literal, not the executable gateway.
 const start=out.indexOf('const followPage='),end=out.indexOf('\n',start);
 if(start<0||end<0)throw Error('Installed receiver follow page missing');
 const literal=out.slice(start+'const followPage='.length,end).trim();
 if(!/^'(?:[^'\\]|\\.)*';$/.test(literal))throw Error('Unexpected installed receiver literal');
 let page=new vm.Script('('+literal.slice(0,-1)+')').runInNewContext({}, {timeout:100});
 if(typeof page!=='string'||!page.includes('releasePhase(a)')||!page.includes('var frame=document.getElementById("board")'))throw Error('Installed NFL/NBA phase route missing');
 // Preserve existing assignment/fallback/scene handling. Expand only verified pregame
 // recognition to allow schedule delays; never infer live from a wall clock.
 page=exact(page,'!/CANCEL|POSTPON|SUSPEND|DELAY/i.test(name)','!/CANCEL|POSTPON|SUSPEND/i.test(name)','delayed pregame route');
 // Expose the exact assignment for the bootstrap. It uses the same shared journal,
 // read-only, and mounts outside the iframe. No independent controller mutation.
 page=exact(page,'</head>','<link rel="stylesheet" href="/five-board-fx.css"></head>','cinematic stylesheet');
 page=exact(page,'</body>','<script type="module" src="/cinematic-gateway-fx-bootstrap.mjs"></script></body>','cinematic module');
 // The journal callback may route in/live/post immediately. Monotonic rank prevents
 // a stale direct summary from downgrading live to pre or final to live.
 const routeStart='var e=encodeURIComponent(a.event),p=phase==="pre"||phase==="post",u;';
 const routeEnd='if(frame.getAttribute("src")!==u){frame.src=u;frame.hidden=false}';
 if(!page.includes(routeStart)||!page.includes(routeEnd))throw Error('Existing phase target not recognized');
 const routeBody=page.slice(page.indexOf(routeStart),page.indexOf(routeEnd)+routeEnd.length);
 if(routeBody.length>1000)throw Error('Unexpected phase route length');
 const rankBody='var r=phase==="pre"?1:phase==="live"?2:3;if(phaseKey!==k){phaseKey=k;phaseRank=0}if(r<phaseRank)return;phaseRank=r;';
 const sharedRoute='var phaseKey="",phaseRank=0;window.ManCaveGatewayRouteSnapshot=function(a,d){if(new URLSearchParams(location.search).get("boardRelease")==="legacy")return;if(!a||a.mode!=="sports"||["NFL","NBA"].indexOf(a.league)<0)return;var k=a.league+":"+a.event;if(key!==k||String(d.header&&d.header.id)!==String(a.event))return;var c=d.header.competitions;if(!Array.isArray(c)||c.length!==1||!c[0].status||!c[0].status.type)return;var s=c[0].status.type,name=String(s.name||""),phase="";if(s.state==="pre"&&!/CANCEL|POSTPON|SUSPEND/i.test(name))phase="pre";else if(s.state==="in")phase="live";else if(s.state==="post"&&s.completed===true&&/FINAL|COMPLETE/i.test(name)&&!/CANCEL|POSTPON|SUSPEND|FORFEIT/i.test(name))phase="post";if(!phase)return;'+rankBody+routeBody+'};';
 page=exact(page,'function releasePhase(a){',sharedRoute+'function releasePhase(a){','shared phase callback');
 return finish(out,page,start,end);
}
function finish(out,page,start,end){
 // Replace only the direct callback's route body (the shared callback owns
 // the phase rank and actual child URL). Find two occurrences and select last.
 const anchor='var e=encodeURIComponent(a.event),p=phase==="pre"||phase==="post",u;';
 const edge='if(frame.getAttribute("src")!==u){frame.src=u;frame.hidden=false}';
 const i=page.lastIndexOf(anchor),j=page.indexOf(edge,i);
 if(i===page.indexOf(anchor)||j<0)throw Error('Unexpected phase route count');
 page=page.slice(0,i)+'window.ManCaveGatewayRouteSnapshot(a,d);'+page.slice(j+edge.length);
 out=out.slice(0,start)+'const followPage='+JSON.stringify(page)+';'+out.slice(end);
 // V1 fxPage injects syncFX into the classic script. Keep all other assignment
 // flags and manual tests. Let the old NFL overlay run until the new adapter
 // successfully mounts, then disable only the competing automatic renderer.
 out=exact(out,'function syncFX(a){window.ManCaveUpperSide=',
 'function syncFX(a){window.ManCaveCinematicAssignment=a;window.ManCaveUpperSide=','assignment bridge');
 out=exact(out,'window.ManCaveTDConfig=a.fx?.touchdownFX||{enabled:false};',
 'window.ManCaveTDConfig=(window.ManCaveCinematicReady===true&&a.mode==="sports"&&["NFL","NBA"].indexOf(a.league)>=0&&new URLSearchParams(location.search).get("boardRelease")!=="legacy")?{...(a.fx?.touchdownFX||{}),enabled:false}:a.fx?.touchdownFX||{enabled:false};','competing takeover guard');
 out=exact(out,'window.dispatchEvent(new Event(n))})}function poll(){',
 'window.dispatchEvent(new Event(n))});window.dispatchEvent(new Event("mancave-cinematic-assignment"))}function poll(){','assignment event');
 // Gate legacy automatic event detection, including an explicit old query
 // override, only while the cinematic adapter owns this NFL/NBA assignment.
 const gate="if(name==='upper-takeover-engine-review.js'){src=src.replace('if(g.ManCaveStaticScene||!g.ManCaveUpperGame)return null;','if(g.ManCaveStaticScene||!g.ManCaveUpperGame||(g.ManCaveCinematicReady===true&&[\"nfl\",\"nba\"].includes(g.ManCaveUpperGame.league)))return null;');}\n  ";
 out=exact(out,"if(name==='shared-sports-sync-v1.js')src=",gate+"if(name==='shared-sports-sync-v1.js')src=",'legacy FX detection ownership');
 return '// '+MARKER+'\n'+out;
}
function validateCandidate(src){
 assertIdentity(src);
 if(!src.includes(MARKER))throw Error('Candidate marker missing');
 new vm.Script(src,{filename:'gateway-corrected.cjs'});
 // Syntax check inline follow page and its FX expansion without running gateway:
 // module import is separately validated by pinned source/CI.
 const start=src.indexOf('const followPage='),end=src.indexOf('\n',start);
 const literal=src.slice(start+'const followPage='.length,end).trim();
 const html=new vm.Script('('+literal.slice(0,-1)+')').runInNewContext({}, {timeout:100});
 if(!html.includes('/cinematic-gateway-fx-bootstrap.mjs')||!html.includes('ManCaveGatewayRouteSnapshot')||!html.includes('releasePhase(a)'))throw Error('New receiver route incomplete');
 const f=src.indexOf('function fxPage(){'),q=src.indexOf('\n',f);
 if(f<0||q<0)throw Error('Existing fixed FX page builder missing');
 const expanded=new vm.Script(src.slice(f,q)+'\nfxPage()').runInNewContext({followPage:html,fxScripts:''},{timeout:100});
 if(!expanded.includes('syncFX(a)')||!expanded.includes('mancave-cinematic-assignment'))throw Error('Existing FX/assignment bridge incompatible');
 for(const doc of [html,expanded])for(const m of doc.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
 return true;
}
// Upgrade coordinator is independent of platform adapters for deterministic tests.
async function runUpgrade(io,{revision,apply=false}){
 if(!sha(revision)||revision===FALLBACK)throw Error('Supply the exact tested cinematic release Git SHA');
 const before=await io.inspect();
 if(!before||!sha(before.revision)||before.fallback!==FALLBACK||before.pointer!==before.revision||!before.identity)
   throw Error('Current revision, pointer or fallback identity not verified; no changes made');
 if(before.revision!==CURRENT_RELEASE&&before.revision!==revision)
   throw Error('Unexpected active release; no changes made');
 const proposed=patchInstalled(before.source);
 validateCandidate(proposed);
 if(before.revision===revision&&before.source.includes(MARKER)){
   await io.health(revision,true,before.identity);
   return {status:'already-installed',revision};
 }
 if(before.revision!==CURRENT_RELEASE)throw Error('Cannot patch unrecognized installed revision; no changes made');
 await io.health(before.revision,false,before.identity);
 await io.checkRelease(revision);
 const current=await io.inspect();
 if(current.identity!==before.identity||current.pointer!==before.pointer||current.revision!==before.revision||digest(current.source)!==digest(before.source))
   throw Error('Gateway changed during preflight; no changes made');
 if(!apply)return {status:'ready',revision,previous:before.revision};
 let backup=null,stopped=false,restarted=null;
 try{
   backup=await io.backup(before); // both code and release pointer
   await io.stop(before.identity);stopped=true;
   await io.install(proposed,revision,before,backup);
   restarted=await io.start({...before,revision});
   await io.health(revision,true,restarted);
   return {status:'installed',revision,previous:before.revision,backup};
 }catch(error){
   if(stopped){
     try{
       if(restarted)await io.stop(restarted,{ifGone:true});
       await io.restore(backup,before);
       const oldIdentity=await io.start(before);
       await io.health(before.revision,false,oldIdentity);
     }catch(recovery){throw Error('Upgrade stopped; verified backup retained. Rollback verification failed: '+recovery.message)}
     throw Error('Upgrade stopped; previous release restored and verified: '+error.message);
   }
   if(backup&&io.recoverStoppedOriginal){
     try{await io.recoverStoppedOriginal(before);}catch(recovery){throw Error('Upgrade stopped before install; verified backup retained, original service status uncertain: '+recovery.message);}
   }
   throw Error('Upgrade stopped before install: '+error.message);
 }
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function get(u,max=12000000){
 return new Promise((resolve,reject)=>{
  const req=(u.startsWith('https:')?https:http).get(u,{headers:{'User-Agent':'ManCave-Cinematic-Upgrade/2'}},r=>{
   if(r.statusCode!==200){r.resume();reject(Error('HTTP '+r.statusCode+' '+new URL(u).pathname));return;}
   let size=0,chunks=[];r.on('data',b=>{size+=b.length;if(size>max)r.destroy(Error('Response too large'));else chunks.push(b)});
   r.on('error',reject);r.on('end',()=>resolve({body:Buffer.concat(chunks),type:r.headers['content-type']||''}));
  });req.setTimeout(12000,()=>req.destroy(Error('Request timeout')));req.on('error',reject);
 });
}
function atomic(file,bytes,mode){
 // Same directory rename, exclusive unique temp file and fsync before publication.
 const tmp=file+'.cinematic-tmp-'+crypto.randomBytes(8).toString('hex');let fd;
 try{fd=fs.openSync(tmp,'wx',mode);fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=null;fs.renameSync(tmp,file);}
 finally{if(fd!==undefined&&fd!==null)fs.closeSync(fd);if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
function makeSystemIO({home=os.homedir()}={}){
 const dir=path.join(home,'.man-cave-upper-tv'),file=path.join(dir,'gateway-corrected.cjs'),pointer=path.join(dir,'nfl-nba-release-revision.txt');
 function regular(p){const st=fs.lstatSync(p);if(!st.isFile()||st.isSymbolicLink())throw Error('Unexpected gateway file type');return st;}
 function proc(pid){
  try{const root='/proc/'+pid,args=fs.readFileSync(root+'/cmdline','utf8').split('\0').filter(Boolean),cwd=fs.readlinkSync(root+'/cwd'),exe=fs.readlinkSync(root+'/exe');
    if(args.length!==2||!/^node(?:js)?$/.test(path.basename(args[0]))||!/^node(?:js)?$/.test(path.basename(exe))||fs.realpathSync(path.resolve(cwd,args[1]))!==fs.realpathSync(file))return null;
    const raw=fs.readFileSync(root+'/stat','utf8'),fields=raw.slice(raw.lastIndexOf(')')+2).split(' '),started=fields[19];
    if(!/^\d+$/.test(started))return null;
    // Preserve the original process environment exactly, except the selected release key.
    // Never print or serialize this environment to a backup.
    const env=Object.fromEntries(fs.readFileSync(root+'/environ','utf8').split('\0').filter(x=>x.includes('=')).map(x=>[x.slice(0,x.indexOf('=')),x.slice(x.indexOf('=')+1)]));
    return {pid,identity:pid+':'+started,args,cwd,exe,env};
  }catch{return null}
 }
 function active(){return fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x)).map(x=>proc(Number(x))).filter(Boolean);}
 function sole(){const list=active();if(list.length!==1)throw Error('Expected exactly one recognized running gateway process');return list[0];}
 async function inspect(){
  regular(file);regular(pointer);
  const p=sole();
  const prefix=p.env.PREFIX||process.env.PREFIX;
  if(prefix&&fs.existsSync(path.join(prefix,'var/service/upper-board-gateway/run')))throw Error('Managed gateway detected; this installer will not alter its launcher');
  for(const k of ['UPPER_TV_INTEGRATED','UPPER_TV_FOOTBALL_PREVIEW','UPPER_TV_LOCAL_SCENES','UPPER_TV_LOCAL_FX'])if(p.env[k]!=='1')throw Error('Existing gateway options differ; no changes made');
  const release=p.env.UPPER_TV_NFL_NBA_REVISION||fs.readFileSync(pointer,'utf8').trim();
  return {...p,revision:release,fallback:p.env.UPPER_TV_REVISION,pointer:fs.readFileSync(pointer,'utf8').trim(),pointerBytes:fs.readFileSync(pointer),source:fs.readFileSync(file,'utf8'),fileMode:regular(file).mode&0o777,pointerMode:regular(pointer).mode&0o777};
 }
 async function health(revision,cinematic,identity){
  let error;
  for(let attempt=0;attempt<20;attempt++){
   try{
    if(sole().identity!==identity)throw Error('Running gateway identity changed');
    const [follow,status,assignment]=await Promise.all(['/follow.html','/nfl-nba-release-status','/assignment'].map(n=>get(LOCAL+n)));
    const page=text(follow.body),release=JSON.parse(text(status.body)),a=JSON.parse(text(assignment.body));
    if(!page.includes('releasePhase(a)')||!release.enabled||!a||typeof a.mode!=='string')throw Error('Gateway route/assignment not healthy');
    if(cinematic&&(!release.cinematic||release.revision!==revision||!page.includes('/cinematic-gateway-fx-bootstrap.mjs')))throw Error('Active cinematic release not verified');
    if(cinematic){
     const paths=['/five-board-fx.mjs','/five-board-fx-model.mjs','/cinematic-gateway-fx-bootstrap.mjs','/cinematic-team-branding.mjs','/five-board-fx.css','/nfl-cinematic-data.mjs','/nba-review/cinematic.css','/nba-review/cinematic-phase.mjs','/nba-review/nba-model.mjs','/nfl-field-assets/den.jpg','/nba-review/asset/courts/bos.jpg'];
     await Promise.all(paths.map(async p=>{const v=await get(LOCAL+p),body=v.body;if(p.endsWith('.jpg')){if(body[0]!==255||body[1]!==216)throw Error('Invalid image '+p)}else if(p.endsWith('.css')){if(!/^text\/css/i.test(v.type)||body.length<50)throw Error('Invalid CSS '+p)}else if(!/javascript/i.test(v.type)||body.length<50)throw Error('Invalid module '+p);}));
    }
    if(sole().identity!==identity)throw Error('Running gateway changed during health check');
    return;
   }catch(e){error=e;await wait(750);}
  }throw error||Error('Gateway health timeout');
 }
 async function checkRelease(revision){
  const fallback=await get(BASE+FALLBACK+'/virtual-playing-surface-model-v2.mjs');
  if(!text(fallback.body).includes('20261226-field-clean-r3'))throw Error('Original immutable R3 fallback not verified');
  // Check exact candidate files from immutable Git commit before any write.
  // Syntax (module parse) is tested in CI; verify bytes and expected route transforms here.
  for(const name of REQUIRED){
   const {body}=await get(BASE+revision+'/'+name);
   if(name.endsWith('.jpg')){if(body[0]!==255||body[1]!==216)throw Error('Invalid candidate image '+name)}
   else if(body.length<50||/^\s*<!doctype html/i.test(text(body))&&!name.endsWith('.html'))throw Error('Invalid candidate content '+name);
  }
 }
 async function backup(before){
  const tag=new Date().toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomBytes(4).toString('hex');
  const files={source:file+'.before-cinematic-'+tag,pointer:pointer+'.before-cinematic-'+tag};
  fs.copyFileSync(file,files.source,fs.constants.COPYFILE_EXCL);fs.copyFileSync(pointer,files.pointer,fs.constants.COPYFILE_EXCL);
  if(digest(fs.readFileSync(files.source))!==digest(before.source)||digest(fs.readFileSync(files.pointer))!==digest(before.pointerBytes))throw Error('Gateway backup does not match inspected source');
  return files;
 }
 async function stop(identity,{ifGone=false}={}){
  const list=active(),p=list.find(x=>x.identity===identity);
  if(!p){if(ifGone&&!list.length)return;throw Error('Gateway process changed unexpectedly; no signal sent');}
  if(list.length!==1)throw Error('Another gateway process is present; no signal sent');
  process.kill(p.pid,'SIGTERM');
  for(let i=0;i<60;i++){await wait(100);if(!active().some(x=>x.identity===identity)){if(active().length)throw Error('Another gateway appeared during shutdown');return;}}
  throw Error('Gateway failed to stop; no forced kill');
 }
 async function install(source,revision,before){
  if(active().length||digest(fs.readFileSync(file))!==digest(before.source)||digest(fs.readFileSync(pointer))!==digest(before.pointerBytes))throw Error('Files or gateway changed after preflight');
  atomic(file,source,before.fileMode);atomic(pointer,revision+'\n',before.pointerMode);
 }
 async function restore(backup,before){
  if(active().length)throw Error('An unexpected gateway is running; refused to overwrite');
  if(!backup||digest(fs.readFileSync(backup.source))!==digest(before.source)||digest(fs.readFileSync(backup.pointer))!==digest(before.pointerBytes))throw Error('Verified backup unavailable');
  atomic(file,fs.readFileSync(backup.source),before.fileMode);atomic(pointer,fs.readFileSync(backup.pointer),before.pointerMode);
 }
 async function start(before){
  if(active().length)throw Error('A gateway is already running');
  const fd=fs.openSync(path.join(dir,'gateway-restart.log'),'a',0o600);
  try{
   const env={...before.env};if(before.revision!==(before.env.UPPER_TV_NFL_NBA_REVISION||before.pointer))env.UPPER_TV_NFL_NBA_REVISION=before.revision;
   const child=cp.spawn(before.exe,before.args.slice(1),{cwd:before.cwd,env,detached:true,stdio:['ignore',fd,fd]});
   let spawnError=null;child.on('error',e=>{spawnError=e});child.unref();
   for(let i=0;i<40;i++){if(spawnError)throw spawnError;const p=proc(child.pid);if(p){if(active().length!==1)throw Error('Duplicate gateway process');return p.identity;}await wait(100);}
   throw Error('Gateway failed to start');
  }finally{fs.closeSync(fd);}
 }
 async function recoverStoppedOriginal(before){
  // A delayed SIGTERM can time out even though the old process exits just
  // afterwards. Files have not been written in this branch; only restart
  // if the original source/pointer still match and no gateway is running.
  if(digest(fs.readFileSync(file))!==digest(before.source)||digest(fs.readFileSync(pointer))!==digest(before.pointerBytes))throw Error('Original files changed');
  const list=active();
  if(list.length===0){const id=await start(before);await health(before.revision,false,id);return;}
  if(list.length!==1||list[0].identity!==before.identity)throw Error('Unexpected gateway process');
  await health(before.revision,false,before.identity);
 }
 return {inspect,health,checkRelease,backup,stop,install,restore,start,recoverStoppedOriginal};
}
module.exports={patchInstalled,validateCandidate,runUpgrade,makeSystemIO,EXTRA,REQUIRED,CURRENT_RELEASE,FALLBACK,MARKER};
if(require.main===module){
 const [revision,flag,...extra]=process.argv.slice(2);
 if(extra.length||flag!==undefined&&flag!=='--apply'){console.error('Usage: node upgrade-nfl-nba-cinematic-gateway.cjs <tested-commit> [--apply]');process.exitCode=2;}
 else runUpgrade(makeSystemIO(),{revision,apply:flag==='--apply'}).then(r=>{console.log(r.status==='ready'?'READY: existing gateway, rollback backup plan and exact candidate verified. Nothing changed.':r.status==='already-installed'?'READY: cinematic revision already active and verified. Nothing changed.':'SUCCESS: cinematic gateway release active. Original top-right address and R3 fallback retained.');})
 .catch(e=>{console.error('STOPPED: '+e.message);process.exitCode=1;});
}
