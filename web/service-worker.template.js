// SPDX-License-Identifier: GPL-2.0-or-later
const CACHE = 'circuitsim-static-__VERSION__';
const ASSETS = __ASSETS__;
const scope = new URL(self.registration.scope);
const allowed = new Set(ASSETS.map(p=>new URL(p,scope).pathname));
self.addEventListener('install', event=>{
 event.waitUntil((async()=>{
   const cache=await caches.open(CACHE);
   try {
     // Limit concurrency and avoid caching partial versions on failed install.
     for(let i=0;i<ASSETS.length;i+=40) await cache.addAll(ASSETS.slice(i,i+40).map(p=>new Request(new URL(p,scope),{cache:'reload'})));
   }catch(e){await caches.delete(CACHE);throw e;}
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
   for(const name of await caches.keys())if(name.startsWith('circuitsim-static-')&&name!==CACHE)await caches.delete(name);
   await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url);
 if(req.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 if(u.pathname===scope.pathname)u.pathname=scope.pathname+'index.html';
 if(!allowed.has(u.pathname))return;
 // Query options on circuitjs.html are handled by its own JS; static file bytes do not depend on them.
 u.search='';u.hash='';
 event.respondWith((async()=>{const cache=await caches.open(CACHE);return (await cache.match(u.href))||fetch(req);})());
});
