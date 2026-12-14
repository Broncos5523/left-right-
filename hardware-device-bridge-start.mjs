import {startDeviceListener} from './hardware-device-listener.mjs';
// Optional companion process on the existing trusted LAN host.
// Credentials must be provisioned locally, never committed.
const uid=process.env.MANCAVE_OWNER_UID;
const databaseURL=process.env.MANCAVE_DATABASE_URL;
if(!uid||!databaseURL||!process.env.GOOGLE_APPLICATION_CREDENTIALS)throw Error('Owner UID, database URL and local Admin credential required');
const {initializeApp,applicationDefault}=await import('firebase-admin/app');
const {getDatabase}=await import('firebase-admin/database');
const app=initializeApp({credential:applicationDefault(),databaseURL});
const stop=startDeviceListener({db:getDatabase(app),uid,localToken:process.env.MANCAVE_ENABLE_LOCAL_HARMONY==='1'?process.env.HARMONY_TOKEN:undefined,addresses:{'right-65':'192.168.4.39','left-19':'192.168.4.43','right-19':'192.168.4.44'}});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{try{await stop()}finally{process.exit(0)}});
