'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),http=require('node:http');
const {validatePack,makeTransfer,safeReturn}=require('./private-coach-local-transfer.cjs');
const teams={NFL:'ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH',NBA:'ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'};
// Synthetic header-only bytes are accepted solely for metadata/protocol tests;
// actual private artwork was independently checked in a real browser.
const b=Buffer.alloc(64);b.write('RIFF');b.write('WEBP',8);const pack={schema:1,privateUseOnly:true,entries:Object.entries(teams).flatMap(([league,codes])=>codes.split(' ').map(code=>({league,code,name:'Fixture '+code,contentType:'image/webp',sha256:crypto.createHash('sha256').update(b).digest('hex'),imageBase64:b.toString('base64')})))};
test('only complete checksum-verified private packs and original receiver return addresses',()=>{
 assert.equal(JSON.parse(validatePack(pack)).entries.length,62);
 for(const p of [{...pack,privateUseOnly:false},{...pack,entries:pack.entries.slice(0,-1)},{...pack,entries:pack.entries.map((x,i)=>i?x:{...x,sha256:'0'.repeat(64)})}])assert.throws(()=>validatePack(p));
 assert.equal(safeReturn('https://evil.invalid/x','left'),'https://broncos5523.github.io/left-right-/left.html');
 assert.equal(safeReturn('https://broncos5523.github.io/left-right-/left.html?rotate=off#bad','left'),'https://broncos5523.github.io/left-right-/left.html?rotate=off');
});
test('tokens scoped to one side, LAN, sequential transfer; completion consumes token',async()=>{
 const dummy=http.createServer();await new Promise(r=>dummy.listen(0,'127.0.0.1',r));const port=dummy.address().port;let clock=100,done=[];
 const tr=makeTransfer(pack,{host:'127.0.0.1',port,now:()=>clock,onDone:s=>done.push(s)});dummy.on('request',tr.handle);
 const link=tr.links().left,token=tr.state.left.token,base='http://127.0.0.1:'+port;
 try{
  assert.equal((await fetch(base+'/transfer/left/'+'0'.repeat(48)+'/0')).status,403);
  assert.equal((await fetch(base+'/transfer/right/'+token+'/0')).status,403);
  assert.equal((await fetch(base+'/transfer/left/'+token+'/5')).status,409);
  assert.equal((await fetch(base+'/s/l/'+'0'.repeat(12))).status,403);const r=await fetch(tr.shortLinks().left);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store, private');const html=await r.text();
  assert.match(html,/private-coach-transfer\.html#/);assert.ok(html.includes('data='));
  assert.equal((await fetch(base+'/done/left/'+token)).status,200);assert.deepEqual(done,['left']);assert.equal((await fetch(link)).status,403);
  clock+=21*60*1000;assert.equal((await fetch(tr.links().right)).status,410);
 }finally{await new Promise(r=>dummy.close(r))}
});
