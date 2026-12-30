'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const {createReceiver}=require('./receive-franchise.cjs');
test('isolated capture, route auth, real gzip download, re-export dedupe, payload guards',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'madden-test-')),token='a'.repeat(36),r=createReceiver({root,token,maxBody:2000,maxTotal:3000});
 const a=await r.listen(),base='http://127.0.0.1:'+a.port,auth=base+'/'+token;
 const send=(url,body,headers={})=>fetch(url,{method:'POST',body,headers});
 try{
 assert.equal((await send(base+'/xbox/123/leagueInfo','{}')).status,404);
 assert.equal((await fetch(auth)).status,200);
 const league=auth+'/xbox/123/leagueInfo',roster=auth+'/xbox/123/team/4/roster',week=auth+'/xbox/123/week/reg/1/passing';
 assert.equal((await send(league,JSON.stringify({teamInfoList:[{teamId:4,displayName:'Denver Broncos'}]}))).status,200);
 assert.equal((await send(roster,JSON.stringify({rosterInfoList:[{rosterId:1,firstName:'Test',lastName:'Player'}]}))).status,200);
 assert.equal((await send(week,zlib.gzipSync(JSON.stringify({playerPassingStatInfoList:[{rosterId:1,passYds:200}]})),{'content-encoding':'gzip'})).status,200);
 assert.equal((await send(league,JSON.stringify({teamInfoList:[{teamId:4,displayName:'Denver Broncos',wins:1}]}))).status,200);
 assert.equal(r.report().received,3);
 assert.equal((await send(auth+'/invalid','not json')).status,400);
 assert.equal((await send(auth+'/oversize','x'.repeat(2100))).status,413);
 const dl=await fetch(auth+'/download');assert.equal(dl.status,200);const exported=JSON.parse(zlib.gunzipSync(Buffer.from(await dl.arrayBuffer())));assert.equal(exported.packets.length,3);assert.equal(exported.packets.find(p=>p.route.endsWith('leagueInfo')).data.teamInfoList[0].wins,1);
 assert.match(await (await fetch(auth+'/review')).text(),/Received 3 distinct payloads/);
 }finally{await r.close();fs.rmSync(root,{recursive:true,force:true})}
});
test('reject public or missing secret bind',()=>{assert.throws(()=>createReceiver({root:'/tmp/never',token:'bad',host:'0.0.0.0'}));});
