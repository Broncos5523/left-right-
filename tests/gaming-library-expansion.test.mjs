import test from 'node:test';
import assert from 'node:assert/strict';
import {readPlayedLibrary,readTitleTrophies} from '../playstation-played-library.mjs';
import {mergeOwnedLibrary,groupGameEditions,browseGames,exclusionKey,addPhysicalGame,ownedPreferences} from '../gaming-owned-library.mjs';
import {normalizePlayStationSnapshot} from '../playstation-snapshot.mjs';
import {normalizeXboxTitleProgress,readGamingSnapshot} from '../hardware-xbox-network.mjs';
const now=1800000000000;
const title=(i,category='ps5_native_game')=>({titleId:'PPSA'+String(i).padStart(5,'0'),name:'Title '+i,category,playDuration:'PT2H10M',concept:{id:i,private:'not a display field'},service:'ps_plus'});
test('account history follows official continuation offsets past the old 100-title cutoff',async()=>{
 const seen=[];
 const r=await readPlayedLibrary({}, {clock:()=>now,client:{getUserPlayedGames:async(auth,who,q)=>{
  assert.equal(who,'me');assert.equal(q.categories,'ps4_game,ps5_native_game');seen.push(q.offset);
  return {titles:Array.from({length:Math.min(50,107-q.offset)},(_,i)=>title(q.offset+i,i===2?'ps4_game':'ps5_native_game')),totalItemCount:107,...(q.offset<100?{nextOffset:q.offset+50}:{})};
 }}});
 assert.equal(r.status,'ready');assert.deepEqual(seen,[0,50,100]);assert.equal(r.games.length,107);assert.equal(r.games[2].platform,'PS4');assert.equal(r.games[100].playSeconds,7800);assert.equal(JSON.stringify(r).includes('private'),false);
});
test('nonadvancing page, provider failure and cap never claim completeness',async()=>{
 const page={titles:[title(1)],nextOffset:1,totalItemCount:99};
 const r=await readPlayedLibrary({}, {client:{getUserPlayedGames:async()=>page}});
 assert.equal(r.status,'partial');assert.equal(r.games.length,1);
 const unavailable=await readPlayedLibrary({}, {client:{getUserPlayedGames:async()=>{throw Error('private token')}}});
 assert.equal(unavailable.status,'unavailable');assert.equal(JSON.stringify(unavailable).includes('token'),false);
 const capped=await readPlayedLibrary({}, {max:1,client:{getUserPlayedGames:async()=>({titles:[title(1),title(2)],totalItemCount:2})}});
 assert.equal(capped.status,'partial');
});
test('trophy totals join only exact title IDs, skip ambiguous sets and preserve zero',async()=>{
 const grade=bronze=>({bronze,silver:0,gold:0,platinum:0});
 const games=[title(1),title(2)];
 const r=await readTitleTrophies({},games,{client:{getUserTrophiesForSpecificTitle:async(auth,user,o)=>{
  assert.equal(user,'me');assert.equal(o.npTitleIds,'PPSA00001_00,PPSA00002_00');
  return {titles:[{npTitleId:'PPSA00001_00',trophyTitles:[{earnedTrophies:grade(0),definedTrophies:grade(4),progress:0}]},{npTitleId:'PPSA00002_00',trophyTitles:[{},{}]},{npTitleId:'PPSA99999_00',trophyTitles:[{earnedTrophies:grade(3),definedTrophies:grade(4),progress:80}]}]};
 }}});
 assert.deepEqual(r[0].trophies,{earned:0,total:4,progress:0});assert.equal(r[1].trophies,null);
 const snap=normalizePlayStationSnapshot({observedAt:now,extended:{played:{status:'ready',observedAt:now,games:r}}},now);
 assert.deepEqual(snap.played.games[0].trophies,r[0].trophies);assert.equal(snap.played.games[0].trophyCheckedAt,undefined);
});
test('one card groups only editions; sorting never sums playtime, and physical exclusions are local',()=>{
 const ps5={id:'PPSA00001',name:'Game A',platform:'PS5',conceptId:11,playSeconds:300};
 const ps4={id:'CUSA00002',name:'Game A',platform:'PS4',conceptId:11,playSeconds:720};
 const state=addPhysicalGame({confirmed:[],excluded:[]},'Game A','PS5');
 const owned=mergeOwnedLibrary({...state,played:[ps5,ps4,{id:'DLC',name:'Bonus',type:'DLC'}],purchased:[{...ps5,id:'PPSA00001_00',playSeconds:null}],assumePlayedOwned:true});
 assert.equal(owned.length,2);assert.equal(groupGameEditions(owned).length,1);assert.equal(browseGames(owned,{platform:'PS4',sort:'playtime'})[0].playSeconds,720);
 assert.deepEqual(owned.find(g=>g.platform==='PS5').sources,['purchase','confirmed','played-assumed']);
 assert.equal(mergeOwnedLibrary({...state,played:[ps5,ps4],excluded:[exclusionKey(ps5)],assumePlayedOwned:true}).length,1);
 const memory=new Map(),store={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
 assert.equal(ownedPreferences(store,'ps:one').save(state),true);assert.equal(ownedPreferences(store,'xbox:one').load().confirmed.length,0);
});
test('Xbox progress preserves zero and reports unavailable independently from profile',async()=>{
 assert.deepEqual(normalizeXboxTitleProgress([{titleId:42,earnedAchievements:0,currentGamerscore:0,maxGamerscore:1000},{titleId:'x',earnedAchievements:3},{titleId:43,currentGamerscore:5,maxGamerscore:4}]),[{titleId:'42',earned:0,score:0,max:1000}]);
 const snapshot=await readGamingSnapshot({readProfile:async()=>({profileUsers:[{settings:[{id:'Gamertag',value:'Fixture'}]}]}),readPresence:async()=>null,readConsole:async()=>null,readAchievements:async()=>{throw Error('HTTP 403')}});
 assert.equal(snapshot.gamertag,'Fixture');assert.deepEqual(snapshot.titleProgress,[]);assert.equal(snapshot.titleProgressStatus,'http-403');
});

test('consolidated installer integrity pins match all staged modules; hook is idempotent',async()=>{
 const {addLibraryReader}=await import('../scripts/install-gaming-library-expansion.mjs');
 const {readFile}=await import('node:fs/promises');const {createHash}=await import('node:crypto');
 const script=await readFile(new URL('../scripts/install-gaming-library-expansion.mjs',import.meta.url),'utf8');
 const pins=[...script.matchAll(/^ '([^']+)':'([a-f0-9]{64})',/gm)];
 assert.equal(pins.length,5);
 for(const [,file,expected] of pins)assert.equal(createHash('sha256').update(await readFile(new URL('../'+file,import.meta.url))).digest('hex'),expected,file);
 const initial='const auth={};const snapshot={};\nawait writeFile("snapshot.tmp", "data");';
 const patched=addLibraryReader(initial);
 assert.equal(addLibraryReader(patched),patched);
 assert.throws(()=>addLibraryReader(initial+initial));
});
