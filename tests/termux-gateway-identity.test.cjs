'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const {recognizeGatewayProcess}=require('../scripts/upgrade-nfl-nba-cinematic-gateway.cjs');
const name='/data/data/com.termux/files/home/.man-cave-upper-tv/gateway-corrected.cjs',exe='/data/data/com.termux/files/usr/bin/node',root='/proc/1234',uid=10215;
function fake({args=[exe,name],owner=uid,statusOwner=owner,err='EACCES',actualExe=exe,started='724811',file=name}={}){
 const fields=['S',...Array(18).fill('0'),started,'0'];
 return {execPath:exe,uid,readFile:p=>p===root+'/cmdline'?args.join('\0')+'\0':p===root+'/stat'?'1234 (node) '+fields.join(' '):p===root+'/status'?'Uid:\t'+[statusOwner,statusOwner,statusOwner,statusOwner].join('\t')+'\n':p===root+'/environ'?'UPPER_TV_INTEGRATED=1\0UPPER_TV_LOCAL_FX=1\0':(()=>{throw Error('unexpected proc read')})(),readLink:p=>{if(p===root+'/cwd')return path.dirname(file);if(p===root+'/exe'){if(err)throw Object.assign(Error('denied'),{code:err});return actualExe}throw Error('unexpected link')},realPath:p=>p,stat:p=>({uid:owner})};
}
test('Termux restriction: same UID, exact V1 launcher path, script, PID start time and env are recognized',()=>{
 const p=recognizeGatewayProcess(1234,name,fake());
 assert.equal(p.identity,'1234:724811');assert.equal(p.exe,exe);assert.equal(p.env.UPPER_TV_INTEGRATED,'1');
 for(const err of ['EPERM','ENOENT'])assert.equal(recognizeGatewayProcess(1234,name,fake({err})).exe,exe);
 assert.equal(recognizeGatewayProcess(1234,name,fake({err:null})).exe,exe);assert.equal(recognizeGatewayProcess(1234,name,fake({owner:0,statusOwner:uid})).exe,exe);
});
test('do not accept wrong process, UID, script, extra args, ambiguous executable or invalid PID birth token',()=>{
 for(const o of [{owner:10216},{args:['node',name]},{args:[exe,'-e',name]}, {args:[exe,'--require',name]}, {args:[exe,'/tmp/other-script.js',name]}, {args:[exe,name,name]},{args:[exe,'/tmp/gateway-corrected.cjs']},{args:['/other/node',name]},{err:'EIO'},{started:'bad'},{err:null,actualExe:'/other/node'}]){
  assert.equal(recognizeGatewayProcess(1234,name,fake(o)),null,JSON.stringify(o));
 }
});
test('Termux argc=3: exact script after a non-loading node option or delimiter, or script argument, with original args retained',()=>{
 for(const args of [[exe,name,'--legacy'],[exe,'--',name],[exe,'--no-warnings',name],[exe,'--enable-source-maps',name],[exe,'--max-old-space-size=512',name]]){
  const p=recognizeGatewayProcess(1234,name,fake({args,err:null}));assert.deepEqual(p?.args,args);
 }
});
test('actual observed termux node,node,gateway: normalized restart never passes a duplicate executable as the script',()=>{
 for(const actualExe of [exe,'/system/bin/linker64','/apex/com.android.runtime/bin/linker64']){
  const args=[exe,exe,name],p=recognizeGatewayProcess(1234,name,fake({args,err:null,actualExe}));
  assert.ok(p,actualExe);assert.deepEqual(p.args,args);assert.deepEqual(p.launchArgs,[name]);assert.equal(p.exe,exe);
 }
 assert.equal(recognizeGatewayProcess(1234,name,fake({args:[exe,'/other/node',name],err:null,actualExe:'/system/bin/linker64'})),null);
 assert.equal(recognizeGatewayProcess(1234,name,fake({args:[exe,exe,name],err:null,actualExe:'/other/linker64'})),null);
 const flags=[exe,exe,'--no-warnings',name,'--legacy'];assert.deepEqual(recognizeGatewayProcess(1234,name,fake({args:flags,err:null,actualExe:'/system/bin/linker64'})).launchArgs,['--no-warnings',name,'--legacy']);
});
test('recognize a real same-UID child by exact script and start identity, including emulated Android EACCES',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mancave-identity-'));const file=path.join(dir,'gateway-corrected.cjs');fs.writeFileSync(file,'setTimeout(()=>{},30000);');
 const child=cp.spawn(process.execPath,['--no-warnings',file],{cwd:dir,env:{...process.env,UPPER_TV_INTEGRATED:'1'},stdio:'ignore'});
 try{
  await new Promise(r=>setTimeout(r,100));const p=recognizeGatewayProcess(child.pid,file);assert.ok(p);assert.equal(p.pid,child.pid);assert.equal(p.env.UPPER_TV_INTEGRATED,'1');
  const q=recognizeGatewayProcess(child.pid,file,{readLink:x=>{if(x.endsWith('/exe'))throw Object.assign(Error('Android'),{code:'EACCES'});return fs.readlinkSync(x)}});assert.equal(q.identity,p.identity);
 }finally{child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));fs.rmSync(dir,{recursive:true,force:true});}
});
