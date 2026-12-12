import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identity,matchGame,bundleForEspn,makeWorker} from './nhl-bundle.mjs';
const espn='401892893',nhl='2026020498',start='2026-12-10T02:30:00Z';
const summary={header:{id:espn,competitions:[{date:start,competitors:[{homeAway:'away',team:{abbreviation:'SJ'}},{homeAway:'home',team:{abbreviation:'LA'}}]}]}};
const game={id:Number(nhl),startTimeUTC:start,awayTeam:{abbrev:'SJS'},homeTeam:{abbrev:'LAK'}};
const schedule={gameWeek:[{games:[game]}]};
const play={...game,plays:[]},box={...game,playerByGameStats:{}},rail={teamGameStats:[]};
function reader({bad=false}={}){
 const calls=[];
 return {calls,read:async url=>{calls.push(url);
  if(url.endsWith('event='+espn))return summary;
  if(url.endsWith('schedule/2026-12-09'))return schedule;
  if(url.endsWith('/'+nhl+'/play-by-play'))return bad?{...play,id:2026020999}:play;
  if(url.endsWith('/'+nhl+'/boxscore'))return box;
  if(url.endsWith('/'+nhl+'/right-rail'))return rail;
  throw Error('Unexpected URL '+url);
 }};
}
test('evening NHL game matches correct local calendar date and aliases',async()=>{
 const h=reader(),b=await bundleForEspn(espn,h.read);
 assert.equal(b.nhlId,nhl);assert.equal(b.espnId,espn);assert.equal(h.calls.length,5);
 assert.ok(h.calls.some(x=>x.endsWith('schedule/2026-12-09')));
});
test('ambiguous matches, wrong teams and wrong IDs never render',async()=>{
 const expected=identity(summary,espn);
 assert.throws(()=>matchGame({gameWeek:[{games:[game,{...game,id:2026020999}]}]},expected),/ambiguous/);
 assert.throws(()=>matchGame({gameWeek:[{games:[{...game,homeTeam:{abbrev:'BOS'}}]}]},expected),/missing/);
 await assert.rejects(bundleForEspn(espn,reader({bad:true}).read),/invalid/);
 await assert.rejects(bundleForEspn('https://evil.example',reader().read),/Invalid/);
});
test('Worker returns verified bundle, CORS, and explicit unavailable state',async()=>{
 const url='https://preview.test/espn/'+espn;
 const h=reader(),w=makeWorker(h.read);
 const response=await w.fetch(new Request(url,{headers:{Origin:'https://broncos5523.github.io'}}));
 assert.equal(response.status,200);assert.equal(response.headers.get('Access-Control-Allow-Origin'),'https://broncos5523.github.io');
 assert.equal((await response.json()).nhlId,nhl);
 assert.equal((await w.fetch(new Request(url,{headers:{Origin:'https://evil.example'}}))).status,403);
 assert.equal((await w.fetch(new Request(url,{method:'POST'}))).status,405);
 assert.equal((await w.fetch(new Request('https://preview.test/proxy?url=https://evil.example'))).status,404);
 const bad=await makeWorker(reader({bad:true}).read).fetch(new Request(url));
 assert.equal(bad.status,503);assert.equal((await bad.json()).ok,false);
});
