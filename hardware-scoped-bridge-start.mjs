import {startPlayStationPublisher} from './hardware-playstation-publisher.mjs';
// Optional least-privilege local companion; never requires Firebase Admin credentials.
import firebase from 'firebase/compat/app';
import 'firebase/compat/auth';
import 'firebase/compat/database';
import {startDeviceListener} from './hardware-device-listener.mjs';
import {startSceneListener} from './hardware-scene-listener.mjs';
import {checkHardwareScope} from './hardware-scope-preflight.mjs';
import {createHardwareScheduler} from './hardware-scheduler.mjs';
const schedule=createHardwareScheduler();
const e=process.env;
for(const name of ['MANCAVE_OWNER_UID','MANCAVE_BRIDGE_UID','MANCAVE_BRIDGE_EMAIL','MANCAVE_BRIDGE_PASSWORD','MANCAVE_FIREBASE_API_KEY','MANCAVE_DATABASE_URL'])if(!e[name])throw Error('Missing local configuration: '+name);
if(e.MANCAVE_OWNER_UID===e.MANCAVE_BRIDGE_UID)throw Error('Use a separate hardware bridge account');
if(!/^https:\/\/[a-z0-9-]+(?:-default-rtdb)?\.firebaseio\.com\/?$/.test(e.MANCAVE_DATABASE_URL)&&!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.firebasedatabase\.app\/?$/.test(e.MANCAVE_DATABASE_URL))throw Error('Expected a Firebase RTDB HTTPS URL');
const sideTVEnabled=e.MANCAVE_ENABLE_SIDE_TV==='1';
const xboxEnabled=e.MANCAVE_ENABLE_XBOX_NETWORK==='1';
const localEnabled=e.MANCAVE_ENABLE_LOCAL_HARMONY==='1',sceneEnabled=e.MANCAVE_ENABLE_LOCAL_SCENES==='1';
if((localEnabled||sceneEnabled)&&!/^[0-9a-f]{32}$/.test(e.HARMONY_TOKEN||''))throw Error('Missing local Harmony authorization');
const app=firebase.initializeApp({apiKey:e.MANCAVE_FIREBASE_API_KEY,databaseURL:e.MANCAVE_DATABASE_URL},'hardware-companion');
const auth=app.auth();
await auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
const credential=await auth.signInWithEmailAndPassword(e.MANCAVE_BRIDGE_EMAIL,e.MANCAVE_BRIDGE_PASSWORD);
if(credential.user?.uid!==e.MANCAVE_BRIDGE_UID){await auth.signOut();await app.delete();throw Error('Bridge account identity mismatch')}
const db=app.database(),uid=e.MANCAVE_OWNER_UID,stops=[];
try{
 const report=await checkHardwareScope({db,uid,sceneEnabled:sceneEnabled||sideTVEnabled});
 if(!report.pass)throw Error('Hardware permission preflight failed: '+report.results.filter(r=>!r.pass).map(r=>r.path).join(', '));
 console.log('Dedicated hardware read-scope preflight passed');
 if(e.MANCAVE_PREFLIGHT_ONLY==='1'){await auth.signOut();await app.delete();process.exit(0)}
}catch(e){await auth.signOut();await app.delete();throw e}

stops.push(startDeviceListener({schedule,db,uid,xboxEnabled,sideTVEnabled,localToken:localEnabled?e.HARMONY_TOKEN:undefined,addresses:{'right-65':'192.168.4.39','left-19':'192.168.4.43','right-19':'192.168.4.44'}}));
if(sceneEnabled||sideTVEnabled)stops.push(startSceneListener({schedule,db,uid,xboxEnabled,sideTVEnabled,roomScenesEnabled:sceneEnabled,token:e.HARMONY_TOKEN}));
if(e.MANCAVE_ENABLE_PLAYSTATION==='1')stops.push(startPlayStationPublisher({db,uid}));
let stopping=false;
async function shutdown(){if(stopping)return;stopping=true;try{await Promise.allSettled(stops.map(stop=>stop()));await auth.signOut();await app.delete()}finally{process.exit(0)}}
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,shutdown);
auth.onAuthStateChanged(user=>{if(!user||user.uid!==e.MANCAVE_BRIDGE_UID)shutdown()});
