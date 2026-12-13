import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker, {GameFeed, SPORTS, __test} from './worker.mjs';

const event = '401999128', epoch = 1800000000000;
const body = (state = 'in') => ({header: {id: event, competitions: [{
  status: {type: {state}, period: 1, displayClock: '10:00'},
  competitors: [{team: {id: '1'}, score: '2'}, {team: {id: '2'}, score: '0'}]
}]}, plays: [], boxscore: {players: [{sentinel: 'preserve approved analytics'}]},
  winprobability: [{homeWinPercentage: 0.55}], proprietaryUnknownField: {keep: true}});
const json = value => Response.json(value);
const request = (path, options) => new Request('https://room-feed.test' + path, options);

function harness(t, initial = body()) {
  let now = epoch, current = initial, calls = 0;
  const disk = new Map();
  t.mock.method(Date, 'now', () => now);
  let upstream = async () => json(current);
  t.mock.method(globalThis, 'fetch', (...args) => {calls++; return upstream(...args);});
  const context = () => ({
    storage: {get: async key => structuredClone(disk.get(key)),
      put: async (key, value) => {disk.set(key, structuredClone(value));}},
    blockConcurrencyWhile: callback => callback()
  });
  let feed = new GameFeed(context());
  const read = (kind = 'feed', since = 0, league = 'nba') =>
    feed.fetch(request('/' + kind + '/' + league + '/' + event + '?since=' + since));
  return {disk, context, read,
    tick: ms => {now += ms;}, set: value => {current = value;},
    source: callback => {upstream = callback;}, count: () => calls,
    restart: () => {feed = new GameFeed(context());}};
}

test('three concurrent screens share one fetch, sequence and release time', async t => {
  const h = harness(t);
  const packets = await Promise.all([h.read('feed'), h.read('sync'), h.read('fx')]);
  const [a, b, c] = await Promise.all(packets.map(r => r.json()));
  assert.equal(h.count(), 1);
  assert.equal(a.latestSeq, b.seq); assert.equal(c.latestSeq, b.seq);
  assert.equal(a.snapshots[0].releaseAt, b.releaseAt);
  assert.equal(b.releaseAt - b.seq, 6500);
  assert.deepEqual(a.snapshots[0].summary, body());
});

test('unchanged revalidation sends no repeated body or new display time', async t => {
  const h = harness(t), first = await (await h.read()).json();
  h.tick(4000);
  const second = await (await h.read('feed', first.latestSeq)).json();
  assert.equal(h.count(), 2); assert.deepEqual(second.snapshots, []);
  assert.equal(second.latestSeq, first.latestSeq);
  assert.equal(second.snapshotValidatedAt, epoch + 4000);
  assert.equal(h.disk.get('journal').history.length, 1);
});

test('object key order does not manufacture a changed snapshot', async t => {
  const h = harness(t), first = await (await h.read()).json();
  h.set(Object.fromEntries(Object.entries(body()).reverse())); h.tick(4000);
  const second = await (await h.read()).json();
  assert.equal(second.latestSeq, first.latestSeq);
});

test('an actual play change publishes once and survives object restart', async t => {
  const h = harness(t); const first = await (await h.read()).json();
  const changed = body(); changed.plays.push({id: event + '100', text: 'Verified source play'});
  h.set(changed); h.tick(4000);
  const next = await (await h.read('feed', first.latestSeq)).json();
  assert.equal(next.snapshots.length, 1); assert.ok(next.latestSeq > first.latestSeq);
  h.restart();
  const restored = await (await h.read()).json();
  assert.equal(restored.latestSeq, next.latestSeq);
  assert.equal(restored.snapshots[0].releaseAt, next.snapshots[0].releaseAt);
  assert.deepEqual(restored.snapshots[0].summary.plays, changed.plays);
});

test('all seven league routes preserve the source summary without inventing stats', async t => {
  for (const league of Object.keys(SPORTS)) {
    const h = harness(t);
    const response = await h.read('sync', 0, league);
    assert.equal(response.status, 200, league);
    const packet = await response.json();
    assert.equal(packet.league, league); assert.deepEqual(packet.summary, body());
    t.mock.restoreAll();
  }
});

test('wrong game, missing team, duplicate team and invalid status fail closed', async t => {
  for (const change of [
    x => {x.header.id = '401999999';},
    x => {x.header.competitions[0].competitors.pop();},
    x => {x.header.competitions[0].competitors[1].team.id = '1';},
    x => {x.header.competitions[0].status.type.state = 'unknown';}
  ]) {
    const raw = body(); change(raw); const h = harness(t, raw);
    assert.equal((await h.read()).status, 503);
    assert.equal(h.disk.size, 0);
    t.mock.restoreAll();
  }
});

test('a failed primary uses only the hardcoded ESPN CDN fallback', async t => {
  const h = harness(t), visited = [];
  h.source(async url => {
    visited.push(url);
    if (url.startsWith('https://site.api.espn.com/')) return new Response('unavailable', {status: 503});
    return json({gamepackageJSON: body(), $ref: 'https://untrusted.invalid/never-follow'});
  });
  const packet = await (await h.read()).json();
  assert.equal(packet.provider.mode, 'fallback'); assert.equal(visited.length, 2);
  assert.ok(visited[1].startsWith('https://cdn.espn.com/core/nba/playbyplay?'));
});

test('a source failure withholds an old journal and successful recovery keeps its sequence', async t => {
  const h = harness(t), first = await (await h.read()).json();
  h.source(async () => {throw Error('offline');}); h.tick(4000);
  assert.equal((await h.read()).status, 503);
  const calls = h.count(); await h.read(); assert.equal(h.count(), calls);
  h.source(async () => json(body())); h.tick(4000);
  const recovered = await (await h.read()).json();
  assert.equal(recovered.latestSeq, first.latestSeq);
  assert.equal(recovered.baseline, true); assert.equal(recovered.snapshotValidatedAt, epoch + 8000);
});

test('restoring persisted data while offline never labels it current', async t => {
  const h = harness(t); await h.read(); h.restart();
  h.source(async () => {throw Error('offline');});
  assert.equal((await h.read()).status, 503);
});

test('final and upcoming games revalidate every minute instead of every four seconds', async t => {
  for (const state of ['pre', 'post']) {
    const h = harness(t, body(state)); await h.read();
    h.tick(4000); await h.read(); assert.equal(h.count(), 1, state);
    h.tick(56000); await h.read(); assert.equal(h.count(), 2, state);
    t.mock.restoreAll();
  }
});

test('bounded history marks a missed or future cursor as a recovery baseline', async t => {
  const h = harness(t), first = await (await h.read()).json();
  for (let i = 1; i <= 9; i++) {
    const next = body(); next.plays = [{id: event + String(i)}];
    h.set(next); h.tick(4000); await h.read();
  }
  assert.equal(h.disk.get('journal').history.length, 6);
  for (const cursor of [first.latestSeq, epoch + 999999]) {
    const packet = await (await h.read('feed', cursor)).json();
    assert.equal(packet.reset, true); assert.equal(packet.baseline, true);
    assert.equal(packet.snapshots.length, 1);
  }
});

test('source limits, malformed JSON and unexpected redirects cannot enter the journal', async t => {
  for (const response of [
    () => new Response('broken', {headers: {'Content-Type': 'application/json'}}),
    () => new Response('{}', {headers: {'Content-Type': 'application/json', 'Content-Length': '9999999'}}),
    () => new Response('x'.repeat(1500001), {headers: {'Content-Type': 'application/json'}}),
    () => new Response('redirect', {status: 302, headers: {location: 'https://untrusted.invalid/'}})
  ]) {
    const h = harness(t); h.source(async () => response());
    assert.equal((await h.read()).status, 503); assert.equal(h.disk.size, 0);
    t.mock.restoreAll();
  }
});

test('failed persistence cannot publish an uncommitted sequence', async t => {
  const h = harness(t), ctx = h.context();
  ctx.storage.put = async () => {throw Error('storage quota');};
  const feed = new GameFeed(ctx);
  const response = await feed.fetch(request('/feed/nba/' + event));
  assert.equal(response.status, 503); assert.equal(h.disk.size, 0);
});

test('public router rejects writes, arbitrary upstreams, credentials and unrelated origins', async () => {
  let routed = 0;
  const env = {GAME_FEEDS: {idFromName: x => x, get: id => ({fetch: async () => {
    routed++; return json({id});
  }})}};
  assert.equal((await worker.fetch(request('/feed/nba/' + event, {method: 'POST'}), env)).status, 405);
  assert.equal((await worker.fetch(request('/proxy?url=https://untrusted.invalid'), env)).status, 404);
  assert.equal((await worker.fetch(request('/feed/nba/' + event, {headers: {Origin: 'https://untrusted.invalid'}}), env)).status, 403);
  assert.equal((await worker.fetch(request('/feed/nba/' + event + '?since=NaN'), env)).status, 404);
  assert.equal(routed, 0);
  const response = await worker.fetch(request('/feed/nba/' + event), env);
  assert.equal(response.status, 200); assert.equal((await response.json()).id, 'nba:' + event);
  const health = await (await worker.fetch(request('/health'), env)).json();
  assert.equal(health.configured, true); assert.equal(health.fastEvents, false);
});

test('fingerprints are canonical and journal memory is bounded by bytes as well as count', async () => {
  assert.equal(await __test.fingerprint({a: 1, b: [2]}), await __test.fingerprint({b: [2], a: 1}));
  const records = Array.from({length: 6}, (_, seq) => ({seq, summary: {text: 'x'.repeat(1499000)}}));
  const bounded = __test.journalBound(records);
  assert.equal(bounded.at(-1).seq, 5); assert.ok(bounded.length < 6);
  assert.ok(Buffer.byteLength(JSON.stringify(bounded)) <= 6000000);
});

test('official NHL route uses a separate object namespace without changing seven-sport routes',async()=>{
 const calls=[];
 const env={GAME_FEEDS:{idFromName:x=>x,get:id=>({fetch:async()=>{calls.push(id);return json({id})}})}};
 const route='/nhl-official/401892893';
 assert.equal((await worker.fetch(request(route),env)).status,200);
 assert.equal((await worker.fetch(request('/feed/nhl/401892893'),env)).status,200);
 assert.deepEqual(calls,['official-nhl:401892893','nhl:401892893']);
 assert.equal((await worker.fetch(request(route,{method:'POST'}),env)).status,405);
 assert.equal((await worker.fetch(request('/nhl-official/invalid'),env)).status,404);
 assert.equal((await worker.fetch(request(route),{})).status,503);
});
test('official NHL object coalesces callers and keeps sports journal untouched',async t=>{
 const game='401892893',official=2026020498,start='2026-12-10T02:30:00Z';
 const teams={awayTeam:{abbrev:'SJS'},homeTeam:{abbrev:'LAK'}};
 const raw={plays:[],header:{id:game,competitions:[{date:start,status:{type:{state:'in'}},competitors:[{homeAway:'away',team:{id:'18',abbreviation:'SJ'}},{homeAway:'home',team:{id:'8',abbreviation:'LA'}}]}]}};
 const nhl={id:official,startTimeUTC:start,...teams};
 const h=harness(t);let requests=0,offline=false;
 h.source(async url=>{
  requests++;if(offline)throw Error('offline');
  if(url.includes('summary?event='))return json(raw);
  if(url.endsWith('schedule/2026-12-09'))return json({gameWeek:[{games:[nhl]}]});
  if(url.endsWith('/play-by-play'))return json({...nhl,plays:[],gameState:'LIVE'});
  if(url.endsWith('/boxscore'))return json({...nhl,playerByGameStats:{}});
  if(url.endsWith('/right-rail'))return json({teamGameStats:[]});
  throw Error('unexpected URL');
 });
 const obj=new GameFeed(h.context()),read=()=>obj.fetch(request('/nhl-official/'+game));
 const results=await Promise.all([read(),read(),read()]);
 assert.equal(requests,5);assert.ok(results.every(r=>r.status===200));
 assert.equal((await results[0].json()).nhlId,String(official));assert.equal(h.disk.size,0);
 await read();assert.equal(requests,5);
 h.tick(15000);offline=true;assert.equal((await read()).status,503);
 const count=requests;assert.equal((await read()).status,503);assert.equal(requests,count);
 h.tick(30000);offline=false;assert.equal((await read()).status,200);assert.equal(h.disk.size,0);
});

test('official NHL identity fallback uses validated CDN and preserves official stats only',async t=>{
 const game='401892893',official=2026020498,start='2026-12-10T02:30:00Z';
 const raw={plays:[],header:{id:game,competitions:[{date:start,status:{type:{state:'in'}},competitors:[{homeAway:'away',team:{id:'18',abbreviation:'SJ'}},{homeAway:'home',team:{id:'8',abbreviation:'LA'}}]}]}};
 const nhl={id:official,startTimeUTC:start,awayTeam:{abbrev:'SJS'},homeTeam:{abbrev:'LAK'}};
 const h=harness(t);let calls=[],denied=false;
 h.source(async url=>{
  calls.push(url);
  if(url.includes('summary?event='))return new Response('',{status:403});
  if(url.includes('cdn.espn.com/core/nhl/'))return json({gamepackageJSON:raw});
  if(url.includes('/schedule/'))return json({gameWeek:[{games:[nhl]}]});
  if(url.endsWith('/play-by-play'))return denied?new Response('',{status:403}):json({...nhl,plays:[{eventId:1}],gameState:'LIVE'});
  if(url.endsWith('/boxscore'))return json({...nhl,playerByGameStats:{}});
  if(url.endsWith('/right-rail'))return json({teamGameStats:[]});
  throw Error('unexpected URL');
 });
 const obj=new GameFeed(h.context()),read=()=>obj.fetch(request('/nhl-official/'+game));
 const first=await read();assert.equal(first.status,200);const p=await first.json();
 assert.equal(p.nhlId,String(official));assert.equal(p.source,'nhl-official');assert.equal(p.play.plays[0].eventId,1);assert.equal(calls.length,6);assert.equal(h.disk.size,0);
 h.tick(15000);denied=true;const failure=await read();assert.equal(failure.status,503);assert.equal((await failure.json()).reason,'official_http_403');
 const count=calls.length;h.tick(30000);assert.equal((await read()).status,503);assert.equal(calls.length,count);
});
 
test('Core shadow routes are isolated, read-only and restricted to NBA/NFL',async()=>{
 const calls=[],env={GAME_FEEDS:{idFromName:x=>x,get:id=>({fetch:async()=>{calls.push(id);return json({id})}})}};
 for(const path of ['/core-shadow/nba/'+event,'/core-shadow/nfl/'+event,'/feed/nba/'+event])assert.equal((await worker.fetch(request(path),env)).status,200);
 assert.deepEqual(calls,['core-shadow:nba:'+event,'core-shadow:nfl:'+event,'nba:'+event]);
 for(const path of ['/core-shadow/nhl/'+event,'/core-shadow/nba/bad','/core-shadow/nba/'+event+'/extra'])assert.equal((await worker.fetch(request(path),env)).status,404);
 assert.equal((await worker.fetch(request('/core-shadow/nba/'+event,{method:'POST'}),env)).status,405);
 assert.equal((await worker.fetch(request('/core-shadow/nba/'+event,{headers:{Origin:'https://untrusted.invalid'}}),env)).status,403);
 assert.equal((await worker.fetch(request('/core-shadow/nba/'+event),{})).status,503);
});

test('NHL independent goal shadow measures first observed live goals, ignores history and resets on corrections',async()=>{
 const {NhlGoalShadow}=await import('../specialist-preview/nhl-goal-shadow.mjs');
 const event='401892893',id=2026020498,start='2026-12-10T02:30:00Z';
 const teamA={id:28,abbrev:'SJS'},teamH={id:26,abbrev:'LAK'};
 let now=1800000000000,eGoals=[],nGoals=[],calls=0,denied=false;
 const eGoal=(id,time)=>({id,type:{text:'Goal'},scoringPlay:true,team:{id:'18'},period:{number:2},clock:{displayValue:time}});
 const nGoal=(id,time)=>({eventId:id,typeDescKey:'goal',details:{eventOwnerTeamId:28},periodDescriptor:{number:2,periodType:'REG'},timeRemaining:time});
 const nhlBase={id,startTimeUTC:start,awayTeam:teamA,homeTeam:teamH};
 const read=async url=>{
  calls++;
  if(denied&&url.endsWith('/play-by-play'))throw Error('Upstream HTTP 403');
  if(url.includes('summary?event='))return {header:{id:event,competitions:[{date:start,status:{type:{state:'in'}},competitors:[{homeAway:'away',team:{id:'18',abbreviation:'SJ'}},{homeAway:'home',team:{id:'8',abbreviation:'LA'}}]}]},plays:eGoals};
  if(url.includes('/schedule/'))return {gameWeek:[{games:[nhlBase]}]};
  if(url.endsWith('/play-by-play'))return {...nhlBase,gameState:'LIVE',plays:nGoals};
  throw Error('Unexpected URL');
 };
 const shadow=new NhlGoalShadow({read,clock:()=>now});
 eGoals=[eGoal('old','15:00')];nGoals=[nGoal(1,'15:00')];
 const first=await Promise.all([shadow.get(event),shadow.get(event),shadow.get(event)]);
 assert.equal(calls,3);assert.ok(first.every(p=>p.baseline&&p.matched.length===0&&p.fastEvents===false));
 await shadow.get(event);assert.equal(calls,3);
 now+=4000;nGoals.push(nGoal(2,'12:30'));let p=await shadow.get(event);
 assert.equal(p.matched.length,0);assert.equal(p.unmatched[0].officialId,'2');assert.equal(p.unmatched[0].verifiedForDisplay,false);
 now+=8000;eGoals.push(eGoal('new','12:30'));p=await shadow.get(event);
 assert.equal(p.matched.length,1);assert.equal(p.matched[0].officialLeadMs,8000);assert.equal(p.matched[0].verifiedForDisplay,false);
 now+=4000;nGoals.pop();p=await shadow.get(event);assert.equal(p.baseline,true);assert.equal(p.matched.length,0);
 now+=4000;denied=true;await assert.rejects(()=>shadow.get(event),/403/);
 const count=calls;now+=30000;await assert.rejects(()=>shadow.get(event),/cooling down/);assert.equal(calls,count);
 now+=270000;denied=false;p=await shadow.get(event);assert.equal(p.baseline,true);assert.equal(p.matched.length,0);
 await assert.rejects(()=>shadow.get('401892999'),/Invalid shadow game/);
});
test('NHL goal shadow uses an isolated namespace with no changes to the normal journal',async()=>{
 const calls=[],env={GAME_FEEDS:{idFromName:x=>x,get:id=>({fetch:async()=>{calls.push(id);return json({id})}})}};
 assert.equal((await worker.fetch(request('/nhl-goal-shadow/'+event),env)).status,200);
 assert.equal((await worker.fetch(request('/feed/nhl/'+event),env)).status,200);
 assert.deepEqual(calls,['nhl-goal-shadow:'+event,'nhl:'+event]);
 assert.equal((await worker.fetch(request('/nhl-goal-shadow/'+event,{method:'POST'}),env)).status,405);
 assert.equal((await worker.fetch(request('/nhl-goal-shadow/invalid'),env)).status,404);
});

test('seven-league scoreboard shadow measures matching live scores only and ignores history',async()=>{
 const {ScoreboardLatencyShadow}=await import('../specialist-preview/scoreboard-latency-shadow.mjs');
 for(const league of Object.keys(SPORTS)){
  let now=1800000000000,summaryScore=0,boardScore=0,calls=0,denied=false;
  const competition=score=>({id:event,date:'2026-12-12T23:00:00Z',status:{type:{state:'in'}},competitors:[{team:{id:'1'},score:String(score)},{team:{id:'2'},score:'0'}]});
  const read=async url=>{calls++;if(denied)throw Error('Upstream HTTP 403');if(url.includes('/summary?'))return {header:{id:event,competitions:[competition(summaryScore)]}};if(url.includes('/scoreboard?'))return {events:[{id:event,competitions:[competition(boardScore)]}]};throw Error('Unexpected URL')};
  const shadow=new ScoreboardLatencyShadow({read,clock:()=>now});
  const first=await Promise.all([shadow.get(league,event),shadow.get(league,event),shadow.get(league,event)]);
  assert.equal(calls,2);assert.ok(first.every(p=>p.baseline&&p.matched.length===0));
  now+=4000;boardScore=2;let p=await shadow.get(league,event);assert.equal(p.unmatched.length,1);assert.equal(p.matched.length,0);
  now+=8000;summaryScore=2;p=await shadow.get(league,event);assert.equal(p.matched.length,1);assert.equal(p.matched[0].scoreboardLeadMs,8000);assert.equal(p.matched[0].verifiedForDisplay,false);
  now+=4000;boardScore=0;p=await shadow.get(league,event);assert.equal(p.baseline,true);assert.equal(p.matched.length,0);
  now+=4000;denied=true;await assert.rejects(()=>shadow.get(league,event),/403/);const count=calls;
  now+=30000;await assert.rejects(()=>shadow.get(league,event),/cooling down/);assert.equal(calls,count);
  now+=270000;denied=false;p=await shadow.get(league,event);assert.equal(p.baseline,true);
  await assert.rejects(()=>shadow.get(league,'401999999'),/identity mismatch/);
 }
});
test('score timing probe is isolated for each league and rejects writes',async()=>{
 const calls=[],env={GAME_FEEDS:{idFromName:x=>x,get:id=>({fetch:async()=>{calls.push(id);return json({id})}})}};
 for(const league of Object.keys(SPORTS))assert.equal((await worker.fetch(request('/score-shadow/'+league+'/'+event),env)).status,200);
 assert.deepEqual(calls,Object.keys(SPORTS).map(league=>'score-shadow:'+league+':'+event));
 assert.equal((await worker.fetch(request('/score-shadow/nba/'+event,{method:'POST'}),env)).status,405);
 assert.equal((await worker.fetch(request('/score-shadow/invalid/'+event),env)).status,404);
});

test('MLB official score shadow matches schedule and team identities, detects early scores, and rejects ambiguity',async()=>{
 const {MlbScoreShadow}=await import('../specialist-preview/mlb-score-shadow.mjs');
 const start='2026-06-10T23:10:00Z',gamePk=824321;
 let now=1800000000000,espnScore=0,mlbScore=0,calls=0,bad=false,ambiguous=false;
 const away={id:2,abbreviation:'BOS'},home={id:10,abbreviation:'NYY'},officialAway={id:111,abbreviation:'BOS'},officialHome={id:147,abbreviation:'NYY'};
 const officialGame={gamePk,gameDate:start,teams:{away:{team:officialAway},home:{team:officialHome}}};
 const read=async url=>{
  calls++;
  if(url.includes('/summary?'))return {header:{id:event,competitions:[{id:event,date:start,status:{type:{state:'in'}},competitors:[{homeAway:'away',team:away,score:String(espnScore)},{homeAway:'home',team:home,score:'0'}]}]}};
  if(url.includes('/schedule?'))return {dates:[{games:ambiguous?[officialGame,{...officialGame,gamePk:824322}]:[officialGame]}]};
  if(url.includes('/feed/live?'))return {gamePk,gameData:{datetime:{dateTime:start},status:{abstractGameState:'Live'},teams:{away:officialAway,home:bad?{...officialHome,id:999}:officialHome}},liveData:{linescore:{teams:{away:{runs:mlbScore},home:{runs:0}}}}};
  throw Error('Unexpected URL');
 };
 const shadow=new MlbScoreShadow({read,clock:()=>now});
 const initial=await Promise.all([shadow.get(event),shadow.get(event)]);
 assert.equal(calls,3);assert.ok(initial.every(p=>p.baseline&&p.matched.length===0&&p.mlbGamePk===String(gamePk)));
 now+=4000;mlbScore=1;let p=await shadow.get(event);
 assert.equal(p.matched.length,0);assert.equal(p.unmatched.length,1);assert.equal(p.unmatched[0].verifiedForDisplay,false);
 now+=8000;espnScore=1;p=await shadow.get(event);
 assert.equal(p.matched[0].officialLeadMs,8000);assert.equal(p.matched[0].verifiedForDisplay,false);
 now+=4000;bad=true;await assert.rejects(()=>shadow.get(event),/team or score invalid/);
 bad=false;ambiguous=true;
 await assert.rejects(()=>new MlbScoreShadow({read,clock:()=>now}).get(event),/ambiguous/);
});
test('MLB score shadow has isolated object identity and rejects writes',async()=>{
 const calls=[],env={GAME_FEEDS:{idFromName:x=>x,get:id=>({fetch:async()=>{calls.push(id);return json({id})}})}};
 assert.equal((await worker.fetch(request('/mlb-score-shadow/'+event),env)).status,200);
 assert.equal((await worker.fetch(request('/feed/mlb/'+event),env)).status,200);
 assert.deepEqual(calls,['mlb-score-shadow:'+event,'mlb:'+event]);
 assert.equal((await worker.fetch(request('/mlb-score-shadow/'+event,{method:'POST'}),env)).status,405);
});

test('NBA official CDN comparison verifies game and teams, measures score leads, and excludes ambiguous matches',async()=>{
 const {NbaScoreShadow}=await import('../specialist-preview/nba-score-shadow.mjs');
 const start='2026-12-12T23:00:00Z',gameId='0022600345';
 let now=1800000000000,espnScore=0,nbaScore=0,calls=0,bad=false,ambiguous=false;
 const away={id:2,abbreviation:'BOS'},home={id:18,abbreviation:'NY'},officialAway={teamId:1610612738,teamTricode:'BOS'},officialHome={teamId:1610612752,teamTricode:'NYK'};
 const game={gameId,gameTimeUTC:start,awayTeam:officialAway,homeTeam:officialHome};
 const read=async url=>{
  calls++;
  if(url.includes('/summary?'))return {header:{id:event,competitions:[{id:event,date:start,status:{type:{state:'in'}},competitors:[{homeAway:'away',team:away,score:String(espnScore)},{homeAway:'home',team:home,score:'0'}]}]}};
  if(url.includes('todaysScoreboard'))return {scoreboard:{games:ambiguous?[game,{...game,gameId:'0022600346'}]:[game]}};
  if(url.includes('/boxscore/'))return {game:{gameId,gameStatus:2,awayTeam:{...officialAway,score:nbaScore},homeTeam:{...officialHome,teamId:bad?999:officialHome.teamId,score:0}}};
  throw Error('Unexpected URL');
 };
 const shadow=new NbaScoreShadow({read,clock:()=>now});
 const initial=await Promise.all([shadow.get(event),shadow.get(event)]);
 assert.equal(calls,3);assert.ok(initial.every(p=>p.baseline&&p.matched.length===0&&p.nbaGameId===gameId));
 now+=4000;nbaScore=3;let p=await shadow.get(event);
 assert.equal(p.matched.length,0);assert.equal(p.unmatched.length,1);
 now+=8000;espnScore=3;p=await shadow.get(event);
 assert.equal(p.matched[0].officialLeadMs,8000);assert.equal(p.matched[0].verifiedForDisplay,false);
 now+=4000;bad=true;await assert.rejects(()=>shadow.get(event),/team or score invalid/);
 bad=false;ambiguous=true;await assert.rejects(()=>new NbaScoreShadow({read,clock:()=>now}).get(event),/ambiguous/);
});
test('NBA CDN probe has separate object namespace and rejects writes',async()=>{
 const calls=[],env={GAME_FEEDS:{idFromName:x=>x,get:id=>({fetch:async()=>{calls.push(id);return json({id})}})}};
 assert.equal((await worker.fetch(request('/nba-score-shadow/'+event),env)).status,200);
 assert.equal((await worker.fetch(request('/feed/nba/'+event),env)).status,200);
 assert.deepEqual(calls,['nba-score-shadow:'+event,'nba:'+event]);
 assert.equal((await worker.fetch(request('/nba-score-shadow/'+event,{method:'POST'}),env)).status,405);
});

test('score shadow uses a single Eastern sports date and keeps failure reason during cooldown',async()=>{
 const {ScoreboardLatencyShadow}=await import('../specialist-preview/scoreboard-latency-shadow.mjs');
 let now=1800000000000,urls=[];
 const competition={id:event,date:'2026-12-13T02:00:00Z',status:{type:{state:'in'}},competitors:[{team:{id:'1'},score:'0'},{team:{id:'2'},score:'0'}]};
 const shadow=new ScoreboardLatencyShadow({clock:()=>now,read:async url=>{urls.push(url);if(url.includes('/summary?'))return {header:{id:event,competitions:[competition]}};throw Error('Upstream HTTP 403')}});
 await assert.rejects(()=>shadow.get('nba',event),e=>e.shadowCode==='alternative_http_403');
 assert.match(urls[1],/dates=20261212&limit=1000$/);
 now+=4000;await assert.rejects(()=>shadow.get('nba',event),e=>e.shadowCode==='alternative_http_403');assert.equal(urls.length,2);
});

test('NBA early score candidate is read-only, expires, clears on confirmation, and rejects conflicting scores',async()=>{
 const {ScoreboardLatencyShadow}=await import('../specialist-preview/scoreboard-latency-shadow.mjs');
 let now=1800000000000,a=[10,10],b=[10,10];
 const competition=s=>({id:event,date:'2026-12-13T02:00:00Z',status:{type:{state:'in'}},competitors:s.map((n,i)=>({team:{id:String(i+1)},score:String(n)}))});
 const shadow=new ScoreboardLatencyShadow({clock:()=>now,read:async url=>url.includes('/summary?')?{header:{id:event,competitions:[competition(a)]}}:{events:[{id:event,competitions:[competition(b)]}]}});
 assert.equal((await shadow.get('nba',event)).earlyScoreCandidate,null);
 now+=4000;b=[12,10];let p=await shadow.get('nba',event);
 assert.deepEqual(p.earlyScoreCandidate.scoreboardScores,[12,10]);assert.deepEqual(p.earlyScoreCandidate.summaryScores,[10,10]);assert.equal(p.earlyScoreCandidate.verifiedForDisplay,false);assert.equal(p.fastEvents,false);
 now+=8000;a=[12,10];p=await shadow.get('nba',event);assert.equal(p.earlyScoreCandidate,null);assert.equal(p.matched[0].scoreboardLeadMs,8000);
 now+=4000;b=[14,10];a=[12,12];p=await shadow.get('nba',event);assert.equal(p.earlyScoreCandidate,null);
 now+=4000;b=[14,12];p=await shadow.get('nba',event);assert.ok(p.earlyScoreCandidate);
 now+=16000;p=await shadow.get('nba',event);assert.equal(p.earlyScoreCandidate,null);
 now+=4000;b=[13,12];p=await shadow.get('nba',event);assert.equal(p.baseline,true);assert.equal(p.earlyScoreCandidate,null);
});

test('NBA preparation only confirms exact new scoring play; no score-based player guessing or multi-team preparation',async()=>{
 const {ScoreboardLatencyShadow}=await import('../specialist-preview/scoreboard-latency-shadow.mjs');
 let now=1800000000000,a=[10,10],b=[10,10],plays=[{id:event+'100',scoringPlay:true,team:{id:'1'},scoreValue:2,homeScore:10,awayScore:10}];
 const competition=s=>({id:event,date:'2026-12-13T02:00:00Z',status:{type:{state:'in'}},competitors:s.map((n,i)=>({homeAway:i?'away':'home',team:{id:String(i+1)},score:String(n)}))});
 const boxscore={players:[{team:{id:'1'},statistics:[{athletes:[{athlete:{id:'123',displayName:'Test Player'}}]}]}]};
 const shadow=new ScoreboardLatencyShadow({clock:()=>now,read:async url=>url.includes('/summary?')?{header:{id:event,competitions:[competition(a)]},plays,boxscore}:{events:[{id:event,competitions:[competition(b)]}]}});
 assert.equal((await shadow.get('nba',event)).preparedScore,null);
 now+=4000;b=[13,10];let p=await shadow.get('nba',event);
 assert.equal(p.preparedScore.team,'1');assert.equal(p.preparedScore.points,3);assert.equal(p.preparedScore.verifiedForDisplay,false);assert.equal(p.confirmedPreparations.length,0);
 now+=8000;a=[13,10];plays.push({id:event+'101',scoringPlay:true,team:{id:'1'},scoreValue:3,homeScore:13,awayScore:10,participants:[{athlete:{id:'123'}}]});
 p=await shadow.get('nba',event);assert.equal(p.preparedScore,null);assert.equal(p.confirmedPreparations.length,1);assert.equal(p.confirmedPreparations[0].playId,event+'101');assert.equal(p.confirmedPreparations[0].playerId,'123');assert.equal(p.confirmedPreparations[0].verifiedForDisplay,false);assert.equal(p.fastEvents,false);
 now+=4000;b=[15,12];p=await shadow.get('nba',event);assert.equal(p.preparedScore,null);
 now+=4000;a=[15,12];await shadow.get('nba',event);
 now+=4000;b=[17,12];p=await shadow.get('nba',event);assert.equal(p.preparedScore.points,2);
 now+=4000;a=[17,12];plays.push({id:event+'102',scoringPlay:true,team:{id:'1'},scoreValue:3,homeScore:17,awayScore:12});
 p=await shadow.get('nba',event);assert.equal(p.preparedScore,null);assert.equal(p.confirmedPreparations.length,1);
});

test('NBA preparation waits for delayed play after score header convergence and rejects multiple new scoring plays',async()=>{
 const {ScoreboardLatencyShadow}=await import('../specialist-preview/scoreboard-latency-shadow.mjs');
 let now=1800000000000,a=[10,10],b=[10,10],plays=[{id:event+'100',scoringPlay:true,team:{id:'1'},scoreValue:2,homeScore:10,awayScore:10}];
 const comp=s=>({id:event,date:'2026-12-13T02:00:00Z',status:{type:{state:'in'}},competitors:s.map((n,i)=>({homeAway:i?'away':'home',team:{id:String(i+1)},score:String(n)}))});
 const shadow=new ScoreboardLatencyShadow({clock:()=>now,read:async url=>url.includes('/summary?')?{header:{id:event,competitions:[comp(a)]},plays}:{events:[{id:event,competitions:[comp(b)]}]}});
 await shadow.get('nba',event);
 now+=4000;b=[12,10];let p=await shadow.get('nba',event);assert.ok(p.preparedScore);
 now+=4000;a=[12,10];p=await shadow.get('nba',event);assert.equal(p.preparedScore,null);assert.equal(p.confirmedPreparations.length,0);
 now+=4000;plays.push({id:event+'101',scoringPlay:true,team:{id:'1'},scoreValue:2,homeScore:12,awayScore:10});p=await shadow.get('nba',event);assert.equal(p.confirmedPreparations.length,1);assert.equal(p.confirmedPreparations[0].confirmedAt-p.confirmedPreparations[0].preparedAt,8000);
 now+=4000;b=[15,10];p=await shadow.get('nba',event);assert.ok(p.preparedScore);
 now+=4000;a=[15,10];plays.push({id:event+'102',scoringPlay:true,team:{id:'1'},scoreValue:1,homeScore:13,awayScore:10},{id:event+'103',scoringPlay:true,team:{id:'1'},scoreValue:2,homeScore:15,awayScore:10});p=await shadow.get('nba',event);assert.equal(p.confirmedPreparations.length,1);assert.equal(p.preparedScore,null);
});

test('NBA header lag is not falsely counted as a lead over an already available scoring play',async()=>{
 const {ScoreboardLatencyShadow}=await import('../specialist-preview/scoreboard-latency-shadow.mjs');
 let now=1800000000000,a=[10,10],b=[10,10],plays=[{id:event+'100',scoringPlay:true,team:{id:'1'},scoreValue:2,homeScore:10,awayScore:10}];
 const comp=s=>({id:event,date:'2026-12-13T02:00:00Z',status:{type:{state:'in'}},competitors:s.map((n,i)=>({homeAway:i?'away':'home',team:{id:String(i+1)},score:String(n)}))});
 const shadow=new ScoreboardLatencyShadow({clock:()=>now,read:async url=>url.includes('/summary?')?{header:{id:event,competitions:[comp(a)]},plays}:{events:[{id:event,competitions:[comp(b)]}]}});
 await shadow.get('nba',event);
 now+=4000;b=[13,10];plays.push({id:event+'101',scoringPlay:true,team:{id:'1'},scoreValue:3,homeScore:13,awayScore:10});
 let p=await shadow.get('nba',event);assert.ok(p.earlyScoreCandidate);assert.equal(p.preparedScore,null);assert.equal(p.preparationAudit[0].outcome,'play_already_available');
 now+=4000;p=await shadow.get('nba',event);assert.equal(p.preparationAudit.length,1);
 now+=4000;a=[13,10];p=await shadow.get('nba',event);assert.equal(p.matched[0].scoreboardLeadMs,8000);assert.equal(p.confirmedPreparations.length,0);assert.equal(p.fastEvents,false);
});
