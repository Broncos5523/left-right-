// Thin local top-right receiver adapter. Loaded only by the installed cinematic
// gateway's stable parent, never inside the changing sports child iframe.
import {createFiveBoardFX} from './five-board-fx.mjs';
import {cinematicBranding,nbaRecord} from './cinematic-team-branding.mjs';
const qs=new URLSearchParams(location.search);
let fx=null,key='',assignment=null,disposed=false,generation=0;
const valid=a=>a?.mode==='sports'&&['NFL','NBA'].includes(a.league)&&/^\d{5,15}$/.test(String(a.event))&&qs.get('boardRelease')!=='legacy';
function enabled(){
 const override=qs.get('tdfx');
 return override==='1'||(override!=='0'&&assignment?.fx?.touchdownFX?.enabled!==false);
}
function delaySeconds(){
 const value=globalThis.ManCaveSync?.managed?globalThis.ManCaveSync.delay:assignment?.fx?.liveSync??assignment?.fx?.touchdownFX?.delay??0;
 return Math.max(0,Math.min(120,Number(value)||0));
}
function legacyGuard(on){
 globalThis.ManCaveCinematicReady=on;
 // When startup succeeds, cancel any already-queued old automatic NFL overlay.
 // Manual-test hooks and the new event engine stay independent.
 if(on&&valid(assignment))globalThis.ManCaveTDConfig={...(assignment.fx?.touchdownFX||{}),enabled:false};
 else if(assignment?.mode==='sports')globalThis.ManCaveTDConfig=assignment.fx?.touchdownFX||{enabled:false};
 globalThis.dispatchEvent(new Event('mancave-td-config'));
}
function clear(){
 generation++;
 try{fx?.dispose()}catch{}
 fx=null;key='';
 legacyGuard(false);
}
function reconcile(){
 if(disposed)return;
 assignment=globalThis.ManCaveCinematicAssignment;
 if(!valid(assignment)){if(fx)clear();return;}
 const next=assignment.league+':'+assignment.event;
 if(next===key&&fx)return; // ordinary assignment polling must not reset one-shot detection.
 if(fx)clear();
 const token=++generation;
 try{
  fx=createFiveBoardFX({
   mount:document.body,role:'top-right',league:assignment.league.toLowerCase(),eventId:String(assignment.event),
   config:{enabled},delaySeconds,teamBranding:cinematicBranding,
   verifiedLeagueRecord:assignment.league==='NBA'?nbaRecord?.points:undefined
  });
  key=next;
  const eventId=String(assignment.event),league=assignment.league;
  fx.startJournal({pollMs:4000,shared:globalThis.ManCaveSharedSports,
  fallbackRead:async signal=>{
   const r=await fetch('/summary?league='+encodeURIComponent(league)+'&event='+encodeURIComponent(eventId),{cache:'no-store',signal});
   if(!r.ok)throw Error('Gateway summary '+r.status);
   return r.json();
  },onSnapshot(summary,packet){
   if(disposed||token!==generation||key!==next)return;
   globalThis.ManCaveGatewayRouteSnapshot?.(assignment,summary);
  },onError(){/* Receiver keeps its existing direct summary/last board fallback. */}});
  legacyGuard(true);
 }catch{
  clear(); // Explicit fallback: no blank screens or duplicate takeover engine.
 }
}
globalThis.addEventListener('mancave-cinematic-assignment',reconcile);
globalThis.addEventListener('pagehide',()=>{disposed=true;clear();},{once:true});
reconcile();
