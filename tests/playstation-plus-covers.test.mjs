import test from 'node:test';
import assert from 'node:assert/strict';
import { addPlayStationPlusCovers, igdbCoverLookup } from '../scripts/add-playstation-plus-covers.mjs';
import { publicPlayStationPlusGames, playStationPlusStorage } from '../playstation-plus-catalog.mjs';

const now = Date.parse('2026-12-20T17:00:00Z');
const base = { id:'one', name:'Game: Original', tier:'Extra', platforms:['PS4','PS5'], kind:'game', access:'download' };
const fixture = {
 version:1, market:'US', asOf:'2026-12-20T16:00:00Z',
 source:{ name:'Fixture listing', url:'https://example.com/catalog', license:'Fixture use permission' },
 coverage:{ Essential:'not-included', Extra:'partial', Premium:'partial' },
 games:[base,{ ...base, id:'two', name:'Game: Remake', tier:'Premium' },{ ...base, id:'trial', kind:'trial' }],
};
const valid = { id:1, name:'Game Original', platforms:[167], cover:{ image_id:'co1f' } };
const art = 'https://images.igdb.com/igdb/image/upload/t_cover_big/co1f.jpg';

test('verified cover travels through the same private browser import and catalog browse path', async () => {
 const { catalog, added, missing } = await addPlayStationPlusCovers(fixture, { one:1 }, { lookup:async ids => {
  assert.deepEqual(ids, [1]); return [valid];
 }, now });
 assert.equal(added, 1);
 assert.deepEqual(missing.map(game => game.id), ['two']);
 assert.equal(catalog.asOf, fixture.asOf);
 assert.deepEqual(catalog.coverage, fixture.coverage);
 assert.equal(catalog.source.url, fixture.source.url);
 let stored;
 const cache = playStationPlusStorage({getItem:() => stored, setItem:(_key,v) => stored=v},'signed-in-owner');
 assert.equal(cache.save(catalog), true);
 const imported = cache.load();
 assert.deepEqual(imported.source.artwork, {name:'IGDB',url:'https://www.igdb.com/'});
 const [listing] = publicPlayStationPlusGames(imported,'Extra',{now});
 assert.equal(listing.coverUrl, art);
 assert.equal(listing.catalogOnly, true);
 assert.equal(publicPlayStationPlusGames(imported,'Premium',{now})[0].coverUrl, undefined);
});

test('never guesses mismatched platforms, similar titles, ambiguous records or unsafe asset identifiers', async () => {
 for (const replies of [
  [{...valid,platforms:[6]}],
  [{...valid,name:'Game Original Remastered'}],
  [{...valid,cover:{ image_id:'../../other' }}],
  [valid,{...valid,cover:{image_id:'coother'}}],
  [{...valid,id:3}],
 ]) {
  const {catalog,added} = await addPlayStationPlusCovers(fixture,{one:1},{lookup:async()=>replies,now});
  assert.equal(added,0);
  assert.equal(catalog.games[0].coverUrl,undefined);
  assert.equal(catalog.source.artworkAllowed,false);
 }
});

test('an explicit title alias can match verified provider metadata without changing catalog title', async () => {
 const { catalog } = await addPlayStationPlusCovers(fixture, { one:{id:1,name:'Game Original Cross-Gen'} }, {
  now, lookup:async () => [{...valid,name:'Game Original Cross-Gen'}],
 });
 assert.equal(catalog.games[0].name, base.name);
 assert.equal(catalog.games[0].coverUrl, art);
});

test('does not relabel artwork from another provider', async () => {
 const snapshot = {...fixture,source:{...fixture.source,artworkAllowed:true},games:[{...base,coverUrl:'https://example.com/cover.jpg'}]};
 await assert.rejects(addPlayStationPlusCovers(snapshot,{one:1},{lookup:async () => [valid],now}), /preserve cover attribution/);
});

test('only official OAuth and API endpoints receive credentials, and lookups are paced', async () => {
 const requests = [];
 const sleeps = [];
 const lookup = await igdbCoverLookup({clientId:'id',clientSecret:'secret',delay:async n=>sleeps.push(n),fetchImpl:async (url,opt)=>{
  requests.push([url,opt]);
  return Response.json(url.includes('twitch') ? {access_token:'token'} : [valid]);
 }});
 await lookup([1]); await lookup([2]);
 assert.equal(requests[0][0],'https://id.twitch.tv/oauth2/token');
 assert.equal(requests[0][1].body.get('client_secret'),'secret');
 assert.equal(requests[0][1].redirect,'error');
 assert.equal(requests[1][0],'https://api.igdb.com/v4/games');
 assert.equal(requests[1][1].headers.Authorization,'Bearer token');
 assert.doesNotMatch(requests[1][1].body,/secret/);
 assert.deepEqual(sleeps,[275]);
 await assert.rejects(lookup(['1); fields *']), /Invalid IGDB ID batch/);
});

test('no provider request happens without credentials and an HTTP failure hides response contents', async () => {
 await assert.rejects(igdbCoverLookup({fetchImpl:()=>assert.fail('must not call provider')}), /Set IGDB_CLIENT_ID/);
 await assert.rejects(igdbCoverLookup({clientId:'id',clientSecret:'secret',fetchImpl:async()=>new Response('private response',{status:401})}),
  /^Error: IGDB authentication failed \(HTTP 401\)\.$/);
});
