/* Remote receiver maintenance. No assignment writes, no arbitrary navigation. */
(function(g){
'use strict';
const revision='R6',validId=x=>typeof x==='string'&&/^refresh-[a-z0-9-]{8,80}$/i.test(x);
const now=()=>g.ManCaveTakeoverTest?.serverNow?.()??Date.now();
let side='',reporter=null,last='',timer=0,reportError='',connected=false;
function report(){
 if(!reporter||!connected)return;
 const id=new URL(location.href).searchParams.get('receiverRefresh')||'';
 Promise.resolve().then(()=>reporter({revision,seenAt:now(),refreshId:validId(id)?id:''})).then(()=>{reportError=''}).catch(e=>{reportError=String(e?.code||e?.message||e)});
}
function start(target,send){
 if(side)return;side=target;reporter=typeof send==='function'?send:null;
 timer=setInterval(report,45000);
}
function setConnected(value){const was=connected;connected=value===true;if(connected&&!was)report()}
function receive(value){
 const c=value?.receiverRefresh;if(!validId(c?.id)||!Number.isFinite(c.at)||!Number.isFinite(c.expires)||c.expires-c.at>120000||now()>c.expires||c.at-now()>15000)return false;
 const u=new URL(location.href);
 if(last===c.id||u.searchParams.get('receiverRefresh')===c.id)return false;
 try{if(sessionStorage.getItem('mancave-receiver-refresh')===c.id)return false;sessionStorage.setItem('mancave-receiver-refresh',c.id)}catch{}
 last=c.id;u.searchParams.set('receiverRefresh',c.id);u.searchParams.set('receiverVersion',revision);
 // Keep original receiver path, rotation, and existing query parameters.
 location.replace(u.href);return true;
}
g.ManCaveReceiverMaintenance=Object.freeze({start,receive,setConnected,revision,status:()=>({side,revision,reportError,connected})});
g.addEventListener('pagehide',()=>{clearInterval(timer);connected=false});
})(window);
