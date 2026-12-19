import test from 'node:test';
import assert from 'node:assert/strict';
import {parseGamePassCatalog,loadGamePassCatalog} from '../xbox-gamepass-catalog.mjs';
const fixture={version:1,market:'US',platform:'Xbox console',updatedAt:'2026-12-19T23:00:00Z',games:[{id:'9NCJSXWZTP88',name:'Test title',coverUrl:'https://store-images.s-microsoft.com/image/poster'}]};
test('catalog validates source format and preserves exact product IDs',()=>{
 const value=parseGamePassCatalog({...fixture,games:[...fixture.games,...fixture.games,{id:'invalid',name:'bad'}]});
 assert.equal(value.games.length,1);assert.equal(value.games[0].id,'9NCJSXWZTP88');
 assert.throws(()=>parseGamePassCatalog({...fixture,market:'OTHER'}),/Invalid/);
 assert.throws(()=>parseGamePassCatalog({...fixture,updatedAt:'unknown'}),/Invalid/);
});
test('unexpected artwork host is discarded without losing the title',()=>{
 const value=parseGamePassCatalog({...fixture,games:[{...fixture.games[0],coverUrl:'https://other.example/pic'}]});assert.equal(value.games[0].coverUrl,null);
});
test('catalog fetch reports failures and loads a valid snapshot',async()=>{
 await assert.rejects(loadGamePassCatalog(async()=>({ok:false})),/unavailable/);
 const value=await loadGamePassCatalog(async()=>({ok:true,json:async()=>fixture}));assert.equal(value.games[0].name,'Test title');
});
