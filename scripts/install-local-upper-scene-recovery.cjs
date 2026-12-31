#!/usr/bin/env node
'use strict';
// Patch only the local scene renderer. Keeps existing release, assignment and art integrity checks.
const fs=require('fs'),path=require('path'),cp=require('child_process'),http=require('http'),crypto=require('crypto');
const OLD="function scenePage(scene,at){return '<!doctype html><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><style>html,body{margin:0;background:#000;color:#ddd;width:100%;height:100%;overflow:hidden;font:18px Arial}img{width:100%;height:100%;object-fit:contain}#status{position:absolute;inset:0;display:grid;place-content:center}[hidden]{display:none!important}</style><img id=\"art\" hidden alt=\"\"><div id=\"status\">Preparing approved artwork</div><script>var art=document.getElementById(\"art\"),statusEl=document.getElementById(\"status\");art.onload=function(){setTimeout(function(){art.hidden=false;statusEl.hidden=true},Math.min(30000,Math.max(0,'+at+'-Date.now())))};art.onerror=function(){statusEl.textContent=\"Approved artwork unavailable · retrying\";setTimeout(load,3000)};function load(){art.src=\"/scene-art?scene='+scene+'&t=\"+Date.now()}load()</script>'}";
const NEW="function scenePage(scene,at){const src=\"/scene-art?scene=\"+encodeURIComponent(scene);const transition=Number.isFinite(at)?at:0;return '<!doctype html><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><style>html,body{margin:0;background:#000;color:#ddd;width:100%;height:100%;overflow:hidden;font:18px Arial}img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}#status{position:absolute;bottom:8px;right:12px;font-size:14px;background:#000;padding:5px;pointer-events:none}[hidden]{display:none!important}</style><img id=\"art\" alt=\"\" src=\"'+src+'\"><div id=\"status\">Preparing approved artwork</div><script>/* local-scene-recovery-v2 */(function(){var art=document.getElementById(\"art\"),status=document.getElementById(\"status\"),attempt=0,deadline=0,retry=0,hold=0,done=false,seq=0;function clear(){clearTimeout(deadline);clearTimeout(retry);clearTimeout(hold)}function success(){if(done||!art.complete||!art.naturalWidth)return;done=true;clear();var wait='+transition+'-Date.now();if(wait>0&&wait<=10000){art.style.opacity=\"0\";hold=setTimeout(function(){art.style.opacity=\"1\";status.hidden=true},wait)}else{art.style.opacity=\"1\";status.hidden=true}}function fail(my){if(done||my!==seq)return;clear();++seq;status.hidden=false;status.textContent=\"Artwork loading · retrying\";retry=setTimeout(function(){attempt++;begin(true)},Math.min(15000,2000*attempt+2000))}function begin(reload){var my=++seq;clear();art.onload=function(){if(my===seq)success()};art.onerror=function(){fail(my)};if(reload)art.src=\"'+src+'&retry=\"+Date.now();deadline=setTimeout(function(){if(art.complete&&art.naturalWidth)success();else fail(my)},Math.min(30000,10000*(attempt+1)));if(art.complete&&art.naturalWidth)success()}begin(false);window.addEventListener(\"pagehide\",function(){done=true;clear()})})();</script>'}";
const MARK='local-scene-recovery-v2';
function patch(s){if(s.includes(MARK)){if(!s.includes(NEW))throw Error('Unrecognized artwork recovery version');return s}if(s.split(OLD).length!==2)throw Error('Installed scene loader is not the recognized version');return s.replace(OLD,NEW)}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const HOST='192.168.4.27',PORT=8794,URL='http://'+HOST+':'+PORT,EXPECTED='5179c2d3feec51a433e6479faff70a9e7c2c444347edf07f2535a73be37d8800';
const get=(route,timeout=10000)=>new Promise((resolve,reject)=>{const req=http.get(URL+route,res=>{let chunks=[],n=0;res.on('data',b=>{n+=b.length;if(n>12000000)res.destroy(Error('Response too large'));else chunks.push(b)});res.on('error',reject);res.on('end',()=>res.statusCode===200?resolve(Buffer.concat(chunks)):reject(Error('HTTP '+res.statusCode)))});req.setTimeout(timeout,()=>req.destroy(Error('Gateway timeout')));req.on('error',reject)});

// The running Termux service is verified by its dedicated runit marker, release and HTTP routes.
// Do not rely on /proc command line formatting on Android.
async function install(io){
 const b=await io.inspect();const next=patch(b.source);
 await io.check(b.source.includes(MARK),b.revision);await io.checkArt();
 if(next===b.source)return 'already installed';
 await io.prepare(next,b);await io.recheck(b);
 await io.stop();
 try{await io.put(next,b.mode);await io.start();await io.ready(true,b.revision);await io.checkArt();return 'installed'}
 catch(e){try{await io.stop();await io.put(b.source,b.mode);await io.start();await io.ready(false,b.revision);throw Error('ROLLED BACK: '+e.message)}catch(err){if(err.message.startsWith('ROLLED BACK:'))throw err;throw Error('Rollback needs attention: '+err.message)}}
}
function system(){
 const home=process.env.HOME,prefix=process.env.PREFIX;
 if(!home||!prefix||!prefix.includes('/com.termux/files/usr'))throw Error('Use the Man Cave Termux server');
 const dir=path.join(home,'.man-cave-upper-tv'),file=path.join(dir,'gateway-corrected.cjs'),pointer=path.join(dir,'nfl-nba-release-revision.txt'),sdir=path.join(prefix,'var/service/upper-board-gateway'),sv=path.join(prefix,'bin/sv'),run=path.join(sdir,'run');
 const regular=p=>{const st=fs.lstatSync(p);if(!st.isFile()||st.isSymbolicLink())throw Error('Not a regular file: '+path.basename(p));return fs.readFileSync(p,'utf8')};
 const runSv=a=>cp.execFileSync(sv,[a,sdir],{encoding:'utf8',timeout:15000,stdio:['ignore','pipe','pipe']}).trim();
 const recognized=()=>{const s=regular(run);if(!s.includes('MAN_CAVE_UPPER_GATEWAY_SUPERVISOR_V1')||!s.includes(file)||!s.includes('UPPER_TV_LOCAL_SCENES=1')||!s.includes('nfl-nba-release-revision.txt'))throw Error('Dedicated service not recognized');return s};
 function status(){recognized();return runSv('status')}
 function running(){const s=status();if(!/^run:.*\(pid \d+\)/.test(s))throw Error('Dedicated gateway is not running');return s.match(/\(pid (\d+)\)/)[1]}
 async function check(expectPatched,rev){const page=await get('/follow.html'),s=JSON.parse(await get('/nfl-nba-release-status'));const scene=await get('/scene.html?scene=xbox-and-chill&at=0');if(!page.toString().includes('/scene.html')||!s.enabled||s.revision!==rev||scene.toString().includes(MARK)!==expectPatched)throw Error('Unexpected route or release');return scene}
 async function ready(expectPatched,rev){let e;for(let i=0;i<12;i++){try{running();await check(expectPatched,rev);return}catch(err){e=err;await pause(750)}}throw e}
 async function checkArt(){const art=await get('/scene-art?scene=xbox-and-chill',25000);if(crypto.createHash('sha256').update(art).digest('hex')!==EXPECTED)throw Error('Approved artwork bytes differ')}
 let backup;
 return {async inspect(){const runSource=recognized(),pid=running(),source=regular(file),revision=regular(pointer).trim(),mode=fs.statSync(file).mode&0o777;if(!/^[a-f0-9]{40}$/.test(revision)||!source.includes("const HOST='192.168.4.27',PORT=8794"))throw Error('Unrecognized gateway release');return {pid,source,revision,mode,runSource}},
 check,checkArt,ready,
 async prepare(next,b){backup=file+'.before-art-recovery-'+Date.now();fs.copyFileSync(file,backup,fs.constants.COPYFILE_EXCL);const test=file+'.scene-test-'+process.pid+'.cjs';try{fs.writeFileSync(test,next,{flag:'wx'});cp.execFileSync(process.execPath,['--check',test],{stdio:'pipe'})}finally{if(fs.existsSync(test))fs.unlinkSync(test)}},
 async recheck(b){if(recognized()!==b.runSource||running()!==b.pid||regular(file)!==b.source||regular(pointer).trim()!==b.revision)throw Error('Gateway changed during preflight; untouched')},
 async stop(){recognized();if(!status().startsWith('down:'))runSv('down');for(let i=0;i<40;i++){if(status().startsWith('down:'))return;await pause(250)}throw Error('Dedicated service did not stop; no force kill')},
 async put(content,mode){const tmp=file+'.scene-new-'+process.pid;fs.writeFileSync(tmp,content,{flag:'wx',mode});fs.renameSync(tmp,file)},
 async start(){recognized();if(!status().startsWith('down:'))throw Error('Gateway service already running');runSv('up')},
 getBackup:()=>backup
 };
}
module.exports={patch,OLD,NEW,install};
if(require.main===module){if(process.argv[2]!=='--apply'){console.error('Requires --apply');process.exitCode=2}else Promise.resolve().then(async()=>{const io=system();try{const result=await install(io);console.log('SUCCESS: local scene artwork recovery '+result+'; existing URL preserved.');if(io.getBackup())console.log('Backup: '+path.basename(io.getBackup()))}catch(e){if(io.getBackup())console.error('Backup: '+path.basename(io.getBackup()));throw e}}).catch(e=>{console.error('STOP: '+e.message);process.exitCode=1})}
