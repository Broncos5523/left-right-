/* Isolated static-scene support for the existing receiver URLs. */
(function(g){
'use strict';
const side=document.currentScript?.dataset.receiver,catalog=g.ManCaveSceneCatalog,screen=catalog?.receivers[side],frame=document.getElementById('board');
if(!screen||!frame)return;
const base=new URL('./',document.currentScript.src),storageKey='mcsb-static-scene-v1:'+base.pathname+':'+side,images=new Map();
let selected=null,clockOffset=0,timer=0,generation=0,received=false,report={stage:'sports',side,screen,revision:catalog.revision};
const style=document.createElement('style');style.textContent='html[data-static-scene] body>:not(#board):not(script):not(style){display:none!important}html[data-static-scene],html[data-static-scene] body{background:#000!important}html[data-static-scene] #board{background:#000!important;visibility:visible}';document.head.appendChild(style);
function publish(stage,error=''){
 report={stage,side,screen,revision:catalog.revision,scene:selected?.scene||'',transitionId:selected?.transitionId||'',path:selected?catalog.asset(selected.scene,screen)?.path||'':'',at:Date.now()+clockOffset,error};
 g.dispatchEvent(new Event('mancave-diagnostics-changed'));
}
function preload(scene){
 const asset=catalog.asset(scene,screen);if(!asset)return Promise.reject(Error('Missing approved artwork'));
 if(!images.has(asset.path)){
  const task=new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>{images.delete(asset.path);reject(Error('Approved artwork unavailable'))};img.src=new URL(asset.path,base).href;});
  images.set(asset.path,task);
 }
 return images.get(asset.path);
}
function save(value){try{if(value)localStorage.setItem(storageKey,JSON.stringify(value));else localStorage.removeItem(storageKey)}catch{}}
function valid(v){return v?.type==='scene-artwork'&&!!catalog.asset(v.scene,screen)&&v.screen===screen&&typeof v.transitionId==='string'&&/^scene-[a-z0-9-]{8,90}$/i.test(v.transitionId)&&Number.isFinite(v.transitionAt)}
function show(v,key){
 if(key!==generation||selected!==v)return;
 const url=new URL('scene-artwork.html',base);url.search=new URLSearchParams({scene:v.scene,screen,transitionId:v.transitionId,v:catalog.revision});
 document.documentElement.dataset.staticScene=v.scene;document.documentElement.dataset.boardMode=side==='analytics'?'scene':'team';
 frame.src=url.href;frame.hidden=false;frame.classList.remove('hidden');publish('loading');
}
function schedule(v,key){
 if(key!==generation||selected!==v)return;
 clearTimeout(timer);const wait=v.transitionAt-(Date.now()+clockOffset);
 if(wait>0)timer=setTimeout(()=>schedule(v,key),Math.min(wait,1000));else show(v,key);
}
function leave(){
 clearTimeout(timer);generation++;selected=null;save(null);g.ManCaveStaticScene=false;delete document.documentElement.dataset.staticScene;
 // The normal receiver immediately replaces this with its sports route.
 if(report.stage!=='sports'){frame.removeAttribute('src');frame.hidden=side==='analytics';frame.classList.add('hidden')}
 publish('sports');
}
function receive(v,restoring=false){
 if(!restoring)received=true;
 if(v?.type!=='scene-artwork'){if(selected||report.stage!=='sports')leave();else save(null);return false}
 if(!valid(v)){publish('error','Unsupported scene or screen assignment');return true}
 if(selected?.transitionId===v.transitionId&&selected.scene===v.scene&&report.stage!=='error')return true;
 clearTimeout(timer);const key=++generation;selected=v;save(v);g.ManCaveStaticScene=true;
 // Cancels any pending operator preview and the old sports-effect queue.
 g.ManCaveTakeoverTest?.receive(v);g.ManCaveNHLConfig={enabled:false};g.ManCaveTDConfig={enabled:false};
 g.dispatchEvent(new Event('mancave-nhl-fx-config'));g.dispatchEvent(new Event('mancave-td-config'));publish('preloading');
 preload(v.scene).then(()=>{if(key===generation){publish('scheduled');schedule(v,key)}}).catch(e=>{if(key===generation)publish('error',e.message)});
 return true;
}
g.addEventListener('message',event=>{
 const d=event.data;if(event.origin!==location.origin||event.source!==frame.contentWindow||d?.channel!=='mancave-scene-artwork'||!selected||d.scene!==selected.scene||d.screen!==screen||d.transitionId!==selected.transitionId)return;
 publish(d.loaded?'loaded':'error',d.loaded?'':'Approved artwork did not load');
});
g.ManCaveSceneReceiver=Object.freeze({receive,preload,setClockOffset(n){if(Number.isFinite(n)){clockOffset=n;if(selected&&report.stage==='scheduled')schedule(selected,generation)}},status:()=>({...report})});
function restore(){
 if(!received)try{const cached=JSON.parse(localStorage.getItem(storageKey)||'null');if(valid(cached))receive(cached,true)}catch{}
 // Preload only this receiver's five originals; other televisions are untouched.
 for(const scene of catalog.scenes)preload(scene.id).catch(()=>{});
 if('serviceWorker' in navigator)navigator.serviceWorker.register(new URL('scene-artwork-sw.js',base).href,{scope:base.pathname,updateViaCache:'none'}).catch(()=>{});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',restore,{once:true});else restore();
g.addEventListener('online',()=>{if(selected&&report.stage==='error')receive({...selected})});
g.addEventListener('pagehide',()=>clearTimeout(timer));
})(window);
