// Wait for asynchronous Firebase connection, clock and heartbeat before dispatch.
// Never retry a write or a physical command.
export async function awaitHardwareReady({read,uid,timeoutMs=8000,intervalMs=100,clock=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 const deadline=clock()+timeoutMs;
 while(true){
  const {user,heartbeat,heartbeatUid,offset,connected}=read();
  if(!user||user.uid!==uid||user.isAnonymous)throw Error('Hardware account session changed');
  const now=Number.isFinite(offset)?Math.round(clock()+offset):null;
  if(connected&&now!==null&&heartbeatUid===uid&&heartbeat?.version===1&&Number.isSafeInteger(heartbeat.at)&&heartbeat.at<=now+2000&&now-heartbeat.at<=15000)return {user,heartbeat,now};
  if(clock()>=deadline)throw Error(!connected||now===null?'Authenticated hardware connection required':'Hardware bridge offline — no command sent');
  await sleep(Math.min(intervalMs,Math.max(1,deadline-clock())));
 }
}
