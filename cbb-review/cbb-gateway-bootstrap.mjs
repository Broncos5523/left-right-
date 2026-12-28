import {makeCbbPhaseFollower,isCbb} from './cbb-phase-router.mjs';
import {createCbbReceiverFX} from './cbb-receiver-fx.mjs';
const g=globalThis,frame=document.getElementById('board'),qs=new URLSearchParams(location.search);
const follower=makeCbbPhaseFollower({apply:url=>{if(frame&&frame.getAttribute('src')!==url){frame.src=url;frame.hidden=false}},fetcher:(url,o)=>fetch('/summary?league=CBB&event='+encodeURIComponent(new URL(url).searchParams.get('event')),o)});
let key='',fx=null,stop=null;
function cancel(){follower.cancel();stop?.();fx?.dispose();stop=null;fx=null;key=''}
function reconcile(){const a=g.ManCaveCinematicAssignment;if(!a||a.mode!=='sports'||!isCbb(a.league)||!/^\d{5,15}$/.test(String(a.event))||qs.get('boardRelease')==='legacy'||g.ManCaveStaticScene){cancel();return}const k='CBB:'+a.event;if(key===k)return;cancel();key=k;follower.load({league:'CBB',event:String(a.event),screen:'top-right',baseUrl:frame?.getAttribute('src')});if(qs.get('cinematicFx')==='0')return;fx=createCbbReceiverFX({eventId:String(a.event),role:'top-right',mount:document.body,shared:g.ManCaveSharedSports,enabled:()=>!g.ManCaveStaticScene,delaySeconds:()=>g.ManCaveSync?.managed?g.ManCaveSync.delay:Number(g.ManCaveSyncSeconds||0)});stop=fx.startJournal({onSnapshot:j=>follower.report(j),onError:()=>{}})}
g.addEventListener('mancave-cinematic-assignment',reconcile);g.addEventListener('pagehide',cancel,{once:true});reconcile();
