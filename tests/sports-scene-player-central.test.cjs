// Regression test for the actual controller entry functions, with an in-memory Firebase.
// Run: node --test tests/sports-scene-player-central.test.cjs
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const bridge=fs.readFileSync(path.join(root,'game-wall-v41-remote.js'),'utf8');
const scenes=fs.readFileSync(path.join(root,'custom-scenes-controller.js'),'utf8');
const entry=fs.readFileSync(path.join(root,'command-center-native-staging.html'),'utf8');
const section=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i,'source anchors');return s.slice(i,j)};
const line=(s,a)=>{const l=s.split('\n').find(l=>l.startsWith(a));assert(l,'missing '+a);return l};
function setup({connected=true,readyCount=3,clockReady=true,updateFails=false,loseReadiness=false,choice='boards'}={}){
 const assignments={left:{type:'team',eventId:'11'},right:{type:'team',eventId:'11'},analytics:{type:'analytics',eventId:'11'},third:{type:'rotation'},liveGame:{type:'paired'},pc:{type:'analytics'}};
 const records=[],calls=[];
 const context={console,Date,JSON,window:{},state:{user:connected?{uid:'owner'}:null,busy:false},user:connected?{uid:'owner'}:null,busy:false,message:'',clockReady,clockOffset:0,ready:new Set(Array.from({length:readyCount},(_,i)=>i)),sides:['left','right','analytics'],assignments,restore:null,db:{},ref:(_db,p)=>p,render(){},renderBoardExtras(){},openScreenAssignment(){},openLibraryBoard(){},sendAnalyticsGame(){},sendWingGame(){},tdFor:v=>v,restoreAssignment:(v,now)=>({...v,updatedAt:now}),async chooseUpperInput(id){calls.push(['choose',id]);return choice},async requestSceneHardware(id){calls.push(['hardware',id]);return ''},async upperInput(mode){calls.push(['input',mode]);return ''},async set(p,v){records.push([p,JSON.parse(JSON.stringify(v))]);assignments[p.split('/').pop()]=v},async update(p,v){if(updateFails)throw Error('write failed');records.push([p,JSON.parse(JSON.stringify(v))]);Object.assign(assignments,v);if(loseReadiness)context.ready.clear()},document:{querySelector(){return {click(){}}},addEventListener(_,cb){context.click=cb}}};
 context.window.ManCaveSceneFX={async setEnabled(v){calls.push(['fx',v])}};
 vm.createContext(context);
 vm.runInContext(line(bridge,'const thirdBoards=')+'\n'+section(bridge,'async function send(patch,msg){','const leagues=')+'\n'+section(bridge,'function buildThirdCommand(choice,now){','function choiceFor(')+'\n'+section(bridge,'window.ManCaveBridge={','window.ManCaveSceneFX=')+'\n'+section(scenes,'function sportsRoomPatch(now){',"onValue(ref(db,'.info/serverTimeOffset')")+'\n',context);
 return {context,assignments,records,calls};
}
for(const id of ['game-time','nfl-game-day']){
 test(id+' sends the actual Player Central payload, not legacy rotation',async()=>{
  const {context,assignments,records,calls}=setup();
  await context.activateSportsRoom(id==='nfl-game-day');
  assert.equal(assignments.third.type,'board');
  assert.equal(assignments.third.board,'player-central');
  assert.equal(records.length,1);
  assert.equal(records[0][0],'screens/third');
  assert.equal(assignments.left.eventId,'11');
  assert.equal(assignments.right.eventId,'11');
  assert.equal(assignments.analytics.eventId,'11');
  assert.equal(assignments.liveGame.type,'paired');
  assert.equal(assignments.pc.type,'analytics');
  assert(calls.some(x=>x[0]==='hardware'&&x[1]===id));
  assert(calls.some(x=>x[0]==='fx'&&x[1]===true));
 });
}
test('failed readiness, unconnected and cancelled choice never overwrite portrait',async()=>{
 for(const setupOptions of [{readyCount:2},{connected:false},{clockReady:false},{choice:null}]){
  const {context,assignments,records}=setup(setupOptions);
  await context.activateSportsRoom(false);
  assert.equal(assignments.third.type,'rotation');
  assert.equal(records.length,0);
 }
});
test('failed or disconnected sports restoration never overwrites portrait',async()=>{
 for(const opts of [{updateFails:true},{loseReadiness:true}]){
  const {context,assignments,records}=setup(opts);
  assignments.left={type:'scene-artwork'};
  await context.activateSportsRoom(true);
  assert.equal(assignments.third.type,'rotation');
  assert(!records.some(x=>x[0]==='screens/third'));
 }
});
test('manual League Deep Dive remains valid and other destinations rejected',async()=>{
 const {context,assignments,records}=setup();
 await context.window.ManCaveBridge.sendPresetAssignments({third:{type:'rotation'}});
 assert.equal(assignments.third.type,'rotation');
 for(const patch of [{left:{type:'rotation'}},{third:{type:'board',board:'wrong'}},{third:{type:'board',board:'player-central'},analytics:null},{third:{type:'rotation',board:'player-central'}}]){
  await assert.rejects(context.window.ManCaveBridge.sendPresetAssignments(patch),/Unsupported preset assignment/);
 }
 assert.equal(records.length,1);
});
test('actual native controller entrypoint requests both updated modules',()=>{
 assert(entry.includes('game-wall-v41-remote.js?v=player-central-sports-scene-v1'));
 assert(entry.includes('custom-scenes-controller.js?v=player-central-sports-scene-v1'));
});
