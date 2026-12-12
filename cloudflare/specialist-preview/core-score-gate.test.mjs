import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scoreboardState,corroborateBasket} from './core-score-gate.mjs';
const event='401910090',before={event,period:4,home:{id:'1',score:99},away:{id:'2',score:100}},after={...before,home:{id:'1',score:102}};
const play={id:event+'123',text:'Makes three point shot',scoringPlay:true,scoreValue:3,period:{number:4},homeScore:102,awayScore:100,team:{id:'1'}};
test('exact scoreboard delta corroborates one basket but never authorizes display',()=>{
 const r=corroborateBasket(event,play,before,after);
 assert.equal(r.points,3);assert.equal(r.team,'1');assert.equal(r.verifiedForDisplay,false);
 assert.equal(corroborateBasket(event,{...play,team:{$ref:'https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/seasons/2027/teams/1'}},before,after).team,'1');
});
test('wrong teams, game, score, corrections, or multiple scoring changes fail closed',()=>{
 for(const p of [{...play,team:{id:'2'}},{...play,homeScore:103},{...play,period:{number:3}},{...play,text:'Basket overturned'},{...play,team:{$ref:'https://example.com/v2/sports/basketball/leagues/nba/teams/1'}}])assert.equal(corroborateBasket(event,p,before,after),null);
 assert.equal(corroborateBasket(event,play,{...before,home:{id:'1',score:97}},after),null);
 assert.equal(corroborateBasket(event,play,before,{...after,event:'401999999'}),null);
});
test('scoreboard state requires a unique exact live game and two valid team scores',()=>{
 const c={id:event,status:{type:{state:'in'},period:4},competitors:[{homeAway:'home',team:{id:'1'},score:'102'},{homeAway:'away',team:{id:'2'},score:'100'}]};
 assert.deepEqual(scoreboardState({events:[{id:event,competitions:[c]}]},event),after);
 assert.equal(scoreboardState({events:[{id:event,competitions:[{...c,status:{type:{state:'post'},period:4}}]}]},event),null);
 assert.equal(scoreboardState({events:[]},event),null);
});
