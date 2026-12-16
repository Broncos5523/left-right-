'use strict';
const {createHash}=require('node:crypto'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),net=require('node:net'),{spawn,spawnSync}=require('node:child_process');
const host='192.168.4.27',port=8794,name='upper-tv-gateway.cjs';
const pin=/^[a-f0-9]{40}$/,checksum=/^[a-f0-9]{64}$/;
const digest=data=>createHash('sha256').update(data).digest('hex');
function options(args){
 const [installerRevision,receiverRevision,expectedSHA,...flags]=args;
 if(!pin.test(installerRevision||'')||!pin.test(receiverRevision||'')||!checksum.test(expectedSHA||'')||flags.some(v=>!['--dry-run','--install-only','--integrated'].includes(v))||new Set(flags).size!==flags.length||flags.includes('--dry-run')&&flags.includes('--install-only'))throw Error('Usage: node install-upper-tv-gateway.cjs RELEASE_COMMIT RECEIVER_COMMIT SHA256 [--dry-run|--install-only] [--integrated]');
 return {installerRevision,receiverRevision,expectedSHA,dryRun:flags.includes('--dry-run'),installOnly:flags.includes('--install-only'),integrated:flags.includes('--integrated')};
}
async function getPinned(url){
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20_000)});
 if(!r.ok)throw Error('Could not download pinned gateway: HTTP '+r.status);
 const reader=r.body.getReader(),parts=[];let size=0;
 while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>150_000){await reader.cancel();throw Error('Pinned gateway exceeded size limit');}parts.push(value);}
 return Buffer.concat(parts);
}
async function portFree(){
 if(!Object.values(os.networkInterfaces()).flat().some(x=>x?.address===host))throw Error('Install on the gateway computer that owns '+host);
 await new Promise((resolve,reject)=>{
  const s=net.createServer();
  s.once('error',e=>reject(Error(e.code==='EADDRINUSE'?'Port 8794 is busy. Stop only the old upper TV gateway, then rerun this command. No other process has been stopped.':e.message)));
  s.listen(port,host,()=>s.close(resolve));
 });
}
function checkSyntax(bytes){
 const r=spawnSync(process.execPath,['--check','-'],{input:bytes,encoding:'utf8'});
 if(r.status!==0)throw Error('Pinned gateway failed Node syntax check');
}
async function install(o,{fetchBytes=getPinned,verifyPort=portFree,dir=path.join(os.homedir(),'.man-cave-upper-tv')}={}){
 const url='https://raw.githubusercontent.com/Broncos5523/left-right-/'+o.installerRevision+'/'+name;
 const bytes=await fetchBytes(url);
 if(digest(bytes)!==o.expectedSHA)throw Error('Gateway SHA-256 mismatch. Nothing installed.');
 checkSyntax(bytes);
 if(o.dryRun)return {status:'dry-run',url};
 if(!o.installOnly)await verifyPort();
 await fs.mkdir(dir,{recursive:true});
 const destination=path.join(dir,name),backup=destination+'.previous';
 const tmp=await fs.mkdtemp(path.join(dir,'.stage-'));
 try{
  const staged=path.join(tmp,name);
  await fs.writeFile(staged,bytes,{flag:'wx',mode:0o600});
  try{await fs.copyFile(destination,backup)}catch(e){if(e.code!=='ENOENT')throw e;}
  await fs.rename(staged,destination);
 }finally{await fs.rm(tmp,{recursive:true,force:true})}
 return {status:'installed',destination,backup};
}
async function main(){
 const o=options(process.argv.slice(2)),r=await install(o);
 if(o.dryRun){console.log('Dry run passed: exact pinned download, checksum and Node syntax. No installation or service changes.');return;}
 console.log('Installed '+r.destination+'. Previous installed copy, if present: '+r.backup);
 if(o.installOnly)return;
 const child=spawn(process.execPath,[r.destination],{stdio:'inherit',env:{...process.env,UPPER_TV_REVISION:o.receiverRevision,UPPER_TV_INTEGRATED:o.integrated?'1':'0'}});
 child.once('error',e=>{console.error(e.message);process.exitCode=1});
 child.once('exit',code=>{process.exitCode=code??1});
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={options,install,digest};

