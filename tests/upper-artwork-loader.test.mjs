import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadApprovedArtwork,transitionDelay} from '../upper-artwork-loader-v2.mjs';
const catalog=JSON.parse(fs.readFileSync(new URL('../review-data/upper-scene-artwork-v1.json',import.meta.url)));
const asset=catalog.scenes['xbox-and-chill']['top-right'];
const bytes=fs.readFileSync(new URL('../'+asset.path,import.meta.url));
class ImageFixture{
 naturalWidth=1672;naturalHeight=941;
 set src(v){this.url=v;queueMicrotask(()=>this.onload?.())}
 removeAttribute(){}
 decode(){return new Promise(()=>{})}
}
const withFixtures=async(fn)=>{
 const fetch0=globalThis.fetch, Image0=globalThis.Image;
 try{globalThis.Image=ImageFixture;globalThis.fetch=async()=>new Response(bytes);await fn()}
 finally{globalThis.fetch=fetch0;globalThis.Image=Image0}
};
test('approved original loads without invoking stalled Image.decode',()=>withFixtures(async()=>{
 const url=await loadApprovedArtwork(asset,{timeout:1000});
 assert.ok(url.startsWith('blob:'));URL.revokeObjectURL(url);
}));
test('verify cache key and attempt reload; failed hash never displayed',()=>withFixtures(async()=>{
 let calls=0;globalThis.fetch=async(path,opts)=>{
  assert.ok(path.endsWith('?approved='+asset.sha256));
  assert.equal(opts.cache,calls?'reload':'force-cache');
  return new Response(calls++?bytes:'corrupt');
 };
 await assert.rejects(loadApprovedArtwork(asset,{timeout:1000}),/hash/);
 const url=await loadApprovedArtwork(asset,{attempt:1,timeout:1000});URL.revokeObjectURL(url);
 assert.equal(calls,2);
}));
test('unbounded fetch interrupted and next attempt succeeds',()=>withFixtures(async()=>{
 let calls=0;globalThis.fetch=async()=>calls++?new Response(bytes):new Promise(()=>{});
 await assert.rejects(loadApprovedArtwork(asset,{timeout:25}),/interrupted/);
 const url=await loadApprovedArtwork(asset,{attempt:1,timeout:1000});URL.revokeObjectURL(url);
}));
test('unbounded image event timed out',()=>withFixtures(async()=>{
 globalThis.Image=class extends ImageFixture{set src(v){}};
 await assert.rejects(loadApprovedArtwork(asset,{timeout:100}),/interrupted/);
}));
test('wrong dimensions do not display',()=>withFixtures(async()=>{
 globalThis.Image=class extends ImageFixture{naturalWidth=100};
 await assert.rejects(loadApprovedArtwork(asset,{timeout:1000}),/dimensions/);
}));
test('cancel scene switch while fetch pending',()=>withFixtures(async()=>{
 globalThis.fetch=()=>new Promise(()=>{});
 const c=new AbortController(),p=loadApprovedArtwork(asset,{signal:c.signal,timeout:1000});
 c.abort();await assert.rejects(p,/interrupted/);
}));
test('retain normal transition timing and skip invalid or stale clocks',()=>{
 assert.equal(transitionDelay(1100,0,1000),100);
 assert.equal(transitionDelay(1100,100,1000),0);
 assert.equal(transitionDelay(5000000,0,1000),0);
});
