(function(){
'use strict';
// Explicit opt-in only; the existing production receivers are unchanged without ?tdfx=1.
const qs=new URLSearchParams(location.search);if(qs.get('tdfx')!=='1'||!window.ManCaveTouchdownFX)return;
const fx=window.ManCaveTouchdownFX,frame=document.getElementById('board');if(!frame)return;
const delay=Math.min(120,Math.max(0,Number(qs.get('tdDelay')||0)||0))*1000, interval=5000;
let game='',generation=0,detector=null,pollTimer=0,pending=new Set(),stop=null;
function reset(){generation++;clearTimeout(pollTimer);for(const t of pending)clearTimeout(t);pending.clear();if(stop)stop();stop=null;detector=null;game=''}
function identify(){try{
 const src=frame.getAttribute('src');if(!src)return '';const u=new URL(src,location.href);if(u.origin!==location.origin)return '';
 if(u.pathname.endsWith('/team-board.html')&&u.searchParams.get('sport')==='nfl')return /^\d{5,15}$/.test(u.searchParams.get('eventId')||'')?u.searchParams.get('eventId'):'';
 if(u.pathname.endsWith('/analytics-32-inch-nfl-v2.html'))return /^\d{5,15}$/.test(u.searchParams.get('event')||'')?u.searchParams.get('event'):'';
 }catch(e){}return ''}
function show(e,key){if(key!==generation)return;try{const doc=frame.contentDocument;if(!doc||!doc.body||identify()!==game)return;if(stop)stop();stop=fx.mount(doc.body,location.pathname.endsWith('/analytics-tv.html')?'analytics':'wing',e,8000);const overlay=doc.body.lastElementChild;if(overlay?.classList.contains('tdfx'))overlay.style.position='fixed'}catch(e){console.warn('Touchdown FX: unable to show overlay',e)}}
async function tick(key){if(key!==generation||!game)return;const event=game,slot=Math.floor(Date.now()/interval)*interval;
 try{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4000);let d;try{const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+encodeURIComponent(event),{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('ESPN '+r.status);d=await r.json()}finally{clearTimeout(timer)}
  if(key!==generation)return;
  for(const e of detector.ingest(d)){
   // Common UTC poll slots align receivers that observe the touchdown in the same slot.
   const at=slot+interval+delay;
   const t=setTimeout(()=>{pending.delete(t);show(e,key)},Math.max(0,at-Date.now()));pending.add(t)
  }
 }catch(e){if(key===generation)console.debug('Touchdown FX feed retry',e)}
 if(key===generation)pollTimer=setTimeout(()=>tick(key),Math.max(200,interval-Date.now()%interval))
}
function refresh(){const next=identify();if(next===game)return;reset();if(next){game=next;detector=fx.detector();const key=generation;pollTimer=setTimeout(()=>tick(key),Math.max(0,interval-Date.now()%interval))}}
new MutationObserver(refresh).observe(frame,{attributes:true,attributeFilter:['src']});frame.addEventListener('load',refresh);refresh();
window.addEventListener('pagehide',reset,{once:true});
})();