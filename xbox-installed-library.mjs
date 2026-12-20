import {posterFor,xboxConsoleMetadata} from './xbox-catalog-art.mjs';
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9]{8,32}$/.test(id);
export function splitInstalledProducts(items,products){
 const byId=new Map(products.map(product=>[product.ProductId,product])),seen=new Set();
 const games=[],addons=[],applications=[],unknown=[];
 for(const item of items){if(!item||!validId(item.id)||typeof item.name!=='string'||seen.has(item.id))continue;seen.add(item.id);
  const product=byId.get(item.id);
  if(product?.ProductType==='Game')games.push({...item,...xboxConsoleMetadata(product),coverUrl:posterFor(product)||item.coverUrl,productType:'Game',xboxTitleId:product.Properties?.XboxTitleId?String(product.Properties.XboxTitleId):null});
  else if(['Durable','Consumable','UnmanagedConsumable','Pass'].includes(product?.ProductType))addons.push(item);
  else if(product?.ProductType==='Application')applications.push(item);
  else unknown.push(item);
 }
 return {games,addons,applications,unknown};
}
export async function loadInstalledGames(items,{fetcher=fetch}={}){
 const ids=[...new Set(items.map(item=>item?.id).filter(validId))].slice(0,500),products=[];let next=0;
 await Promise.all(Array.from({length:Math.min(3,Math.ceil(ids.length/20))},async()=>{
  while(next<ids.length){const batch=ids.slice(next,next+=20);try{
   const query=new URLSearchParams({bigIds:batch.join(','),market:'US',languages:'en-US'});
   const response=await fetcher('https://displaycatalog.mp.microsoft.com/v7.0/products?'+query,{credentials:'omit',signal:AbortSignal.timeout(12000)});
   if(!response.ok)continue;const data=await response.json();
   if(Array.isArray(data.Products))products.push(...data.Products.filter(product=>batch.includes(product?.ProductId)));
  }catch{}}
 }));
 return splitInstalledProducts(items,products);
}
