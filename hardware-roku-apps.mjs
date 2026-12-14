import {isIP} from 'node:net';
export async function discoverRokuApps(ip,fetcher=fetch){
 if(isIP(ip||'')!==4||! /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip))throw Error('Private Roku address required');
 const response=await fetcher('http://'+ip+':8060/query/apps',{redirect:'error',signal:AbortSignal.timeout(3000)});
 if(!response.ok)throw Error('Roku app discovery HTTP '+response.status);
 const xml=await response.text();
 if(xml.length>1000000)throw Error('Unexpected app list size');
 const decode=s=>s.replace(/&(amp|lt|gt|quot|apos);/g,(_,k)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[k]));
 return [...xml.matchAll(/<app\b([^>]*)>([^<]*)<\/app>/g)].flatMap(([,attrs,name])=>{const id=attrs.match(/\bid="([a-zA-Z0-9_-]{1,64})"/)?.[1];return id?[{id,name:decode(name.trim())}]:[]});
}
