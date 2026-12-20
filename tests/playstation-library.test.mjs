import test from 'node:test';
import assert from 'node:assert/strict';
import {purchasedLibrary,installedLibrary,enrichPlayStationSnapshot,psnLibraryQuery} from '../playstation-library-reader.mjs';
import {normalizePlayStationSnapshot} from '../playstation-snapshot.mjs';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';
const now=1800000000000;
const game=(id,membership='NONE')=>({titleId:id,name:'Game '+id,membership,platform:'PS5',isActive:true,image:{url:'https://example.com/game.png'},entitlementId:'private-'+id});
test('purchase paging, deduplication and explicit ownership vs Plus membership',async()=>{
 const calls=[];const owned=await purchasedLibrary({},'NONE',{clock:()=>now,query:async(a,o,v)=>{calls.push(v);return {purchasedTitlesRetrieve:{games:v.start?[game('B')]:[game('A'),game('A'),game('C','PS_PLUS')],pageInfo:{isLast:!!v.start}}}}});
 assert.equal(calls.length,2);assert.equal(calls[1].start,24);assert.deepEqual(owned.games.map(v=>v.titleId),['A','B']);assert.equal(owned.status,'ready');assert.equal(JSON.stringify(owned).includes('private-'),false);
});
test('repeated API pages stop and report partial, never claim full library',async()=>{const result=await purchasedLibrary({},'PS_PLUS',{query:async()=>({purchasedTitlesRetrieve:{games:[game('A','PS_PLUS')],pageInfo:{isLast:false}}})});assert.equal(result.status,'partial');assert.equal(result.games.length,1)});
test('installed inventory belongs to exact console; title sizes never become capacity',async()=>{
 const query=async()=>({deviceStorageDetailsRetrieve:[{deviceName:'Other',devicePlatform:'PS5',duid:'private-console',deviceStorageDetails:{installedGames:[{titleId:'wrong',name:'Wrong'}]}},{deviceName:'PS5-095',devicePlatform:'PS5',duid:'private-console',deviceStorageDetails:{installedGames:[{titleId:'A',name:'Actual',targetPlatforms:['PS5'],installationSize:{bytes:1000000000},media:{url:'https://example.com/a.png'}}]}}]});
 const installed=await installedLibrary({},'PS5-095',{query,clock:()=>now});const result=normalizePlayStationSnapshot({observedAt:now,extended:{installed}},now);
 assert.equal(result.installed.games[0].name,'Actual');assert.equal(result.storage.kind,'installedTitles');assert.equal(result.storage.bytes,1e9);assert.equal(result.storage.total,undefined);assert.equal(JSON.stringify(result).includes('private-'),false);
 await assert.rejects(installedLibrary({},'Unknown',{query}));
});
test('missing sizes or partial installation cannot imply measured console storage',()=>{const result=normalizePlayStationSnapshot({observedAt:now,extended:{installed:{status:'ready',observedAt:now,games:[{titleId:'A',name:'A',sizeBytes:null}]}}},now);assert.equal(result.storage,null)});
test('optional API failures preserve profile and cached timestamps without leaking secrets',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'psn-library-'));try{
 const cachePath=join(dir,'cache.json');const previous={status:'ready',observedAt:now-7200000,attemptedAt:now-7200000,games:[game('A')]};await writeFile(cachePath,JSON.stringify({owner:'bigaz5523',owned:previous}));
 const snapshot={observedAt:now,profile:{onlineId:'bigaz5523'},console:{name:'PS5-095'}};await enrichPlayStationSnapshot({},snapshot,{cachePath,clock:()=>now,query:async()=>{throw Error('secret-token')}});
 assert.equal(snapshot.extended.owned.status,'stale');assert.equal(snapshot.extended.owned.observedAt,previous.observedAt);assert.equal(snapshot.extended.plus.status,'unavailable');assert.equal(snapshot.profile.onlineId,'bigaz5523');assert.equal(JSON.stringify(snapshot).includes('secret-token'),false);
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('read-only bounded transport restricts operations and withholds upstream errors',async()=>{
 let options;const query=(operation)=>psnLibraryQuery({accessToken:'secret-token'},operation,{}, {request:async(url,opts)=>{options=opts;assert.equal(url.hostname,'web.np.playstation.com');return {ok:true,text:async()=>JSON.stringify({data:{ok:true}})}}});
 await query('getUserDevices');assert.equal(options.method,'GET');assert.equal(options.redirect,'error');await assert.rejects(query('initiateDownload'));
 await assert.rejects(psnLibraryQuery({accessToken:'secret-token'},'getUserDevices',{}, {request:async()=>({ok:true,text:async()=>'{"errors":[{"message":"secret-token"}]}'})}),error=>!error.message.includes('secret-token'));
});

test('snapshot hook is narrow, idempotent and refuses unexpected formats',async()=>{
 const {addLibraryReader}=await import('../scripts/install-playstation-libraries.mjs');
 const source='const auth={};const snapshot={};\nawait writeFile("snapshot.tmp",JSON.stringify(snapshot));';
 const patched=addLibraryReader(source);assert.match(patched,/await enrichPlayStationSnapshot\(auth,snapshot\);\nawait writeFile/);assert.equal(addLibraryReader(patched),patched);assert.throws(()=>addLibraryReader('unknown'));assert.throws(()=>addLibraryReader(source+source));
});
