// Optional private-account evidence using the companion's existing PSN client.
function playSeconds(v){
 const m=typeof v==='string'&&/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(v);
 if(!m||!m.slice(1).some(x=>x!==undefined))return null;
 const s=Math.floor((+m[1]||0)*86400+(+m[2]||0)*3600+(+m[3]||0)*60+(+m[4]||0));
 return Number.isSafeInteger(s)?s:null;
}
export async function readPlayedLibrary(auth,{client,clock=Date.now,max=1200}={}){
 const games=[],seen=new Set(),pages=new Set();
 let offset=0,complete=false,malformed=false;const began=Date.now();
 try{
  client??=await import('psn-api');
  for(let p=0;p<24&&games.length<max&&Date.now()-began<10000;p++){
   const response=await bounded(client.getUserPlayedGames(auth,'me',{categories:'ps4_game,ps5_native_game',limit:50,offset}),10500-(Date.now()-began));
   if(!Array.isArray(response?.titles))break;
   const page=response.titles;
   const fingerprint=JSON.stringify(page.map(t=>t?.titleId||t?.npTitleId));
   if(page.length&&pages.has(fingerprint))break;
   pages.add(fingerprint);
   for(const t of page){
    const titleId=t?.titleId||t?.npTitleId,name=t?.name||t?.localizedName,platform={ps4_game:'PS4',ps5_native_game:'PS5'}[t?.category];
    if(!platform)continue;
    if(typeof titleId!=='string'||typeof name!=='string'||!name){malformed=true;continue}
    const key=platform+'|'+titleId;
    if(seen.has(key))continue;seen.add(key);
    if(games.length===max){malformed=true;break}
    games.push({titleId,name,platform,category:t.category,conceptId:t.concept?.id,image:{url:t.localizedImageUrl||t.imageUrl},lastPlayedDateTime:t.lastPlayedDateTime,playSeconds:playSeconds(t.playDuration)});
   }
   if(response.nextOffset==null){
    complete=Number.isSafeInteger(response.totalItemCount)?offset+page.length>=response.totalItemCount:page.length<50;
    break;
   }
   if(!Number.isSafeInteger(response.nextOffset)||response.nextOffset<=offset||!page.length)break;
   offset=response.nextOffset;
  }
 }catch{if(!games.length)return {status:'unavailable',observedAt:null,games:[]}}
 return {status:complete&&!malformed?'ready':games.length?'partial':'unavailable',observedAt:clock(),games};
}

const grade=['bronze','silver','gold','platinum'];
export async function readTitleTrophies(auth,games,{client,previous=[],max=20}={}){
 const getId=s=>/^(?:CUSA|PPSA)\d{5}(?:_00)?$/.test(s||'')?s.replace(/_00$/,'')+'_00':null;
 const saved=new Map(previous.filter(t=>t.trophies).map(t=>[getId(t.titleId),t.trophies]));
 const checked=new Map(previous.filter(t=>Number.isSafeInteger(t.trophyCheckedAt)).map(t=>[getId(t.titleId),t.trophyCheckedAt]));
 const started=Date.now(), ids=[...new Set(games.map(t=>getId(t.titleId)).filter(Boolean))];
 try{
  client??=await import('psn-api');
  if(typeof client.getUserTrophiesForSpecificTitle!=='function')return games;
  const picked=ids.slice().sort((a,b)=>(checked.get(a)||0)-(checked.get(b)||0)).slice(0,max);
  for(let i=0;i<picked.length&&Date.now()-started<5000;i+=5){
   const batch=picked.slice(i,i+5);
   try{
    const res=await bounded(client.getUserTrophiesForSpecificTitle(auth,'me',{npTitleIds:batch.join(',')}),5500-(Date.now()-started));
    if(!Array.isArray(res?.titles))continue;
    for(const id of batch)checked.set(id,Date.now());
    for(const row of res.titles){
     if(!batch.includes(getId(row?.npTitleId))||row.trophyTitles?.length!==1)continue;
     const t=row.trophyTitles[0], counts=(o)=>o&&grade.every(k=>Number.isInteger(o[k])&&o[k]>=0)?grade.reduce((s,k)=>s+o[k],0):null;
     const earned=counts(t.earnedTrophies),total=counts(t.definedTrophies);
     if(earned===null||total===null||earned>total||total<=0)continue;
     saved.set(getId(row.npTitleId),{earned,total,progress:Number.isInteger(t.progress)&&t.progress>=0&&t.progress<=100?t.progress:null});
    }
   }catch{break}
  }
 }catch{}
 return games.map(g=>({...g,trophies:saved.get(getId(g.titleId))||null,trophyCheckedAt:checked.get(getId(g.titleId))||null}));
}
function bounded(work,ms){
 let timer;
 return Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Optional PlayStation query timed out')),Math.max(1,ms))})]).finally(()=>clearTimeout(timer));
}
