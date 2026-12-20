import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {installGamingLibraries,managedCompanionPid,managedCompanionService} from '../scripts/install-gaming-library-expansion.mjs';
import {readXboxAchievementHistory} from '../hardware-xbox-network.mjs';
import {readPlayedLibrary,readTitleTrophies} from '../playstation-played-library.mjs';
const rev='a'.repeat(40);
const fixtureRoot=new URL('../',import.meta.url);
const account={accessToken:'fixture-not-a-real-token'};
const grades={bronze:1,silver:0,gold:0,platinum:0};
const target={titleId:'PPSA12345',name:'Fixture Game',category:'ps5_native_game',playDuration:'PT2H'};
test('real companion PSN SDK transport uses the scoped played and trophy GETs', {skip:!process.env.TEST_PSN_API_MODULE}, async t=>{
 const sdk=await import(pathToFileURL(process.env.TEST_PSN_API_MODULE).href);
 const calls=[];
 t.mock.method(globalThis,'fetch',async (u,o)=>{
  const url=new URL(String(u));calls.push(url.pathname);
  assert.equal(o.method,'GET');assert.equal(new Headers(o.headers).get('Authorization'),'Bearer '+account.accessToken);
  assert.ok(url.pathname.includes('/users/me/'));
  if(url.pathname.endsWith('/titles/trophyTitles')){
   assert.equal(url.searchParams.get('npTitleIds'),'PPSA12345_00');
   return Response.json({titles:[{npTitleId:'PPSA12345_00',trophyTitles:[{earnedTrophies:grades,definedTrophies:{...grades,bronze:2},progress:50}]}]});
  }
  assert.equal(url.searchParams.get('categories'),'ps4_game,ps5_native_game');
  return Response.json({titles:[target],totalItemCount:1});
 });
 const played=await readPlayedLibrary(account,{client:sdk});
 assert.equal(played.status,'ready');assert.equal(played.games[0].playSeconds,7200);
 const trophies=await readTitleTrophies(account,played.games,{client:sdk});
 assert.deepEqual(trophies[0].trophies,{earned:1,total:2,progress:50});
 assert.equal(calls.length,2);
});
test('Xbox bounded paging follows opaque cursor and retains earlier pages on later failures',async()=>{
 const seen=[];const opts={get:async(url,options)=>{
  const u=new URL(url);seen.push(u.searchParams.get('continuationToken'));
  assert.equal(u.hostname,'achievements.xboxlive.com');assert.equal(options.headers['x-xbl-contract-version'],'2');assert.ok(options.timeoutMs<=5000);
  const second=seen.length===2;
  return {titles:second?[{titleId:1},{titleId:2}]:[{titleId:1}],pagingInfo:{continuationToken:second?null:'opaque/+cursor',totalItems:2}};
 }};
 const full=await readXboxAchievementHistory('123',opts);
 assert.equal(full.complete,true);assert.deepEqual(seen,[null,'opaque/+cursor']);assert.equal(full.titles.length,2);
 let n=0;
 const partial=await readXboxAchievementHistory('123',{get:async()=>{if(n++)throw Error('HTTP 429');return {titles:[{titleId:1}],pagingInfo:{continuationToken:'loop'}}}});
 assert.equal(partial.complete,false);assert.equal(partial.titles.length,1);assert.equal(JSON.stringify(partial).includes('loop'),false);
 assert.equal(await readXboxAchievementHistory('not-a-valid-id',opts),null);
});
async function fixtureHome(fn){
 const home=await mkdtemp(join(tmpdir(),'mcsb-gaming-fixture-'));
 try{
  const ps=join(home,'mcsb-playstation'),bridge=join(home,'mcsb-companion-v2');
  await mkdir(join(ps,'node_modules','psn-api'),{recursive:true});await mkdir(bridge);
  const snapshot=join(ps,'snapshot.mjs');
  const source='const auth={};const snapshot={};\nawait writeFile("snapshot.tmp", "snapshot");\n';
  await writeFile(snapshot,source);
  const env=join(bridge,'.env.local'),reader=join(ps,'playstation-library-reader.mjs'),newReader=join(ps,'playstation-played-library.mjs');
  await writeFile(env,'PRESERVE=fixture\n');await writeFile(reader,'// Previous library reader\n');
  for(const file of ['hardware-xbox-network.mjs','hardware-xbox-network-adapter.mjs'])await writeFile(join(bridge,file),await readFile(new URL(file,fixtureRoot)));
  const fetcher=async u=>{const path=new URL(u).pathname.split('/').slice(4).join('/');return new Response(await readFile(new URL(path,fixtureRoot)))};
  await fn({home,ps,bridge,source,snapshot,env,reader,newReader,fetcher});
 }finally{await rm(home,{recursive:true,force:true})}
}
test('installer preflight preserves files and rejects a different Xbox installation',async()=>fixtureHome(async d=>{
 const opts={revision:rev,home:d.home,fetcher:d.fetcher,log:()=>{}};
 const result=await installGamingLibraries(opts);assert.equal(result.applied,false);assert.equal(result.readiness.cachedPlayStationSnapshot,'not-observed');
 assert.equal(await readFile(d.snapshot,'utf8'),d.source);await assert.rejects(access(d.newReader),{code:'ENOENT'});
 await writeFile(join(d.bridge,'hardware-xbox-network.mjs'),'// customized installation\n');
 await assert.rejects(installGamingLibraries({...opts,apply:true}),/differs from the validated versions/);
 assert.equal(await readFile(d.env,'utf8'),'PRESERVE=fixture\n');
}));
test('installer applies both consoles in isolation, backs up, and restores scripts if verification fails',async()=>{
 for(const fail of [true,false])await fixtureHome(async d=>{
  const messages=[];
  const run=async (node,args,options)=>{
   if(args[0]==='--check')return;
   assert.equal(args[0],d.snapshot);assert.equal(options.cwd,d.ps);
   assert.match(await readFile(d.snapshot,'utf8'),/enrichPlayStationSnapshot/);
   if(fail)throw Error('private provider failure');
   await writeFile(join(d.ps,'snapshot.json'),JSON.stringify({extended:{played:{status:'ready',games:[target]}}}));
  };
  const work=installGamingLibraries({revision:rev,home:d.home,fetcher:d.fetcher,run,log:l=>messages.push(l),apply:true,service:{status:async()=>9223,restart:async pid=>{assert.equal(pid,9223);return 9444},restore:async()=>{throw Error('unexpected restore')}}});
  if(fail){
   await assert.rejects(work,e=>e.message.includes('restoring previous scripts')&&!e.message.includes('provider failure'));
   assert.equal(await readFile(d.reader,'utf8'),'// Previous library reader\n');
   assert.equal(await readFile(d.snapshot,'utf8'),d.source);await assert.rejects(access(d.newReader),{code:'ENOENT'});
  }else{
   const result=await work;assert.equal(result.applied,true);
   assert.equal(await readFile(join(result.backup,'snapshot.mjs'),'utf8'),d.source);
   assert.match(await readFile(d.newReader,'utf8'),/export async function readPlayedLibrary/);
   assert.ok(messages.includes('Played: ready · 1 titles'));
  }
  assert.equal(await readFile(d.env,'utf8'),'PRESERVE=fixture\n');
 });
});

test('progress cache is account scoped and does not repeat calls during fixture refresh',async()=>{
 const {cachedXboxAchievementHistory}=await import('../hardware-xbox-network.mjs');
 let saved,calls=0,now=1000000000;
 const opts={clock:()=>now,load:async()=>saved,save:async value=>{saved=value;},read:async account=>{calls++;return {titles:[{titleId:account==='456'?2:1,earnedAchievements:0}],complete:true}}};
 assert.equal((await cachedXboxAchievementHistory('123',opts)).titles[0].titleId,'1');
 now+=60000;assert.equal((await cachedXboxAchievementHistory('123',opts)).titles[0].titleId,'1');
 assert.equal(calls,1);assert.equal((await cachedXboxAchievementHistory('456',opts)).titles[0].titleId,'2');assert.equal(calls,2);
 now+=31*60000;const stale=await cachedXboxAchievementHistory('456',{...opts,read:async()=>{throw Error('private')}});
 assert.equal(stale.complete,false);assert.equal(stale.titles[0].titleId,'2');assert.ok(!JSON.stringify(stale).includes('private'));
});
test('Game Pass compatibility and cross-generation grouping are from exact Store records',async()=>{
 const {xboxConsoleMetadata}=await import('../xbox-catalog-art.mjs');
 const {browseGames,groupGameEditions}=await import('../gaming-owned-library.mjs');
 const metadata=xboxConsoleMetadata({Properties:{XboxConsoleGenCompatible:['ConsoleGen8','ConsoleGen9'],XboxCrossGenSetId:'9NVD16NP4J8T'}});
 assert.deepEqual(metadata.platforms,['Xbox One','Xbox Series']);
 assert.deepEqual(xboxConsoleMetadata({Properties:{XboxConsoleGenOptimized:['ConsoleGen8']}}).platforms,[]);
 assert.equal(browseGames([{id:'B',name:'Battlefield™ 2042 Xbox One'}],{query:'Battlefield 2042'}).length,1);
 const games=[{id:'X',name:'Game One',...metadata},{id:'Y',name:'Game Series',crossGenSetId:metadata.crossGenSetId,platforms:['Xbox Series']},{id:'Z',name:'Game One'}];
 assert.equal(browseGames(games,{platform:'Xbox One'}).length,1);
 assert.equal(groupGameEditions(games,{preferExact:true}).length,2);
});

test('host readiness reads availability only, never prints account or auth content',async()=>fixtureHome(async d=>{
 const {readGamingReadiness}=await import('../scripts/install-gaming-library-expansion.mjs');
 await writeFile(join(d.bridge,'hardware-scoped-bridge-start.mjs'),'throw Error("should not execute")');
 await mkdir(join(d.home,'.mcsb-xbox-node'));
 for(const f of ['tokens.json','console.json'])await writeFile(join(d.home,'.mcsb-xbox-node',f),'private-marker');
 await writeFile(join(d.ps,'node_modules','psn-api','package.json'),JSON.stringify({main:'index.cjs'}));
 await writeFile(join(d.ps,'node_modules','psn-api','index.cjs'),'exports.getUserPlayedGames=()=>{}; exports.getUserTrophiesForSpecificTitle=()=>{};');
 const now=Date.now();
 await writeFile(join(d.ps,'snapshot.json'),JSON.stringify({observedAt:now,profile:{onlineId:'private-marker'},extended:{installed:{status:'ready',observedAt:now,games:[{name:'private-marker'}]}}}));
 const v=await readGamingReadiness({home:d.home,now});assert.equal(v.companionEntry,true);assert.equal(v.xboxSetupFilesPresent,true);
 assert.deepEqual(v.psnClient,{played:true,trophies:true});assert.equal(v.cachedPlayStationSnapshot,'recent');
 assert.deepEqual(v.library.installed,{status:'ready',count:1});assert.ok(!JSON.stringify(v).includes('private-marker'));
}));

test('supervised install restarts only the named service and verifies its new process',async()=>{
 let pid=9223;const calls=[];
 const service=managedCompanionService({home:'/fixture',verify:async(p,home)=>{assert.equal(p,pid);assert.equal(home,'/fixture')},run:async(cmd,args)=>{
  assert.equal(cmd,'sv');assert.equal(args[1],'hardware-companion');calls.push(args[0]);
  if(args[0]==='restart')pid++;
  return {stdout:'run: hardware-companion: (pid '+pid+') 5s\n'};
 }});
 const previous=await service.status();assert.equal(await service.restart(previous),9224);
 assert.deepEqual(calls,['status','status','restart','status']);
 assert.equal(managedCompanionPid('run: other: (pid 3722) 5s'),null);
 await assert.rejects(service.restart(previous),/changed before restart/);
});
test('failure to verify managed restart restores prior modules and the existing service',async()=>fixtureHome(async d=>{
 let restored=false;
 const service={status:async()=>9223,restart:async()=>{throw Error('fixture failure')},restore:async()=>{restored=true;assert.equal(await readFile(d.snapshot,'utf8'),d.source)}};
 const run=async(node,args)=>{if(args[0]!=='--check')await writeFile(join(d.ps,'snapshot.json'),'{}');};
 await assert.rejects(installGamingLibraries({revision:rev,home:d.home,fetcher:d.fetcher,run,apply:true,service,log:()=>{}}),/Previous files restored/);
 assert.ok(restored);await assert.rejects(access(d.newReader),{code:'ENOENT'});
}));

test('Termux service wrappers resolve only their own Node descendant and exact entry',async()=>{
 const {managedProcessCandidates,verifyManagedCompanionPid,serviceRunMatches}=await import('../scripts/install-gaming-library-expansion.mjs');
 const h='/data/data/com.termux/files/home',p='/data/data/com.termux/files/usr',entry=h+'/mcsb-companion-v2/hardware-scoped-bridge-start.mjs';
 const table='PID PPID\n 9223 28778\n 9224 9223\n 9225 9224\n 9999 1\n';
 assert.deepEqual(managedProcessCandidates(9223,table),[9223,9224,9225]);
 const docs={'/proc/9223/cmdline':'sh\0run\0','/proc/9224/cmdline':'sh\0wrapper\0','/proc/9225/cmdline':'node\0--env-file=.env.local\0'+entry+'\0','/proc/9999/cmdline':'node\0'+entry+'\0'};
 const mock={run:async()=>({stdout:table}),read:async path=>{if(path in docs)return docs[path];throw Error()},link:async()=>{throw Error()},canonical:async path=>{if(path.endsWith('/exe'))throw Error();return path}};
 await verifyManagedCompanionPid(9223,h,mock);
 docs['/proc/9225/cmdline']='node\0--eval=arbitrary\0'+entry+'\0';
 await assert.rejects(verifyManagedCompanionPid(9223,h,mock),/not the expected/);
 assert.equal(serviceRunMatches('cd "$HOME/mcsb-companion-v2" || exit 1\nexec "$PREFIX/bin/node" --env-file=.env.local hardware-scoped-bridge-start.mjs',h,p),true);
 assert.equal(serviceRunMatches('cd "$HOME/other"\nexec node hardware-scoped-bridge-start.mjs',h,p),false);
 assert.equal(serviceRunMatches('exec node arbitrary.mjs '+entry,h,p),false);
});

test('observed Termux service identity works with a different installed Node binary',async()=>{
 const {verifyManagedCompanionPid}=await import('../scripts/install-gaming-library-expansion.mjs');
 const h='/data/data/com.termux/files/home',base=h+'/mcsb-companion-v2';
 const mock={run:async(cmd,args)=>{assert.deepEqual(args,['-A','-o','pid,ppid']);return {stdout:'PID PPID\n9223 28778\n'}},
  read:async path=>{assert.equal(path,'/proc/9223/cmdline');return ['node','--env-file=.env.local','hardware-scoped-bridge-start.mjs',''].join('\0')},
  link:async path=>{assert.equal(path,'/proc/9223/cwd');return base},
  canonical:async path=>path.endsWith('/exe')?'/different/previous/bin/node':path};
 await verifyManagedCompanionPid(9223,h,mock);
 await assert.rejects(verifyManagedCompanionPid(9223,h,{...mock,link:async()=>h+'/another-companion'}),/not the expected/);
});

test('matches the observed Termux status PID and launcher even with extra Node flags',async()=>{
 const {observedTermuxEntryMatches,verifyManagedCompanionPid}=await import('../scripts/install-gaming-library-expansion.mjs');
 const h='/data/data/com.termux/files/home',base=h+'/mcsb-companion-v2';
 const argv=['node','--env-file=.env.local','--icu-data-dir','/termux/icu','hardware-scoped-bridge-start.mjs'];
 assert.equal(observedTermuxEntryMatches(argv,base,h),true);
 assert.equal(observedTermuxEntryMatches([...argv,'unrelated.mjs'],base,h),false);
 assert.equal(observedTermuxEntryMatches(['node','-e','ignored','hardware-scoped-bridge-start.mjs'],base,h),false);
 assert.equal(observedTermuxEntryMatches(argv,h+'/another-companion',h),false);
 await verifyManagedCompanionPid(9223,h,{run:async()=>{throw Error('Termux ps unavailable')},read:async()=>argv.join('\0'),link:async()=>base,canonical:async path=>path});
});
