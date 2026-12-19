import {posterFor} from './xbox-catalog-art.mjs';
function imageUrl(value){try{const u=new URL(value,'https://store-images.s-microsoft.com');return u.protocol==='https:'&&u.hostname==='store-images.s-microsoft.com'&&u.pathname.startsWith('/image/')?u.href:null}catch{return null}}
export function parseGameDetails(product,id){
 if(product?.ProductId!==id)throw Error('Product details did not match selected game');
 const local=product.LocalizedProperties?.[0]||{},images=Array.isArray(local.Images)?local.Images:[];
 const pick=purpose=>imageUrl(images.find(image=>image.ImagePurpose===purpose)?.Uri);
 return {id,name:typeof local.ProductTitle==='string'?local.ProductTitle.slice(0,180):null,
  publisher:typeof local.PublisherName==='string'?local.PublisherName.slice(0,180):null,
  description:typeof local.ProductDescription==='string'?local.ProductDescription.slice(0,12000):null,
  coverUrl:posterFor(product),heroUrl:pick('SuperHeroArt')||pick('TitledHeroArt')||pick('Screenshot'),
  screenshots:images.filter(i=>i.ImagePurpose==='Screenshot').map(i=>imageUrl(i.Uri)).filter(Boolean).slice(0,8)};
}
export async function loadGameDetails(id,fetcher=fetch){
 if(typeof id!=='string'||!/^[a-zA-Z0-9]{8,32}$/.test(id))throw Error('Invalid game product ID');
 const response=await fetcher('https://displaycatalog.mp.microsoft.com/v7.0/products/'+id+'?market=US&languages=en-US&fieldsTemplate=Details',{credentials:'omit',signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('Game details unavailable');return parseGameDetails((await response.json()).Product,id);
}
