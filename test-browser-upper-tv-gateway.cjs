'use strict';
const {spawn}=require('node:child_process'),{mkdtemp,rm}=require('node:fs/promises'),{tmpdir}=require('node:os'),{join}=require('node:path'),assert=require('node:assert/strict'),{test}=require('node:test');
const {createServer}=require('./upper-tv-gateway.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,limit=10_000){
 const end=Date.now()+limit;
 while(Date.now()<end){const x=await fn();if(x)return x;await sleep(80);}
 throw Error('Timed out waiting for browser fixture');
}
async function openChromium(dir){
 const child=spawn(process.env.CHROME_BIN||'chromium',['--headless','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank']);
 let output='',exited=false;child.stderr.on('data',c=>output+=c);child.on('exit',()=>{exited=true});
 child.on('error',e=>output+=String(e));
 try{
 const port=await until(()=>{if(exited)throw Error('Chromium exited during startup: '+output.trim());return output.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/)?.[1];});
 const tab=(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page');
 const ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let seq=0;const pending=new Map();ws.addEventListener('message',ev=>{const p=JSON.parse(ev.data),wait=pending.get(p.id);if(wait){pending.delete(p.id);p.error?wait.reject(Error(p.error.message)):wait.resolve(p.result);}});
 const send=(method,params)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{
  const r=await send('Runtime.evaluate',{expression,returnByValue:true});return r.result?.value;
 };
 return {send,evaluate,close:()=>{ws.close();child.kill();}};
 }catch(e){child.kill();throw e}
}
test('Chromium /follow.html load, stable iframe, outage and reconnection', {timeout:45_000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'upper-gateway-chromium-'));
 let assignment={mode:'wait'},receiverRequests=0,assignmentRequests=0;
 const gateway=createServer({accept:()=>true,readAssignment:async()=>{assignmentRequests++;if(assignment instanceof Error)throw assignment;return assignment;},request:async url=>{
  assert.match(url,/\/virtual-playing-surface-review-v2\.html$/);
  receiverRequests++;return {body:Buffer.from('<!doctype html><title>Fixture renderer</title><body style="background:#000">Fixture renderer</body>')};
 }});
 await new Promise(r=>gateway.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await openChromium(directory);
  const base='http://127.0.0.1:'+gateway.address().port;
  await browser.send('Page.navigate',{url:base+'/follow.html'});
  const state=async()=>await browser.evaluate('(() => {let s=document.querySelector("#status"),f=document.querySelector("#board"); return s&&f?{message:s.textContent,overlay:s.hidden,iframe:f.hidden,src:f.getAttribute("src"),bg:getComputedStyle(document.body).backgroundColor,child:f.contentDocument?.title}:null;})()');
  const waiting=await until(async()=>{let s=await state();return s?.message.includes('Waiting')&&s});assert.equal(waiting.iframe,true);assert.equal(waiting.bg,'rgb(0, 0, 0)');
  const valid={mode:'sports',league:'CBB',event:'401921737'};
  assignment=valid;
  const playing=await until(async()=>{let s=await state();return s?.child==='Fixture renderer'&&s});
  assert.equal(playing.overlay,true);assert.equal(playing.iframe,false);assert.match(playing.src,/league=CBB&eventId=401921737/);
  const poll=assignmentRequests;await until(()=>assignmentRequests>poll);assert.equal(receiverRequests,1);
  assignment=new Error('fixture outage');
  const outage=await until(async()=>{let s=await state();return s?.message.includes('502')&&s.iframe&&s});
  assert.equal(outage.overlay,false);
  assignment=valid;
  const recovered=await until(async()=>{let s=await state();return s?.child==='Fixture renderer'&&s});assert.equal(recovered.overlay,true);
  assignment={mode:'integrated'};
  const off=await until(async()=>{let s=await state();return s?.message.includes('integration receiver')&&s});
  assert.equal(off.iframe,true);assert.equal(off.overlay,false);
 }finally{
  browser?.close();
  await new Promise(r=>gateway.close(r));
  await rm(directory,{recursive:true,force:true,maxRetries:4,retryDelay:100});
 }
});

