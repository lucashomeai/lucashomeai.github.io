/* Offline static shell only; API responses and user data never enter this cache. */
'use strict';
const CACHE='lucas35-shell-images-1';
const ASSETS=['./','./index.html','./style.css?v=lucas35-1','./family.css?v=lucas35-images-1','./family-markdown.css?v=lucas35-1','./projects.css?v=lucas35-research-2','./family.js?v=lucas35-images-1','./projects.js?v=lucas35-research-2','./family-markdown.js?v=lucas35-research-2','./vendor/marked.js?v=lucas35-1','./vendor/highlight.min.js?v=lucas35-1','./vendor/tex-svg.js?v=lucas35-1','./config.js?v=2','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
const allowed=new Set(ASSETS.map(p=>new URL(p,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(ASSETS);await self.skipWaiting();})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('lucas35-shell-')&&k!==CACHE)await caches.delete(k);await self.clients.claim();})()));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||!allowed.has(r.url)||r.headers.has('Authorization')||new URL(r.url).origin!==self.location.origin)return;e.respondWith((async()=>{try{const response=await fetch(r);if(response.ok&&response.type==='basic'){const c=await caches.open(CACHE);await c.put(r,response.clone());}return response;}catch(e){const cached=await caches.match(r,{cacheName:CACHE});return cached||new Response('Lucas 3.5 is offline. Reconnect to the Family server.',{status:503,headers:{'Content-Type':'text/plain'}});}})());});
