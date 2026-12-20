import test from 'node:test';
import assert from 'node:assert/strict';
import {featuredActivity,matchActivityGame,gameTheme} from '../gaming-activity.mjs';
const games=[{id:'MADDENGAME27',name:'EA SPORTS™ Madden NFL 27',xboxTitleId:'123'},{id:'NBA2KGAME027',name:'NBA 2K27 (XBOX Series X|S)',xboxTitleId:'456'},{id:'GHOSTRECON01',name:'Ghost Recon Wildlands',xboxTitleId:'789'}];
test('current activity takes priority and switches both title and theme',()=>{
 const current=featuredActivity({observedAt:1000,accountState:'Online',consolePower:'On',currentTitle:'NBA 2K27',currentTitleId:'456',lastTitle:'Madden NFL 27'},games,null,2000);
 assert.equal(current.mode,'current');assert.equal(current.game.id,'NBA2KGAME027');assert.match(gameTheme(current.game).url,/nba-2k27/);
 assert.equal(gameTheme(games[0]).kind,'madden27');assert.equal(gameTheme(games[2],{heroUrl:'https://example.test/ghost'}).url,'https://example.test/ghost');
});
test('offline console uses actual played history and saved observations',()=>{
 const last=featuredActivity({observedAt:1000,accountState:'Offline',currentTitle:'NBA 2K27',lastTitle:'Madden NFL 27',lastPlayedAt:new Date(900).toISOString()},games,null,2000);
 assert.equal(last.mode,'last');assert.equal(last.game.id,'MADDENGAME27');
 const cached=featuredActivity({observedAt:1000,accountState:'Offline'},games,{game:games[2],at:900},2000);assert.equal(cached.game.id,'GHOSTRECON01');
});
test('stale snapshots cannot claim NOW PLAYING',()=>{
 const last=featuredActivity({observedAt:1000,accountState:'Online',currentTitle:'Madden NFL 27'},games,null,200000);assert.equal(last.mode,'last');
});
test('ambiguous names and different game years are never guessed',()=>{
 assert.equal(matchActivityGame('Madden NFL 26',null,null,games),null);
 assert.equal(matchActivityGame('Example',null,null,[{id:'ONEGAME12345',name:'Example'},{id:'TWOGAME12345',name:'Example'}]),null);
 assert.equal(featuredActivity(null,games,null,2000),null);assert.equal(gameTheme(null).url,null);
});
