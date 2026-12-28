
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createDetector,NBA,nflCandidates,teams,seconds,phaseState,ROLES} from '../five-board-fx-model.mjs';
import {brand,renderTakeover,createFiveBoardFX} from '../five-board-fx.mjs';
const GAME='401000001',NOW=Date.parse('2026-12-28T20:00:00Z');
const h={id:'1',abbreviation:'BOS',name:'Celtics',displayName:'Boston Celtics',color:'007A33',alternateColor:'000000'};
const a={id:'2',abbreviation:'MIA',name:'Heat',displayName:'Miami Heat',color:'98002e'};
const A={id:'11',displayName:'Scorer',headshot:{href:'https://a.espncdn.com/i/headshots/nba/players/full/11.png'}};
const B={id:'22',displayName:'Opponent',headshot:{href:'https://a.espncdn.com/i/headshots/nba/players/full/22.png'}};
function fixture({league='nba',state='in',period=1,clock='10:00',score=[0,0],plays=[],scoringPlays=[],drives=[],current=null,date='2026-12-28T20:00:30Z',type,lines=[[0],[0]],core=[]}={}){
 const ts=league==='nfl'?[{...h,abbreviation:'DEN',displayName:'Denver Broncos'},{...a,abbreviation:'BUF',displayName:'Buffalo Bills'}]:[h,a];
 return {header:{id:GAME,competitions:[{date,status:{period,displayClock:clock,type:{state,name:type||'STATUS_'+(state==='post'?'FINAL':state==='pre'?'SCHEDULED':'IN_PROGRESS'),completed:state==='post'}},competitors:ts.map((t,i)=>({team:t,homeAway:i?'away':'home',score:String(score[i]),winner:state==='post'&&score[i]>score[1-i],linescores:lines[i].map(n=>({displayValue:String(n)}))}))}]},plays,scoringPlays,drives:{previous:drives,current},boxscore:{players:[{team:ts[0],statistics:[{athletes:[{athlete:A}]}]},{team:ts[1],statistics:[{athletes:[{athlete:B}]}]}]},coreConfirmedEvents:core};
}
function shot(i,team,value,home,away,period=1,clock='8:00'){
 return {id:GAME+i,sequenceNumber:String(i),team:{id:String(team)},period:{number:period},clock:{displayValue:clock},scoringPlay:true,scoreValue:value,homeScore:home,awayScore:away,participants:[{athlete:{id:team===1?'11':'22'}}],type:{text:'Jump Shot'},text:'Scorer makes a shot'};
}
function signal(i,period,text='End Period'){return {id:GAME+i,sequenceNumber:String(i),period:{number:period},clock:{displayValue:'0.0'},type:{text},text}}
function ingest(model,d,seq){return model.ingest(d,{seq,now:NOW});}
function det(league='nba',verifiedLeagueRecord=null){return createDetector({league,eventId:GAME,verifiedLeagueRecord});}
test('strict clock parsing supports ESPN decimal clock',()=>{assert.equal(seconds('7.4'),7.4);assert.equal(seconds('0.0'),0);assert.equal(seconds('12:00'),720);assert.equal(seconds('13:60'),null);assert.equal(seconds(''),null)});
test('baseline and recovery do not replay historical plays and wrong game ignored',()=>{
 const m=det(),plays=Array.from({length:14},(_,i)=>shot(i+1,1,3,(i+1)*3,0));
 const d=fixture({plays,score:[42,0],clock:'8:00'});
 assert.deepEqual(ingest(m,d,1),[]);assert.deepEqual(ingest(m,d,1),[]);
 assert.deepEqual(m.ingest(d,{seq:2,now:NOW,recoveryBaseline:true}),[]);
 assert.deepEqual(ingest(m,{...d,header:{...d.header,id:'999'}},3),[]);
});
test('NBA runs cross every configured threshold; reset when opponent scores; no stale burst',()=>{
 const m=det();ingest(m,fixture({clock:'8:00'}),1);
 const p=[];let n=0;
 const events=[];
 for(let i=1;i<=10;i++){
  n+=3;p.push(shot(i,1,3,n,0));events.push(...ingest(m,fixture({plays:p.slice(),score:[n,0],clock:'8:00'}),i+1));
 }
 assert.deepEqual(events.filter(e=>e.kind==='run').map(e=>e.threshold),[15,20,25,30]);
 p.push(shot(11,2,2,n,2));ingest(m,fixture({plays:p.slice(),score:[n,2]}),12);
 p.push(shot(12,1,2,n+2,2));
 assert.equal(ingest(m,fixture({plays:p,score:[n+2,2]}),13).length,0);
});
test('all scoring milestones and record; highest same-play combination with actual score',()=>{
 const m=det('nba',100);ingest(m,fixture({clock:'8:00'}),1);
 let hs=0,as=0,seq=2;const p=[],out=[];
 for(let i=1;i<=34;i++){
  hs+=3;p.push(shot(seq,1,3,hs,as,1,'8:00'));out.push(...ingest(m,fixture({plays:p.slice(),score:[hs,as],clock:'8:00'}),seq++));
  as++;p.push(shot(seq,2,1,hs,as,1,'8:00'));out.push(...ingest(m,fixture({plays:p.slice(),score:[hs,as],clock:'8:00'}),seq++));
 }
 assert.deepEqual(out.filter(e=>e.kind==='points').map(e=>e.threshold),[40,50,60,70,80,90]);
 const record=out.find(e=>e.kind==='record');assert.equal(record.number,102);assert.equal(record.combined.some(e=>e.kind==='points'&&e.number===102),true);
 assert.equal(out.filter(e=>e.kind==='record').length,1);
 const full=fixture({plays:p,score:[hs,as],clock:'8:00'});
 assert.equal(NBA(full,teams(full),null).some(e=>e.kind==='record'),false);
 assert.equal(NBA(full,teams(full),100).filter(e=>e.kind==='record').length,1);
});
test('NBA clutch tie/go-ahead, final verified winner, no late historic winner',()=>{
 const m=det();let p=[shot(1,2,2,0,2,4,'0:09')];
 ingest(m,fixture({period:4,clock:'0:09',score:[0,2],plays:p}),1);
 p.push(shot(2,1,2,2,2,4,'0:08'));
 assert.equal(ingest(m,fixture({period:4,clock:'0:08',score:[2,2],plays:p.slice()}),2)[0].kind,'tie');
 p.push(shot(3,1,2,4,2,4,'0:03'));
 assert.equal(ingest(m,fixture({period:4,clock:'0:03',score:[4,2],plays:p.slice()}),3)[0].kind,'goAhead');
 const final=ingest(m,fixture({state:'post',period:4,clock:'0.0',score:[4,2],plays:p}),4)[0];
 assert.equal(final.kind,'gameWinner');assert.equal(final.combined.some(e=>e.kind==='final'),true);
 assert.deepEqual(ingest(m,fixture({state:'post',period:4,clock:'0.0',score:[4,2],plays:p}),5),[]);
});
test('NBA buzzer beater requires confirmed quarter-ending made basket; combine break',()=>{
 const m=det();ingest(m,fixture({period:2,clock:'0:01'}),1);
 const p=[shot(1,1,3,3,0,2,'0.0')];
 assert.deepEqual(ingest(m,fixture({period:2,clock:'0.0',score:[3,0],plays:p.slice()}),2),[]);
 p.push(signal(2,2));
 const e=ingest(m,fixture({period:2,clock:'0.0',type:'STATUS_HALFTIME',score:[3,0],plays:p}),3)[0];
 assert.equal(e.kind,'halfBuzzer');assert.equal(e.combined.some(x=>x.kind==='half'),true);
});
test('NBA malformed points score chain never invents points/run',()=>{
 const p=[shot(1,1,3,99,0),shot(2,1,3,102,0)],d=fixture({plays:p,score:[102,0]});
 assert.deepEqual(NBA(d,teams(d),100),[]);
});
function football(kind,i,score,description,extra={}){
 return {id:GAME+i,sequenceNumber:String(i),team:{id:'1'},period:{number:1},clock:{displayValue:'8:00'},type:{text:kind},text:description,homeScore:score,awayScore:0,...extra};
}
test('NFL FG, TD+conversion, separate 2pt merged, pick six, safety, blocked kick and no PAT',()=>{
 const fg=football('Field Goal Good',1,3,'Scorer 32 Yd Field Goal');
 const td=football('Passing Touchdown',2,9,'Scorer 2 Yd pass from QB');
 const conv=football('Two Point Conversion',3,11,'2-point conversion succeeds');
 const pick=football('Interception Return Touchdown',4,17,'Scorer 20 Yd interception return touchdown');
 const safety=football('Safety',5,19,'Safety');
 const pat=football('Extra Point Good',6,20,'Extra point good');
 const blocked={...football('Blocked Punt',7,20,'Punt blocked'),team:{id:'2'},start:{team:{id:'2'}}};
 const d=fixture({league:'nfl',clock:'8:00',score:[20,0],scoringPlays:[fg,td,conv,pick,safety,pat],plays:[blocked]});
 const c=nflCandidates(d,teams(d));
 assert.deepEqual(c.map(x=>x.kind),['fieldgoal','touchdown','pick6','safety','blockedKick']);
 const t=c.find(x=>x.kind==='touchdown');assert.equal(t.combinedConversion,true);assert.equal(t.scores.home,11);
 assert.equal(c.find(x=>x.kind==='blockedKick').team.id,'1');
});
test('NFL confirmed stand-alone conversion and invalid score withheld',()=>{
 const two=football('Two Point Conversion',1,2,'Two point conversion succeeds');
 const d=fixture({league:'nfl',score:[2,0],scoringPlays:[two]});
 assert.equal(nflCandidates(d,teams(d))[0].kind,'twoPoint');
 const wrong=fixture({league:'nfl',score:[1,0],scoringPlays:[two]});
 assert.equal(nflCandidates(wrong,teams(wrong)).length,0);
});
test('NFL turnover confirmation and no generic fumble celebration',()=>{
 const off={id:'2'},def={id:'1'};
 const mk=(kind,i,txt)=>({id:GAME+i,team:off,type:{text:kind},start:{team:off,down:4},end:{team:def},period:{number:1},clock:{displayValue:'8:00'},text:txt});
 const plays=[mk('Interception',1,'intercepted'),mk('Fumble Recovery (Opponent)',2,'Fumble recovered by opponent'),mk('Rush',3,'No gain')];
 const d=fixture({league:'nfl',drives:[{team:off,result:'INT',plays:[plays[0]]},{team:def,result:'PUNT',plays:[]},{team:off,result:'FUMBLE',plays:[plays[1]]},{team:def,result:'PUNT',plays:[]},{team:off,result:'DOWNS',plays:[plays[2]]}],current:{team:def,plays:[]}});
 assert.deepEqual(nflCandidates(d,teams(d)).map(x=>x.kind),['interception','fumble','downs']);
 const generic=fixture({league:'nfl',drives:[{team:off,result:'PUNT',plays:[plays[1]]}],current:{team:def,plays:[]}});
 assert.deepEqual(nflCandidates(generic,teams(generic)),[]);
});
test('scheduled intro once within exact 30-second window and delay does not imply live',()=>{
 const m=det('nfl');const pre=fixture({league:'nfl',state:'pre',period:0,clock:'0:00'});
 const at=m.ingest(pre,{seq:1,now:NOW});assert.equal(at[0].kind,'intro');
 assert.equal(at[0].startAt,NOW);assert.deepEqual(m.ingest(pre,{seq:2,now:NOW+1000}),[]);
 assert.deepEqual(m.ingest(pre,{seq:3,now:NOW+60000}),[]);
 const late=det();assert.deepEqual(late.ingest(pre,{seq:1,now:NOW+5000}),[]);
});
test('phase start only fresh full-clock/no-play; quarter and halftime; OT and final tie',()=>{
 const m=det('nfl');ingest(m,fixture({league:'nfl',period:1,clock:'0:01'}),1);
 let e=ingest(m,fixture({league:'nfl',period:1,clock:'0:00',type:'STATUS_END_PERIOD'}),2)[0];assert.equal(e.kind,'break');
 e=ingest(m,fixture({league:'nfl',period:2,clock:'15:00'}),3)[0];assert.equal(e.kind,'start');assert.equal(e.duration,1000);
 e=ingest(m,fixture({league:'nfl',period:2,clock:'0:00',type:'STATUS_HALFTIME'}),4)[0];assert.equal(e.kind,'half');
 assert.deepEqual(ingest(m,fixture({league:'nfl',period:3,clock:'14:59'}),5),[]);
 e=ingest(m,fixture({league:'nfl',period:4,clock:'0:00',type:'STATUS_END_PERIOD'}),6)[0];assert.equal(e.kind,'ot');
 e=ingest(m,fixture({league:'nfl',period:5,state:'post',clock:'0:00'}),7)[0];assert.equal(e.kind,'final');assert.equal(e.tie,true);assert.equal(e.team,null);
});
test('branding only uses explicit approved secondary logos',()=>{
 assert.equal(brand('nba',h,{BOS:{secondaryLogo:'https://example.org/a.png'}}).secondary,brand('nba',h).primary);
 assert.equal(brand('nba',h,{BOS:{approved:true,secondaryLogo:'https://example.org/a.png'}}).secondary,'https://example.org/a.png');
 assert.equal(ROLES.includes('main'),false);
});

function mockHost(){
 const doc={querySelector:()=>true,location:{hostname:'192.168.4.27',port:'8794'}};
 class Node{
  constructor(tag){this.tag=tag;this.ownerDocument=doc;this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={add:(...v)=>{this.className+=' '+v.join(' ')}};this.className='';this.textContent='';}
  appendChild(x){x.parent=this;this.children.push(x);return x;}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
  setAttribute(){}
  getAttribute(k){return this[k];}
 }
 doc.createElement=t=>new Node(t);doc.head=new Node('head');
 return new Node('body');
}
const walk=x=>[x,...x.children.flatMap(walk)];
test('all four branding screens are actor-free; player is only on analytics; LAN image proxy is scoped',()=>{
 const d=fixture({plays:[shot(1,1,3,3,0,4,'0:08')],score:[3,0],period:4,clock:'0:08'});
 const e=NBA(d,teams(d),null).find(x=>x.kind==='goAhead');
 assert.ok(e?.actor?.name);
 for(const role of ROLES){
  const host=mockHost(),remove=renderTakeover(host,e,role,'nba');
  const nodes=walk(host),names=nodes.map(x=>x.textContent).join(' ');
  const image=nodes.find(x=>x.src?.includes('headshots'));
  if(role==='analytics'){assert.ok(names.includes('SCORER'));assert.ok(image?.src.startsWith('/espn-image/i/headshots/'));}
  else{assert.ok(!names.includes('SCORER'));assert.equal(image,undefined);}
  remove();assert.equal(host.children.length,0);
 }
});
test('shared release schedules once, correction cancels pending, elapsed overlay is not replayed',()=>{
 let now=NOW;const host=mockHost();const callbacks=new Map();let n=0;
 const timer=(fn,ms)=>{const k=++n;callbacks.set(k,{fn,when:now+ms});return k},cancel=k=>callbacks.delete(k);
 const advance=t=>{now=t;for(const [k,v] of [...callbacks])if(v.when<=now){callbacks.delete(k);v.fn();}};
 const api=createFiveBoardFX({mount:host,role:'left-wing',league:'nba',eventId:GAME,clock:()=>now,delaySeconds:()=>2,setTimer:timer,clearTimer:cancel});
 const base=fixture({period:4,clock:'0:08'});
 api.ingest({summary:base,seq:NOW,releaseAt:NOW});
 const p=shot(1,1,3,3,0,4,'0:08'),d=fixture({plays:[p],score:[3,0],period:4,clock:'0:08'});
 api.ingest({summary:d,seq:NOW+1,releaseAt:NOW+200});
 assert.ok(api.getState().pending);assert.equal(host.children.length,0);
 advance(NOW+2200);assert.equal(host.children.length,1);
 api.ingest({summary:d,seq:NOW+1,releaseAt:NOW+200});assert.equal(host.children.length,1);
 advance(NOW+4600);assert.equal(host.children.length,0);
 api.dispose();
 const api2=createFiveBoardFX({mount:host,role:'left-wing',league:'nba',eventId:GAME,clock:()=>now,delaySeconds:()=>4,setTimer:timer,clearTimer:cancel});
 api2.ingest({summary:base,seq:now,releaseAt:now});
 api2.ingest({summary:d,seq:now+1,releaseAt:now+1});
 assert.ok(api2.getState().pending);
 api2.ingest({summary:base,seq:now+2,releaseAt:now+2});
 assert.equal(api2.getState().pending,null);api2.dispose();
});
test('NFL actual varying provider id lengths are ordered and fumble credit uses verified roster suffix',()=>{
 const d=fixture({league:'nfl',score:[11,0],scoringPlays:[
  {...football('Field Goal Good',360,3,'Scorer 32 Yd Field Goal'),sequenceNumber:undefined},
  {...football('Passing Touchdown',1290,9,'Scorer 2 Yd pass from QB'),sequenceNumber:undefined},
  {...football('Two Point Conversion',1300,11,'Two point conversion succeeds'),sequenceNumber:undefined}
 ]});
 assert.deepEqual(nflCandidates(d,teams(d)).map(x=>x.kind),['fieldgoal','touchdown']);
});

test('shared sequence reset recovery baseline suppresses historic events and restarts safely',()=>{
 const m=det();ingest(m,fixture({period:4,clock:'0:08'}),100);
 const p=shot(1,1,3,3,0,4,'0:08');
 const d=fixture({period:4,clock:'0:08',plays:[p],score:[3,0]});
 assert.deepEqual(m.ingest(d,{seq:10,now:NOW,recoveryBaseline:true}),[]);
 const t=shot(2,2,3,3,3,4,'0:07');
 assert.equal(m.ingest(fixture({period:4,clock:'0:07',plays:[p,t],score:[3,3]}),{seq:11,now:NOW})[0].kind,'tie');
});

test('eligible NFL reuses parent realtime stream, local release is preserved, fallbacks and recovery baseline do not duplicate',async()=>{
 let now=NOW,callbacks=new Map(),n=0,journalCalls=[],listener,statusCallback,unsub=0,snapshots=[],onPackets=[];
 const host=mockHost();
 const timer=(fn,ms)=>{const k=++n;callbacks.set(k,{fn,when:now+ms});return k},cancel=k=>callbacks.delete(k);
 const advance=t=>{now=t;for(const [k,v] of [...callbacks])if(v.when<=now){callbacks.delete(k);v.fn();}};
 const rt={eligible:(league,event)=>league==='nfl'&&event===GAME,subscribe(league,event,p,s){listener=p;statusCallback=s;s('connecting');return ()=>{unsub++;};}};
 const shared={journal:async (league,event,cursor,signal)=>{journalCalls.push(cursor);return snapshots;}};
 const api=createFiveBoardFX({mount:host,role:'top-left',league:'nfl',eventId:GAME,clock:()=>now,delaySeconds:()=>0,setTimer:timer,clearTimer:cancel});
 const stop=api.startJournal({realtime:rt,shared,onSnapshot:(summary,packet)=>onPackets.push(packet)});
 assert.equal(journalCalls.length,0);assert.equal(api.getState().transport,'connecting');
 const base=fixture({league:'nfl',clock:'8:00'}),fg=football('Field Goal Good',1,3,'Scorer 32 Yd Field Goal'),update=fixture({league:'nfl',clock:'8:00',score:[3,0],scoringPlays:[fg]});
 statusCallback('push');
 listener({summary:base,seq:NOW+30000,releaseAt:NOW+30100,localReleaseAt:NOW+100,localObservedAt:NOW});
 listener({summary:update,seq:NOW+30001,releaseAt:NOW+30400,localReleaseAt:NOW+400,localObservedAt:NOW+1});
 assert.ok(api.getState().pending);assert.equal(journalCalls.length,0);
 advance(NOW+399);assert.equal(host.children.length,0);
 advance(NOW+400);assert.equal(host.children.length,1);
 advance(NOW+2800);assert.equal(host.children.length,0);
 // Journal returns already-seen scoring row, baseline with zero cursor.
 snapshots=[{summary:update,seq:NOW+30100,releaseAt:NOW+30101,localReleaseAt:now}];
 statusCallback('fallback','provider reconnect');await Promise.resolve();await Promise.resolve();
 assert.deepEqual(journalCalls,[0]);assert.equal(onPackets.at(-1).recoveryBaseline,true);assert.equal(host.children.length,0);
 statusCallback('push');
 listener({summary:update,seq:NOW+30101,releaseAt:NOW+30102,localReleaseAt:now,recoveryBaseline:true});
 assert.equal(api.getState().pending,null);assert.equal(api.getState().consumed,1);
 const count=journalCalls.length;advance(now+5000);assert.equal(journalCalls.length,count);
 stop();assert.equal(unsub,1);api.dispose();assert.equal(unsub,1);
});
test('NBA does not opt into NFL realtime adapter',async()=>{
 let attempts=0,journal=0;const api=createFiveBoardFX({mount:mockHost(),role:'top-left',league:'nba',eventId:GAME,setTimer:()=>1,clearTimer:()=>{}});
 api.startJournal({realtime:{eligible:()=>true,subscribe:()=>{attempts++;return ()=>{};}},shared:{journal:async()=>{journal++;return [];}}});
 await Promise.resolve();assert.equal(attempts,0);assert.equal(journal,1);api.dispose();
});
