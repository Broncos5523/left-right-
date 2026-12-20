// Account-local library merge. Played titles are presumed owned only by explicit opt-in.
export function mergeOwnedLibrary({purchased=[],played=[],confirmed=[],excluded=[],assumePlayedOwned=false}={}){
 const result=new Map(), blocked=new Set(excluded);
 const add=(game,source)=>{
  if(!game||typeof game.name!=='string'||!game.name.trim())return;
  if(/\b(demo|beta|trial|add-on|dlc)\b/i.test(game.name))return;
  const id=game.id||game.titleId;
  if(typeof id!=='string'||!id||blocked.has(id))return;
  const key=id+'|'+String(game.platform||'').toLowerCase();
  const previous=result.get(key);
  if(previous){result.set(key,{...game,...previous,coverUrl:previous.coverUrl||game.coverUrl||null,sources:[...new Set([...previous.sources,source])]});return;}
  result.set(key,{...game,id,sources:[source]});
 };
 for(const game of purchased)add(game,'purchase');
 for(const game of confirmed)add(game,'confirmed');
 if(assumePlayedOwned)for(const game of played)add(game,'played-assumed');
 return [...result.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
