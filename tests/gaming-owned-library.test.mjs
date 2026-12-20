import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeOwnedLibrary} from '../gaming-owned-library.mjs';
const a={id:'a',name:'Game A',platform:'PS5'};
const b={id:'b',name:'Game B',platform:'PS4'};
test('played titles require explicit opt-in',()=>{
 assert.equal(mergeOwnedLibrary({played:[a]}).length,0);
 assert.equal(mergeOwnedLibrary({played:[a],assumePlayedOwned:true}).length,1);
});
test('merges provenance and retains artwork',()=>{
 const [game]=mergeOwnedLibrary({purchased:[a],played:[{...a,coverUrl:'https://example.com/a.jpg'}],assumePlayedOwned:true});
 assert.deepEqual(game.sources,['purchase','played-assumed']);
 assert.equal(game.coverUrl,'https://example.com/a.jpg');
});
test('filters exclusions and demos and sorts titles',()=>{
 const games=mergeOwnedLibrary({confirmed:[b,a,{id:'c',name:'Game C Demo'}],excluded:['b']});
 assert.deepEqual(games.map(g=>g.id),['a']);
});
test('keeps distinct platform editions',()=>{
 assert.equal(mergeOwnedLibrary({purchased:[a,{...a,platform:'PS4'}]}).length,2);
});
