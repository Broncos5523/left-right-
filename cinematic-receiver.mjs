import {isCbb,makeCbbPhaseFollower} from './cbb-review/cbb-phase-router.mjs';
import {createCbbReceiverFX} from './cbb-review/cbb-receiver-fx.mjs';
import {makePhaseFollower} from './nfl-nba-phase-router.mjs';
import {cinematicBranding,nbaRecord} from './cinematic-team-branding.mjs';

// Lifecycle lives in the receiver, not the changing iframe. Only an actual
// NFL/NBA assignment can opt into the new five-screen package.
function makeLegacyCinematicFollower({
 apply,mount=globalThis.document?.body,global=globalThis,
 loadFX=()=>import('./five-board-fx.mjs'),legacyFollower=makePhaseFollower,
 params=new URLSearchParams(globalThis.location?.search||'')
}={}){
 const follower=legacyFollower({apply,delaySeconds:()=>Number(global.ManCaveSyncSeconds||0)});let key='',gen=0,fx=null,stop=null,selected=null;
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
   stop=fx.startJournal({onSnapshot:(summary,packet)=>{if(mine===gen&&key===identity)follower.report(summary,Number.isFinite(packet?.releaseAt)?global.ManCaveSharedSports?.localAt(packet.releaseAt):null);},onError:()=>{}});
   signal(true);
  }).catch(()=>{if(mine===gen&&key===identity){disposeFX();}});
 }
 return {load,cancel,getFXState:()=>fx?.getState()||null};
}

// Dispatch only NCAA basketball. Existing NFL/NBA and all other assignments
// retain the original follower unchanged. College uses the established room journal.
export function makeCinematicFollower(options={}){
 const legacy=makeLegacyCinematicFollower(options),g=options.global||globalThis,params=options.params||new URLSearchParams(g.location?.search||''),college=(options.collegeFollower||makeCbbPhaseFollower)({apply:options.apply,delaySeconds:()=>Number(g.ManCaveSyncSeconds||0)});let fx=null,stop=null,key='';
 function cancelCollege(){college.cancel();stop?.();fx?.dispose();stop=null;fx=null;key=''}
 function load(spec){if(!isCbb(spec?.league)){cancelCollege();legacy.load(spec);return;}legacy.cancel();const k=[spec.league,spec.event,spec.screen,spec.team].join(':');if(k===key)return;cancelCollege();key=k;college.load(spec);if(params.get('cinematicFx')==='0')return;fx=(options.collegeFXFactory||createCbbReceiverFX)({eventId:spec.event,role:spec.screen,mount:options.mount||g.document?.body,shared:g.ManCaveSharedSports,enabled:()=>!g.ManCaveStaticScene,delaySeconds:()=>Number.isFinite(g.ManCaveSync?.delay)&&g.ManCaveSync.managed?g.ManCaveSync.delay:Number(g.ManCaveSyncSeconds||0)});stop=fx.startJournal({onSnapshot:j=>college.report(j),onError:()=>{}})}
 function cancel(){cancelCollege();legacy.cancel()}return {load,cancel,getFXState:()=>fx?.getState?.()||legacy.getFXState()}
}
