(function(g){
'use strict';
const clamp=v=>Math.max(0,Math.min(120,Math.round(Number(v)||0)));
function create(clock=()=>Date.now(),schedule=(f,ms)=>setTimeout(f,ms),cancel=t=>clearTimeout(t)){
 let delay=0,channels=new Map(),timer=null;
 function pump(){if(timer!==null){cancel(timer);timer=null}let next=Infinity,now=clock();
 for(const [key,q] of channels){let item=null;while(q.items.length&&q.items[0].at+delay*1000<=now){const x=q.items.shift();if(x.at>=q.last)item=x}
 if(item){q.last=item.at;try{item.fn()}catch(e){console.warn('Live Sync render',key,e)}}if(q.items.length)next=Math.min(next,q.items[0].at+delay*1000)}
 if(next!==Infinity)timer=schedule(pump,Math.max(1,next-clock()))}
 function submit(key,fn,at=clock()){let q=channels.get(key);if(!q){q={last:-Infinity,items:[]};channels.set(key,q)}if(at<q.last)return;q.items.push({at,fn});q.items.sort((a,b)=>a.at-b.at);if(q.items.length>180)q.items.splice(0,q.items.length-180);pump()}
 function set(v){delay=clamp(v);pump()}function clear(key){if(key===undefined)channels.clear();else channels.delete(key);pump()}
 return {submit,set,clear,get delay(){return delay}}}
const api=create();api.create=create;let managed=false;
function update(){let v;try{if(g.parent&&g.parent!==g)v=g.parent.ManCaveSyncSeconds}catch(e){}if(Number.isFinite(v))api.configure(v)}
api.configure=v=>{if(Number.isFinite(v)){managed=true;api.set(v)}};Object.defineProperty(api,'managed',{get:()=>managed});
g.ManCaveSync=api;update();g.addEventListener?.('mancave-live-sync',update);
})(typeof window==='undefined'?globalThis:window);