import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {route,scenes,approvedAsset} from './upper-board-route-review.mjs';
test('published upper receiver route contract across both sides, seven leagues and six exact scene choices',async()=>{
 const catalog=JSON.parse(await readFile(new URL('./review-data/upper-scene-artwork-v1.json',import.meta.url),'utf8'));
 for(const side of ['top-left','top-right']){
  for(const league of ['NFL','CFB','NHL','NBA','WNBA','CBB','MLB']){
   const r=route({type:'analytics',league,eventId:'401921737'},null,null,side);
   assert.equal(r.mode,'sports');assert.equal(r.league,league);
   assert.equal(r.url,side==='top-left'?'stadium-seven-league-no-crop-review.html':'top-right-surface-router-review-v2.html');
  }
  for(const scene of scenes){
   const r=scene==='gta6'
    ? route({type:'gta-map',map:'leonida',updatedAt:100},{type:'gta6',updatedAt:100},{type:'gta6',updatedAt:100},side)
    : route({type:'scene-artwork',screen:'landscape-32',scene,transitionId:'scene-0123456789',transitionAt:100},null,null,side);
   assert.equal(r.mode,'scene');assert.equal(r.scene,scene);assert.ok(approvedAsset(catalog,scene,side));
  }
  assert.equal(route({type:'gta-map',map:'leonida',updatedAt:100},{type:'gta6',updatedAt:100},{type:'gta6',updatedAt:99},side).mode,'wait');
 }
});

