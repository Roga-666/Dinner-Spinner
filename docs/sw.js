const VERSION='dinner-spinner-1.2.2',MEDIA='dinner-spinner-logo-cache-v1',CORE=['./','./index.html','./style.css?v=1.2.2','./model.js?v=1.2.2','./app.js?v=1.2.2','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('dinner-spinner-')&&k!==VERSION&&k!==MEDIA).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
async function cacheImage(cache,request,response){await cache.put(request,response);const keys=await cache.keys();await Promise.all(keys.slice(0,Math.max(0,keys.length-180)).map(k=>cache.delete(k)))}
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;const u=new URL(e.request.url);
 if(u.origin===self.location.origin){e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();caches.open(VERSION).then(c=>c.put(e.request,copy)).catch(()=>{})}return r}).catch(async()=>await caches.match(e.request)||(e.request.mode==='navigate'?await caches.match('./index.html'):Response.error())))}
 else if(e.request.destination==='image'){e.respondWith(caches.open(MEDIA).then(async cache=>{const cached=await cache.match(e.request);if(cached)return cached;const response=await fetch(e.request);if(response.ok||response.type==='opaque')cacheImage(cache,e.request,response.clone()).catch(()=>{});return response}).catch(()=>Response.error()))}
});
