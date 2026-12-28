const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {createPrivateCoachVault}=require('./private-coach-vault.cjs');
const leagueTeams={NFL:'ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH',NBA:'ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'};
// Harmless test fixture: synthetic WebP magic bytes; never shipped or displayed as a coach.
const image=Buffer.alloc(64);image.write('RIFF',0);image.write('WEBP',8);
const rows=Object.entries(leagueTeams).flatMap(([league,codes])=>codes.split(' ').map(code=>({league,code,name:'Coach '+code,contentType:'image/webp',sha256:crypto.createHash('sha256').update(image).digest('hex'),imageBase64:image.toString('base64')})));
const pack={schema:1,privateUseOnly:true,entries:rows};
test('private LAN boundaries: 62 complete portraits, explicit import, CORS and identity checks',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'coach-vault-test-'));let vault;const server=http.createServer((req,res)=>{if(!vault.handles(req)){res.writeHead(404);res.end();return}vault.handle(req,res).catch(e=>{res.writeHead(500);res.end(e.message)})});await new Promise(r=>server.listen(0,'127.0.0.1',r));const host='127.0.0.1:'+server.address().port,base='http://'+host;vault=createPrivateCoachVault({dir,host});
 try{
  assert.equal(vault.validate(pack).entries.length,62);assert.equal(vault.status().installed,false);
  const key=vault.issueToken(),url=base+'/private-coach/import';
  const payload={method:'POST',headers:{origin:base,'Content-Type':'application/json','X-Coach-Import-Key':key},body:JSON.stringify(pack)};
  assert.equal((await fetch(url,{...payload,headers:{...payload.headers,origin:'https://evil.invalid'}})).status,403);
  assert.equal((await fetch(url,{...payload,headers:{...payload.headers,'X-Coach-Import-Key':'incorrect'}})).status,403);
  assert.equal((await fetch(url,{...payload,body:JSON.stringify({...pack,entries:rows.slice(1)})})).status,400);assert.equal(vault.status().installed,false);
  assert.equal((await fetch(url,payload)).status,200);assert.equal(vault.status().count,62);
  assert.equal((await fetch(url,payload)).status,403,'one-time key');
  const p=base+'/private-coach/NFL/DEN.webp?name=Coach%20DEN',origin='https://broncos5523.github.io';
  const pre=await fetch(p,{method:'OPTIONS',headers:{origin,'access-control-request-private-network':'true'}});assert.equal(pre.status,204);assert.equal(pre.headers.get('access-control-allow-private-network'),'true');
  const good=await fetch(p,{headers:{origin}});assert.equal(good.status,200);assert.equal(good.headers.get('access-control-allow-origin'),origin);assert.deepEqual(Buffer.from(await good.arrayBuffer()),image);
  assert.equal((await fetch(p.replace('Coach%20DEN','Wrong%20Coach'),{headers:{origin}})).status,404);
  assert.equal((await fetch(p,{headers:{origin:'https://evil.invalid'}})).status,403);
  assert.equal((await fetch(base+'/private-coach/../portraits.json')).status,404);
  assert.equal(vault.status().count,62);
 }finally{await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true})}
});
