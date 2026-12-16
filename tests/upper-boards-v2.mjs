import assert from 'node:assert/strict';
import {model,basketballCards,driveDetails} from '../virtual-playing-surface-model-v2.mjs';
const ids=['10','20'],teams=ids.map((id,i)=>({id,abbr:i?'HOM':'AWY'})),five=ids.map((t,i)=>Array.from({length:5},(_,j)=>({id:String(i*10+j+1),name:'Player '+(i*10+j+1)})));
const blocks=five.map((f,i)=>({team:{id:ids[i]},statistics:[{labels:['FG','3PT','PTS'],athletes:f.map(p=>({athlete:{id:p.id,displayName:p.name},active:true,stats:['2-5','1-3','7']}))}]}));
const shot=(id,teamId,playId,make=true)=>({id:playId,team:{id:teamId},participants:[{athlete:{id}}],shootingPlay:true,scoringPlay:make,text:'jump shot',coordinate:{x:25,y:4}});
const plays=[shot('1','10','a'),shot('1','10','b',false),shot('1','10','b',false),shot('11','20','c'),shot('1','20','wrong'),{...shot('1','10','ft'),text:'makes free throw'}];
const cards=basketballCards({boxscore:{players:blocks}},teams,five,plays);assert.equal(cards[0].length,5);assert.equal(cards[0][0].fg,'2–5');assert.equal(cards[0][0].three,'1–3');assert.equal(cards[0][0].pts,7);assert.equal(cards[0][0].shots.length,2);assert.equal(cards[1][0].shots.length,1);
assert.equal(basketballCards({boxscore:{players:blocks}},teams,[null,five[1]],plays)[0],null);
const d=driveDetails({possession:'10',possessionText:'AWY 20',distance:8},{drives:{current:{team:{id:'10'},plays:[{start:{yardLineText:'AWY 15'},end:{yardLineText:'AWY 20'}}]}}},teams,{type:{text:'Rush'},statYardage:5});assert.equal(d.target,28);assert.deepEqual(d.points,[{start:15,end:20}]);assert.equal(d.type,'RUN');assert.equal(d.yards,5);
const home=driveDetails({possession:'20',possessionText:'HOM 20',distance:8},{},teams,{type:{text:'Pass Incompletion'}});assert.equal(home.target,72);assert.equal(home.type,'INCOMPLETE PASS');
for(const league of ['NFL','CFB']){const result=model({header:{id:'123456',competitions:[{competitors:teams.map((t,i)=>({homeAway:i?'home':'away',team:{id:t.id,abbreviation:t.abbr}})),status:{type:{state:'in'}},situation:{possession:'10',possessionText:'AWY 20',distance:8}}]},plays:[]},league,'123456');assert.equal(result.footballPersonnel,null);assert.equal(result.drive.target,28);}
console.log('Approved upper-board model fixtures passed');
for(const [kind,p] of [
 ['touchdown',{type:{text:'Passing Touchdown'},text:'12-yard touchdown pass',scoringPlay:true}],
 ['normal',{type:{text:'Pass Reception'},text:'12-yard touchdown pass',scoringPlay:false}],
 ['interception',{type:{text:'Pass Interception'},text:'Pass intercepted'}],
 ['fumble',{type:{text:'Rush'},text:'Runner fumbles'}],
 ['sack',{type:{text:'Sack'},text:'Quarterback sacked'}],
 ['field-goal-good',{type:{text:'Field Goal Good'},scoringPlay:true}],
 ['field-goal-missed',{type:{text:'Field Goal Missed'},scoringPlay:false}],
 ['field-goal-attempt',{type:{text:'Field Goal'},scoringPlay:false}]
]){const result=driveDetails({}, {}, teams,{...p,team:{id:'20'}});assert.equal(result.eventKind,kind);assert.equal(result.eventSide,1);}
console.log('Football broadcast special-play fixtures passed');

import {upperSummary} from '../upper-summary-feed.mjs';
const event='123456789',summary={header:{id:event,competitions:[{status:{type:{state:'in'}}}]}};
const response=(body,ok=true)=>({ok,status:ok?200:503,json:async()=>body});
let calls=[];
assert.equal(await upperSummary('NBA',event,{fetcher:async url=>{calls.push(url);return response(summary)}}),summary);assert.equal(calls.length,1);
const packet={ok:true,league:'nba',event,serverNow:200000,snapshotValidatedAt:199000,latestSeq:198000,snapshots:[{seq:198000,releaseAt:198001,summary}]};
const via=body=>async url=>url.includes('espn.com')?response(null,false):response(body);
assert.equal(await upperSummary('NBA',event,{fetcher:via(packet)}),summary);
await assert.rejects(upperSummary('NBA',event,{fetcher:via({...packet,event:'987654321'})}),/Invalid shared feed/);
await assert.rejects(upperSummary('NBA',event,{fetcher:via({...packet,snapshotValidatedAt:100000})}),/stale/);
await assert.rejects(upperSummary('NBA',event,{fetcher:via({...packet,snapshots:[{...packet.snapshots[0],summary:{header:{id:'987654321',competitions:[{}]}}}]})}),/Invalid summary/);
await assert.rejects(upperSummary('NBA','invalid',{fetcher:via(packet)}),/Invalid game assignment/);
console.log('Upper summary direct and validated fallback tests passed');

const finalBlocks=blocks.map(b=>({...b,statistics:b.statistics.map(g=>({...g,athletes:g.athletes.map(p=>({...p,active:false,starter:true}))}))}));
const finalSummary={header:{id:'123456',competitions:[{competitors:teams.map((t,i)=>({homeAway:i?'home':'away',team:{id:t.id,abbreviation:t.abbr}})),status:{type:{state:'post'}}}]},plays,boxscore:{players:finalBlocks}};
const finalModel=model(finalSummary,'CBB','123456');assert.equal(finalModel.lineupBasis,'starters');assert.equal(finalModel.shotCards[0].length,5);assert.equal(finalModel.shotCards[0][0].shots.length,2);assert.equal(finalModel.shotCards[0][0].pts,7);
const liveModel=model({...finalSummary,header:{...finalSummary.header,competitions:[{...finalSummary.header.competitions[0],status:{type:{state:'in'}}}]}},'CBB','123456');assert.equal(liveModel.lineupBasis,'active');assert.equal(liveModel.shotCards[0],null);
const missingModel=model({...finalSummary,boxscore:{players:blocks}},'CBB','123456');assert.equal(missingModel.shotCards[0],null);
console.log('Final starters are verified, never substituted for active live players');
