import {startDeviceListener} from './hardware-device-listener.mjs';
import {startSceneListener} from './hardware-scene-listener.mjs';
import {createHardwareScheduler} from './hardware-scheduler.mjs';
const schedule=createHardwareScheduler();
// Optional companion process on the existing trusted LAN host.
// Credentials must be provisioned locally, never committed.
const uid=process.env.MANCAVE_OWNER_UID;
const databaseURL=process.env.MANCAVE_DATABASE_URL;
if(!uid||!databaseURL||!process.env.GOOGLE_APPLICATION_CREDENTIALS)throw Error('Owner UID, database URL and local Admin credential required');
const {initializeApp,applicationDefault}=await import('firebase-admin/app');
const {getDatabase}=await import('firebase-admin/database');
const app=initializeApp({credential:applicationDefault(),databaseURL});
const stops=[];
const sceneEnabled=process.env.MANCAVE_ENABLE_LOCAL_SCENES==='1';
if(sceneEnabled&&!/^[0-9a-f]{32}$/.test(process.env.HARMONY_TOKEN||''))throw Error('Scene enablement requires local Harmony authorization');
const stop=startDeviceListener({schedule,db:getDatabase(app),uid,localToken:process.env.MANCAVE_ENABLE_LOCAL_HARMONY==='1'?process.env.HARMONY_TOKEN:undefined,addresses:{'right-65':'192.168.4.39','left-19':'192.168.4.43','right-19':'192.168.4.44'}});
stops.push(stop);
if(sceneEnabled)stops.push(startSceneListener({schedule,db:getDatabase(app),uid,token:process.env.HARMONY_TOKEN}));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{try{await Promise.all(stops.map(fn=>fn()))}finally{process.exit(0)}});
