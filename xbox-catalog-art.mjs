// Public Microsoft catalog metadata only; no Xbox credentials leave the companion.
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9]{8,32}$/.test(id);
export function posterFor(product){
 const images=product?.LocalizedProperties?.[0]?.Images;
 if(!Array.isArray(images))return null;
 for(const purpose of ['Poster','BoxArt','Logo']){
  for(const image of images.filter(i=>i?.ImagePurpose===purpose)){
   try{const url=new URL(image.Uri,'https://store-images.s-microsoft.com');
    if(url.protocol!=='https:'||url.hostname!=='store-images.s-microsoft.com'||!url.pathname.startsWith('/image/'))continue;
    url.searchParams.set('w','360');url.searchParams.set('q','85');return url.href;
   }catch{}
  }
 }
 return null;
}
export async function loadXboxArt(ids,{fetcher=globalThis.fetch,storage=globalThis.localStorage,now=Date.now()}={}){
 const unique=[...new Set(ids.filter(validId))].slice(0,500),result={},cacheKey='mcsb-xbox-catalog-art-v1';let cache={};
 try{const saved=JSON.parse(storage?.getItem(cacheKey)||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))cache=saved}catch{}
 const missing=[];
 for(const id of unique){const item=cache[id];if(item&&Number.isFinite(item.at)&&item.at<=now&&now-item.at<7*86400000&&posterFor({LocalizedProperties:[{Images:[{ImagePurpose:'Poster',Uri:item.url}]}]}))result[id]=item.url;else missing.push(id)}
 // Keep requests small and bounded; catalog outages must not prevent game launch.
 const batches=[];for(let i=0;i<missing.length;i+=20)batches.push(missing.slice(i,i+20));
 let next=0;
 await Promise.all(Array.from({length:Math.min(3,batches.length)},async()=>{
  while(next<batches.length){const batch=batches[next++];try{
   const query=new URLSearchParams({bigIds:batch.join(','),market:'US',languages:'en-US'});
   const response=await fetcher('https://displaycatalog.mp.microsoft.com/v7.0/products?'+query,{credentials:'omit',signal:AbortSignal.timeout(12000)});
   if(!response.ok)continue;const data=await response.json();
   for(const product of Array.isArray(data.Products)?data.Products:[]){const id=product?.ProductId;if(!batch.includes(id))continue;const url=posterFor(product);if(url){result[id]=url;cache[id]={url,at:now}}}
  }catch{}}
 }));
 try{storage?.setItem(cacheKey,JSON.stringify(Object.fromEntries(Object.entries(cache).filter(([id,v])=>validId(id)&&v&&Number.isFinite(v.at)&&now-v.at<7*86400000).slice(-1000))))}catch{}
 return result;
}

// Microsoft's compatible-generation flags describe where a product runs, not
// its original release generation (back-compatible 360 games can run on both).
export function xboxConsoleMetadata(product){
 const p=product?.Properties||{};
 const compatible=Array.isArray(p.XboxConsoleGenCompatible)?p.XboxConsoleGenCompatible:[];
 const platforms=[...(compatible.includes('ConsoleGen8')?['Xbox One']:[]),...(compatible.includes('ConsoleGen9')?['Xbox Series']:[])];
 const crossGenSetId=typeof p.XboxCrossGenSetId==='string'&&/^[A-Z0-9]{12}$/.test(p.XboxCrossGenSetId)?p.XboxCrossGenSetId:null;
 return {platforms,crossGenSetId};
}
