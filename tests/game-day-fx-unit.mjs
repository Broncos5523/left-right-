import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {football,hockey} from './game-day-fx-fixtures.mjs';
const context=vm.createContext({console});
for(const file of ['touchdown-fx-v1.js','nhl-goal-fx-v1.js'])vm.runInContext(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'),context);
const td=context.ManCaveTouchdownFX,nhl=context.ManCaveNHLGoalFX;
assert.equal(Object.keys(td.teams).length,32);assert.equal(Object.keys(nhl.teams).length,32);
for(const abbr of Object.keys(td.teams)){
 const detector=td.detector();assert.equal(detector.ingest(football({abbr})).length,0);
 const result=detector.ingest(football({abbr,score:6,plays:['td-1']}));
 assert.equal(result.length,1);assert.equal(result[0].abbr,abbr);assert.equal(result[0].name,'Courtland Sutton');assert.equal(result[0].tid,'7');assert.equal(result[0].confirmedScore,6);
 assert.equal(detector.ingest(football({abbr,score:7,plays:['td-1']})).length,0);
}
for(const abbr of Object.keys(nhl.teams)){
 const detector=nhl.detector();assert.equal(detector.ingest(hockey({abbr})).length,0);
 const result=detector.ingest(hockey({abbr,score:1,plays:['goal-1']}));
 assert.equal(result.length,1);assert.equal(result[0].abbr,abbr);assert.equal(result[0].name,'David Pastrnak');
 assert.equal(detector.ingest(hockey({abbr,score:1,plays:['goal-1']})).length,0);
}
for(const [name,create,fixture,points] of [['football',()=>td.detector(),football,6],['hockey',()=>nhl.detector(),hockey,1]]){
 let detector=create();detector.ingest(fixture());
 assert.equal(detector.ingest(fixture({plays:['early-play']})).length,0,name+' waits for scoreboard');
 assert.equal(detector.ingest(fixture({score:points,plays:['early-play']})).length,1,name+' accepts later scoreboard');
 detector=create();detector.ingest(fixture());
 assert.equal(detector.ingest(fixture({score:points})).length,0,name+' waits for scoring play');
 assert.equal(detector.ingest(fixture({score:points,plays:['late-play']})).length,1,name+' accepts later scoring play');
 detector=create();assert.equal(detector.ingest(fixture({score:points,plays:['historical']})).length,0,name+' suppresses historical replay');
 assert.equal(detector.ingest(fixture({score:points,plays:['historical']})).length,0);
 detector=create();detector.ingest(fixture());
 assert.equal(detector.ingest(fixture({score:points,plays:['winner'],state:'post'})).length,1,name+' accepts last live score as game ends');
 assert.equal(detector.ingest(fixture({score:points*2,plays:['winner','late-edit'],state:'post'})).length,0,name+' ignores postgame edits');
 detector=create();detector.ingest(fixture(),0);detector.ingest(fixture({score:points}),1000);
 assert.equal(detector.ingest(fixture({score:points,plays:['expired']}),47000).length,0,name+' expires stale score credit');
 detector=create();detector.ingest(fixture());assert.equal(detector.ingest({}).length,0);
 assert.equal(detector.ingest(fixture({score:points,plays:['after-error']})).length,1,name+' recovers after malformed feed');
}
let detector=td.detector();detector.ingest(football());
const invalid=football({score:3,plays:['not-a-td']});invalid.scoringPlays[0].scoreValue=3;invalid.scoringPlays[0].type.text='Field Goal';
assert.equal(detector.ingest(invalid)[0]?.kind,'fieldgoal');
for(const league of ['nfl','cfb'])for(const [kind,points,type,description] of [['touchdown',6,'Rushing Touchdown','Courtland Sutton 12 Yd Run'],['pick6',6,'Interception Return Touchdown','Courtland Sutton 32 Yd Interception Return'],['fieldgoal',3,'Field Goal','Courtland Sutton 42 Yd Field Goal'],['safety',2,'Safety','Safety']]){const d=td.detector(league),base={league,abbr:league==='cfb'?'ARIZ':'DEN'};d.ingest(football(base));const next=football({...base,score:points,plays:[kind]});Object.assign(next.scoringPlays[0],{type:{text:type},text:description,scoreValue:points});const ev=d.ingest(next);assert.equal(ev[0]?.kind,kind,league+' '+kind);assert.equal(ev[0]?.confirmedScore,points);assert.equal(d.ingest(next).length,0)}
const overturned=football({score:6,plays:['overturned']});overturned.scoringPlays[0].text='No touchdown - overturned';
assert.equal(detector.ingest(overturned).length,0);
detector=td.detector('cfb');detector.ingest(football({league:'cfb',abbr:'ARIZ'}));
const college=detector.ingest(football({league:'cfb',abbr:'ARIZ',score:6,plays:['college']}));
assert.equal(college.length,1);assert.equal(college[0].identity.slogan,'BEAR DOWN');
for(const league of ['nfl','cfb']){
 const abbr=league==='cfb'?'ARIZ':'DEN';
 for(const [kind,result,type,description] of [['int','Interception','Interception','Pass intercepted'],['fum','Fumble','Fumble Recovery','Fumble recovered by defense'],['downs','Downs','Pass Incompletion','Incomplete on fourth down']]){
  const d=td.detector(league),base=football({league,abbr});base.drives={previous:[],current:{id:'a',team:{id:'13'}}};d.ingest(base);
  const next=structuredClone(base);next.drives={previous:[{id:'a',team:{id:'13'},result,plays:[{id:'p',type:{text:type},text:description,start:{down:4},period:{number:2},clock:{displayValue:'03:45'}}]}],current:{id:'b',team:{id:'7'}}};
  const ev=d.ingest(next);assert.equal(ev[0]?.kind,kind);assert.equal(ev[0]?.turnover,true);assert.equal(ev[0]?.tid,'7');assert.equal(d.ingest(next).length,0);
 }
}
const shootout=hockey({score:1,plays:['shootout']});shootout.scoringPlays[0].shootout=true;
detector=nhl.detector();detector.ingest(hockey());assert.equal(detector.ingest(shootout).length,0);
const pp=hockey({score:1,plays:['pp']});pp.scoringPlays[0].text='David Pastrnak scores power play goal';detector=nhl.detector();detector.ingest(hockey());assert.equal(detector.ingest(pp)[0]?.special,'pp');
detector=nhl.detector();detector.ingest(hockey({score:2,plays:['first','second']}));const hat=hockey({score:3,plays:['first','second','third']});hat.scoringPlays.forEach((p,i)=>{p.clock={displayValue:['12:00','10:00','08:00'][i]}});assert.equal(detector.ingest(hat)[0]?.special,'hat');
console.log('PASS detectors: all 32 NFL and NHL identities, scorer selection, both feed-update orders, duplicate/history suppression, final winning scores, malformed-feed recovery, overturned plays, stale credits, college football, shootouts');
const runtime=fs.readFileSync(new URL('../game-day-fx-live-v1.js',import.meta.url),'utf8');
for(const prefix of ['/','/left-right-/']){
 for(const [path,league] of [['analytics-32-inch-nfl-v2.html?event=401999001','nfl'],['analytics-32-inch-ncaaf-v1.html?event=401999001','cfb'],['analytics-32-inch-football-v5-live.html?event=401999001&league=nfl','nfl'],['analytics-32-inch-football-v5-live.html?event=401999001&league=cfb','cfb'],['analytics-32-inch-nhl-v1.html?event=401999001','nhl'],['nhl-six-panel-live-review-v1.html?event=401999001','nhl'],['team-board.html?sport=nfl&eventId=401999001','nfl'],['team-board.html?sport=nhl&eventId=401999001','nhl']]){
  const window={ManCaveTouchdownFX:td,ManCaveNHLGoalFX:nhl,ManCaveTDConfig:{enabled:true},ManCaveNHLConfig:{enabled:true},addEventListener(){}};
  const frame={getAttribute(){return './'+path;},addEventListener(){}};
  vm.runInNewContext(runtime,{window,document:{getElementById(){return frame;}},location:new URL('https://boards.example'+prefix+'analytics-tv.html'),URL,URLSearchParams,Map,Number,Math,Date,setTimeout(){return 0;},clearTimeout(){},MutationObserver:class{observe(){}}});
  assert.equal(window.ManCaveGameDayFX.getState().game,league+':401999001','Receiver path '+prefix+path);
 }
}
console.log('PASS receiver routing: football, college football and NHL under both root and existing GitHub Pages subpaths');


/* Execute the exact NFL production banner helper against deterministic feed snapshots. */
const wingSource=fs.readFileSync(new URL('../team-board.html',import.meta.url),'utf8');
const nflSource=fs.readFileSync(new URL('../football-personnel-nfl-engine.js',import.meta.url),'utf8');
const bannerCode=wingSource.slice(wingSource.indexOf('const footballRallies='),wingSource.indexOf('function setGamePhaseHeading('));
assert.ok(bannerCode.startsWith('const footballRallies='));
const band={textContent:'ON FIELD',style:{},dataset:{}};
const bannerContext=vm.createContext({sport:'nfl',team:'Denver Broncos',p:new URLSearchParams('eventId=401999001'),app:{querySelector:s=>s==='.band'?band:{textContent:'DEN'}}});
vm.runInContext(bannerCode,bannerContext);
const fixtureBand=(abbr,period=1,displayClock='08:00',situation={},state='in',boardSituation)=> {
 const status={period,displayClock,type:{state,completed:state==='post'}};
 const data={header:{competitions:[{status,situation}]}};
 const board=boardSituation===undefined?null:{id:'401999001',competitions:[{status,situation:boardSituation}]};
 bannerContext.setFootballBand(data,board,{team:{abbreviation:abbr,name:abbr}},'offense');
 return band.textContent;
};
for(const [abbr,identity] of Object.entries(td.teams))assert.equal(fixtureBand(abbr),identity[0],abbr+' rally');
assert.equal(fixtureBand('NE'),'DO YOUR JOB');
assert.equal(fixtureBand('MIN'),'SKOL VIKINGS');
assert.equal(fixtureBand('DEN',1,'08:00',{down:1,isRedZone:true}),'RED ZONE ALERT');
assert.equal(fixtureBand('DEN',1,'08:00',{down:4}),'4TH DOWN');
assert.equal(fixtureBand('DEN',1,'08:00',{downDistanceText:'4th & 3'}),'4TH DOWN');
assert.equal(fixtureBand('DEN',2,'02:00'),'2 MIN DRILL');assert.equal(band.style.color,'#39FF14');
assert.equal(fixtureBand('DEN',3,'01:00'),'BRONCOS COUNTRY');
assert.equal(fixtureBand('DEN',4,'02:01'),'BRONCOS COUNTRY');
assert.equal(fixtureBand('DEN',4,'01:45'),'2 MIN DRILL');
assert.equal(fixtureBand('DEN',5,'08:00'),'OVERTIME');
for(const [abbr,identity] of Object.entries(td.teams))assert.equal(fixtureBand(abbr,4,'00:00',{down:4,isRedZone:true},'post'),identity[0],abbr+' final rally');
assert.equal(fixtureBand('DEN'),'BRONCOS COUNTRY');assert.equal(band.style.color,'');
assert.equal(fixtureBand('NE',1,'08:00',{down:2},'in',{down:4}),'4TH DOWN');
assert.ok(nflSource.includes('setFootballBand(latestSummary,board,match,slotState.lastMode)'),'Fast scoreboard path updates banner');
assert.ok(nflSource.includes('setFootballBand(data,scoreboard,match,mode)'),'Summary path updates banner');
console.log('PASS NFL wing banners: all 32 rally cries, red zone, fourth down, neon-green two-minute drill, overtime, final heading, restore rally and fast scoreboard override');


/* Execute the actual shipped basketball banner model against reconciled fixtures. */
const basketballWing=fs.readFileSync(new URL('../team-board-basketball-fx-v1-test.html',import.meta.url),'utf8');
const basketballCode=basketballWing.slice(basketballWing.indexOf('function basketballBandModel('),basketballWing.indexOf('function setBasketballBand('));
const hoops=vm.createContext({});vm.runInContext(basketballCode,hoops);
function hoopBanner({league='nba',period=1,clock='11:00',scores=[0,0],plays=[],state='in',side=0}={}){
 const teams=[{team:{id:'1',abbreviation:'BOS',name:'Celtics',location:'Arizona'},score:String(scores[0])},{team:{id:'2',abbreviation:'NY',name:'Knicks'},score:String(scores[1])}];
 const status={type:{state,completed:state==='post'},period,displayClock:clock};
 const data={header:{competitions:[{status,competitors:teams}]},plays:plays.map(([team,points,at,per=period],i)=>({id:String(i),scoringPlay:true,scoreValue:points,team:{id:String(team)},period:{number:per},clock:{displayValue:at}}))};
 return hoops.basketballBandModel(data,teams[side],league);
}
assert.equal(hoopBanner().label,'CELTICS PRIDE');
assert.equal(hoopBanner({league:'cbb',clock:'19:00'}).label,'BEAR DOWN');
assert.equal(hoopBanner({clock:'09:15'}).color,'#FFD54A');
assert.equal(hoopBanner({clock:'08:00'}).color,'#FF3838');
assert.equal(hoopBanner({clock:'07:00'}).pulse,true);
const run8=[[1,2,'11:50'],[1,3,'11:00'],[1,3,'10:00']];
assert.equal(hoopBanner({clock:'08:00',scores:[8,0],plays:run8}).label,'8–0 SCORING RUN');
assert.equal(hoopBanner({clock:'08:00',scores:[8,0],plays:run8,side:1}).label,'8–0 RUN ALLOWED');
assert.equal(hoopBanner({clock:'08:00',scores:[9,0],plays:run8}).label,'CELTICS PRIDE','Do not infer from incomplete play history');
assert.equal(hoopBanner({league:'cbb',clock:'17:00',scores:[7,0],plays:[[1,3,'19:30'],[1,2,'19:00'],[1,2,'18:00']]}).label,'7–0 SCORING RUN');
assert.equal(hoopBanner({period:4,clock:'01:45',scores:[90,88]}).label,'CRUNCH TIME');
assert.equal(hoopBanner({period:5,clock:'04:00',scores:[100,100]}).label,'OVERTIME');
assert.equal(hoopBanner({state:'post'}).label,'CELTICS PRIDE');
assert.equal(hoopBanner({league:'cbb',state:'post'}).label,'BEAR DOWN');
console.log('PASS basketball wing banners: NBA and NCAAB rally fallback, validated scoring run and run allowed, drought thresholds, crunch time, overtime and final');


const ncaaMaster=fs.readFileSync(new URL('../analytics-32-inch-ncaab-v4-full-lineup-preview.html',import.meta.url),'utf8');
const nbaMaster=fs.readFileSync(new URL('../analytics-32-inch-nba-v3-locked.html',import.meta.url),'utf8');
const boardStyle=x=>x.slice(x.indexOf('<style>')+7,x.indexOf('</style>'));
const panelTitles=x=>x.split('<h2>').slice(1).map(s=>s.split('</h2>')[0]);
assert.ok(boardStyle(ncaaMaster));
assert.equal(boardStyle(nbaMaster),boardStyle(ncaaMaster),'NBA must preserve NCAA master stylesheet exactly');
assert.deepEqual(panelTitles(nbaMaster),panelTitles(ncaaMaster));
assert.equal(panelTitles(nbaMaster).length,6);
assert.ok(nbaMaster.includes("const LEAGUE='NBA';")&&nbaMaster.includes('/basketball/nba/'));
assert.ok(ncaaMaster.includes("const LEAGUE='NCAAB';")&&ncaaMaster.includes('/basketball/mens-college-basketball/'));
assert.ok(!nbaMaster.includes('/basketball/mens-college-basketball/'));
console.log('PASS NBA/NCAAB six-panel layout parity, separate league feeds and identical master stylesheet');


assert.equal(hoopBanner({league:'wnba',clock:'09:00'}).label,'ON COURT','Unknown WNBA identities must not inherit NBA slogans');
assert.equal(hoopBanner({league:'wnba',period:4,clock:'01:30',scores:[80,77]}).label,'CRUNCH TIME');
assert.equal(hoopBanner({league:'wnba',period:5,clock:'04:00'}).label,'OVERTIME');
console.log('PASS WNBA banner rules: ten-minute quarters, pro regulation and overtime, own-team rally fallback');


/* A real live feed can close an interception before the next drive exists. */
for(const variant of ['no-next','typed-play','current-result','short-result']){
 const d=td.detector('nfl'),base=football({abbr:'NE'});
 base.drives={previous:[],current:{id:'a',team:{id:'13'},plays:[]}};d.ingest(base);
 const play={id:'int-live-'+variant,type:{text:'Interception'},text:'Pass intercepted by J. Jones',period:{number:1},clock:{displayValue:'08:21'}};
 const drive={id:'a',team:{id:'13'},result:variant==='typed-play'?'':variant==='short-result'?{abbreviation:'INT'}:'Interception',plays:[play]};
 const next=structuredClone(base);next.drives=variant==='current-result'?{previous:[],current:drive}:{previous:[drive]};
 const event=d.ingest(next)[0];assert.equal(event?.kind,'int',variant);assert.equal(event?.tid,'7',variant);assert.equal(d.ingest(next).length,0);
}
console.log('PASS live interception variants: completed drive before next possession, official type, current-drive result and abbreviated result');


const earlyDetector=td.detector('nfl'),earlyBase=football({abbr:'NE'});
earlyBase.drives={previous:[],current:{id:'early',team:{id:'13'},plays:[]}};earlyDetector.ingest(earlyBase);
const early=structuredClone(earlyBase);early.drives.current.plays=[{id:'early-int',type:{text:'Interception'},text:'Pass intercepted by J. Jones',period:{number:1},clock:{displayValue:'08:21'}}];
assert.equal(earlyDetector.ingest(early)[0]?.kind,'int','Official typed current-drive interception must not wait for the drive result');
const closed=structuredClone(early);closed.drives={previous:[{...early.drives.current,result:'Interception'}],current:{id:'next',team:{id:'7'},plays:[]}};
assert.equal(earlyDetector.ingest(closed).length,0,'No repeat after drive closes');
const rejected=structuredClone(early);rejected.drives.current.plays[0].text='Interception overturned, no play';
assert.equal(context.ManCaveFootballTurnoverFX.extract(rejected,'nfl').length,0);
console.log('PASS interception at earliest typed current-drive play, no repeated effect when drive closes');

const nhlRallyCode=fs.readFileSync(new URL('../nhl-wing-enhancements-v1.js',import.meta.url),'utf8');
const nhlRallyMap=JSON.parse(nhlRallyCode.split('const slogans=')[1].split(';')[0]);
assert.equal(Object.keys(nhlRallyMap).length,32);assert.equal(nhlRallyMap.BOS,'BLEED BLACK & GOLD');
const mlbRallyCode=fs.readFileSync(new URL('../mlb-board.js',import.meta.url),'utf8');
const mlbRallyMap=JSON.parse(mlbRallyCode.split('const mlbRallies=')[1].split(';')[0]);
assert.equal(mlbRallyMap.TEX,'GO AND TAKE IT');assert.equal(mlbRallyMap.TOR,"CANADA'S TEAM");assert.equal(mlbRallyMap.BOS,'RED SOX NATION');
console.log('PASS restored NHL and MLB approved rally catalogues');


const timingContext=vm.createContext({});
vm.runInContext(runtime.slice(runtime.indexOf('function eventAge('),runtime.indexOf('function show(record)')),timingContext);
const age=(e,period,displayClock,league='nfl')=>timingContext.eventAge(e,{header:{competitions:[{status:{period,displayClock}}]}},league);
assert.equal(age({period:2,clock:'07:09'},2,'07:08'),1);
assert.equal(age({period:2,clock:'07:09'},2,'04:00'),189);
assert.equal(age({period:1,clock:'00:15'},2,'14:50'),25);
assert.equal(age({period:1,clock:'00:15'},2,'19:50','nhl'),25);
assert.equal(age({period:4,clock:'00:01'},5,'09:55'),null);
assert.equal(age({},2,'07:00'),null);
console.log('PASS late-event timing guard for football and hockey; intentional Live Sync delay excluded');


const basketballTiming=fs.readFileSync(new URL('../team-board-basketball-fx-v1-test.html',import.meta.url),'utf8');
assert.equal((basketballTiming.match(/const fullDuration=isThree\?8000:6000/g)||[]).length,2);
assert.equal((basketballTiming.match(/c\.releaseAt\+delay\+220\+fullDuration-Date\.now\(\)/g)||[]).length,2);
assert.ok(basketballTiming.includes('queue=queue.filter(item=>Date.now()-item.at<=8000)'));
assert.ok(basketballTiming.includes('shotQueue=[{cb,at:Date.now()}]'));
assert.ok(basketballTiming.includes('queue.push({type:\'foulout\',player:p,at:alertAt})'));
assert.ok(basketballTiming.includes('},5000);'));
console.log('PASS basketball source timing contract: six/eight-second shots, five-second personnel alerts, bounded queue, no double broadcast delay');

/* A field-goal feed can retain the previous red-zone flag after the kick. */
const situationStatus={period:2,displayClock:'03:20',type:{state:'in'}};
const situationTeams=[{team:{id:'17',abbreviation:'NE'}},{team:{id:'16',abbreviation:'MIN'}}];
const model=(situation,play)=>bannerContext.footballSituation({}, {competitors:situationTeams,situation:{...situation,lastPlay:play}},situation,situationStatus);
assert.equal(model({possession:'17',down:1,isRedZone:true,possessionText:'MIN 18'},{type:{text:'Rush'},text:'Run for 3 yards'}).redZone,true);
assert.equal(model({possession:'17',down:1,isRedZone:true,possessionText:'NE 18'},{type:{text:'Rush'}}).redZone,false);
assert.equal(model({possession:'17',down:1,isRedZone:true,possessionText:'MIN 32'},{type:{text:'Rush'}}).redZone,false);
for(const type of ['Field Goal Good','Field Goal Missed','Kickoff','Punt','Pass Interception Return','Touchdown']){
 const actual=model({possession:'17',down:4,isRedZone:true,possessionText:'MIN 18'},{type:{text:type}});
 assert.equal(actual.redZone,false,type);assert.equal(actual.deadBall,true,type);assert.ok(Number.isNaN(actual.down),type);
}
assert.equal(model({isRedZone:true},{type:{text:'Rush'}}).redZone,false,'No confirmed current down');
console.log('PASS football situation: clear red zone and fourth down after field goals and terminal plays; reject own territory and outside the 20; restore genuine red zone');
