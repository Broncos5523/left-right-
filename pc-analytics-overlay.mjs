// The original analytics receiver stays mounted and its URL never changes.
// Only a top-level desktop receiver can follow the private LAN Madden mode.
export const origin='http://192.168.4.27:8796';
export function createPcOverlay({document,fetch,clock=Date.now,origin:base=origin}){
 let frame=null,lastGood=0;
 function set(active){
  if(active&&!frame){frame=document.createElement('iframe');frame.id='madden-pc-analytics-overlay';frame.title='Madden Franchise Matchup Analytics';frame.referrerPolicy='no-referrer';frame.style.cssText='position:fixed!important;inset:0!important;width:100%!important;height:100%!important;border:0!important;background:#000!important;z-index:2147483647!important;display:block!important;';frame.src=base+'/pc-analytics/frame';document.body.appendChild(frame)}
  else if(!active&&frame){frame.remove();frame=null}
 }
 return {async poll(){try{const r=await fetch(base+'/pc-analytics/state',{mode:'cors',credentials:'omit',cache:'no-store',targetAddressSpace:'local',signal:AbortSignal.timeout(3500)});if(!r.ok)throw Error('Local receiver unavailable');const state=await r.json();if(typeof state.active!=='boolean')throw Error('Invalid scene state');lastGood=clock();set(state.active);return true}catch{if(frame&&clock()-lastGood>30000)set(false);return false}},dispose(){set(false)}};
}
if(typeof window!=='undefined'&&window.top===window.self&&location.hostname==='broncos5523.github.io'&&!/Android|iPhone|iPad|FireTV|SmartTV/i.test(navigator.userAgent)){
 const overlay=createPcOverlay({document,fetch:window.fetch.bind(window)});
 async function follow(){const ok=await overlay.poll();setTimeout(follow,ok?2000:15000)}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',follow,{once:true});else follow();
}
