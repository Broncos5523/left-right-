import test from 'node:test';
import assert from 'node:assert/strict';
import {parseGameDetails,loadGameDetails} from '../xbox-game-details.mjs';
const id='9NCJSXWZTP88';
test('details preserve exact selected product and whitelist Microsoft media',()=>{
 const detail=parseGameDetails({ProductId:id,LocalizedProperties:[{ProductTitle:'Game',PublisherName:'Publisher',ProductDescription:'Description',Images:[{ImagePurpose:'SuperHeroArt',Uri:'//store-images.s-microsoft.com/image/hero'},{ImagePurpose:'Screenshot',Uri:'https://other.example/image/private'},{ImagePurpose:'Screenshot',Uri:'//store-images.s-microsoft.com/image/shot'}]}]},id);
 assert.equal(detail.name,'Game');assert.equal(detail.publisher,'Publisher');assert.match(detail.heroUrl,/image\/hero/);assert.equal(detail.screenshots.length,1);
 assert.throws(()=>parseGameDetails({ProductId:'OTHER'},id),/match/);
});
test('unavailable or invalid product details fail without a launch side effect',async()=>{
 await assert.rejects(loadGameDetails('../not-product'),/Invalid/);
 await assert.rejects(loadGameDetails(id,async()=>({ok:false})),/unavailable/);
});
