'use strict';
// Migrate ONLY the recognized live upper-TV gateway into existing Termux runit.
// Existing source, release pointers, private coach assets, Harmony and other services stay untouched.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),http=require('node:http');
const SERVICE='upper-board-gateway',MARK='MAN_CAVE_UPPER_GATEWAY_SUPERVISOR_V1',LOCAL='http://192.168.4.27:8794';
const FALLBACK='97626913a2b78b48e87c11ab08b3c28385143699',FLAGS=['UPPER_TV_INTEGRATED','UPPER_TV_FOOTBALL_PREVIEW','UPPER_TV_LOCAL_SCENES','UPPER_TV_LOCAL_FX'];
const pause=ms=>new Promise(r=>setTimeout(r,ms)),sha=x=>/^[a-f0-9]{40}$/.test(x||'');
const quote=s=>"'"+String(s).replace(/'/g,"'\\''")+"'";
function processMatches(args,exe,cwd,file){
 try{return /^node(?:js)?$/.test(path.basename(exe)) && (args.length===2||args.length===3) && args.slice(0,-1).every(x=>/^node(?:js)?$/.test(path.basename(x))) && path.resolve(cwd,args.at(-1))===file}catch{return false}
}
function script({prefix,home,exe}){
 const dir=path.join(home,'.man-cave-upper-tv'),file=path.join(dir,'gateway-corrected.cjs');
 return '#!'+prefix+'/bin/sh\n# '+MARK+'\nexport PREFIX='+quote(prefix)+' HOME='+quote(home)+'\nexport PATH='+quote(prefix+'/bin')+':"$PATH"\ncd '+quote(dir)+' || exit 1\n'+FLAGS.map(k=>'export '+k+'=1').join('\n')+'\nexport UPPER_TV_REVISION='+FALLBACK+'\nexport UPPER_TV_NFL_NBA_REVISION="$(cat nfl-nba-release-revision.txt)"\ncase "$UPPER_TV_NFL_NBA_REVISION" in *[!0-9a-f]*|"") exit 1;; esac\n[ "${#UPPER_TV_NFL_NBA_REVISION}" -eq 40 ] || exit 1\nexec '+quote(exe)+' '+quote(file)+' >>'+quote(path.join(dir,'gateway-supervised.log'))+' 2>&1\n';
}
function bootScript({prefix,home}){
 return '#!'+prefix+'/bin/sh\n# '+MARK+'\nexport PREFIX='+quote(prefix)+' HOME='+quote(home)+'\nexport PATH='+quote(prefix+'/bin')+':"$PATH"\nexport SVDIR='+quote(prefix+'/var/service')+'\nexec '+quote(prefix+'/bin/service-daemon')+' start\n';
}
async function migrate(io){
 const before=await io.inspect();
 if(before.managed){await io.health(before.revision,before);const boot=await io.boot(before);return {already:true,boot};}
 await io.health(before.revision,before);
 await io.stage(before); // service stays down while original process is live
 let stopped=false;
 try{
  await io.checkSame(before);
  await io.stop(before);stopped=true;
  await io.enable(before);
  await io.managedHealth(before);
 }catch(e){
  // Disable only our own new service. If it cannot be stopped do not start a duplicate.
  await io.disable(before);
  if(stopped||!await io.originalActive(before))await io.restoreOriginal(before);
  await io.health(before.revision,before);
  throw Error('Migration failed; original gateway restored: '+e.message);
 }
 let boot;try{boot=await io.boot(before)}catch(e){boot='boot setup not completed: '+e.message}
 return {already:false,boot};
}
function system(){
 const prefix=process.env.PREFIX,home=os.homedir(),exe=process.execPath;
 if(!prefix||!prefix.includes('/com.termux/files/usr')||!fs.existsSync(prefix+'/bin/service-daemon')||!fs.existsSync(prefix+'/bin/sv'))throw Error('Termux services is not installed on this server; no changes made.');
 const dir=path.join(home,'.man-cave-upper-tv'),file=path.join(dir,'gateway-corrected.cjs'),pointer=path.join(dir,'nfl-nba-release-revision.txt'),services=path.join(prefix,'var/service'),sdir=path.join(services,SERVICE),run=path.join(sdir,'run'),bootfile=path.join(home,'.termux/boot/98-man-cave-upper-tv-services');
 const sv=(...args)=>exec(prefix+'/bin/sv',args);
 const exec=(what,args)=>cp.execFileSync(what,args,{env:{...process.env,SVDIR:services},encoding:'utf8',timeout:12000,stdio:['ignore','pipe','pipe']}).trim();
 function regular(p){const st=fs.lstatSync(p);if(!st.isFile()||st.isSymbolicLink())throw Error('Unexpected file type: '+path.basename(p));return fs.readFileSync(p,'utf8');}
 function proc(pid){try{const p='/proc/'+pid,args=fs.readFileSync(p+'/cmdline','utf8').split('\0').filter(Boolean),cwd=fs.readlinkSync(p+'/cwd'),exe=fs.readlinkSync(p+'/exe');
  if(!processMatches(args,exe,cwd,file))return null;
  const stat=fs.readFileSync(p+'/stat','utf8').split(') ').at(-1).split(' '),identity=pid+':'+stat[19];
  const env=Object.fromEntries(fs.readFileSync(p+'/environ','utf8').split('\0').filter(v=>v.includes('=')).map(v=>[v.slice(0,v.indexOf('=')),v.slice(v.indexOf('=')+1)]));
  return {pid,identity,cwd,exe,args,env};
 }catch{return null}}
 const active=()=>fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x)).map(x=>proc(+x)).filter(Boolean);
 const same=(a,b)=>a?.identity===b?.identity;
 function get(url){return new Promise((resolve,reject)=>{const req=http.get(LOCAL+url,res=>{let out='';res.setEncoding('utf8');res.on('data',d=>out+=d);res.on('end',()=>res.statusCode===200?resolve(out):reject(Error('HTTP '+res.statusCode))) });req.setTimeout(3500,()=>req.destroy(Error('Gateway timed out')));req.on('error',reject)})}
 async function health(rev){let error;for(let i=0;i<12;i++){try{const [page,status]=await Promise.all([get('/follow.html'),get('/nfl-nba-release-status')]);const s=JSON.parse(status);if(!page.includes('releasePhase(a)')||!s.enabled||s.revision!==rev)throw Error('Gateway release mismatch');return}catch(e){error=e;await pause(700)}}throw error}
 async function inspect(){
  const source=regular(file),revision=regular(pointer).trim();
  if(!source.includes("const HOST='192.168.4.27',PORT=8794")||!source.includes('MAN_CAVE_CINEMATIC_UPGRADE_V2')||!sha(revision))throw Error('Existing gateway or release not recognized; no changes made.');
  exec(exe,['--check',file]);
  if(fs.existsSync(sdir)){if(!regular(run).includes(MARK))throw Error('A different gateway service already exists; no changes made.');const list=active(),status=sv('status',sdir);if(status.startsWith('run:')){if(list.length!==1||!status.includes('(pid '+list[0].pid+')'))throw Error('Existing supervised process identity not verified; no changes made.');return {managed:true,revision,prefix,home,exe};}if(!status.startsWith('down:')||!fs.existsSync(path.join(sdir,'down')))throw Error('Existing service is not safely disabled; no changes made.');}
  const list=active();if(list.length!==1)throw Error('Expected one recognized running gateway; no changes made.');
  const p=list[0];if(p.env.UPPER_TV_REVISION!==FALLBACK||p.env.UPPER_TV_NFL_NBA_REVISION!==revision||FLAGS.some(k=>p.env[k]!=='1'))throw Error('Gateway launch settings differ; no changes made.');
  if(Object.keys(p.env).some(k=>k.startsWith('UPPER_TV_')&&![...FLAGS,'UPPER_TV_REVISION','UPPER_TV_NFL_NBA_REVISION'].includes(k)))throw Error('Additional gateway launch settings need verification; no changes made.');
  return {...p,revision,prefix,home,source,pointerText:regular(pointer)};
 }
 async function stage(b){
  // service-daemon start is idempotent; never restart it or any other service.
  try{exec(prefix+'/bin/service-daemon',['start'])}catch{}
  if(fs.existsSync(sdir)){if(regular(run)!==script(b)||!fs.existsSync(path.join(sdir,'down'))||!sv('status',sdir).startsWith('down:'))throw Error('Existing disabled service settings differ; no changes made.');return;}
  const staging=fs.mkdtempSync(path.join(prefix,'var/.mancave-upper-stage-'));
  try{fs.writeFileSync(path.join(staging,'run'),script(b),{mode:0o700,flag:'wx'});fs.writeFileSync(path.join(staging,'down'),'',{mode:0o600,flag:'wx'});fs.renameSync(staging,sdir)}catch(e){fs.rmSync(staging,{recursive:true,force:true});throw e}
  for(let i=0;i<20;i++){try{if(sv('status',sdir).startsWith('down:'))return}catch{}await pause(250)}
  // The new service is still disabled; no original process was stopped.
  throw Error('Service supervisor did not recognize the disabled gateway; existing process unchanged.');
 }
 async function checkSame(b){if(active().length!==1||!same(active()[0],b)||regular(file)!==b.source||regular(pointer)!==b.pointerText)throw Error('Installed gateway changed during setup');}
 async function stop(b){await checkSame(b);process.kill(b.pid,'SIGTERM');for(let i=0;i<40;i++){if(!active().some(p=>same(p,b))){if(active().length)throw Error('Another gateway appeared');return}await pause(100)}throw Error('Original gateway did not stop; no force kill');}
 async function enable(){if(active().length)throw Error('Gateway already running');fs.unlinkSync(path.join(sdir,'down'));sv('up',sdir)}
 async function managedHealth(b){await health(b.revision);const p=active();if(p.length!==1||!sv('status',sdir).includes('(pid '+p[0].pid+')'))throw Error('Supervised process identity not verified');}
 async function disable(){if(!regular(run).includes(MARK))throw Error('Unexpected service; refusing to stop');const down=path.join(sdir,'down');if(!fs.existsSync(down))fs.writeFileSync(down,'',{flag:'wx'});sv('down',sdir);for(let i=0;i<20;i++){if(sv('status',sdir).startsWith('down:'))return;await pause(250)}throw Error('New service did not stop; refusing duplicate restart');}
 async function restoreOriginal(b){if(active().length)throw Error('Another gateway exists; refusing duplicate restart');const fd=fs.openSync(path.join(dir,'gateway-recovery.log'),'a',0o600);try{const p=cp.spawn(b.exe,b.args.slice(-1),{cwd:b.cwd,env:b.env,detached:true,stdio:['ignore',fd,fd]});p.unref()}finally{fs.closeSync(fd)}}
 async function boot(b){
  if(fs.existsSync(bootfile)){if(!regular(bootfile).includes(MARK))throw Error('Existing boot script retained');}
  else{fs.mkdirSync(path.dirname(bootfile),{recursive:true});fs.writeFileSync(bootfile,bootScript(b),{flag:'wx',mode:0o700})}
  let installed=false;try{installed=cp.execFileSync('pm',['path','com.termux.boot'],{encoding:'utf8',timeout:4000}).includes('package:')}catch{}
  return installed?'Boot script ready; Termux:Boot app must have been opened once.':'Boot script ready; Termux:Boot app not confirmed installed.';
 }
 return {inspect,health,stage,checkSame,stop,enable,managedHealth,disable,restoreOriginal,boot,originalActive:b=>active().some(p=>same(p,b))};
}
module.exports={processMatches,script,bootScript,migrate};
if(require.main===module){if(process.argv[2]!=='--apply'){console.error('Use --apply only after approval.');process.exitCode=2}else Promise.resolve().then(()=>migrate(system())).then(r=>console.log('SUCCESS: upper-TV gateway supervised. '+r.boot)).catch(e=>{console.error('STOP: '+e.message);process.exitCode=1})}
