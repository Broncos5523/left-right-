import test from 'node:test';
import assert from 'node:assert/strict';
import {posterFor,loadXboxArt} from '../xbox-catalog-art.mjs';
const id='9NCJSXWZTP88';
const product=(productId=id)=>({ProductId:productId,LocalizedProperties:[{Images:[{ImagePurpose:'BoxArt',Uri:'//store-images.s-microsoft.com/image/square'},{ImagePurpose:'Poster',Uri:'//store-images.s-microsoft.com/image/poster'}]}]});
test('prefers posters and rejects images outside Microsoft image hosting',()=>{
 assert.match(posterFor(product()),/image\/poster\?w=360/);
 assert.equal(posterFor({LocalizedProperties:[{Images:[{ImagePurpose:'Poster',Uri:'https://other.example/image/one'}]}]}),null);
});
test('matches exact IDs, deduplicates requests, and reuses cached art',async()=>{
 let saved=null,calls=0;const storage={getItem:()=>saved,setItem:(_key,value)=>saved=value};
 const fetcher=async url=>{calls++;assert.equal(new URL(url).searchParams.get('bigIds'),id);return {ok:true,json:async()=>({Products:[product(),product('UNREQUESTED')]})}};
 const art=await loadXboxArt([id,id,'invalid!'],{storage,fetcher,now:1000});
 assert.equal(Object.keys(art).length,1);assert.equal(calls,1);
 assert.deepEqual(await loadXboxArt([id],{storage,fetcher:()=>{throw Error('Unexpected request')},now:2000}),art);
});
test('catalog failure leaves game library usable without art',async()=>{
 assert.deepEqual(await loadXboxArt([id],{storage:null,fetcher:async()=>{throw Error('Offline')}}),{});
});
