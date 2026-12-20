const validProductId=id=>typeof id==='string'&&/^[a-zA-Z0-9]{8,32}$/.test(id);
export function gameNameKey(name){return String(name||'').replace(/[™®©]/g,'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/\(?xbox\s*(?:series\s*x\s*\|?\s*s|one|360)\)?/gi,'').replace(/^EA\s+SPORTS[™®]?\s*/i,'').toLowerCase().replace(/[^a-z0-9]/g,'')}
export function matchActivityGame(name,titleId,productId,games){
 if(validProductId(productId)){const game=games.find(g=>g.id===productId);return game||{id:productId,name:name||'Xbox game'}}
 if(titleId){const matches=games.filter(g=>g.xboxTitleId&&String(g.xboxTitleId)===String(titleId));if(matches.length===1)return matches[0]}
 const key=gameNameKey(name);if(!key)return null;
 const matches=games.filter(g=>gameNameKey(g.name)===key);return matches.length===1?matches[0]:null;
}
export function featuredActivity(snapshot,games,cached=null,now=Date.now()){
 const observed=Number(snapshot?.observedAt),fresh=Number.isFinite(observed)&&observed<=now+60000&&now-observed<120000;
 const off=snapshot?.accountState==='Offline'||['off','connectedstandby','standby'].includes(String(snapshot?.consolePower).toLowerCase());
 const current=snapshot?.currentTitle?matchActivityGame(snapshot.currentTitle,snapshot.currentTitleId,snapshot.currentProductId,games):null;
 if(current&&fresh&&!off)return {mode:'current',game:current,at:observed};
 const history=snapshot?.lastTitle?matchActivityGame(snapshot.lastTitle,snapshot.lastTitleId,snapshot.lastProductId,games):null;
 const historyTime=Date.parse(snapshot?.lastPlayedAt);
 const validCached=cached&&validProductId(cached.game?.id)&&typeof cached.game?.name==='string'&&Number.isFinite(cached.at)&&cached.at<=now+60000;
 if(history&&(!validCached||!Number.isFinite(historyTime)||historyTime>=cached.at))return {mode:'last',game:history,at:Number.isFinite(historyTime)?historyTime:observed};
 if(validCached)return {mode:'last',game:games.find(g=>g.id===cached.game.id)||cached.game,at:cached.at};
 if(history)return {mode:'last',game:history,at:Number.isFinite(historyTime)?historyTime:observed};
 if(current&&!off&&Number.isFinite(observed))return {mode:'last',game:current,at:observed};
 return null;
}
export function gameTheme(game,details=null){
 const key=gameNameKey(game?.name);
 if(/^maddennfl27/.test(key))return {kind:'madden27',branded:true};
 if(/^nba2k27/.test(key))return {kind:'image',url:'./assets/scenes/nba-2k27/landscape-32.jpeg',branded:true};
 return {kind:'image',url:details?.heroUrl||details?.screenshots?.[0]||details?.coverUrl||game?.coverUrl||null,branded:false};
}
