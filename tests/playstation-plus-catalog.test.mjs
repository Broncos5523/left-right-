import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePlayStationPlusCatalog,publicPlayStationPlusGames,playStationPlusSnapshotAge,playStationPlusStorage} from '../playstation-plus-catalog.mjs';
const now=Date.parse('2026-12-20T17:05:00Z');
const source={name:'Fixture approved feed',url:'https://example.com/catalog',license:'Fixture use permission'};
const essential={id:'one',name:'Monthly Fixture',tier:'Essential',kind:'game',access:'download',platforms:['PS4','PS5'],startsAt:'2026-12-01T00:00:00Z',endsAt:'2027-01-06T00:00:00Z'};
const extra={id:'two',name:'Extra Fixture',tier:'Extra',kind:'game',access:'download',platforms:['PS5'],coverUrl:'https://example.com/cover.png'};
const premium={id:'three',name:'Premium Fixture',tier:'Premium',kind:'game',access:'stream',platforms:['PS3']};
const fixture={version:1,market:'US',asOf:'2026-12-20T16:00:00Z',source,coverage:{Essential:'complete',Extra:'partial',Premium:'complete'},games:[essential,extra,premium]};
test('keeps tier membership, availability windows and stream-only labels separate',()=>{
 const v=parsePlayStationPlusCatalog(fixture,{now});
 assert.deepEqual(publicPlayStationPlusGames(v,'Essential',{now}).map(g=>g.id),['one']);
 assert.equal(publicPlayStationPlusGames(v,'Essential',{now:Date.parse(essential.endsAt)}).length,0);
 assert.equal(publicPlayStationPlusGames(v,'Premium',{now})[0].access,'stream');
 assert.equal(publicPlayStationPlusGames(v,'Premium',{now})[0].catalogOnly,true);
 assert.equal(publicPlayStationPlusGames(v,'Extra',{now})[0].coverUrl,undefined);
 assert.equal(v.coverage.Extra,'partial');
 assert.equal(playStationPlusSnapshotAge(v,now),'dated');
 assert.equal(playStationPlusSnapshotAge(v,now+8*86400000),'stale');
});
test('refuses unsupported markets, undated Essential offers, or missing provenance',()=>{
 assert.throws(()=>parsePlayStationPlusCatalog({...fixture,market:'GB'},{now}),/US PlayStation Plus/);
 assert.throws(()=>parsePlayStationPlusCatalog({...fixture,asOf:'2027-12-20T16:00:00Z'},{now}),/dated/);
 assert.throws(()=>parsePlayStationPlusCatalog({...fixture,source:{...source,license:''}},{now}),/supported/);
 assert.throws(()=>parsePlayStationPlusCatalog({...fixture,games:[{...essential,endsAt:null}]},{now}),/window/);
 assert.throws(()=>parsePlayStationPlusCatalog({...fixture,source:{...source,url:'https://127.0.0.1/catalog'}},{now}),/supported/);
});
test('filters trials, DLC and exact duplicates without collapsing distinct editions',()=>{
 const entries=[...fixture.games,extra,{...extra,id:'variant'},{...extra,id:'trial',kind:'trial'},{...extra,id:'dlc',kind:'dlc'}];
 const v=parsePlayStationPlusCatalog({...fixture,games:entries,source:{...source,artworkAllowed:true}},{now});
 assert.equal(v.games.length,4);assert.equal(v.excluded,3);
 assert.equal(v.games[1].coverUrl,'https://example.com/cover.png');
});
test('approved catalog remains scoped to local browser and signed-in owner',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const a=playStationPlusStorage(storage,'one'),b=playStationPlusStorage(storage,'two'),anon=playStationPlusStorage(storage,null);
 const v=parsePlayStationPlusCatalog(fixture,{now});assert.equal(a.save(v),true);assert.equal(anon.save(v),false);
 assert.equal(a.load().games.length,3);assert.equal(b.load(),null);
 assert.equal(a.remove(),true);assert.equal(a.load(),null);
});
