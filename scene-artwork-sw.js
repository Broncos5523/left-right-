/* Cache only scene resources and offline receiver shells. All other traffic passes through. */
importScripts('./custom-scenes-catalog.js?v=20261213-r1');
const catalog=self.ManCaveSceneCatalog,cacheName='mcsb-scene-artwork-'+catalog.revision,base=new URL('./',self.location.href);
const shells=['left.html','right.html','analytics-tv.html'];
const support=['scene-artwork.html','custom-scenes-catalog.js','custom-scene-receiver.js','assets/scenes/manifest.json'];
const originals=catalog.scenes.flatMap(s=>Object.values(s.assets).map(a=>a.path));
const paths=new Set([...shells,...support,...originals].map(p=>new URL(p,base).pathname));
const artwork=new Set(originals.map(p=>new URL(p,base).pathname));
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(cacheName);await cache.addAll([...shells,...support,...originals].map(p=>new URL(p,base).href));await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith('mcsb-scene-artwork-')&&name!==cacheName)await caches.delete(name);await self.clients.claim()})()));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);if(req.method!=='GET'||url.origin!==base.origin||!paths.has(url.pathname))return;
 event.respondWith((async()=>{
  const cache=await caches.open(cacheName),cached=await cache.match(req,{ignoreSearch:true});
  if(artwork.has(url.pathname)&&cached)return cached;
  try{const response=await fetch(req);if(response.ok){await cache.put(new Request(url.origin+url.pathname),response.clone());return response}if(cached)return cached;return response}catch(e){if(cached)return cached;throw e}
 })());
});
