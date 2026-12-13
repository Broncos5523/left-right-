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
  const hockeyEvent='401892893',hockeyId=2026020498,hockeyStart='2026-12-10T02:30:00Z';
  const hockeyTeams={awayTeam:{abbrev:'SJS'},homeTeam:{abbrev:'LAK'}};
  const hockey={id:hockeyId,startTimeUTC:hockeyStart,...hockeyTeams};
  let hockeyCalls=0,shadowCalls=0;
  const shadowEvent='401999129',shadowPlay={id:shadowEvent+'101',text:'Made three point shot',scoringPlay:true,scoreValue:3,homeScore:99,awayScore:100,period:{number:4}};
  const options = convertV4MiniflareOptions({cf: false, telemetry: {enabled: false}, workers: [{name: 'room-feed',
    modulesRoot: fileURLToPath(new URL('../', import.meta.url)),
    modules: [
      {type: 'ESModule', path: fileURLToPath(new URL('./worker.mjs', import.meta.url)), contents: fs.readFileSync(new URL('./worker.mjs', import.meta.url),'utf8')},
      {type: 'ESModule', path: fileURLToPath(new URL('../specialist-preview/nhl-bundle.mjs', import.meta.url)), contents: fs.readFileSync(new URL('../specialist-preview/nhl-bundle.mjs', import.meta.url),'utf8')},
      ...['core-room-shadow.mjs','core-shadow.mjs','core-confirm.mjs','core-possession.mjs','core-score-gate.mjs','nhl-goal-shadow.mjs','scoreboard-latency-shadow.mjs','mlb-score-shadow.mjs','nba-score-shadow.mjs'].map(name=>({type:'ESModule',path:fileURLToPath(new URL('../specialist-preview/'+name,import.meta.url)),contents:fs.readFileSync(new URL('../specialist-preview/'+name,import.meta.url),'utf8')}))
    ],
    compatibilityDate: '2026-12-12',
    outboundService: async request => {
      visited.push(request.url);
      const u=request.url;let fixture;
      if(u==='https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event='+hockeyEvent)fixture={plays:[],header:{id:hockeyEvent,competitions:[{date:hockeyStart,status:{type:{state:'in'}},competitors:[{homeAway:'away',team:{id:'18',abbreviation:'SJ'}},{homeAway:'home',team:{id:'8',abbreviation:'LA'}}]}]}};
      else if(u==='https://api-web.nhle.com/v1/schedule/2026-12-09')fixture={gameWeek:[{games:[hockey]}]};
      else if(u==='https://api-web.nhle.com/v1/gamecenter/'+hockeyId+'/play-by-play')fixture={...hockey,plays:[],gameState:'LIVE'};
      else if(u==='https://api-web.nhle.com/v1/gamecenter/'+hockeyId+'/boxscore')fixture={...hockey,playerByGameStats:{}};
      else if(u==='https://api-web.nhle.com/v1/gamecenter/'+hockeyId+'/right-rail')fixture={teamGameStats:[]};
      if(fixture){hockeyCalls++;return new RuntimeResponse(JSON.stringify(fixture),{headers:{'Content-Type':'application/json'}});}
      if(u==='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event='+shadowEvent)fixture={header:{id:shadowEvent,competitions:[{status:{type:{state:'in'}},competitors:[{team:{id:'1'}},{team:{id:'2'}}]}]},plays:[shadowPlay]};
      else if(u==='https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/'+shadowEvent+'/competitions/'+shadowEvent+'/plays?limit=1000')fixture={items:[shadowPlay]};
      else if(u==='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard')fixture={events:[{id:shadowEvent,competitions:[{id:shadowEvent,status:{type:{state:'in'},period:4},competitors:[{homeAway:'home',team:{id:'1'},score:'99'},{homeAway:'away',team:{id:'2'},score:'100'}]}]}]};
      if(fixture){shadowCalls++;return new RuntimeResponse(JSON.stringify(fixture),{headers:{'Content-Type':'application/json'}});}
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
    const official=await Promise.all(Array.from({length:3},()=>read('/nhl-official/'+hockeyEvent)));
    assert.ok(official.every(x=>x.nhlId===String(hockeyId)&&x.espnId===hockeyEvent));
    assert.equal(hockeyCalls,5,'Three concurrent hockey receivers coalesce five official upstream requests');
    const cached=await read('/nhl-official/'+hockeyEvent);
    assert.equal(cached.observedAt,official[0].observedAt);
    assert.equal(hockeyCalls,5);
    assert.equal(sourceCalls,1,'NHL official data does not alter NBA journal');
    const nhlShadows=await Promise.all(Array.from({length:3},()=>read('/nhl-goal-shadow/'+hockeyEvent)));
    assert.ok(nhlShadows.every(p=>p.nhlId===String(hockeyId)&&p.baseline&&p.matched.length===0&&p.fastEvents===false));
    assert.equal(hockeyCalls,8,'Goal shadow coalesces independent identity, schedule and play-by-play fetches');
    assert.equal(sourceCalls,1,'Goal shadow leaves production journal untouched');
    const shadows=await Promise.all(Array.from({length:3},()=>read('/core-shadow/nba/'+shadowEvent)));
    assert.equal(shadowCalls,3);
    assert.ok(shadows.every(p=>p.event===shadowEvent&&p.fastEvents===false&&p.baseline&&p.matched.length===0&&p.scoreboardCorroborated.length===0&&p.candidates[0].verifiedForDisplay===false));
    assert.ok(shadows.every(p=>p.observedAt===shadows[0].observedAt));
    assert.equal(sourceCalls,1,'Shadow does not change coordinated journal');
    const unchanged = await read('/feed/nba/' + event + '?since=' + sync.seq);
    assert.deepEqual(unchanged.snapshots, []);
    await mf.setOptions(options);
    const restored = await read('/sync/nba/' + event);
    assert.equal(restored.seq, sync.seq); assert.equal(restored.releaseAt, sync.releaseAt);
    assert.equal(restored.provider.fastEvents, false);
  } finally { await mf.dispose(); }
});
