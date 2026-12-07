(function(){
'use strict';
// Default off. Existing assignment messages carry controller FX settings; query opt-in remains for testing.
const qs=new URLSearchParams(location.search);if(!window.ManCaveTouchdownFX)return;
const fx=window.ManCaveTouchdownFX,frame=document.getElementById('board');if(!frame)return;
const clamp=x=>Math.min(120,Math.max(0,Number(x)||0));let enabled=false,delay=0;const interval=5000;
let game='',generation=0,detector=null,pollTimer=0,pending=new Set(),stop=null,configKey='';
function reset(){window.ManCaveSync?.clear('touchdown');generation++;clearTimeout(pollTimer);for(const t of pending)clearTimeout(t);pending.clear();if(stop)stop();stop=null;detector=null;game=''}
function identify(){try{
 const src=frame.getAttribute('src');if(!src)return '';const u=new URL(src,location.href);if(u.origin!==location.origin)return '';
 if(u.pathname.endsWith('/team-board.html')&&['nfl','cfb'].includes(u.searchParams.get('sport')))return /^\d{5,15}$/.test(u.searchParams.get('eventId')||'')?u.searchParams.get('sport')+':'+u.searchParams.get('eventId'):'';
 if(/\/analytics-32-inch-(nfl-v2|ncaaf-v1)\.html$/.test(u.pathname))return /^\d{5,15}$/.test(u.searchParams.get('event')||'')?(u.pathname.includes('ncaaf')?'cfb':'nfl')+':'+u.searchParams.get('event'):'';
 }catch(e){}return ''}
function show(e,key){if(key!==generation)return;try{const doc=frame.contentDocument;if(!doc||!doc.body||identify()!==game)return;if(stop)stop();stop=fx.mount(doc.body,location.pathname.endsWith('/analytics-tv.html')?'analytics':'wing',e,8000);const overlay=doc.body.lastElementChild;if(overlay?.classList.contains('tdfx'))overlay.style.position='fixed'}catch(e){console.warn('Touchdown FX: unable to show overlay',e)}}
async function tick(key){if(key!==generation||!game)return;const [league,event]=game.split(':'),slot=Math.floor(Date.now()/interval)*interval;
 try{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4000);let d;try{const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/football/'+(league==='cfb'?'college-football':'nfl')+'/summary?event='+encodeURIComponent(event),{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('ESPN '+r.status);d=await r.json()}finally{clearTimeout(timer)}
  if(key!==generation)return;
  for(const e of detector.ingest(d)){
 if(window.ManCaveSync?.managed){window.ManCaveSync.submit('touchdown',()=>show(e,key));continue;}
   // Common UTC poll slots align receivers that observe the touchdown in the same slot.
   const at=slot+interval+delay;
   const t=setTimeout(()=>{pending.delete(t);show(e,key)},Math.max(0,at-Date.now()));pending.add(t)
  }
 }catch(e){if(key===generation)console.debug('Touchdown FX feed retry',e)}
 if(key===generation)pollTimer=setTimeout(()=>tick(key),Math.max(200,interval-Date.now()%interval))
}
function refresh(){const a=window.ManCaveTDConfig||{};const nextEnabled=qs.get('tdfx')==='1'||(qs.get('tdfx')!=='0'&&a.enabled===true);const nextDelay=clamp(qs.has('tdDelay')?qs.get('tdDelay'):a.delay)*1000;const next=nextEnabled?identify():'';const ck=String(nextEnabled)+':'+nextDelay;if(next===game&&ck===configKey)return;reset();enabled=nextEnabled;delay=nextDelay;configKey=ck;if(next){game=next;detector=fx.detector(next.split(':')[0]);const key=generation;pollTimer=setTimeout(()=>tick(key),Math.max(0,(interval-Date.now()%interval)%interval))}}
new MutationObserver(refresh).observe(frame,{attributes:true,attributeFilter:['src']});frame.addEventListener('load',refresh);refresh();
window.addEventListener('mancave-td-config',refresh);window.addEventListener('pagehide',reset,{once:true});
})();