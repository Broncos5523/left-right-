(function(){
'use strict';
const fx=window.ManCaveNHLGoalFX,frame=document.getElementById('board');if(!fx||!frame)return;
const qs=new URLSearchParams(location.search),interval=5000;let game='',gen=0,det=null,timer=0,stop=null,abort=null,scheduled=new Set();
function identify(){try{const u=new URL(frame.getAttribute('src')||'',location.href);if(u.origin!==location.origin)return '';const n=u.pathname.endsWith('/team-board.html')&&u.searchParams.get('sport')==='nhl'?u.searchParams.get('eventId'):u.pathname.endsWith('/analytics-32-inch-nhl-v1.html')?u.searchParams.get('event'):'';return /^\d{5,15}$/.test(n||'')?n:''}catch(e){return ''}}
function clear(){gen++;clearTimeout(timer);if(abort)abort.abort();for(const t of scheduled)clearTimeout(t);scheduled.clear();window.ManCaveSync?.clear('nhl-goal');if(stop)stop();stop=null;det=null;game=''}
function show(e,k){if(k!==gen||identify()!==game)return;try{const doc=frame.contentDocument;if(!doc?.body)return;if(stop)stop();stop=fx.mount(doc.body,location.pathname.endsWith('/analytics-tv.html')?'analytics':'wing',e,8000,{fixed:true})}catch(e){console.warn('NHL goal overlay',e)}}
async function tick(k){if(k!==gen||!game)return;const slot=Math.floor(Date.now()/interval)*interval;try{abort=new AbortController();const fail=setTimeout(()=>abort.abort(),4200);let d;try{const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event='+encodeURIComponent(game),{cache:'no-store',signal:abort.signal});if(!r.ok)throw Error('ESPN '+r.status);d=await r.json()}finally{clearTimeout(fail)}if(k!==gen)return;
 for(const e of det.ingest(d)){
 // Shared UTC poll slots keep matching receivers in phase when they observe the same update.
 const at=slot+interval;
 if(window.ManCaveSync?.managed)window.ManCaveSync.submit('nhl-goal',()=>show(e,k),at);
 else{const delay=Math.max(0,Number(window.ManCaveNHLConfig?.delay)||0)*1000,t=setTimeout(()=>{scheduled.delete(t);show(e,k)},Math.max(0,at+delay-Date.now()));scheduled.add(t)}
 }
 }catch(e){if(k===gen)console.debug('NHL goal feed retry',e)}
 if(k===gen)timer=setTimeout(()=>tick(k),Math.max(200,interval-Date.now()%interval))}
function refresh(){const enabled=qs.get('nhlfx')==='1'||(qs.get('nhlfx')!=='0'&&window.ManCaveNHLConfig?.enabled!==false),next=enabled?identify():'';if(next===game)return;clear();if(next){game=next;det=fx.detector();const k=gen;timer=setTimeout(()=>tick(k),Math.max(0,(interval-Date.now()%interval)%interval))}}
new MutationObserver(refresh).observe(frame,{attributes:true,attributeFilter:['src']});frame.addEventListener('load',refresh);window.addEventListener('mancave-nhl-fx-config',refresh);window.addEventListener('pagehide',clear,{once:true});refresh();
})();