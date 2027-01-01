const C='financas-v31';
const FILES=['./','index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','supabase.js','zxing.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))));self.clients.claim()});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(caches.open(C).then(async c=>{
    const hit=await c.match(e.request);
    const net=fetch(e.request).then(r=>{if(r.ok&&r.type==='basic')c.put(e.request,r.clone());return r}).catch(()=>hit);
    return hit||net;
  }));
});
self.addEventListener('push',e=>{
  let d={};try{d=e.data.json()}catch(x){d={title:'Finanças',body:e.data?e.data.text():''}}
  const badge=self.navigator&&self.navigator.setAppBadge?self.navigator.setAppBadge(1).catch(()=>{}):Promise.resolve();
  e.waitUntil(Promise.all([badge,self.registration.showNotification(d.title||'Finanças',{body:d.body||'',icon:'icon-192.png',badge:'icon-192.png',tag:d.tag,data:{url:d.url||'./'}})]));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();const url=new URL((e.notification.data&&e.notification.data.url)||'./',self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{
    for(const c of cs)if('focus' in c){c.postMessage({nav:url});return c.focus()}
    return self.clients.openWindow(url);
  }));
});
