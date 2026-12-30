/* 화면만 넣어 두고, 새 버전이 있으면 새것을 써요. 장부 자료는 넣어 두지 않아요. */
const C='ledger-9',F=['./','gate.js','store.js','read.js','items.js','manifest.json','icon-192.png','template.xlsx'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('ledger-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
e.respondWith(fetch(e.request).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(u.origin+u.pathname,c))}return r}).catch(()=>caches.match(u.origin+u.pathname)))});
