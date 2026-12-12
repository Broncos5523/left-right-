import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
const {Miniflare, Response: RuntimeResponse, convertV4MiniflareOptions} = await import(process.env.MINIFLARE_MODULE || 'miniflare');

test('real workerd runtime and SQLite object coordinate three receivers and survive reload', async () => {
  const syntheticEvent = '401999128';
  const raw = process.env.ROOM_FEED_SOURCE_FIXTURE ? JSON.parse(fs.readFileSync(process.env.ROOM_FEED_SOURCE_FIXTURE,'utf8')) : {header: {id: syntheticEvent, league: {slug: 'nba'}, competitions: [{
    status: {type: {state: 'in'}}, competitors: [{team: {id: '1'}}, {team: {id: '2'}}]
  }]}, plays: [{id: syntheticEvent + '101', text: 'Public synthetic fixture'}], boxscore: {players: []}};
  const event=String(raw.header.id);
  let sourceCalls = 0;const visited=[];
  const options = convertV4MiniflareOptions({cf: false, telemetry: {enabled: false}, workers: [{name: 'room-feed',
    modulesRoot: fileURLToPath(new URL('../', import.meta.url)),
    modules: [
      {type: 'ESModule', path: fileURLToPath(new URL('./worker.mjs', import.meta.url)), contents: fs.readFileSync(new URL('./worker.mjs', import.meta.url),'utf8')},
      {type: 'ESModule', path: fileURLToPath(new URL('../specialist-preview/nhl-bundle.mjs', import.meta.url)), contents: fs.readFileSync(new URL('../specialist-preview/nhl-bundle.mjs', import.meta.url),'utf8')}
    ],
    compatibilityDate: '2026-12-12',
    outboundService: async request => {
      visited.push(request.url);
      assert.equal(request.url, 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=' + event);
      sourceCalls++; return new RuntimeResponse(JSON.stringify(raw), {headers: {'Content-Type': 'application/json'}});
    },
    durableObjects: {GAME_FEEDS: {className: 'GameFeed', useSQLite: true}}}]});
  const mf = new Miniflare(options);
  const read = async path => {
    const response = await mf.dispatchFetch('https://room-feed.test' + path);
    assert.equal(response.status, 200, JSON.stringify({body:await response.clone().text(),visited,sourceCalls}));
    return response.json();
  };
  try {
    const clock=await read('/clock');assert.ok(Number.isFinite(clock.serverNow));
    const [feed, sync, fx] = await Promise.all([
      read('/feed/nba/' + event), read('/sync/nba/' + event), read('/fx/nba/' + event)
    ]);
    assert.equal(feed.latestSeq, sync.seq); assert.equal(fx.latestSeq, sync.seq);
    assert.equal(sourceCalls, 1);
    assert.equal(sync.releaseAt - sync.seq, 6500);
    assert.deepEqual(sync.summary, raw);
    const unchanged = await read('/feed/nba/' + event + '?since=' + sync.seq);
    assert.deepEqual(unchanged.snapshots, []);
    await mf.setOptions(options);
    const restored = await read('/sync/nba/' + event);
    assert.equal(restored.seq, sync.seq); assert.equal(restored.releaseAt, sync.releaseAt);
    assert.equal(restored.provider.fastEvents, false);
  } finally { await mf.dispose(); }
});
