import assert from 'node:assert/strict';
import {leagues,normalizeLeague,assignment,model,scoringChange,shotLocation,fieldSpot,playAthletes,reportedFive,baseballMatchup,footballContributors} from '../virtual-playing-surface-model-v1.mjs';
const fixture=(state='in',situation={})=>({header:{id:'123456',competitions:[{competitors:[{homeAway:'home',team:{id:'2',displayName:'Home',abbreviation:'H'},score:'7'},{homeAway:'away',team:{id:'1',displayName:'Away',abbreviation:'A'},score:'0'}],status:{type:{state,shortDetail:'TEST'}},situation}]},plays:[{text:'Older play'},{text:'Latest play'}]});
assert.equal(normalizeLeague('NCAAF'),'CFB');assert.equal(normalizeLeague('NCAAB'),'CBB');
for(const l of Object.keys(leagues)){const m=model(fixture(),l,'123456');assert.equal(m.teams[0].id,'1');assert.equal(m.teams[1].id,'2');assert.equal(m.latest,'Latest play');assert.equal(m.surface,leagues[l][2]);assert.equal(m.position,null);assert.equal(m.baseState,null);assert.equal(model(fixture('pre'),l,'123456').latest,'Scheduled matchup');assert.throws(()=>model(fixture(),l,'999999'));assert.deepEqual(assignment({type:'analytics',eventId:'123456',league:l}),{id:'123456',league:l})}
assert.equal(assignment({type:'other',eventId:'123456',league:'NFL'}),null);
assert.equal(assignment({type:'analytics',eventId:'123456',league:'NHL'}),null);
assert.equal(assignment({type:'analytics',eventId:'bad',league:'NFL'}),null);
assert.equal(model(fixture('in',{downDistanceText:'3rd & 5',possessionText:'DEN 35'}),'NFL','123456').position,'DEN 35');
assert.deepEqual(model(fixture('in',{onFirst:true,onSecond:false,onThird:true,balls:2,strikes:1,outs:2}),'MLB','123456').baseState,[true,false,true]);
assert.equal(model(fixture('in',{onFirst:true}),'MLB','123456').baseState,null);
assert.deepEqual(model(fixture('in',{balls:9,strikes:null,outs:-1}),'MLB','123456').counts,{balls:null,strikes:null,outs:null});
assert.equal(model(fixture('post',{onFirst:true,onSecond:false,onThird:true}),'MLB','123456').baseState,null);
console.log('PASS: all six leagues, game identity, missing data, assignment and baseball occupancy fixtures');

const old=fixture();old.plays=[{id:'1',text:'Old play'}];
const next=fixture();next.header.competitions[0].competitors[0].score='9';next.plays=[{id:'1',text:'Old play'},{id:'2',text:'Made basket',scoringPlay:true,team:{id:'2'}}];
const p=model(old,'NBA','123456'),n=model(next,'NBA','123456');
assert.equal(scoringChange(p,n).points,2);
assert.equal(scoringChange(null,n),null);
assert.equal(scoringChange(n,n),null);
assert.equal(scoringChange({...p,id:'654321'},n),null);
assert.equal(scoringChange({...p,phase:'pre'},n),null);
assert.equal(scoringChange(p,{...n,phase:'post'}),null);
assert.equal(scoringChange(p,{...n,scoring:null}),null);
assert.equal(scoringChange(p,{...n,teams:n.teams.map(t=>({...t,score:'7'}))}),null);
const d=fixture();delete d.plays;d.drives={current:{plays:[{id:'5',text:'Drive play'}]}};
assert.equal(model(d,'NFL','123456').latest,'Drive play');
console.log('PASS: scoring identity, no initial replay, game switch, non-live and football drive fixtures');

const t=[{id:'1',abbr:'DEN'},{id:'2',abbr:'NE'}];
const shot={shootingPlay:true,scoringPlay:true,coordinate:{x:25,y:12},team:{id:'1'},text:'Player makes jumper'};
assert.deepEqual(shotLocation(shot,t),{x:25,y:12,side:0,made:true});
assert.equal(shotLocation({...shot,text:'Player makes free throw'},t),null);
assert.equal(shotLocation({...shot,coordinate:{x:null,y:12}},t),null);
assert.equal(shotLocation({...shot,coordinate:{x:51,y:12}},t),null);
assert.equal(shotLocation({...shot,team:{id:'3'}},t),null);
assert.equal(shotLocation({...shot,scoringPlay:undefined},t),null);
assert.deepEqual(fieldSpot('DEN 35',t),{yard:35,side:0,fromAwayEnd:35});
assert.deepEqual(fieldSpot('NE 20',t),{yard:20,side:1,fromAwayEnd:80});
assert.equal(fieldSpot('DEN 55',t),null);
assert.equal(fieldSpot('50',t),null);
const ap={participants:[{athlete:{id:'10'},type:'shooter'},{athlete:{id:'10'}},{athlete:{id:'11'}}]};
const ad={boxscore:{players:[{team:{id:'1'},statistics:[{athletes:[{athlete:{id:'10',displayName:'Test Player',jersey:'4',headshot:{href:'https://a.espncdn.com/test.png'}}}]}]}]}};
assert.deepEqual(playAthletes(ap,ad,t),[{id:'10',name:'Test Player',side:0,role:'shooter',jersey:'4',headshot:'https://a.espncdn.com/test.png'}]);
console.log('PASS: coordinate limits, free-throw exclusion, team-relative yard lines and reconciled participant identity');

const roster=(base,count=5)=>Array.from({length:count},(_,i)=>({active:true,athlete:{id:String(base+i),displayName:'Fixture '+(base+i),jersey:String(i+1)}}));
const lineupFixture=(a,b)=>({boxscore:{players:[{team:{id:'1'},statistics:[{athletes:a}]},{team:{id:'2'},statistics:[{athletes:b}]}]}});
assert.deepEqual(reportedFive(lineupFixture(roster(10),roster(20)),t).map(v=>v.length),[5,5]);
assert.equal(reportedFive(lineupFixture(roster(10,4),roster(20)),t)[0],null);
assert.equal(reportedFive(lineupFixture(roster(10,6),roster(20)),t)[0],null);
assert.deepEqual(reportedFive(lineupFixture(roster(10),roster(10)),t),[null,null]);
assert.equal(reportedFive(lineupFixture(roster(10).map(a=>({...a,active:false,starter:true})),roster(20)),t)[0],null);
assert.equal(reportedFive(lineupFixture(roster(10).map((a,i)=>({...a,didNotPlay:i===0})),roster(20)),t)[0],null);
const dup=roster(10);dup.push({...dup[0]});
assert.equal(reportedFive(lineupFixture(dup,roster(20)),t)[0].length,5);
console.log('PASS: active five, incomplete and overlapping lineups, no starter fallback, duplicate-row reconciliation');

const baseballData=lineupFixture(roster(10),roster(20));
const bp=baseballMatchup({batter:{athlete:{id:'10'}},pitcher:{athlete:{id:'20'}}},baseballData,t);
assert.equal(bp.batter.id,'10');
assert.equal(bp.pitcher.id,'20');
assert.equal(bp.batter.side,0);
assert.equal(bp.pitcher.side,1);
assert.equal(baseballMatchup({batter:{id:'10'},pitcher:{id:'11'}},baseballData,t),null);
assert.equal(baseballMatchup({batter:{id:'10'},pitcher:{id:'999'}},baseballData,t).pitcher,null);
assert.equal(baseballMatchup({},baseballData,t),null);
assert.equal(baseballMatchup({batter:{id:'10'},pitcher:{id:'20'}},lineupFixture(roster(10),[...roster(20),roster(10)[0]]),t).batter,null);
console.log('PASS: current batter and pitcher identity, missing data and conflicting-team rejection');

const {readFileSync}=await import('node:fs');
const {runInNewContext}=await import('node:vm');
const sandbox={window:{}};
runInNewContext(readFileSync(new URL('../football-personnel.js',import.meta.url),'utf8'),sandbox);
const fh=sandbox.window.ManCaveFootballPersonnel;
const footballBox={boxscore:{players:[
 {team:{id:'1'},statistics:[{name:'passing',keys:['passingYards'],athletes:[{athlete:{id:'10',displayName:'Test QB',position:{abbreviation:'QB'}},stats:['120']}]}]},
 {team:{id:'2'},statistics:[{name:'defensive',keys:['totalTackles'],athletes:[{athlete:{id:'20',displayName:'Test LB',position:{abbreviation:'LB'}},stats:['7']}]}]}
]},drives:{current:{team:{id:'1'}}}};
const fp=footballContributors({possession:{id:'1'}},footballBox,t,fh);
assert.equal(fp.offenseSide,0);
assert.equal(fp.cards[0][0].name,'Test QB');
assert.equal(fp.cards[1][0].name,'Test LB');
assert.equal(footballContributors({possession:{id:'2'}},footballBox,t,fh),null);
assert.equal(footballContributors({}, {boxscore:footballBox.boxscore},t,fh),null);
assert.equal(footballContributors({},footballBox,t,fh).source,'current-drive');
assert.equal(footballContributors({},footballBox,t,null),null);
console.log('PASS: existing football selector, possession agreement, contributor identity and missing-data rejection');

const noNFLFormation=model(fixture('in',{possession:{id:'1'},possessionText:'DEN 35'}),'NFL','123456',fh);
assert.equal(noNFLFormation.footballPersonnel,null);
const collegeFixture=fixture('in',{possession:{id:'1'}});
Object.assign(collegeFixture,footballBox);
assert.equal(model(collegeFixture,'CFB','123456',fh).footballPersonnel.offenseSide,0);
console.log('PASS: NFL formations excluded; CFB contributor display retained');
