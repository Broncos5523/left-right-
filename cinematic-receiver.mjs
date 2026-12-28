import {makePhaseFollower} from './nfl-nba-phase-router.mjs';
import {cinematicBranding,nbaRecord} from './cinematic-team-branding.mjs';

// Lifecycle lives in the receiver, not the changing iframe. Only an actual
// NFL/NBA assignment can opt into the new five-screen package.
export function makeCinematicFollower({
 apply,mount=globalThis.document?.body,global=globalThis,
 loadFX=()=>import('./five-board-fx.mjs'),legacyFollower=makePhaseFollower,
 params=new URLSearchParams(globalThis.location?.search||'')
}={}){
 const follower=legacyFollower({apply});let key='',gen=0,fx=null,stop=null,selected=null;
 function signal(enabled){
   global.ManCaveFiveBoardFXActive=enabled&&selected?{league:selected.league.toLowerCase(),event:String(selected.event)}:null;
   // Existing NFL effects re-check the gate on this config event; CFB/NHL remain untouched.
   try{global.dispatchEvent(new Event('mancave-td-config'));}catch{}
 }
 function disposeFX(){
  gen++;key='';try{stop?.();}catch{}try{fx?.dispose();}catch{}stop=null;fx=null;selected=null;signal(false);
 }
 function cancel(){disposeFX();follower.cancel();}
 function load(spec){
  follower.load(spec);
  const l=String(spec?.league||'').toUpperCase(),id=String(spec?.event||''),role=String(spec?.screen||'');
  if(!['NFL','NBA'].includes(l)||!/^\d{5,15}$/.test(id)||!['top-left','top-right','left-wing','right-wing','analytics','32-inch'].includes(role)||params.get('cinematicFx')==='0'){disposeFX();return;}
  const identity=[l,id,role].join(':');if(key===identity)return;disposeFX();key=identity;selected=spec;const mine=gen;
  Promise.resolve().then(loadFX).then(module=>{
   if(mine!==gen||key!==identity)return;
   if(typeof module.createFiveBoardFX!=='function')throw Error('FX module not available');
   const enabled=()=>!global.ManCaveStaticScene&&(l!=='NFL'||params.get('tdfx')==='1'||(params.get('tdfx')!=='0'&&global.ManCaveTDConfig?.enabled!==false));
   const delay=()=>Number.isFinite(global.ManCaveSync?.delay)&&global.ManCaveSync.managed?global.ManCaveSync.delay:Number(global.ManCaveSyncSeconds??global.ManCaveTDConfig?.delay??0);
   fx=module.createFiveBoardFX({mount,role:role==='32-inch'?'analytics':role,league:l.toLowerCase(),eventId:id,config:{enabled},delaySeconds:delay,teamBranding:cinematicBranding,verifiedLeagueRecord:nbaRecord.points});
   stop=fx.startJournal({onSnapshot:summary=>{if(mine===gen&&key===identity)follower.report(summary);},onError:()=>{}});
   signal(true);
  }).catch(()=>{if(mine===gen&&key===identity){disposeFX();}});
 }
 return {load,cancel,getFXState:()=>fx?.getState()||null};
}
