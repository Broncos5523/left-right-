'use strict';
// Local-only recovery for explicitly mapped, verified display roles. No
// Harmony power/IR, Firebase/controller writes, or arbitrary IP discovery.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),util=require('node:util');
const run=util.promisify(cp.execFile);
const allowed={
 landscape:{target:'emulator-5554',pkg:'com.phlox.tvwebbrowser',url:'http://192.168.4.27:8795/rotation-preview/index.html'},
 portrait:{pkg:'com.goodtoolapps.zeus',url:'http://192.168.4.27:8795/tv32-portrait-map.html?rotate=ccw'},
 upperRight:{pkg:'com.phlox.tvwebbrowser',url:'http://192.168.4.27:8794/follow.html'},
 upperLeft:{pkg:'com.phlox.tvwebbrowser',url:'https://broncos5523.github.io/left-right-/upper-screen-integrated-review.html?side=top-left'},
 left:{pkg:'com.phlox.tvwebbrowser',url:'https://broncos5523.github.io/left-right-/left.html'},
 right:{pkg:'com.phlox.tvwebbrowser',url:'https://broncos5523.github.io/left-right-/right.html'}
};
const validTarget=s=>s==='emulator-5554'||/^192\.168\.4\.(?:[1-9]|[1-9]\d|1\d\d|2[0-4]\d|25[0-4]):(?:[1-9]\d{0,4})$/.test(s||'')&&Number(s.split(':')[1])<=65535;
const validId=s=>/^[0-9a-f]{16}$/i.test(s||'')&&!/^0+$/.test(s);
const launchArgs=d=>['-s',d.target,'shell','am','start','-a','android.intent.action.VIEW','-d',d.url,'-p',d.pkg,...(d.pkg==='com.phlox.tvwebbrowser'?['--ez','com.phlox.tvwebbrowser.EXTRA_OPEN_IN_SAME_TAB','true']:[])];
const launcher=p=>/(?:launcher|leanback|tvhome|firetv\.launcher)/i.test(p||'');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function recover(config,io,progress={}){
 const results={...progress};
 for(const d of config){
   if(results[d.role]&&!['waiting','offline','network'].includes(results[d.role]))continue;
   if(!d.active){results[d.role]='previously-not-active';continue}
   if(!await io.ready(d)){results[d.role]='network';continue}
   if(!await io.connect(d.target)){results[d.role]='offline';continue}
   if(await io.identity(d.target)!==d.identity){results[d.role]='identity-mismatch';continue}
   const foreground=await io.foreground(d.target);
   if(foreground===d.pkg){results[d.role]='already-running';continue}
   if(!launcher(foreground)){results[d.role]=foreground?'other-app-active':'waiting';continue}
   // Revalidate immediately before dispatch: a new scene may have opened.
   if(await io.identity(d.target)!==d.identity){results[d.role]='identity-mismatch';continue}
   if(!launcher(await io.foreground(d.target))){results[d.role]='other-app-active';continue}
   try{await io.launch(d);results[d.role]=await io.foreground(d.target)===d.pkg?'restored':'waiting';}
   catch{results[d.role]='waiting'}
 }
 return results;
}
function snapshotRole(d,id,pkg){if(id===d.identity&&pkg)d.active=pkg===d.pkg;return d;}
function atomic(file,obj){const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(obj,null,2),{mode:0o600});fs.renameSync(temp,file);}
const adb=async args=>(await run('adb',args,{timeout:9000,maxBuffer:1024*1024})).stdout.trim();
function systemIO(){return {
 async connect(t){try{if(t!=='emulator-5554'&&await adb(['-s',t,'get-state']).catch(()=>null)!=='device')await adb(['connect',t]);return await adb(['-s',t,'get-state'])==='device'}catch{return false}},
 async identity(t){try{const id=(await adb(['-s',t,'shell','settings','get','secure','android_id'])).toLowerCase();return validId(id)?id:null}catch{return null}},
 async foreground(t){try{const output=await adb(['-s',t,'shell','dumpsys','activity','activities']);const line=output.split('\n').find(l=>/topResumedActivity|mResumedActivity/.test(l));return line?.match(/\bu\d+\s+([a-zA-Z0-9._]+)\//)?.[1]||null}catch{return null}},
 async ready(d){try{const endpoint=d.url.startsWith('http://192.168.4.27:8795')?'http://192.168.4.27:8795/api/health':d.url;const r=await fetch(endpoint,{signal:AbortSignal.timeout(5000),method:'GET'});if(r.body)await r.body.cancel().catch(()=>{});return r.ok}catch{return false}},
 async launch(d){const out=await adb(launchArgs(d));if(/error|unable to resolve/i.test(out))throw Error('app not launched');await wait(1600)}
}}
async function bootID(){let id;try{id=fs.readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim()}catch{id=await adb(['-s','emulator-5554','shell','cat','/proc/sys/kernel/random/boot_id'])}if(!/^[\da-f-]{36}$/i.test(id))throw Error('Cannot identify this boot safely');return id}
async function main(){
 const home=process.env.HOME,prefix=process.env.PREFIX;
 if(!home||!prefix||!prefix.includes('/com.termux/files/usr'))throw Error('Run on the Man Cave Termux server only');
 const root=path.join(home,'.man-cave','boot-recovery'),conf=path.join(root,'devices.json'),state=path.join(root,'boot-state.json');
 const io=systemIO(),mode=process.argv[2],svc=path.join(prefix,'var','service','man-cave-boot-recovery');
 if(mode==='--install'){
   if(fs.existsSync(root)||fs.existsSync(svc))throw Error('Existing recovery service found; no files modified.');
   const targets=process.argv.slice(3).map(x=>x.split('='));
   if(!targets.length||targets.some(([r,t])=>!allowed[r]||!validTarget(t)))throw Error('Supply approved role=ADB endpoint pairs');
   if(new Set(targets.map(x=>x[0])).size!==targets.length||new Set(targets.map(x=>x[1])).size!==targets.length)throw Error('Duplicate role or endpoint');
   const config=[];
   for(const [role,target] of targets){if(allowed[role].target&&allowed[role].target!==target)throw Error('Wrong local device');if(!await io.connect(target))throw Error(role+' is offline');const identity=await io.identity(target),foreground=await io.foreground(target);if(!validId(identity))throw Error(role+' identity unavailable');if(foreground!==allowed[role].pkg)throw Error(role+' board browser not foreground; no changes made');config.push({...allowed[role],role,target,identity,active:true})}
   if(new Set(config.map(x=>x.identity)).size!==config.length)throw Error('Duplicate identity');
   const boot=await bootID();
   fs.mkdirSync(root,{recursive:true,mode:0o700});fs.copyFileSync(__filename,path.join(root,'recover.cjs'));fs.writeFileSync(conf,JSON.stringify(config,null,2),{mode:0o600});atomic(state,{boot,results:Object.fromEntries(config.map(d=>[d.role,'already-running']))});
   fs.mkdirSync(svc,{mode:0o700});fs.writeFileSync(path.join(svc,'run'), '#!'+prefix+'/bin/sh\nexec '+prefix+'/bin/node '+root+'/recover.cjs --serve >>'+root+'/recovery.log 2>&1\n',{mode:0o700});
   console.log('Recovery armed for: '+config.map(d=>d.role).join(', ')+'; current boot unchanged.');return
 }
 if(mode!=='--serve')throw Error('Use --install or --serve');
 let config=JSON.parse(fs.readFileSync(conf,'utf8')),last=JSON.parse(fs.readFileSync(state,'utf8'));const boot=await bootID();
 if(boot!==last.boot){last={boot,results:{},recoverUntil:Date.now()+12*60*1000};atomic(state,last);console.log(new Date().toISOString(),'new boot: waiting for network and devices')}
 if(last.recoverUntil){
   while(Date.now()<last.recoverUntil){last.results=await recover(config,io,last.results);atomic(state,last);console.log(new Date().toISOString(),JSON.stringify(last.results));if(config.every(d=>last.results[d.role]&&!['waiting','offline','network'].includes(last.results[d.role])))break;await wait(15000)}
   delete last.recoverUntil;atomic(state,last);
 }
 // No re-launches during normal use. Save only verified, readable foreground
 // states; an unreachable device never erases the last confirmed selection.
 for(;;){for(const d of config){try{if(await io.connect(d.target))snapshotRole(d,await io.identity(d.target),await io.foreground(d.target))}catch{}}
 atomic(conf,config);await wait(60000)}
}
module.exports={recover,snapshotRole,launchArgs,validTarget,validId,launcher};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
