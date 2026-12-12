import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const html=readFileSync(new URL('../tools/browser-audio-check.html',import.meta.url),'utf8');
let server,browser,tabContext,base;
const fixture='<!doctype html><title>Man Cave Original Tone</title><button id="play">Play original tone</button><script>document.querySelector("button").onclick=async()=>{window.toneContext=new AudioContext();await toneContext.resume();const o=toneContext.createOscillator(),g=toneContext.createGain();g.gain.value=.15;o.frequency.value=440;o.connect(g);g.connect(toneContext.destination);o.start();};</script>';
before(async()=>{
 server=createServer((req,res)=>{
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end(req.url==='/fixture'?fixture:html);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 base=`http://127.0.0.1:${server.address().port}`;
 browser=await chromium.launch({headless:false,ignoreDefaultArgs:['--mute-audio'],...(process.env.BROADCAST_CHROMIUM_PATH?{executablePath:process.env.BROADCAST_CHROMIUM_PATH}:{}),
  args:['--no-sandbox','--enable-usermedia-screen-capturing','--auto-select-tab-capture-source-by-title=Man Cave Original Tone',
        '--autoplay-policy=no-user-gesture-required']});
 tabContext=await browser.newContext();
});
after(async()=>{await browser?.close();await new Promise(resolve=>server?.close(resolve))});
async function pageWith(script){
 const page=await tabContext.newPage();if(script)await page.addInitScript(script);
 await page.goto(new URL('../tools/browser-audio-check.html',import.meta.url).href);return page;
}
const fakeStream=({surface='browser',audio=true,suppressed=true}={})=>`(()=>{
 const canvas=document.createElement('canvas');const video=canvas.captureStream(10).getVideoTracks()[0];
 video.getSettings=()=>({displaySurface:${JSON.stringify(surface)}});
 const tracks=[video];
 ${audio?`const c=new AudioContext();window.fakeAudioContext=c;const track=c.createMediaStreamDestination().stream.getAudioTracks()[0];track.getSettings=()=>({suppressLocalAudioPlayback:${JSON.stringify(suppressed)}});tracks.push(track);`:''}
 window.fakeTracks=tracks;return new MediaStream(tracks);
})()`;

test('owned tone passes actual Chromium tab-audio capture without recording or network upload',async()=>{
 const source=await tabContext.newPage();await source.goto(base+'/fixture');await source.click('#play');
 const page=await pageWith(()=>{
  const original=navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getDisplayMedia=async options=>{
   try{return await original(options)}catch(error){window.captureTestError={name:error.name,message:error.message};throw error}
  };
 });const requests=[];
 page.on('request',req=>requests.push(req.url()));
 await page.click('#start');
 await page.waitForFunction(()=>['Audio received','No sound detected','Audio check could not start','Quiet playback was not confirmed','Choose a browser tab'].includes(document.querySelector('#status').textContent),undefined,{timeout:20000});
 assert.equal(await page.textContent('#status'),'Audio received',JSON.stringify(await page.evaluate(()=>window.captureTestError||null)));
 const result=JSON.parse(await page.inputValue('#report'));
 assert.equal(result.signalDetected,true);assert.equal(result.localPlaybackSuppressed,true);
 assert.equal(result.audioSaved,false);assert.equal(result.audioSent,false);
 assert.equal(result.speechRecognitionConnected,false);assert.equal(result.takeoverAuthorized,false);
 assert(result.nonSilentWindows>=3);assert(result.elapsedSeconds>=11.5);
 assert.deepEqual(requests,[]);
 await page.close();await source.close();
});

test('unsupported capture browser presents the laptop path and never requests a microphone',async()=>{
 const page=await pageWith(()=>{Object.defineProperty(navigator.mediaDevices,'getDisplayMedia',{value:undefined});
  navigator.mediaDevices.getUserMedia=()=>{throw Error('microphone must not be requested')};});
 assert.equal(await page.isDisabled('#start'),true);assert.equal(await page.textContent('#status'),'Use desktop Chrome');
 await page.close();
});

test('missing audio, wrong surface and unconfirmed silence stop every supplied track',async()=>{
 for(const [opts,status] of [[{audio:false},'Tab audio was not shared'],[{surface:'monitor'},'Choose a browser tab'],
                             [{suppressed:false},'Quiet playback was not confirmed']]){
  const page=await pageWith(`navigator.mediaDevices.getDisplayMedia=async()=>${fakeStream(opts)};`);
  await page.click('#start');await page.waitForFunction(expected=>document.querySelector('#status').textContent===expected,status);
  assert.equal(await page.evaluate(()=>fakeTracks.every(t=>t.readyState==='ended')),true);
  assert.equal(await page.isDisabled('#stop'),true);assert.equal(await page.isHidden('#copy'),true);
  await page.close();
 }
});

test('cancelled browser permission remains stopped and can be retried explicitly',async()=>{
 const page=await pageWith(()=>{window.requests=0;navigator.mediaDevices.getDisplayMedia=async()=>{
  window.requests++;throw new DOMException('cancelled','NotAllowedError');};});
 await page.click('#start');assert.equal(await page.textContent('#status'),'Sharing was cancelled');
 assert.equal(await page.isDisabled('#start'),false);assert.equal(await page.evaluate(()=>window.requests),1);
 await page.close();
});

test('stopping while the picker is pending disposes a later stream without restarting capture',async()=>{
 const page=await pageWith('navigator.mediaDevices.getDisplayMedia=()=>new Promise(resolve=>{window.returnStream=resolve});');
 await page.click('#start');await page.click('#stop');
 await page.evaluate(`window.returnStream(${fakeStream()})`);
 await page.waitForFunction(()=>window.fakeTracks.every(t=>t.readyState==='ended'));
 assert.equal(await page.textContent('#status'),'Stopped');assert.equal(await page.isHidden('#copy'),true);
 await page.close();
});
