import assert from 'node:assert/strict';
import {coachKey,loadPrivateCoach,clearPrivateCoachCache} from './private-coach-assets.mjs';
assert.equal(coachKey('NFL','WAS'),'NFL/WSH');assert.equal(coachKey('NBA','GS'),'NBA/GSW');assert.equal(coachKey('NBA','WSH'),'NBA/WAS');assert.equal(coachKey('NBA','../x'),null);
const blob=new Blob([new Uint8Array(64)],{type:'image/webp'});let remote=0;
const opt={locationRef:{hostname:'broncos5523.github.io',search:''},fromStore:async()=>null,fetcher:async()=>{remote++;return new Response(blob,{headers:{'content-type':'image/webp'}})},createURL:()=> 'blob:private'};
assert.equal(await loadPrivateCoach('NFL','DEN','Sean Payton',opt),null);assert.equal(remote,0,'public preview does not request private assets');
opt.locationRef.search='?privateCoach=1';assert.equal(await loadPrivateCoach('NFL','DEN','Sean Payton',opt),'blob:private');assert.equal(await loadPrivateCoach('NFL','DEN','Sean Payton',opt),'blob:private');assert.equal(remote,1,'unchanged coach uses cached portrait');
clearPrivateCoachCache();opt.fromStore=async()=>blob;assert.equal(await loadPrivateCoach('NBA','BOS','Joe Mazzulla',opt),'blob:private');assert.equal(remote,1,'local browser import avoids LAN access');console.log('Private coach opt-in, aliases, cache and browser-local fallback passed.');
