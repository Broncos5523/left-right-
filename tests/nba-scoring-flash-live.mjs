import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const live=read('team-board.html');
const preview=read('team-board-nba-flash-preview-v4.html');
const overlayCode=read('nba-scoring-flash-preview-v4.js');
const archive=JSON.parse(read('nba-scoring-archive-401585607.json'));
const sharedTag='<script src="./nba-scoring-flash-preview-v4.js?headshot=39pct-full-v4&score-sync=single-snapshot-20261118"></script>';

test('production team board differs from Gold Master preview only in title',()=>{
 assert.ok(live.includes(sharedTag),'production board must load exact Gold Master');
 assert.ok(preview.includes(sharedTag),'preview must use the identical script version');
 const normalized=s=>s.replace(/<title>.*?<\/title>/,'<title>same</title>').replace('<script src="./live-sync-v1.js?v=1"></script>','').replace(/(src="\.\/(?:nhl-on-ice-engine|football-personnel-nfl-engine|football-board|mlb-board|nfl-status-indicators)\.js)\?[^"]+"/g,'$1"').replace("   if(window.ManCaveSync?.managed)window.ManCaveSync.submit('basketball',commit);\n   else if(broadcastDelayMs)setTimeout(commit,broadcastDelayMs);","   if(broadcastDelayMs)setTimeout(commit,broadcastDelayMs);").replace('update();setInterval(update,5000);','update();setInterval(update,10000);');
 assert.equal(normalized(live),normalized(preview),'approved base design must be byte-identical');
 assert.match(overlayCode, /if\(qs\.get\('sport'\)!=='nba'\)return;/,
  'non-NBA boards must never render NBA scoring flash');
 assert.match(overlayCode,/#nbaFlash \.f-head\{width:39%/);
 assert.match(overlayCode,/border:0;border-radius:0;background:transparent/);
 assert.match(overlayCode,/background:#020204/);
 assert.match(overlayCode,/'#37ff8e'/);
 assert.match(overlayCode,/'#ff405c'/);
 for(const side of ['left','right']){
  const receiver=read(side+'.html');
  assert.match(receiver,/basketball\?'\.\/team-board-basketball-fx-v1-test\.html':'\.\/team-board\.html'\)\+'\?sport=/,'both real wing TVs must continue existing assignment flow');
  assert.match(receiver,new RegExp("side="+side),'wing side must remain fixed');
  assert.match(receiver,new RegExp("screens/"+side),'wing must follow independent Firebase assignment');
  assert.doesNotMatch(receiver,/nba-flash-preview/,'live Fire TVs must not use preview receivers');
 }
});

function game(plays,state='in'){
 return {...archive,
  header:{...archive.header,competitions:archive.header.competitions.map(c=>({
   ...c,status:{type:{state,completed:state==='post'}}
  }))},
  plays};
}

function wing(team,side,delaySeconds=0,sharedFeed=false){
 let current=null,nextId=0;
 const updatedScores=[],events=[],handlers={};
 const timers=new Map();
 const active=new Set();
 const overlay={
  id:null,innerHTML:'',style:{setProperty(){}},
  classList:{
   contains(name){return active.has(name);},
   add(name){active.add(name);if(name==='active')events.push('flash');},
   remove(name){active.delete(name);}
  }
 };
 const document={
  hidden:false,
  head:{appendChild(){}},
  body:{appendChild(){}},
  createElement(tag){
   if(tag==='style')return {textContent:''};
   if(tag==='div')return overlay;
   throw Error('Unexpected DOM element '+tag);
  },
  getElementById(){return null;}
 };
 const window=sharedFeed?{ManCaveBasketballSharedFeed:true,addEventListener:(name,fn)=>{handlers[name]=fn;}}:{};
 const context=vm.createContext({
  document,window,URLSearchParams,
  setScore(value){updatedScores.push(String(value));},
  location:{search:'?sport=nba&team='+encodeURIComponent(team)+'&eventId=401585607&side='+side+'&tv=1&broadcastDelay='+delaySeconds},
  fetch:async uri=>{
   assert.match(String(uri),/site\.api\.espn\.com\/apis\/site\/v2\/sports\/basketball\/nba\/summary\?event=401585607/);
   if(!current)throw Error('No test summary');
   return {ok:true,json:async()=>current};
  },
  getComputedStyle:()=>({getPropertyValue:()=> '#00a65a'}),
  setInterval:()=>null,
  setTimeout(fn,ms){const n=++nextId;timers.set(n,{fn,ms});return n;},
  clearTimeout(id){timers.delete(id);}
 });
 const snippet=overlayCode.replace('poll();setInterval(poll,10000);','window.__nbaStep=poll;');
 assert.notEqual(snippet,overlayCode,'test must exercise real polling logic, not a fake implementation');
 vm.runInContext(snippet,context);
 return {
  overlay,
  scores:()=>updatedScores.slice(),
  active:()=>overlay.classList.contains('active'),
  async tick(summary){current=summary;await window.__nbaStep();},
  events,
  emitScoreSnapshot(summary){
   assert.equal(sharedFeed,true);
   const homeId=team==='Orlando Magic'?'19':'28';
   const score=summary.header.competitions[0].competitors.find(c=>String(c.team?.id)===homeId)?.score;
   updatedScores.push(String(score));events.push('score:'+score);
   assert.ok(handlers['mancave-basketball-snapshot']);
   handlers['mancave-basketball-snapshot']({detail:{sport:'nba',eventId:'401585607',summary}});
  },
  advance(){
   const first=timers.entries().next().value;
   assert.ok(first,'a scoring flash must schedule automatic return');
   const [id,{fn,ms}]=first;timers.delete(id);fn();return ms;
  },
  remaining:()=>timers.size
 };
}

test('NBA scorer flashes only on own wing, from real ESPN plays, then returns to player board',async()=>{
 const left=wing('Toronto Raptors','left');
 const right=wing('Orlando Magic','right');
 const plays=archive.plays;
 const initial=game(plays.slice(0,3));
 await Promise.all([left.tick(initial),right.tick(initial)]);
 assert.equal(left.active(),false,'existing baskets must not auto-replay');
 assert.equal(right.active(),false,'existing baskets must not auto-replay');

 const orlandoBasket=game(plays.slice(0,4));
 await Promise.all([left.tick(orlandoBasket),right.tick(orlandoBasket)]);
 assert.equal(left.active(),false,'Toronto cannot flash for Orlando basket');
 assert.equal(right.active(),true,'Orlando must flash for its scorer');
 assert.match(right.overlay.innerHTML,/PAOLO BANCHERO/i);
 assert.match(right.overlay.innerHTML,/PLAYER SHOT CHART/);
 assert.match(right.overlay.innerHTML,/MAKES/);
 assert.match(right.overlay.innerHTML,/MISSES/);
 assert.match(right.overlay.innerHTML,/PTS/);
 const firstMs=right.advance();
 assert.equal(firstMs,6000,'two pointer returns to normal board after 6 seconds');
 assert.equal(right.active(),false);

 const torontoBasket=game(plays.slice(0,8));
 await Promise.all([left.tick(torontoBasket),right.tick(torontoBasket)]);
 assert.equal(left.active(),true,'Toronto must flash for its scorer');
 assert.match(left.overlay.innerHTML,/GRADEY DICK/i);
 assert.equal(right.active(),true,'Orlando must also queue later Orlando basket');
 assert.match(right.overlay.innerHTML,/WENDELL CARTER JR/i);
 assert.equal(right.advance(),8000,'three pointer returns to board after 8 seconds');
 assert.equal(right.active(),false);
 assert.equal(left.advance(),6000);
 assert.equal(left.active(),false);
 await Promise.all([left.tick(torontoBasket),right.tick(torontoBasket)]);
 assert.equal(left.active(),false,'same ESPN basket cannot flash twice');
 assert.equal(right.active(),false,'same ESPN basket cannot flash twice');
});

test('same ESPN snapshot updates scoreboard before a live NBA scoring flash',async()=>{
 const h=wing('Orlando Magic','right');
 const makeFrame=(plays,score)=>{
  const frame=game(plays);
  frame.header.competitions[0].competitors=frame.header.competitions[0].competitors.map(x=>
   String(x.team?.id)==='19'?{...x,score:String(score)}:x);
  return frame;
 };
 await h.tick(makeFrame(archive.plays.slice(0,3),18));
 assert.deepEqual(h.scores(),['18']);
 assert.equal(h.active(),false);
 await h.tick(makeFrame(archive.plays.slice(0,4),20));
 assert.deepEqual(h.scores(),['18','20']);
 assert.equal(h.active(),true);
 assert.match(h.overlay.innerHTML,/PAOLO BANCHERO/i);
});

test('when no NBA game is selected, other sports preserve their existing player boards',()=>{
 assert.match(overlayCode,/if\(qs\.get\('sport'\)!=='nba'\)return;/);
 assert.match(read('left.html'),/\.\/basketball\?'\.\/team-board-basketball-fx-v1-test\.html':'\.\/team-board\.html'\)\+'\?sport=/);
 assert.match(read('right.html'),/\.\/basketball\?'\.\/team-board-basketball-fx-v1-test\.html':'\.\/team-board\.html'\)\+'\?sport=/);
});

test('NBA live wing uses one delayed scoreboard snapshot, with no second 30s wait or queued stale shot',()=>{
 const h=wing('Orlando Magic','right',30,true);
 const scored=(plays,score)=>{
  const frame=game(plays);
  frame.header.competitions[0].competitors=frame.header.competitions[0].competitors.map(x=>
   String(x.team?.id)==='19'?{...x,score:String(score)}:x);
  return frame;
 };
 h.emitScoreSnapshot(scored(archive.plays.slice(0,3),18));
 assert.equal(h.active(),false);
 h.emitScoreSnapshot(scored(archive.plays.slice(0,4),20));
 assert.deepEqual(h.events.slice(-2),['score:20','flash']);
 assert.equal(h.active(),true);
 assert.equal(h.remaining(),1,'no independent extra 30s delay');
 h.emitScoreSnapshot(scored(archive.plays.slice(0,7),25));
 assert.deepEqual(h.events.slice(-2),['score:25','flash']);
 assert.equal(h.remaining(),1,'latest basket preempts backlog instead of appearing tens of seconds late');
 assert.equal(h.advance(),8000);
 assert.equal(h.active(),false);
});

test('30-second NBA broadcast sync holds team score and shot flash together',async()=>{
 const right=wing('Orlando Magic','right',30);
 const scored=(plays,score)=>{
  const snapshot=game(plays);
  snapshot.header.competitions[0].competitors=snapshot.header.competitions[0].competitors.map(x=>
   String(x.team?.id)==='19'?{...x,score:String(score)}:x);
  return snapshot;
 };
 await right.tick(scored(archive.plays.slice(0,3),18));
 assert.equal(right.active(),false);
 assert.deepEqual(right.scores(),[],'no future score while waiting for broadcast');
 assert.equal(right.advance(),30000);
 assert.deepEqual(right.scores(),['18']);
 await right.tick(scored(archive.plays.slice(0,4),20));
 assert.equal(right.active(),false);
 assert.deepEqual(right.scores(),['18'],'no early score before the scoring graphic');
 assert.equal(right.advance(),30000);
 assert.deepEqual(right.scores(),['18','20']);
 assert.equal(right.active(),true);
 assert.match(right.overlay.innerHTML,/PAOLO BANCHERO/i);
 assert.equal(right.advance(),6000);
 assert.equal(right.active(),false);
});
