export function parseGamePassCatalog(data){
 if(data?.version!==1||data.market!=='US'||data.platform!=='Xbox console'||!Number.isFinite(Date.parse(data.updatedAt))||!Array.isArray(data.games)||data.games.length>2000)throw Error('Invalid Game Pass catalog');
 const seen=new Set();const games=[];
 for(const game of data.games){if(!game||typeof game.id!=='string'||!/^[A-Z0-9]{12}$/.test(game.id)||typeof game.name!=='string'||!game.name.trim()||seen.has(game.id))continue;
  seen.add(game.id);let coverUrl=null;try{const u=new URL(game.coverUrl);if(u.protocol==='https:'&&u.hostname==='store-images.s-microsoft.com'&&u.pathname.startsWith('/image/'))coverUrl=u.href}catch{}
  const platforms=Array.isArray(game.platforms)?[...new Set(game.platforms.filter(p=>p==='Xbox One'||p==='Xbox Series'))]:[];
  const crossGenSetId=typeof game.crossGenSetId==='string'&&/^[A-Z0-9]{12}$/.test(game.crossGenSetId)?game.crossGenSetId:null;
  games.push({id:game.id,name:game.name.slice(0,180),coverUrl,...(platforms.length?{platforms}:{}),...(crossGenSetId?{crossGenSetId}:{})});
 }
 if(!games.length)throw Error('Game Pass catalog is empty');
 return {games,updatedAt:data.updatedAt};
}
export async function loadGamePassCatalog(fetcher=fetch){
 const response=await fetcher('./review-data/xbox-gamepass-console.json',{cache:'no-cache',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Game Pass catalog unavailable. Try again later.');
 return parseGamePassCatalog(await response.json());
}
