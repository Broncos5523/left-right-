import test from 'node:test';
import assert from 'node:assert/strict';
import {splitInstalledProducts,loadInstalledGames} from '../xbox-installed-library.mjs';
const items=[{id:'BASEGAME1234',name:'Ghost Recon Wildlands'},{id:'SEASONPASS12',name:'Wildlands Season Pass',type:'Game'},{id:'SPECIALOPS12',name:'Wildlands Special Ops Pack'},{id:'MEDIAPLAYER1',name:'Media Player'},{id:'UNKNOWN12345',name:'Unknown title'}];
test('uses exact store product type rather than misleading inventory type or name',()=>{
 const result=splitInstalledProducts(items,[{ProductId:'BASEGAME1234',ProductType:'Game'},{ProductId:'SEASONPASS12',ProductType:'Durable'},{ProductId:'SPECIALOPS12',ProductType:'Consumable'},{ProductId:'MEDIAPLAYER1',ProductType:'Application'}]);
 assert.deepEqual(result.games.map(g=>g.id),['BASEGAME1234']);assert.equal(result.addons.length,2);assert.equal(result.applications.length,1);assert.equal(result.unknown.length,1);
});
test('legitimate game names containing Pack remain games when store confirms Game',()=>{
 assert.equal(splitInstalledProducts([{id:'REALGAME1234',name:'The Jackbox Party Pack'}],[{ProductId:'REALGAME1234',ProductType:'Game'}]).games.length,1);
});
test('unavailable metadata does not relabel unverified inventory as games',async()=>{
 const result=await loadInstalledGames(items,{fetcher:async()=>{throw Error('Offline')}});assert.equal(result.games.length,0);assert.equal(result.unknown.length,5);
});
