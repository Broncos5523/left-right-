// Public Xbox catalog only. Writes a dated, exact-product snapshot for browser use.
import {mkdir,writeFile} from 'node:fs/promises';
import {posterFor,xboxConsoleMetadata} from '../xbox-catalog-art.mjs';
const catalogId='f6f1f99f-9b49-4ccd-b3bf-4d9767a77f5e';
const source='https://catalog.gamepass.com/sigls/v2?'+new URLSearchParams({id:catalogId,market:'US',language:'en-US'});
async function json(url){const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(25000)});if(!response.ok)throw Error('Catalog HTTP '+response.status);return response.json()}
const list=await json(source);
if(!Array.isArray(list)||list[0]?.siglId!==catalogId||list[0]?.title!=='All Console Games')throw Error('Unexpected Game Pass catalog');
const ids=[...new Set(list.slice(1).map(row=>row.id).filter(id=>typeof id==='string'&&/^[A-Z0-9]{12}$/.test(id)))];
if(ids.length<50||ids.length>2000)throw Error('Unexpected Game Pass catalog size');
const products=new Map(),nonGames=new Set();let next=0;
await Promise.all(Array.from({length:3},async()=>{while(next<ids.length){const batch=ids.slice(next,next+=20);const response=await json('https://displaycatalog.mp.microsoft.com/v7.0/products?'+new URLSearchParams({bigIds:batch.join(','),market:'US',languages:'en-US'}));if(!Array.isArray(response.Products))throw Error('Invalid product catalog');for(const product of response.Products){const name=product.LocalizedProperties?.[0]?.ProductTitle;if(!batch.includes(product.ProductId))continue;if(product.ProductType==='Game'&&typeof name==='string'&&name.trim())products.set(product.ProductId,{id:product.ProductId,name:name.slice(0,180),coverUrl:posterFor(product),...xboxConsoleMetadata(product)});else if(product.ProductType&&product.ProductType!=='Game')nonGames.add(product.ProductId)}}}));
const games=ids.map(id=>products.get(id)).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name));
if(games.length<(ids.length-nonGames.size)*0.9||games.length<ids.length*0.8)throw Error('Too many missing product details; snapshot not replaced');
const snapshot={version:1,market:'US',platform:'Xbox console',updatedAt:new Date().toISOString(),source,catalogId,catalogTitle:list[0].title,totalProductIds:ids.length,unresolvedProductIds:ids.filter(id=>!products.has(id)&&!nonGames.has(id)),excludedNonGameProductIds:[...nonGames].sort(),games};
await mkdir(new URL('../review-data/',import.meta.url),{recursive:true});
await writeFile(new URL('../review-data/xbox-gamepass-console.json',import.meta.url),JSON.stringify(snapshot,null,2)+'\n');
console.log('Saved '+games.length+' Game Pass console titles; '+snapshot.unresolvedProductIds.length+' unresolved; '+nonGames.size+' non-game products excluded.');
