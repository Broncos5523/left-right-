// Read-only PSN library and console storage query; uses the already-authenticated token.
import {readFile,writeFile,rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {readPlayedLibrary,readTitleTrophies} from './playstation-played-library.mjs';
import {imageUrl} from './playstation-snapshot.mjs';
const endpoint='https://web.np.playstation.com/api/graphql/v1/op';
const hashes={getPurchasedGameList:'827a423f6a8ddca4107ac01395af2ec0eafd8396fc7fa204aaf9b7ed2eefa168',getUserDevices:'e19583f91ba05e86572d7dc6e4a0121a75d2bc23c9fa63c3c62d1eb815769756'};
export async function psnLibraryQuery(auth,operation,variables,{request=fetch,signal}={}){
 if(!hashes[operation]||!auth?.accessToken)throw Error('Library connection unavailable');
 const url=new URL(endpoint);url.searchParams.set('operationName',operation);url.searchParams.set('variables',JSON.stringify(variables));url.searchParams.set('extensions',JSON.stringify({persistedQuery:{version:1,sha256Hash:hashes[operation]}}));
 const response=await request(url,{method:'GET',redirect:'error',signal:signal||AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+auth.accessToken,Accept:'application/json','Content-Type':'application/json','apollographql-client-name':'my-playstation'}});
 if(!response.ok)throw Error('Library request unavailable');
 // Bound responses and never propagate Sony error text/IDs into logs or receipts.
 const body=await response.text();if(body.length>4e6)throw Error('Library response too large');
 const value=JSON.parse(body);if(value.errors?.length||!value.data)throw Error('Library response unavailable');return value.data;
}
function title(value,installed=false){
 const id=value?.titleId,name=value?.name;if(typeof id!=='string'||!id||typeof name!=='string'||!name)return null;
 const bytes=value.installationSize?.bytes;
 return {titleId:id.slice(0,100),name:name.slice(0,160),image:{url:imageUrl(installed?value.media?.url:value.image?.url)},platform:installed?(Array.isArray(value.targetPlatforms)?value.targetPlatforms.filter(v=>typeof v==='string').join(' / '):null):typeof value.platform==='string'?value.platform:null,type:typeof value.type==='string'?value.type:typeof value.productType==='string'?value.productType:null,sizeBytes:installed&&Number.isSafeInteger(bytes)&&bytes>=0?bytes:null};
}
export async function purchasedLibrary(auth,membership,{query=psnLibraryQuery,clock=Date.now}={}){
 const games=[],seen=new Set(),pages=new Set(),signal=AbortSignal.timeout(22000);
 for(let page=0;page<50;page++){
  const data=await query(auth,'getPurchasedGameList',{isActive:true,platform:['ps4','ps5'],size:24,start:page*24,sortBy:'ACTIVE_DATE',sortDirection:'desc',membership},{signal});
  const result=data.purchasedTitlesRetrieve;if(!Array.isArray(result?.games))throw Error('Purchased library unavailable');
  const fingerprint=JSON.stringify(result.games.map(v=>v?.entitlementId||v?.titleId));
  if(result.games.length&&pages.has(fingerprint))return {status:'partial',observedAt:clock(),games};pages.add(fingerprint);
  for(const value of result.games){
   // Require explicit membership evidence; never mix Plus entitlements into owned.
   if(value?.membership!==membership||value.isActive===false)continue;
   const game=title(value);if(!game)continue;
   const key=game.titleId+'|'+game.platform;if(seen.has(key))continue;seen.add(key);games.push(game);
  }
  if(result.pageInfo?.isLast===true||(!result.pageInfo&&result.games.length<24)||!result.games.length)return {status:'ready',observedAt:clock(),games};
 }
 return {status:'partial',observedAt:clock(),games};
}
export async function installedLibrary(auth,consoleName,{query=psnLibraryQuery,clock=Date.now}={}){
 const data=await query(auth,'getUserDevices',{});
 if(!Array.isArray(data.deviceStorageDetailsRetrieve))throw Error('Console storage unavailable');
 const candidates=data.deviceStorageDetailsRetrieve.filter(v=>v?.devicePlatform==='PS5'&&v.deviceName===consoleName);
 if(candidates.length!==1||!Array.isArray(candidates[0].deviceStorageDetails?.installedGames))throw Error('Target PS5 storage unavailable');
 const source=candidates[0].deviceStorageDetails.installedGames,games=source.map(v=>title(v,true)).filter(Boolean);
 return {status:games.length===source.length&&source.length<=1200?'ready':'partial',observedAt:clock(),games:games.slice(0,1200)};
}
export async function enrichPlayStationSnapshot(auth,snapshot,{cachePath=fileURLToPath(new URL('./.library-cache.json',import.meta.url)),query=psnLibraryQuery,historyReader=query===psnLibraryQuery?readPlayedLibrary:null,trophyReader=query===psnLibraryQuery?readTitleTrophies:null,clock=Date.now}={}){
 const now=clock(),owner=snapshot.profile?.onlineId?.toLowerCase();let cache={};
 try{const source=await readFile(cachePath,'utf8');if(source.length<4e6){const saved=JSON.parse(source);if(owner&&saved.owner===owner)cache=saved}}catch{}
 const output={};
 await Promise.all(['owned','plus','installed',...(historyReader?['played']:[])].map(async key=>{
  const previous=cache[key],ttl=key==='installed'?120000:key==='played'?6*3600000:3600000;
  if(previous&&Number.isSafeInteger(previous.attemptedAt)&&previous.attemptedAt<=now&&now-previous.attemptedAt<(previous.status==='ready'?ttl:300000)){output[key]=previous;return}
  try{
   const result=key==='played'?await historyReader(auth,{clock}):key==='installed'?await installedLibrary(auth,snapshot.console?.name||'PS5-095',{query,clock}):await purchasedLibrary(auth,key==='plus'?'PS_PLUS':'NONE',{query,clock});
   if(key==='played'&&trophyReader&&result.games.length){try{result.games=await trophyReader(auth,result.games,{previous:previous?.games||[]})}catch{}}
   if(result.status==='unavailable'&&previous?.games?.length)output[key]={...previous,status:'stale',attemptedAt:now};
   else output[key]={...result,attemptedAt:now};
  }catch{output[key]=previous?.games?{...previous,status:'stale',attemptedAt:now}:{status:'unavailable',observedAt:null,games:[],attemptedAt:now}}
 }));
 snapshot.extended=output;
 try{await writeFile(cachePath+'.tmp',JSON.stringify({owner,...output}),{mode:0o600});await rename(cachePath+'.tmp',cachePath)}catch{}
 return output;
}
