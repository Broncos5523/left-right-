const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=n=>fs.readFileSync(path.join(root,n),'utf8');
test('actual native controller includes separately labelled Madden selections and versioned modules',()=>{
 const html=read('command-center-native-staging.html');
 assert.match(html,/aria-label="Madden 27"[^>]*data-custom-scene="play-madden"/);
 assert.match(html,/aria-label="Madden Franchise"[^>]*data-custom-scene="madden-franchise"/);
 assert.match(html,/custom-scenes-controller\.js\?v=madden-franchise-1/);
 assert.match(html,/hardware-scene-client\.mjs\?v=madden-franchise-1/);
});
test('scene click dispatches only new hardware command, not existing Xbox/Firebase screen assignments',async()=>{
 const source=read('custom-scenes-controller.js').replace(/^import .*;$/gm,'');
 const host={innerHTML:'',className:''},writes=[],commands=[],events={},auth={currentUser:{uid:'test',isAnonymous:false}};
 let active=false,ready=true;
 const window={ManCaveSceneCatalog:{revision:'fixture',get:()=>null},ManCaveHardwareScenes:{franchiseReady:()=>ready,franchiseActive:()=>active,request:async id=>{commands.push(id);return id},waitForReceipt:async id=>{active=id==='madden-franchise';return {status:'accepted',steps:[1,2,3,4,5].map(i=>({label:String(i),status:'accepted'}))}}},addEventListener:()=>{},dispatchEvent:()=>{}};
 const context={window,db:{},auth,ref:(_,p)=>({p}),update:async(...a)=>writes.push(a),onValue:(r,fn)=>{fn({val:()=>r.p==='.info/serverTimeOffset'?0:null});return ()=>{}},onAuthStateChanged:(_,fn)=>fn(auth.currentUser),document:{getElementById:()=>host,addEventListener:(n,fn)=>events[n]=fn,body:{}},localStorage:{getItem:()=>null},MutationObserver:class{observe(){}},switchUpperInput:async mode=>{commands.push('UPPER:'+mode);return 'ack'},Date,Set,Map,Object,Array,Promise,JSON,Error,Number,String,console};
 vm.runInNewContext(source,context);
 assert.match(host.innerHTML,/data-custom-scene="madden-franchise"[^>]*aria-label="Madden Franchise"[^>]*aria-pressed="false"/);
 await window.ManCaveScenes.selectScene('madden-franchise');assert.deepEqual(commands,['madden-franchise','UPPER:boards']);assert.equal(writes.length,0);assert.match(host.innerHTML,/5\/5 browser launches acknowledged/);
 await window.ManCaveScenes.restoreLayout();assert.deepEqual(commands,['madden-franchise','UPPER:boards','madden-franchise-restore']);assert.equal(writes.length,0);
 ready=false;window.ManCaveScenes.render();assert.match(host.innerHTML,/data-custom-scene="madden-franchise"[^>]*disabled/);
});
