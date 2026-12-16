'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {options,install,digest}=require('./install-upper-tv-gateway.cjs');
const fixture=Buffer.from("'use strict';\nconsole.log('fixture');\n"),rev='0123456789abcdef0123456789abcdef01234567', receiver='b'.repeat(40);
const args=[rev,receiver,digest(fixture)];
test('reject mutable versions, unexpected options and tampering before any installation',async()=>{
 assert.throws(()=>options(['main',receiver,args[2]]),/Usage/);assert.throws(()=>options([...args,'--enable-production']),/Usage/);
 await assert.rejects(()=>install(options(args),{fetchBytes:async()=>Buffer.from('wrong'),verifyPort:()=>{throw Error('must not check before integrity check')}}),/SHA-256 mismatch/);
});
test('dry run is pinned, checksum-validated and writes no files',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'gateway-install-test-'));
 try{
 const o=options([...args,'--dry-run']);
 const r=await install(o,{dir,fetchBytes:async u=>{assert.match(u,new RegExp(rev+'/upper-tv-gateway.cjs$'));return fixture;},verifyPort:()=>{throw Error('must not bind in dry run')}});
 assert.equal(r.status,'dry-run');assert.deepEqual(await fs.readdir(dir),[]);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});
test('busy existing service is untouched; replace only staging target and preserve previous copy',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'gateway-install-test-'));
 try{
 const destination=path.join(dir,'upper-tv-gateway.cjs');await fs.writeFile(destination,'previous');
 const deps={dir,fetchBytes:async()=>fixture,verifyPort:async()=>{throw Error('port busy')}};
 await assert.rejects(()=>install(options(args),deps),/port busy/);assert.equal(await fs.readFile(destination,'utf8'),'previous');
 const result=await install(options([...args,'--install-only']),deps);
 assert.equal(result.destination,destination);assert.equal(await fs.readFile(result.backup,'utf8'),'previous');assert.deepEqual(await fs.readFile(destination),fixture);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});

