const C='bf-shell-v1';
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(['/m','/bf-web.js','/icon-192.png'])).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/')||u.pathname.startsWith('/dl/'))return;
 e.respondWith(fetch(e.request).then(r=>{if(r.ok&&(u.pathname==='/m'||u.pathname==='/'||/\.(js|png)$/.test(u.pathname)))caches.open(C).then(c=>c.put(e.request,r.clone()));return r}).catch(()=>caches.match(e.request).then(m=>m||new Response('You are offline. Reconnect to see your dashboards.',{status:503,headers:{'Content-Type':'text/plain'}}))))});
